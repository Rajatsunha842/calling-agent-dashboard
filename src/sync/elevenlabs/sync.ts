import { and, asc, eq, inArray, isNull, lt, notInArray } from "drizzle-orm";
import type { Db } from "../../db/client";
import * as s from "../../db/schema";
import { chunk, switchToLiveData, takeNewValues } from "../store-helpers";
import { createElevenLabsApi, type ElevenLabsApi } from "./client";
import {
  RINGING_LIMIT_MS,
  isSettled,
  mapAgent,
  mapDetail,
  mapSubscription,
  mapSummary,
  mapVoice,
  type ApiAgentDetail,
  type ApiConversationDetail,
  type ApiConversationSummary,
  type ApiSubscription,
  type ApiVoice,
} from "./map";

/** At most this many full call details are fetched per sync, so a sync stays short. The rest follow next time. */
const DETAILS_PER_RUN = 400;
const PARALLEL_REQUESTS = 4;
/** Safety stop for the paging loops. */
const MAX_PAGES = 1000;

async function inParallel<T>(items: T[], limit: number, work: (item: T) => Promise<void>) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) await work(items[next++]);
    }),
  );
}

/** Reads ElevenLabs (read only) and stores a copy. */
export async function syncElevenLabs(db: Db, api: ElevenLabsApi = createElevenLabsApi(), now = new Date()) {
  const notes: string[] = [];

  // --- plan and credits
  const sub = await api.get<ApiSubscription>("/v1/user/subscription");

  // --- agents: the list, then each one's settings
  const agentIds: { id: string; archived: boolean }[] = [];
  for (const archived of [false, true]) {
    let cursor: string | undefined;
    for (let page = 0; page < MAX_PAGES; page++) {
      const res = await api.get<{ agents: { agent_id: string }[]; next_cursor?: string | null; has_more: boolean }>(
        "/v1/convai/agents",
        { page_size: 100, archived, cursor },
      );
      for (const a of res.agents) agentIds.push({ id: a.agent_id, archived });
      if (!res.has_more || !res.next_cursor) break;
      cursor = res.next_cursor;
    }
  }
  const agentRows: ReturnType<typeof mapAgent>[] = [];
  await inParallel(agentIds, PARALLEL_REQUESTS, async ({ id, archived }) => {
    const detail = await api.get<ApiAgentDetail>(`/v1/convai/agents/${encodeURIComponent(id)}`);
    agentRows.push(mapAgent(detail, archived, now));
  });

  // --- voices
  const voiceRows: ReturnType<typeof mapVoice>[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const res = await api.get<{ voices: ApiVoice[]; has_more: boolean; next_page_token?: string | null }>("/v2/voices", {
      page_size: 100,
      next_page_token: pageToken,
    });
    for (const v of res.voices) voiceRows.push(mapVoice(v, now));
    if (!res.has_more || !res.next_page_token) break;
    pageToken = res.next_page_token;
  }

  db.transaction((tx) => {
    switchToLiveData(tx);
    tx.insert(s.subscription)
      .values(mapSubscription(sub, now))
      .onConflictDoUpdate({ target: s.subscription.id, set: takeNewValues(s.subscription, ["id"]) })
      .run();
    for (const part of chunk(agentRows, 50)) {
      tx.insert(s.agents).values(part).onConflictDoUpdate({ target: s.agents.id, set: takeNewValues(s.agents, ["id"]) }).run();
    }
    for (const part of chunk(voiceRows, 100)) {
      tx.insert(s.voices)
        .values(part)
        // The favourites mark belongs to the dashboard, so a sync leaves it alone.
        .onConflictDoUpdate({ target: s.voices.id, set: takeNewValues(s.voices, ["id", "favourite"]) })
        .run();
    }
    // Voices removed from the account are removed here too. Agents are kept for history.
    const ids = voiceRows.map((v) => v.id);
    tx.delete(s.voices).where(ids.length ? notInArray(s.voices.id, ids) : undefined).run();
  });

  // --- calls: newest first, until a whole page holds nothing new
  let cursor: string | undefined;
  let seen = 0;
  let added = 0;
  for (let page = 0; page < MAX_PAGES; page++) {
    const res = await api.get<{ conversations: ApiConversationSummary[]; next_cursor?: string | null; has_more: boolean }>(
      "/v1/convai/conversations",
      { page_size: 100, summary_mode: "include", cursor },
    );
    const summaries = res.conversations;
    if (summaries.length === 0) break;
    seen += summaries.length;

    const known = new Map(
      db
        .select({ id: s.calls.conversationId, status: s.calls.status, detailFetchedAt: s.calls.detailFetchedAt, startedAt: s.calls.startedAt })
        .from(s.calls)
        .where(inArray(s.calls.conversationId, summaries.map((c) => c.conversation_id)))
        .all()
        .map((row) => [row.id, row]),
    );
    const toStore = summaries.filter((c) => {
      const row = known.get(c.conversation_id);
      // A call whose details are already stored keeps them; the short list entry would only overwrite less.
      return !row || row.detailFetchedAt === null;
    });
    added += summaries.filter((c) => !known.has(c.conversation_id)).length;
    if (toStore.length) {
      db.insert(s.calls)
        .values(toStore.map((c) => mapSummary(c, now)))
        .onConflictDoUpdate({
          target: s.calls.conversationId,
          set: takeNewValues(s.calls, [
            "conversationId", "callResult", "leadStatus", "llmCredits", "callCredits",
            "dataCollection", "evaluation", "transcript", "hasAudio", "detailFetchedAt",
          ]),
        })
        .run();
    }

    const everythingSettled = summaries.every((c) => {
      const row = known.get(c.conversation_id);
      return row !== undefined && row.status === c.status && isSettled(row, now);
    });
    if (everythingSettled || !res.has_more || !res.next_cursor) break;
    cursor = res.next_cursor;
  }

  // --- full details (transcript, charges, collected answers) for finished calls
  const waiting = db
    .select({ id: s.calls.conversationId })
    .from(s.calls)
    .where(and(eq(s.calls.status, "done"), isNull(s.calls.detailFetchedAt)))
    .orderBy(asc(s.calls.startedAt))
    .all();
  const batch = waiting.slice(-DETAILS_PER_RUN); // newest first when there is a backlog
  let detailed = 0;
  await inParallel(batch, PARALLEL_REQUESTS, async ({ id }) => {
    const detail = await api.get<ApiConversationDetail>(`/v1/convai/conversations/${encodeURIComponent(id)}`);
    db.update(s.calls).set(mapDetail(detail, now)).where(eq(s.calls.conversationId, id)).run();
    detailed++;
  });
  if (waiting.length > batch.length) {
    notes.push(`${waiting.length - batch.length} older calls still need their transcripts; the next syncs will fetch them.`);
  }

  // --- calls that were ringing and never connected
  db.update(s.calls)
    .set({ outcome: "no_answer" })
    .where(and(eq(s.calls.outcome, "in_progress"), lt(s.calls.startedAt, new Date(now.getTime() - RINGING_LIMIT_MS))))
    .run();

  const summary = `Read ${seen} calls (${added} new, ${detailed} with full details), ${agentRows.length} agents, ${voiceRows.length} voices.`;
  return { ok: true, message: [summary, ...notes].join(" ") };
}
