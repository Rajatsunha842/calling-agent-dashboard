/**
 * Tests for call settings and lead upload. All names, numbers and IDs are
 * INVENTED. Phone numbers use made-up digits.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { applyCallSettings, cellValueFor, CALL_SETTING_BY_KEY, locateSetting, startsOrAddsCalls } from "../src/lib/call-settings";
import { buildSheetRows, cleanPhone, guessMapping, parseCsv, planImport, readExisting, summarise } from "../src/lib/lead-import";
import type { Rows } from "../src/sync/sheet/parse";
import type { CellValue } from "../src/sync/sheet/write";

const settingsTab = (): Rows => [
  ["setting", "value", "what it is"],
  ["fee_rs", 100, "not editable here"],
  ["calling_enabled", "no", ""],
  ["call_start_hour", 9, ""],
  ["call_end_hour", 21, ""],
  ["calls_per_run", 8, ""],
  ["max_attempts", "6", ""],
];
const recorder = () => {
  const writes: [string, CellValue][] = [];
  return { writes, write: async (cell: string, value: CellValue) => void writes.push([cell, value]) };
};

test("a setting is found by its name, wherever its row is", () => {
  assert.deepEqual(locateSetting(settingsTab(), "calls_per_run"), { cell: "B6", current: 8 });
  assert.equal(locateSetting(settingsTab(), "missing"), null);
  assert.equal(locateSetting([...settingsTab(), ["calls_per_run", 3]], "calls_per_run"), null, "a name that appears twice is not safe to change");
});

test("only the changed settings are written, each to its own cell, in the sheet's own style", async () => {
  const r = recorder();
  const result = await applyCallSettings(settingsTab(), [
    { key: "calling_enabled", expected: "no", value: "yes" },
    { key: "calls_per_run", expected: "8", value: "8" },
    { key: "max_attempts", expected: "6", value: "4" },
  ], r.write);
  assert.deepEqual(result, { status: "saved", saved: ["calling_enabled", "max_attempts"] });
  assert.deepEqual(r.writes, [["B3", "yes"], ["B7", "4"]]);
});

test("nothing is written when the sheet no longer shows what the person saw", async () => {
  const r = recorder();
  const result = await applyCallSettings(settingsTab(), [
    { key: "calls_per_run", expected: "5", value: "10" },
    { key: "max_attempts", expected: "6", value: "4" },
  ], r.write);
  assert.deepEqual(result, { status: "changed_in_sheet", keys: ["calls_per_run"] });
  assert.equal(r.writes.length, 0);
});

test("bad values and other settings are refused", async () => {
  const r = recorder();
  for (const change of [
    { key: "fee_rs", expected: "100", value: "1" },
    { key: "calls_per_run", expected: "8", value: "0" },
    { key: "calls_per_run", expected: "8", value: "2.5" },
    { key: "call_end_hour", expected: "21", value: "8" },
  ]) {
    assert.equal((await applyCallSettings(settingsTab(), [change], r.write)).status, "problem", JSON.stringify(change));
  }
  assert.equal(r.writes.length, 0);
});

test("turning calling on or raising calls at a time is flagged, other changes are not", () => {
  const s = (key: string) => CALL_SETTING_BY_KEY.get(key)!;
  assert.equal(startsOrAddsCalls(s("calling_enabled"), "no", "yes"), true);
  assert.equal(startsOrAddsCalls(s("calling_enabled"), "yes", "no"), false);
  assert.equal(startsOrAddsCalls(s("calls_per_run"), 8, "9"), true);
  assert.equal(startsOrAddsCalls(s("calls_per_run"), 8, "4"), false);
  assert.equal(startsOrAddsCalls(s("max_attempts"), 6, "9"), false);
});

test("yes and no keep the sheet's own way of writing them", () => {
  const s = CALL_SETTING_BY_KEY.get("calling_enabled")!;
  assert.equal(cellValueFor(s, "no", "yes"), "yes");
  assert.equal(cellValueFor(s, "NO", "yes"), "YES");
  assert.equal(cellValueFor(s, "False", "yes"), "True");
  assert.equal(cellValueFor(s, false, "yes"), true);
});

test("phone numbers are cleaned to 91 plus ten digits", () => {
  assert.deepEqual(cleanPhone("98765 00001"), { phone: "919876500001" });
  assert.deepEqual(cleanPhone("+91-98765-00001"), { phone: "919876500001" });
  assert.deepEqual(cleanPhone("098765 00001"), { phone: "919876500001" });
  assert.deepEqual(cleanPhone("0091 9876500001"), { phone: "919876500001" });
  assert.ok("problem" in cleanPhone("12345"));
  assert.ok("problem" in cleanPhone("5876500001"), "Indian mobiles start with 6 to 9");
  assert.ok("problem" in cleanPhone(""));
});

test("CSV text is read with quotes, commas in quotes and other separators", () => {
  assert.deepEqual(parseCsv('\uFEFFName,Phone\r\n"Shah, Anil",9876500001\r\n\r\n"Says ""hi""",9876500002\n'), [["Name", "Phone"], ["Shah, Anil", "9876500001"], ['Says "hi"', "9876500002"]]);
  assert.deepEqual(parseCsv("Name;Phone\nA;1"), [["Name", "Phone"], ["A", "1"]]);
});

const leadsHeader = ["lead_id", "name", "phone", "webinar_minutes", "consent", "status", "attempts", "next_call_time", "lead_status", "email"];
const leadsData: Rows = [
  [2001, "Existing One", 919876500010, 30, "", "DONE", 2, "", "COLD", ""],
  [2002, "Existing Two", 919876500011, 12, "", "NEW", 0, "", "", ""],
];

test("columns are guessed from the header text", () => {
  assert.deepEqual(guessMapping(["Full Name", "Mobile No", "E-mail", "Lead ID", "City"]), { phone: 1, name: 0, lead_id: 3, email: 2, webinar_minutes: -1, consent: -1 });
});

test("rows are sorted into new, duplicate and invalid, and new leads continue the numbering", () => {
  const csv = parseCsv(["Name,Mobile", "New A,98765 00020", "Dup In Sheet,+91 98765 00010", "New B,9876500021", "Dup In File,09876500020", "Bad,12345"].join("\n"));
  const planned = planImport(csv, guessMapping(csv[0]), readExisting(leadsHeader, leadsData));
  assert.deepEqual(planned.map((r) => r.result), ["new", "duplicate", "new", "duplicate", "invalid"]);
  assert.deepEqual(summarise(planned), { total: 5, new: 2, duplicate: 2, invalid: 1 });
  assert.deepEqual(planned.filter((r) => r.result === "new").map((r) => r.leadId), ["2003", "2004"]);
});

test("IDs from the file are kept, and an ID already in the sheet is refused", () => {
  const csv = parseCsv(["lead_id,Name,Phone", "2002,Clash,9876500030", "3000,Fine,9876500031", ",No Id,9876500032"].join("\n"));
  const planned = planImport(csv, guessMapping(csv[0]), readExisting(leadsHeader, leadsData));
  assert.deepEqual(planned.map((r) => [r.result, r.leadId]), [["invalid", "2002"], ["new", "3000"], ["new", "3001"]]);
});

test("new rows follow the sheet's column order, start on HOLD and leave the rest empty", () => {
  const csv = parseCsv("Name,Phone,Email\nNew A,9876500020,a@example.com");
  const planned = planImport(csv, guessMapping(csv[0]), readExisting(leadsHeader, leadsData));
  assert.deepEqual(buildSheetRows(planned, leadsHeader, leadsData), [[2003, "New A", 919876500020, "", "", "HOLD", "", "", "", "a@example.com"]]);
  // A sheet that holds phones as text gets text.
  const asText: Rows = leadsData.map((r) => r.map((c, i) => (i === 0 || i === 2 ? String(c) : c)));
  assert.deepEqual(buildSheetRows(planned, leadsHeader, asText)[0].slice(0, 3), ["2003", "New A", "919876500020"]);
});

test("numbering continues in the sheet's own style when IDs have a letter prefix", () => {
  const existing = readExisting(["lead_id", "name", "phone"], [["L0007", "A", "915555500001"], ["L0320", "B", "915555500002"]]);
  const rows = [["phone"], ["9876500101"], ["9876500102"]];
  const planned = planImport(rows, { ...guessMapping(rows[0]) }, existing);
  assert.deepEqual(planned.map((r) => r.leadId), ["L0321", "L0322"]);
});
