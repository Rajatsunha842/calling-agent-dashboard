/**
 * Tests for reading the sheet. The rows below are INVENTED. They copy only the
 * layout of the real sheet: notes above the header row, date cells as serial
 * numbers in the sheet's time zone, free-text callback times, yes/no settings.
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
import { serialToDate } from "../src/sync/sheet/dates";
import { parseCallAnswers, parseLeads, parseSettings } from "../src/sync/sheet/parse";
import { storeSheet } from "../src/sync/sheet/sync";
import type { SheetSnapshot } from "../src/sync/sheet/client";

const LA = "America/Los_Angeles";

function snapshot(overrides: Partial<SheetSnapshot["tabs"]> = {}): SheetSnapshot {
  return {
    title: "Test sheet",
    timeZone: LA,
    tabNames: [],
    tabs: {
      Leads: [
        ["One row per person. A note sits above the header."],
        [],
        ["lead_id", "name", "phone", "webinar_minutes", "consent", "status", "attempts", "next_call_time", "lead_status", "last_call", "conversation_id", "summary", "link_sent", "payment_status", "callback_time", "email", "city"],
        [101, "Asha Sample", 915555500001, 42, "yes", "DONE", 2, "", "hot", 46367.8145, "conv_test_1", "Wants to join", "yes", "paid", "", "asha@example.com", "Pune"],
        ["L-102", "Dev Demo", "915555500002", "", "yes", "CALLBACK", 1, 46368.5, "CALLBACK", 46367.9, "", "", "no", "none", "4:00 p.m.", ""],
        ["", "No Id", "915555500003"],
        [101, "Repeat Row", "915555500004"],
      ],
      "Call Answers": [
        ["S.No", "Date", "Name", "Email", "", "Phone", "Status", "Q1: What is your business?", "Q2: Biggest problem?", "Call back / Note", "Recording"],
        [1, 46367.8145, "Asha Sample", "asha@example.com", "", 915555500001, "HOT", "Bakery", "Marketing", "", "https://example.com/rec1"],
      ],
      "Follow-ups": [
        ["Questions the agent could not answer."],
        [],
        ["date", "name", "email", "phone", "question", "type", "status", "answered_by", "answer", "lead_id"],
        [46367.82, "Asha Sample", "asha@example.com", 915555500001, "Is there an EMI option?", "pricing", "Open", "", "", 101],
      ],
      Settings: [
        ["setting", "value", "what it is"],
        ["calling_enabled", "no", "yes = the sheet starts calls by itself."],
        ["calls_per_run", 8, "How many calls at the same time."],
        ["call_start_hour", 9],
      ],
      Calls: [
        ["One row per call."],
        [],
        ["date_time", "lead_id", "phone", "duration_sec", "result", "industry", "lead_status", "callback_time", "summary", "conversation_id"],
        [46367.8145, 101, 915555500001, 82, "answered", "Bakery", "HOT", "", "Wants to join", "conv_test_1"],
        [46367.9, "L-102", 915555500002, 11, "not answered", "", "", "", "", ""],
      ],
      Payments: [
        ["created", "link_id", "phone", "amount_rs", "status", "paid_at", "message_result", "note", "gateway"],
        [46367.82, "plink_test_1", 915555500001, 7999, "paid", 46367.83, "sent", "", "razorpay"],
      ],
      ...overrides,
    } as SheetSnapshot["tabs"],
  };
}

function testDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dash-test-"));
  process.env.DATABASE_PATH = path.join(dir, "test.db");
  const db = openDatabase();
  migrate(db, { migrationsFolder: "./drizzle" });
  return db;
}

test("date cells are read in the sheet's time zone", () => {
  // 11 Dec 2026 19:32:53 on a Los Angeles clock is 12 Dec 2026 09:02:53 in India.
  assert.equal(serialToDate(46367.81450630787, LA).toISOString(), "2026-12-12T03:32:53.345Z");
  // Summer time in Los Angeles is one hour different.
  assert.equal(serialToDate(46204.5, LA).toISOString(), "2026-07-01T19:00:00.000Z");
  assert.equal(serialToDate(46367.5, "Asia/Kolkata").toISOString(), "2026-12-11T06:30:00.000Z");
});

test("leads are matched by header name and extra columns are kept", () => {
  const { leads, duplicates, withoutId } = parseLeads(snapshot().tabs.Leads, LA);
  assert.equal(leads.length, 2);
  assert.equal(duplicates, 1);
  assert.equal(withoutId, 1);
  const [first, second] = leads;
  assert.equal(first.leadId, "101");
  assert.equal(first.phone, "915555500001");
  assert.equal(first.leadStatus, "HOT");
  assert.equal(first.sheetRow, 4);
  assert.deepEqual(first.extra, { city: "Pune" });
  assert.equal(first.lastCall?.toISOString().slice(0, 16), "2026-12-12T03:32");
  assert.equal(second.callbackTime, null);
  assert.equal(second.callbackText, "4:00 p.m.");
  assert.ok(second.nextCallTime instanceof Date);
});

test("columns can move without breaking the mapping", () => {
  const moved = [["phone", "lead_id", "status"], ["915555500009", "L-9", "new"]];
  const { leads } = parseLeads(moved, LA);
  assert.deepEqual([leads[0].leadId, leads[0].phone, leads[0].status], ["L-9", "915555500009", "NEW"]);
});

test("call answers keep the sheet's own question wording", () => {
  const [row] = parseCallAnswers(snapshot().tabs["Call Answers"], LA);
  assert.deepEqual(row.answers, [
    { question: "Q1: What is your business?", answer: "Bakery" },
    { question: "Q2: Biggest problem?", answer: "Marketing" },
  ]);
  assert.equal(row.recordingLink, "https://example.com/rec1");
});

test("settings skip the title row and keep the explanation", () => {
  const settings = parseSettings(snapshot().tabs.Settings);
  assert.deepEqual(settings.map((r) => [r.key, r.value]), [["calling_enabled", "no"], ["calls_per_run", "8"], ["call_start_hour", "9"]]);
  assert.match(settings[0].description ?? "", /starts calls/);
});

test("a sync stores everything, replaces sample data, and keeps leads that leave the sheet", () => {
  const db = testDb();
  db.insert(s.appConfig).values({ key: "data_mode", value: "sample" }).run();
  db.insert(s.leads).values({ leadId: "SAMPLE", firstSeenAt: new Date(), syncedAt: new Date() }).run();

  const first = storeSheet(db, snapshot(), new Date("2026-12-12T04:00:00Z"));
  assert.equal(first.ok, true, first.message);
  assert.match(first.message, /2 leads, 1 call answers, 1 follow-ups, 3 settings, 2 call rows, 1 payments/);
  assert.equal(db.select().from(s.leads).all().length, 2, "sample lead is gone");
  assert.equal(db.select().from(s.appConfig).where(eq(s.appConfig.key, "data_mode")).get()?.value, "live");
  assert.equal(db.select().from(s.payments).get()?.amountRs, 7999);
  assert.deepEqual(db.select().from(s.sheetCalls).all().map((c) => c.result), ["answered", "not answered"]);
  assert.equal(db.select().from(s.followUps).get()?.leadId, "101");

  // Second sync: one lead changed, one lead was removed from the sheet.
  const leadsTab = snapshot().tabs.Leads.slice(0, 4);
  leadsTab[3] = [...leadsTab[3]];
  leadsTab[3][6] = 3;
  const second = storeSheet(db, snapshot({ Leads: leadsTab }), new Date("2026-12-12T04:05:00Z"));
  assert.equal(second.ok, true, second.message);
  const stored = db.select().from(s.leads).all();
  assert.equal(stored.length, 2);
  const kept = stored.find((l) => l.leadId === "101")!;
  const removed = stored.find((l) => l.leadId === "L-102")!;
  assert.equal(kept.attempts, 3);
  assert.equal(kept.firstSeenAt.toISOString(), "2026-12-12T04:00:00.000Z", "first seen time is not overwritten");
  assert.equal(kept.removedFromSheetAt, null);
  assert.equal(removed.removedFromSheetAt?.toISOString(), "2026-12-12T04:05:00.000Z");
  assert.equal(db.select().from(s.sheetCalls).all().length, 2, "call rows are not duplicated");
});

test("a missing tab or header is reported in plain words, and the rest is still stored", () => {
  const db = testDb();
  const broken = snapshot({ "Follow-ups": [["date", "phone"]] });
  delete (broken.tabs as Record<string, unknown>)["Settings"];
  const outcome = storeSheet(db, broken, new Date());
  assert.equal(outcome.ok, false);
  assert.match(outcome.message, /"Settings" tab was not found/);
  assert.match(outcome.message, /"Follow-ups" tab has no header row/);
  assert.equal(db.select().from(s.leads).all().length, 2);
});
