/**
 * Tests for agent drafts, publishing and rollback. Everything here is
 * INVENTED. A stand-in plays the part of ElevenLabs, so no real agent is
 * touched.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { eq } from "drizzle-orm";
import { openDatabase } from "../src/db/client";
import * as s from "../src/db/schema";
import { buildAgentPatch, parseAgentForm, readAgentValues } from "../src/lib/agent-fields";
import { draftFromVersion, getDraft, listVersions, publishAgentDraft, saveDraft } from "../src/lib/agent-publish";
import type { ElevenLabsApi } from "../src/sync/elevenlabs/client";
import { mapAgent, type ApiAgentDetail } from "../src/sync/elevenlabs/map";

const now = new Date("2026-12-20T10:00:00Z");

const agentJson = () => ({
  agent_id: "agent_test",
  name: "Test Agent",
  tags: [],
  conversation_config: {
    agent: { first_message: "Hello there", language: "en", prompt: { prompt: "Be polite.\nAsk five questions.", llm: "model-a", temperature: 0.3, tool_ids: ["keep-me"] } },
    tts: { voice_id: "voice_1", speed: 1, stability: 0.5, similarity_boost: 0.75, model_id: "tts-model" },
    turn: { turn_timeout: 7, silence_end_call_timeout: 25 },
    conversation: { max_duration_seconds: 420 },
  },
});

function testDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dash-test-"));
  process.env.DATABASE_PATH = path.join(dir, "test.db");
  const db = openDatabase();
  migrate(db, { migrationsFolder: "./drizzle" });
  db.insert(s.agents).values(mapAgent(agentJson() as ApiAgentDetail, false, now)).run();
  return db;
}

/** Plays ElevenLabs: remembers the agent, records every change asked of it. */
function fakeElevenLabs() {
  const state = agentJson() as Record<string, unknown>;
  const patches: unknown[] = [];
  const merge = (into: Record<string, unknown>, from: Record<string, unknown>) => {
    for (const [k, v] of Object.entries(from)) {
      if (v && typeof v === "object" && !Array.isArray(v)) merge(into[k] as Record<string, unknown>, v as Record<string, unknown>);
      else into[k] = v;
    }
  };
  const api: ElevenLabsApi = { get: async <T>() => structuredClone(state) as T, getFile: async () => null };
  const writer = {
    patchAgent: async (_id: string, body: unknown) => {
      patches.push(body);
      merge(state, body as Record<string, unknown>);
      return structuredClone(state) as unknown as ApiAgentDetail;
    },
  };
  return { state, patches, live: { api, writer } };
}

test("reads the editable settings out of an agent", () => {
  assert.deepEqual(readAgentValues(agentJson()), {
    prompt: "Be polite.\nAsk five questions.", firstMessage: "Hello there", voiceId: "voice_1", language: "en",
    maxDurationSecs: 420, turnTimeout: 7, silenceEndCallTimeout: 25, speed: 1, stability: 0.5, similarity: 0.75, llm: "model-a", temperature: 0.3,
  });
});

test("an update holds only the fields that change", () => {
  assert.deepEqual(buildAgentPatch({ voiceId: "voice_2", temperature: 0.5 }), {
    conversation_config: { tts: { voice_id: "voice_2" }, agent: { prompt: { temperature: 0.5 } } },
  });
});

test("saving a draft sends nothing and keeps only real differences", () => {
  const db = testDb();
  const el = fakeElevenLabs();
  saveDraft(db, "agent_test", { ...readAgentValues(agentJson()), firstMessage: "Namaste", speed: 1.1 }, "edit", now);
  assert.deepEqual(getDraft(db, "agent_test")?.changes, { firstMessage: "Namaste", speed: 1.1 });
  assert.equal(el.patches.length, 0);
  // Setting everything back removes the draft.
  saveDraft(db, "agent_test", { firstMessage: "Hello there", speed: 1 }, "edit", now);
  assert.equal(getDraft(db, "agent_test"), null);
});

test("publishing sends only the changed fields and keeps a copy for rollback", async () => {
  const db = testDb();
  const el = fakeElevenLabs();
  saveDraft(db, "agent_test", { firstMessage: "Namaste", maxDurationSecs: 300 }, "edit", now);
  const result = await publishAgentDraft(db, "agent_test", el.live, now);
  assert.deepEqual(result, { status: "published", fields: ["firstMessage", "maxDurationSecs"], sent: true, notApplied: [] });
  assert.deepEqual(el.patches, [{ conversation_config: { agent: { first_message: "Namaste" }, conversation: { max_duration_seconds: 300 } } }]);
  // Untouched settings on ElevenLabs stay as they were.
  assert.deepEqual((el.state.conversation_config as { agent: { prompt: { tool_ids: string[] } } }).agent.prompt.tool_ids, ["keep-me"]);
  assert.equal(getDraft(db, "agent_test"), null);
  const [version] = listVersions(db, "agent_test");
  assert.equal(version.before.firstMessage, "Hello there");
  assert.equal(version.after.firstMessage, "Namaste");
  assert.equal(version.sentToElevenLabs, true);
  assert.equal(db.select().from(s.agents).where(eq(s.agents.id, "agent_test")).get()?.firstMessage, "Namaste");
});

test("publishing stops when the agent was changed on ElevenLabs meanwhile", async () => {
  const db = testDb();
  const el = fakeElevenLabs();
  saveDraft(db, "agent_test", { firstMessage: "Namaste" }, "edit", now);
  (el.state.conversation_config as { tts: { voice_id: string } }).tts.voice_id = "voice_9"; // edited elsewhere
  const result = await publishAgentDraft(db, "agent_test", el.live, now);
  assert.deepEqual(result, { status: "changed_elsewhere", fields: ["voiceId"] });
  assert.equal(el.patches.length, 0);
  // The draft is kept, now based on the newest live values, and a second try goes through.
  assert.equal(getDraft(db, "agent_test")?.base.voiceId, "voice_9");
  assert.equal((await publishAgentDraft(db, "agent_test", el.live, now)).status, "published");
  assert.equal((el.state.conversation_config as { tts: { voice_id: string } }).tts.voice_id, "voice_9");
});

test("restoring an earlier version goes through a draft, then puts the old values back", async () => {
  const db = testDb();
  const el = fakeElevenLabs();
  saveDraft(db, "agent_test", { prompt: "New prompt", temperature: 0.6 }, "edit", now);
  await publishAgentDraft(db, "agent_test", el.live, now);
  const [version] = listVersions(db, "agent_test");
  draftFromVersion(db, version.id, now);
  assert.equal(el.patches.length, 1, "restoring only makes a draft");
  assert.deepEqual(getDraft(db, "agent_test")?.changes, { prompt: "Be polite.\nAsk five questions.", temperature: 0.3 });
  await publishAgentDraft(db, "agent_test", el.live, now);
  assert.deepEqual(readAgentValues(el.state), readAgentValues(agentJson()));
  assert.equal(listVersions(db, "agent_test").length, 2);
});

test("with sample data, publishing changes only the local copy", async () => {
  const db = testDb();
  saveDraft(db, "agent_test", { voiceId: "voice_2" }, "voice", now);
  const result = await publishAgentDraft(db, "agent_test", null, now);
  assert.deepEqual(result, { status: "published", fields: ["voiceId"], sent: false, notApplied: [] });
  assert.equal(db.select().from(s.agents).where(eq(s.agents.id, "agent_test")).get()?.voiceId, "voice_2");
  assert.equal(listVersions(db, "agent_test")[0].sentToElevenLabs, false);
});

test("the editor refuses values that make no sense", () => {
  const form = (over: Record<string, string>) => parseAgentForm((key) => ({ prompt: "Hi", stability: "0.5", ...over })[key] ?? null);
  assert.deepEqual(form({}), { values: { prompt: "Hi", stability: 0.5 } });
  assert.ok("problem" in form({ prompt: "  " }));
  assert.ok("problem" in form({ stability: "1.5" }));
  assert.ok("problem" in form({ stability: "abc" }));
});
