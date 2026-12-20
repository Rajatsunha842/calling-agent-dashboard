import "server-only";
import { asc, eq, gte, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { createElevenLabsApi, elevenLabsConfig } from "@/sync/elevenlabs/client";
import { createAgentWriter } from "@/sync/elevenlabs/write";
import { readAgentValues } from "./agent-fields";
import { getDraft, listVersions } from "./agent-publish";

const { agents, calls, voices, appConfig, agentDrafts } = schema;

export const STATS_DAYS = 30;

export function isSampleData() {
  return db.select().from(appConfig).where(eq(appConfig.key, "data_mode")).get()?.value === "sample";
}

/** How publishing reaches ElevenLabs. Null with sample data: then nothing is sent. */
export function liveAccess() {
  if (isSampleData()) return null;
  return { api: createElevenLabsApi(), writer: createAgentWriter() };
}

/** Why publishing is not possible right now, or null when it is. */
export function publishBlocker() {
  if (isSampleData()) return null;
  return elevenLabsConfig() ? null : "ElevenLabs is not connected, so changes cannot be published. Add the API key first.";
}

function statsByAgent() {
  const since = new Date(Date.now() - STATS_DAYS * 24 * 60 * 60 * 1000);
  const rows = db
    .select({
      agentId: calls.agentId,
      placed: sql<number>`sum(coalesce(${calls.direction}, '') <> 'inbound')`,
      settled: sql<number>`sum(coalesce(${calls.direction}, '') <> 'inbound' and ${calls.outcome} <> 'in_progress')`,
      answered: sql<number>`sum(coalesce(${calls.direction}, '') <> 'inbound' and ${calls.outcome} = 'answered')`,
      hot: sql<number>`sum(${calls.outcome} = 'answered' and upper(coalesce(${calls.leadStatus}, '')) = 'HOT')`,
      allAnswered: sql<number>`sum(${calls.outcome} = 'answered')`,
      answeredSecs: sql<number>`sum(case when ${calls.outcome} = 'answered' then ${calls.durationSecs} else 0 end)`,
      credits: sql<number>`sum(${calls.credits})`,
      total: sql<number>`count(*)`,
    })
    .from(calls)
    .where(gte(calls.startedAt, since))
    .groupBy(calls.agentId)
    .all();
  return new Map(rows.map((r) => [r.agentId, r]));
}

export type AgentStats = NonNullable<ReturnType<ReturnType<typeof statsByAgent>["get"]>>;

export function listAgents() {
  const stats = statsByAgent();
  const drafts = new Set(db.select({ id: agentDrafts.agentId }).from(agentDrafts).all().map((d) => d.id));
  const voiceNames = new Map(db.select({ id: voices.id, name: voices.name }).from(voices).all().map((v) => [v.id, v.name]));
  return db
    .select({ id: agents.id, name: agents.name, voiceId: agents.voiceId, language: agents.language, llm: agents.llm, tags: agents.tags, archived: agents.archived, updatedAt: agents.updatedAt })
    .from(agents)
    .orderBy(asc(agents.archived), asc(agents.name))
    .all()
    .map((agent) => ({ ...agent, stats: stats.get(agent.id) ?? null, hasDraft: drafts.has(agent.id), voiceName: agent.voiceId ? (voiceNames.get(agent.voiceId) ?? null) : null }));
}

export function getAgent(id: string) {
  const agent = db.select().from(agents).where(eq(agents.id, id)).get();
  if (!agent) return null;
  return {
    agent,
    live: readAgentValues(agent.raw),
    draft: getDraft(db, id),
    versions: listVersions(db, id),
    stats: statsByAgent().get(id) ?? null,
    /** The speech model this agent uses, so a test line sounds like its calls. */
    ttsModel: ((agent.raw as { conversation_config?: { tts?: { model_id?: string } } } | null)?.conversation_config?.tts?.model_id ?? null) as string | null,
  };
}

export function voiceOptions() {
  return db.select({ id: voices.id, name: voices.name, language: voices.language, accent: voices.accent, favourite: voices.favourite }).from(voices).orderBy(asc(voices.name)).all();
}

let llmCache: { at: number; ids: string[] } | null = null;

/** The language models ElevenLabs offers (GET /v1/convai/llm/list), plus the ones already in use. */
export async function llmOptions(current: (string | null | undefined)[]) {
  const inUse = db.selectDistinct({ llm: agents.llm }).from(agents).all().map((r) => r.llm);
  let offered: string[] = [];
  if (!isSampleData() && elevenLabsConfig()) {
    if (llmCache && Date.now() - llmCache.at < 10 * 60 * 1000) offered = llmCache.ids;
    else {
      try {
        const res = await createElevenLabsApi().get<{ llms?: { llm?: string }[] }>("/v1/convai/llm/list");
        offered = (res.llms ?? []).map((l) => l.llm).filter((l): l is string => typeof l === "string");
        llmCache = { at: Date.now(), ids: offered };
      } catch {
        // Not reachable: the models already in use are still offered.
      }
    }
  }
  return [...new Set([...current, ...inUse, ...offered].filter((v): v is string => !!v))].sort();
}
