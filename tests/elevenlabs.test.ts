/**
 * Tests for the ElevenLabs sync. Every record below is INVENTED. Only the
 * field names and layout copy what the real API returns.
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
import type { ElevenLabsApi, Params } from "../src/sync/elevenlabs/client";
import { deriveOutcome, type ApiConversationDetail, type ApiConversationSummary } from "../src/sync/elevenlabs/map";
import { syncElevenLabs } from "../src/sync/elevenlabs/sync";

const T0 = 1_797_600_000; // an arbitrary moment, in unix seconds
const now = new Date((T0 + 3600) * 1000);

function summary(id: string, over: Partial<ApiConversationSummary> = {}): ApiConversationSummary {
  return {
    agent_id: "agent_test",
    agent_name: "Test Agent",
    conversation_id: id,
    start_time_unix_secs: T0,
    call_duration_secs: 0,
    cost: 0,
    message_count: 0,
    status: "initiated",
    termination_reason: "",
    call_successful: "unknown",
    direction: "outbound",
    user_phone_number: "+915555500001",
    ...over,
  };
}

function detail(id: string): ApiConversationDetail {
  return {
    agent_id: "agent_test",
    agent_name: "Test Agent",
    conversation_id: id,
    status: "done",
    has_audio: true,
    metadata: {
      start_time_unix_secs: T0,
      call_duration_secs: 61,
      cost: 501,
      termination_reason: "end_call tool was called.",
      charging: { llm_charge: 14, call_charge: 487 },
      phone_call: { direction: "outbound", external_number: "+915555500001", call_result: "answered" },
    },
    analysis: {
      call_successful: "success",
      transcript_summary: "The lead runs a bakery and is not interested right now.",
      call_summary_title: "Bakery owner, not interested",
      data_collection_results: {
        lead_status: { value: "cold" },
        do_not_call: { value: false },
        off_topic_count: { value: 0 },
        callback_time: null,
      },
      evaluation_criteria_results: { ai_disclosure: { result: "success" } },
    },
    transcript: [
      { role: "user", message: "Hello?", time_in_call_secs: 2 },
      { role: "agent", message: "Hi, I am calling about the webinar.", time_in_call_secs: 3, interrupted: true },
      { role: "agent", message: null, time_in_call_secs: 56 },
      { role: "agent", message: null, time_in_call_secs: 61, tool_calls: [{ tool_name: "end_call" }] },
    ],
  };
}

/** A stand-in for the ElevenLabs API that answers from the given calls. */
function fakeApi(conversations: ApiConversationSummary[]) {
  const requests: string[] = [];
  const api: ElevenLabsApi = {
    getFile: async () => null,
    async get<T>(pathName: string, params: Params = {}): Promise<T> {
      requests.push(pathName);
      const answer = (): unknown => {
        if (pathName === "/v1/user/subscription") {
          return { tier: "pro", status: "active", character_count: 1000, character_limit: 5000, next_character_count_reset_unix: T0 + 86400 };
        }
        if (pathName === "/v1/convai/agents") {
          return { agents: params.archived ? [] : [{ agent_id: "agent_test" }], has_more: false };
        }
        if (pathName === "/v1/convai/agents/agent_test") {
          return {
            agent_id: "agent_test",
            name: "Test Agent",
            tags: ["Test"],
            conversation_config: {
              agent: { first_message: "Hello!", language: "hi", prompt: { prompt: "Be kind.", llm: "test-model" } },
              tts: { voice_id: "voice_a" },
            },
            metadata: { updated_at_unix_secs: T0 },
          };
        }
        if (pathName === "/v2/voices") {
          return { voices: [{ voice_id: "voice_a", name: "Voice A", labels: { accent: "indian", language: "hi" } }], has_more: false };
        }
        if (pathName === "/v1/convai/conversations") {
          // Two per page, to exercise paging.
          const start = params.cursor ? Number(params.cursor) : 0;
          const page = conversations.slice(start, start + 2);
          const more = start + 2 < conversations.length;
          return { conversations: page, has_more: more, next_cursor: more ? String(start + 2) : null };
        }
        if (pathName.startsWith("/v1/convai/conversations/")) return detail(pathName.split("/").pop()!);
        throw new Error(`unexpected request ${pathName}`);
      };
      return answer() as T;
    },
  };
  return { api, requests };
}

function testDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dash-test-"));
  process.env.DATABASE_PATH = path.join(dir, "test.db");
  const db = openDatabase();
  migrate(db, { migrationsFolder: "./drizzle" });
  return db;
}

test("a call is read as answered, not answered, failed or still ringing", () => {
  const base = { durationSecs: 0, messageCount: 0, startedAt: new Date(T0 * 1000) };
  assert.equal(deriveOutcome({ ...base, status: "failed" }, now), "failed");
  assert.equal(deriveOutcome({ ...base, status: "done", callResult: "answered", durationSecs: 61 }, now), "answered");
  assert.equal(deriveOutcome({ ...base, status: "done", callResult: "voicemail", durationSecs: 20 }, now), "no_answer");
  assert.equal(deriveOutcome({ ...base, status: "done", durationSecs: 1 }, now), "no_answer", "connected but nobody spoke");
  assert.equal(deriveOutcome({ ...base, status: "done", durationSecs: 40, messageCount: 5 }, now), "answered");
  assert.equal(deriveOutcome({ ...base, status: "initiated" }, now), "no_answer", "rang for an hour");
  assert.equal(deriveOutcome({ ...base, status: "initiated" }, new Date((T0 + 60) * 1000)), "in_progress");
});

test("a sync stores plan, agents, voices and calls with their details", async () => {
  const db = testDb();
  db.insert(s.voices).values({ id: "voice_gone", name: "Old", syncedAt: now }).run();
  const { api } = fakeApi([
    summary("conv_answered", { status: "done", call_duration_secs: 61, cost: 501, message_count: 3 }),
    summary("conv_ringing"),
    summary("conv_failed", { status: "failed" }),
  ]);
  const outcome = await syncElevenLabs(db, api, now);
  assert.match(outcome.message, /Read 3 calls \(3 new, 1 with full details\), 1 agents, 1 voices/);

  const answered = db.select().from(s.calls).where(eq(s.calls.conversationId, "conv_answered")).get()!;
  assert.equal(answered.outcome, "answered");
  assert.equal(answered.phone, "915555500001");
  assert.equal(answered.leadStatus, "COLD");
  assert.deepEqual([answered.credits, answered.llmCredits, answered.callCredits], [501, 14, 487]);
  assert.deepEqual(answered.dataCollection, { lead_status: "cold", do_not_call: false, off_topic_count: 0, callback_time: null });
  assert.deepEqual(answered.evaluation, { ai_disclosure: "success" });
  assert.equal(answered.hasAudio, true);
  assert.deepEqual(answered.transcript, [
    { role: "user", message: "Hello?", timeInCallSecs: 2 },
    { role: "agent", message: "Hi, I am calling about the webinar.", timeInCallSecs: 3, interrupted: true },
    { role: "agent", message: "", timeInCallSecs: 61, tools: ["end_call"] },
  ]);
  assert.equal(db.select().from(s.calls).where(eq(s.calls.conversationId, "conv_ringing")).get()!.outcome, "no_answer");
  assert.equal(db.select().from(s.calls).where(eq(s.calls.conversationId, "conv_failed")).get()!.outcome, "failed");

  const agent = db.select().from(s.agents).get()!;
  assert.deepEqual([agent.prompt, agent.firstMessage, agent.voiceId, agent.language, agent.llm], ["Be kind.", "Hello!", "voice_a", "hi", "test-model"]);
  assert.deepEqual(db.select().from(s.voices).all().map((v) => v.id), ["voice_a"], "a voice removed from the account is removed");
  assert.equal(db.select().from(s.subscription).get()!.creditsLimit, 5000);
});

test("the next sync fetches nothing twice and keeps the favourites mark", async () => {
  const db = testDb();
  const calls = [
    summary("conv_new_later"),
    summary("conv_answered", { status: "done", call_duration_secs: 61, cost: 501, message_count: 3 }),
    summary("conv_old_1", { status: "failed" }),
    summary("conv_old_2", { status: "failed" }),
    summary("conv_old_3", { status: "failed" }),
  ];
  await syncElevenLabs(db, fakeApi(calls.slice(1)).api, now);
  db.update(s.voices).set({ favourite: true }).run();

  const later = new Date(now.getTime() + 7 * 3600 * 1000);
  const { api, requests } = fakeApi(calls);
  const outcome = await syncElevenLabs(db, api, later);
  assert.match(outcome.message, /1 new, 0 with full details/);
  assert.equal(requests.filter((r) => r === "/v1/convai/conversations").length, 2, "stops paging once a page holds nothing new");
  assert.equal(requests.filter((r) => r.startsWith("/v1/convai/conversations/")).length, 0, "details are fetched once");
  assert.equal(db.select().from(s.calls).all().length, 5);
  assert.equal(db.select().from(s.calls).where(eq(s.calls.conversationId, "conv_answered")).get()!.leadStatus, "COLD");
  assert.equal(db.select().from(s.voices).get()!.favourite, true);
});
