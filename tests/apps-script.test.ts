/**
 * Tests for the Apps Script sheet connection. The real script code runs
 * against an invented sheet (tests/helpers/fake-apps-script.ts).
 */
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { fetchSheetViaScript, fetchTabAsShownViaScript, scriptAppendLeads, scriptSetSetting, scriptStatus } from "../src/sync/sheet/apps-script";
import { locateSetting } from "../src/lib/call-settings";
import { parseLeads, parseSettings } from "../src/sync/sheet/parse";
import { fakeBook, startFakeAppsScript, type FakeBook } from "./helpers/fake-apps-script";

const SECRET = "test-secret-0123456789-abcdefghijklmnop";
let book: FakeBook;
let fake: Awaited<ReturnType<typeof startFakeAppsScript>>;

before(async () => {
  book = fakeBook(5);
  fake = await startFakeAppsScript(book, { SHEET_ID: "fake-sheet-id", DASHBOARD_SECRET: SECRET });
  process.env.APPS_SCRIPT_URL = fake.url;
  process.env.APPS_SCRIPT_TIMEOUT_MS = "400";
});
after(() => fake.close());
beforeEach(() => {
  process.env.APPS_SCRIPT_SECRET = SECRET;
  fake.seen.length = 0;
  Object.assign(fake.mode, { htmlInstead: false, delayMs: 0, failNext: 0 });
  delete fake.properties.ALLOW_SETTINGS_WRITE;
  delete fake.properties.ALLOW_LEAD_WRITE;
});

const problem = async (run: () => Promise<unknown>) => {
  try {
    await run();
  } catch (error) {
    return (error as Error).message;
  }
  return "no problem was reported";
};
const everythingSent = () => [...fake.replies.values()].join("\n");

test("reads the sheet through the redirect, with the secret in the body and never in the address", async () => {
  const sheet = await fetchSheetViaScript(["Leads", "Call Answers", "Follow-ups", "Settings", "Calls", "Payments"]);
  assert.equal(sheet.title, "Fake calling sheet");
  assert.deepEqual(Object.keys(sheet.tabs).sort(), ["Call Answers", "Follow-ups", "Leads", "Settings"]);
  assert.ok(fake.seen.some((r) => r.method === "GET" && r.url.includes("/macros/echo")), "the redirect was followed");
  assert.ok(fake.seen.every((r) => !r.url.includes(SECRET)), "the secret is never part of an address");
  const { leads } = parseLeads(sheet.tabs.Leads, sheet.timeZone);
  assert.equal(leads.length, 5);
  assert.equal(leads[0].leadId, "1001");
  assert.equal(leads[0].phone, "915555500001");
  // A date cell survives the trip as the same moment, whatever the sheet's time zone.
  assert.equal(leads[0].lastCall?.toISOString(), "2026-12-18T10:30:00.000Z");
});

test("from the Settings tab only the six call settings are sent, never keys, tokens or IDs", async () => {
  const sheet = await fetchSheetViaScript(["Settings"]);
  const settings = parseSettings(sheet.tabs.Settings);
  assert.deepEqual(settings.map((s) => s.key).sort(), ["call_end_hour", "call_start_hour", "calling_enabled", "calls_per_run", "max_attempts", "retry_after_minutes"]);
  const sent = everythingSent();
  for (const secretThing of ["sk_fake_never_send_this", "token_fake_never_send_this", "agent_fake_do_not_send", "elevenlabs_api_key", "whatsapp_token"]) assert.ok(!sent.includes(secretThing), `${secretThing} must not leave the sheet`);
  // Each setting keeps its real row number, so a later save goes to the right cell.
  assert.deepEqual(locateSetting(sheet.tabs.Settings, "calls_per_run"), { cell: "B10", current: 8 });
});

test("thousands of rows are read in pages", async () => {
  const big = fakeBook(4500);
  const other = await startFakeAppsScript(big, { SHEET_ID: "fake-sheet-id", DASHBOARD_SECRET: SECRET });
  const keep = process.env.APPS_SCRIPT_URL;
  process.env.APPS_SCRIPT_URL = other.url;
  try {
    const sheet = await fetchSheetViaScript(["Leads"]);
    assert.equal(parseLeads(sheet.tabs.Leads, sheet.timeZone).leads.length, 4500);
    const reads = other.seen.filter((r) => r.action === "read");
    assert.deepEqual(reads.map((r) => r.body?.start), [1, 2001, 4001]);
  } finally {
    process.env.APPS_SCRIPT_URL = keep;
    await other.close();
  }
});

test("a backup reads the Leads tab as people see it", async () => {
  const rows = await fetchTabAsShownViaScript("Leads");
  assert.equal(rows.length, 8);
  assert.equal(rows[3][1], "Test Person 1");
});

test("clear messages: wrong secret, blocked link, missing tab, slow reply", async () => {
  process.env.APPS_SCRIPT_SECRET = "this-is-the-wrong-secret-0123456789-abcdef";
  assert.match(await problem(scriptStatus), /secret does not match/);
  assert.equal(fake.seen.filter((r) => r.method === "POST").length, 1, "a wrong secret is not tried again");
  process.env.APPS_SCRIPT_SECRET = SECRET;

  fake.mode.htmlInstead = true;
  assert.match(await problem(scriptStatus), /sign-in or error page.*Anyone/);
  fake.mode.htmlInstead = false;

  assert.match(await problem(() => fetchTabAsShownViaScript("Payments")), /no tab named "Payments"/);

  fake.mode.delayMs = 700;
  fake.seen.length = 0;
  assert.match(await problem(scriptStatus), /took too long/);
  assert.equal(fake.seen.filter((r) => r.method === "POST").length, 3, "a slow read is tried three times");
});

test("a read is retried after a temporary failure, a write never is", async () => {
  fake.mode.failNext = 2;
  assert.equal((await scriptStatus()).title, "Fake calling sheet");
  fake.properties.ALLOW_SETTINGS_WRITE = "yes";
  fake.seen.length = 0;
  fake.mode.failNext = 1;
  assert.match(await problem(() => scriptSetSetting({ key: "max_attempts", row: 7, expected: 6, value: 5 })), /does not repeat a change by itself/);
  assert.equal(fake.seen.filter((r) => r.method === "POST").length, 1);
  assert.equal(book.tabs.Settings[6][1], 6, "nothing was written");
});

test("read-only by default: neither kind of write is possible until it is switched on in the script", async () => {
  const before = JSON.stringify(book.tabs);
  assert.deepEqual((await scriptStatus()).writes, { settings: false, leads: false });
  assert.match(await problem(() => scriptSetSetting({ key: "calling_enabled", row: 2, expected: "no", value: "yes" })), /read-only/);
  assert.match(await problem(() => scriptAppendLeads(book.tabs.Leads[2] as string[], [[2001, "New Person", 919876500001]])), /read-only/);
  assert.equal(JSON.stringify(book.tabs), before);
});

test("call settings: only the six, only the right row, only if the value is still what the person saw", async () => {
  fake.properties.ALLOW_SETTINGS_WRITE = "yes";
  assert.equal(await scriptSetSetting({ key: "calls_per_run", row: 10, expected: 8, value: 6 }), "saved");
  assert.equal(book.tabs.Settings[9][1], 6);
  assert.equal(await scriptSetSetting({ key: "calls_per_run", row: 10, expected: 8, value: 4 }), "changed");
  assert.equal(book.tabs.Settings[9][1], 6);
  assert.match(await problem(() => scriptSetSetting({ key: "max_attempts", row: 10, expected: 6, value: 3 })), /rearranged/);
  assert.match(await problem(() => scriptSetSetting({ key: "elevenlabs_api_key", row: 3, expected: "x", value: "y" })), /could not do this/);
  assert.equal(book.tabs.Settings[2][1], "sk_fake_never_send_this_0000000000");
  // Adding leads is still off.
  assert.match(await problem(() => scriptAppendLeads(book.tabs.Leads[2] as string[], [[2001, "New Person", 919876500001]])), /read-only/);
});

test("new leads go at the end with status HOLD, and existing rows are never touched", async () => {
  fake.properties.ALLOW_LEAD_WRITE = "yes";
  const header = book.tabs.Leads[2] as string[];
  const before = JSON.stringify(book.tabs.Leads);
  const row = (id: number, name: string, phone: number, status: string) => { const r: (string | number)[] = header.map(() => ""); r[0] = id; r[1] = name; r[2] = phone; r[5] = status; r[8] = "HOT"; r[15] = `p${id}@example.com`; return r; };
  assert.equal(await scriptAppendLeads(header, [row(2001, "New Person", 919876500001, "NEW"), row(2002, "=IMPORTRANGE(1)", 919876500002, "CALLING")]), 2);
  const now = book.tabs.Leads;
  assert.equal(JSON.stringify(now.slice(0, 8)), before, "the existing rows are exactly as they were");
  assert.equal(now.length, 10);
  assert.deepEqual([now[8][0], now[8][1], now[8][5], now[8][8], now[8][15]], [2001, "New Person", "HOLD", "", "p2001@example.com"]);
  assert.equal(now[9][5], "HOLD", "the status is HOLD whatever was sent");
  assert.equal(now[9][1], "'=IMPORTRANGE(1)", "text can never become a formula");
  // If the sheet's columns are not what the dashboard saw, nothing is added.
  assert.match(await problem(() => scriptAppendLeads(header.slice(0, 6), [[2003, "X", 919876500003]])), /columns of the Leads tab are different/);
  assert.equal(book.tabs.Leads.length, 10);
});
