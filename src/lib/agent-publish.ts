/**
 * Drafts, publishing and rollback for agents.
 *
 * The safety rule: editing only ever writes a draft in the dashboard's own
 * database. ElevenLabs is changed in one place, `publishAgentDraft`, which
 * runs only after someone presses Publish and confirms.
 */
import { desc, eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import * as s from "@/db/schema";
import type { AgentValues } from "@/db/schema";
import type { ElevenLabsApi } from "@/sync/elevenlabs/client";
import { mapAgent, type ApiAgentDetail } from "@/sync/elevenlabs/map";
import type { AgentWriter } from "@/sync/elevenlabs/write";
import { AGENT_FIELDS, applyToRaw, buildAgentPatch, readAgentValues, sameValue } from "./agent-fields";

const KEYS = AGENT_FIELDS.map((f) => f.key);
const differing = (a: AgentValues, b: AgentValues, keys: string[] = KEYS) => keys.filter((k) => !sameValue(a[k], b[k]));

export function getDraft(db: Db, agentId: string) {
  return db.select().from(s.agentDrafts).where(eq(s.agentDrafts.agentId, agentId)).get() ?? null;
}

/**
 * Saves wanted values as the agent's draft. Values equal to the live agent
 * are dropped, and a draft with nothing left is removed.
 */
export function saveDraft(db: Db, agentId: string, wanted: AgentValues, origin: "edit" | "voice" | "restore", now = new Date()) {
  const agent = db.select().from(s.agents).where(eq(s.agents.id, agentId)).get();
  if (!agent) return { ok: false as const, problem: "This agent is not in the dashboard." };
  const live = readAgentValues(agent.raw);
  const existing = getDraft(db, agentId);
  const merged: AgentValues = { ...(existing?.changes ?? {}), ...wanted };
  const changes: AgentValues = {};
  for (const key of KEYS) if (key in merged && !sameValue(merged[key], live[key])) changes[key] = merged[key];
  if (Object.keys(changes).length === 0) {
    db.delete(s.agentDrafts).where(eq(s.agentDrafts.agentId, agentId)).run();
    return { ok: true as const, changed: 0 };
  }
  const row = { agentId, changes, base: live, origin: existing && existing.origin !== origin ? "edit" : origin, updatedAt: now };
  db.insert(s.agentDrafts).values(row).onConflictDoUpdate({ target: s.agentDrafts.agentId, set: row }).run();
  return { ok: true as const, changed: Object.keys(changes).length };
}

export function discardDraft(db: Db, agentId: string) {
  db.delete(s.agentDrafts).where(eq(s.agentDrafts.agentId, agentId)).run();
}

export function listVersions(db: Db, agentId: string) {
  return db.select().from(s.agentVersions).where(eq(s.agentVersions.agentId, agentId)).orderBy(desc(s.agentVersions.id)).limit(30).all();
}

/** Starts a draft that would put the agent back to how it was before a publish. */
export function draftFromVersion(db: Db, versionId: number, now = new Date()) {
  const version = db.select().from(s.agentVersions).where(eq(s.agentVersions.id, versionId)).get();
  if (!version) return { ok: false as const, problem: "That earlier version was not found." };
  discardDraft(db, version.agentId);
  return { ...saveDraft(db, version.agentId, version.before, "restore", now), agentId: version.agentId };
}

export type PublishResult =
  | { status: "published"; fields: string[]; sent: boolean; notApplied: string[] }
  | { status: "changed_elsewhere"; fields: string[] }
  | { status: "nothing" }
  | { status: "problem"; message: string };

/**
 * Makes the draft live. `live` is null for the sample data, where nothing
 * is sent anywhere and only the local copy changes.
 */
export async function publishAgentDraft(db: Db, agentId: string, live: { api: ElevenLabsApi; writer: AgentWriter } | null, now = new Date()): Promise<PublishResult> {
  const draft = getDraft(db, agentId);
  const agent = db.select().from(s.agents).where(eq(s.agents.id, agentId)).get();
  if (!agent) return { status: "problem", message: "This agent is not in the dashboard." };
  if (!draft) return { status: "nothing" };

  let currentRaw: unknown = agent.raw;
  if (live) {
    // Look at the agent as it is right now, in case it was edited on the ElevenLabs site.
    const fresh = await live.api.get<ApiAgentDetail>(`/v1/convai/agents/${encodeURIComponent(agentId)}`);
    currentRaw = fresh;
    db.update(s.agents).set(mapAgent(fresh, agent.archived, now)).where(eq(s.agents.id, agentId)).run();
    const before = readAgentValues(fresh);
    const moved = differing(before, draft.base);
    if (moved.length > 0) {
      // Do not publish over someone else's change. Rebase the draft and ask for a fresh look.
      const changes: AgentValues = {};
      for (const [key, value] of Object.entries(draft.changes)) if (!sameValue(value, before[key])) changes[key] = value;
      if (Object.keys(changes).length === 0) discardDraft(db, agentId);
      else db.update(s.agentDrafts).set({ changes, base: before, updatedAt: now }).where(eq(s.agentDrafts.agentId, agentId)).run();
      return { status: "changed_elsewhere", fields: moved };
    }
  }

  const before = readAgentValues(currentRaw);
  const changes: AgentValues = {};
  for (const [key, value] of Object.entries(draft.changes)) if (KEYS.includes(key) && !sameValue(value, before[key])) changes[key] = value;
  const fields = Object.keys(changes);
  if (fields.length === 0) {
    discardDraft(db, agentId);
    return { status: "nothing" };
  }

  const newRaw = live ? await live.writer.patchAgent(agentId, buildAgentPatch(changes)) : (applyToRaw(currentRaw, changes) as ApiAgentDetail);
  const after = readAgentValues(newRaw);
  // ElevenLabs answers with the agent as saved. Anything that did not stick is reported.
  const notApplied = differing(after, { ...before, ...changes }, fields);

  db.transaction((tx) => {
    tx.insert(s.agentVersions).values({ agentId, publishedAt: now, origin: draft.origin, before, after, changedFields: fields, sentToElevenLabs: Boolean(live) }).run();
    tx.update(s.agents)
      .set(mapAgent({ ...newRaw, agent_id: agentId, name: newRaw.name ?? agent.name }, agent.archived, now))
      .where(eq(s.agents.id, agentId))
      .run();
    tx.delete(s.agentDrafts).where(eq(s.agentDrafts.agentId, agentId)).run();
  });
  return { status: "published", fields, sent: Boolean(live), notApplied };
}
