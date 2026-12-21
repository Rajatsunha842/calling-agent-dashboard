/** Tests for the call sheet's shared helpers. All values are invented. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { formatShortTime, fromFieldTime, stateQuery, toFieldTime, type SheetState } from "../src/lib/call-sheet-shared";

test("a call-again time typed in the sheet is read as India time and shown back the same", () => {
  const ms = fromFieldTime("2026-12-22T17:30");
  assert.equal(ms, Date.UTC(2026, 11, 22, 12, 0));
  assert.equal(toFieldTime(ms!), "2026-12-22T17:30");
  assert.match(formatShortTime(ms!), /22 Dec, 5:30\s?pm/i);
});

test("an empty call-again time clears it and nonsense is refused", () => {
  assert.equal(fromFieldTime("  "), null);
  assert.equal(fromFieldTime("tomorrow"), undefined);
  assert.equal(toFieldTime(null), "");
});

test("the page address carries the view, and the export carries only the filters", () => {
  const state: SheetState = { tab: "hot", q: "asha", status: "", leadStatus: "HOT", payment: "", followups: true, removed: false, sort: "name", dir: "desc" };
  assert.deepEqual(stateQuery(state), { q: "asha", lead_status: "HOT", followups: "open", tab: "hot", sort: "name", dir: "desc" });
  assert.deepEqual(stateQuery(state, false), { q: "asha", lead_status: "HOT", followups: "open" });
});
