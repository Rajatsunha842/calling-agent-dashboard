/**
 * The call settings the dashboard may change in the sheet's Settings tab.
 * Everything else in that tab is shown but never written.
 */
import type { Cell, Rows } from "@/sync/sheet/parse";
import type { CellValue } from "@/sync/sheet/write";

export type CallSetting = {
  key: string;
  label: string;
  help: string;
  kind: "yesno" | "number";
  min?: number;
  max?: number;
  unit?: string;
};

export const CALL_SETTINGS: CallSetting[] = [
  { key: "calling_enabled", label: "Calling", help: "On: the sheet starts phone calls by itself. Off: it only collects results.", kind: "yesno" },
  { key: "calls_per_run", label: "Calls at a time", help: "How many calls may be running at the same moment.", kind: "number", min: 1, max: 100 },
  { key: "max_attempts", label: "Maximum attempts", help: "How many times to try a person who does not pick up.", kind: "number", min: 1, max: 50 },
  { key: "retry_after_minutes", label: "Retry gap", help: "How long to wait before trying the same person again.", kind: "number", min: 1, max: 100000, unit: "minutes" },
  { key: "call_start_hour", label: "Calling starts at", help: "Calls start from this hour (24-hour clock, India time).", kind: "number", min: 0, max: 23, unit: "o'clock" },
  { key: "call_end_hour", label: "Calling stops at", help: "No new calls from this hour (24-hour clock, India time).", kind: "number", min: 1, max: 24, unit: "o'clock" },
];
export const CALL_SETTING_BY_KEY = new Map(CALL_SETTINGS.map((s) => [s.key, s]));

const norm = (value: Cell) => String(value ?? "").trim().toLowerCase();
export const isYes = (value: Cell) => value === true || ["yes", "true", "on", "1", "y"].includes(norm(value));

/** How a value reads to a person: "On"/"Off" or the number. */
export function shownValue(setting: CallSetting, value: Cell) {
  if (setting.kind === "yesno") return isYes(value) ? "On" : "Off";
  return String(value ?? "").trim() === "" ? "(empty)" : `${String(value).trim()}${setting.unit ? ` ${setting.unit}` : ""}`;
}

/** The same value in the form used for comparing: "yes"/"no" or the number as text. */
export function canonical(setting: CallSetting, value: Cell) {
  if (setting.kind === "yesno") return isYes(value) ? "yes" : "no";
  const n = Number(String(value ?? "").trim());
  return String(value ?? "").trim() !== "" && Number.isFinite(n) ? String(n) : String(value ?? "").trim();
}

/** Checks what was typed. Returns the clean value ("yes"/"no" or a whole number as text) or a problem. */
export function checkInput(setting: CallSetting, typed: string): { value: string } | { problem: string } {
  if (setting.kind === "yesno") return { value: isYes(typed) ? "yes" : "no" };
  const n = Number(typed.trim());
  if (typed.trim() === "" || !Number.isInteger(n)) return { problem: `"${setting.label}" needs a whole number.` };
  if (setting.min != null && n < setting.min) return { problem: `"${setting.label}" cannot be below ${setting.min}.` };
  if (setting.max != null && n > setting.max) return { problem: `"${setting.label}" cannot be above ${setting.max}.` };
  return { value: String(n) };
}

/** Changes that start real phone calls or make more of them need the strong warning. */
export function startsOrAddsCalls(setting: CallSetting, before: Cell, after: string) {
  if (setting.key === "calling_enabled") return !isYes(before) && after === "yes";
  if (setting.key === "calls_per_run") return Number(after) > Number(canonical(setting, before));
  return false;
}

const columnLetter = (index: number) => {
  let letters = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
  return letters;
};

/** Finds where a setting's value sits in the Settings tab, by its name in the key column. */
export function locateSetting(rows: Rows, key: string): { cell: string; current: Cell } | null {
  // The tab has a title row "setting, value, ..." in the real sheet; without one, key is column A and value column B.
  const headerIndex = rows.slice(0, 10).findIndex((row) => (row ?? []).map(norm).includes("setting") && (row ?? []).map(norm).includes("value"));
  const header = headerIndex >= 0 ? rows[headerIndex].map(norm) : [];
  const keyCol = headerIndex >= 0 ? header.indexOf("setting") : 0;
  const valueCol = headerIndex >= 0 ? header.indexOf("value") : 1;
  const matches = rows.map((row, i) => ({ row, i })).filter(({ row, i }) => i !== headerIndex && norm(row?.[keyCol]) === key);
  // If the name appears twice, it is not safe to pick one.
  if (matches.length !== 1) return null;
  return { cell: `${columnLetter(valueCol)}${matches[0].i + 1}`, current: matches[0].row?.[valueCol] ?? "" };
}

/** Writes the new value the same way the sheet holds the old one (tick box, number or text). */
export function cellValueFor(setting: CallSetting, current: Cell, value: string): CellValue {
  if (setting.kind === "yesno") {
    if (typeof current === "boolean") return value === "yes";
    const old = String(current ?? "").trim();
    const pairs: [string, string][] = [["yes", "no"], ["true", "false"], ["on", "off"], ["y", "n"]];
    const pair = pairs.find((p) => p.includes(old.toLowerCase())) ?? pairs[0];
    const word = value === "yes" ? pair[0] : pair[1];
    if (old && old === old.toUpperCase()) return word.toUpperCase();
    if (old && old[0] === old[0].toUpperCase()) return word[0].toUpperCase() + word.slice(1);
    return word;
  }
  return typeof current === "string" && current.trim() !== "" ? value : Number(value);
}

export type SettingChange = { key: string; expected: string; value: string };
export type ApplyResult =
  | { status: "saved"; saved: string[] }
  | { status: "changed_in_sheet"; keys: string[] }
  | { status: "problem"; message: string; saved: string[] };

/**
 * Saves the changes to the sheet. `rows` is the Settings tab read a moment
 * ago. Nothing is written if any setting no longer holds the value the
 * person saw on screen.
 */
export async function applyCallSettings(rows: Rows, changes: SettingChange[], write: (cell: string, value: CellValue) => Promise<void>): Promise<ApplyResult> {
  const plan: { key: string; cell: string; value: CellValue }[] = [];
  const moved: string[] = [];
  for (const change of changes) {
    const setting = CALL_SETTING_BY_KEY.get(change.key);
    if (!setting) return { status: "problem", message: `"${change.key}" is not a setting the dashboard may change.`, saved: [] };
    const checked = checkInput(setting, change.value);
    if ("problem" in checked) return { status: "problem", message: checked.problem, saved: [] };
    const found = locateSetting(rows, change.key);
    if (!found) return { status: "problem", message: `The Settings tab has no single row named "${change.key}". Nothing was changed.`, saved: [] };
    if (canonical(setting, found.current) !== change.expected) moved.push(change.key);
    else if (canonical(setting, found.current) !== checked.value) plan.push({ key: change.key, cell: found.cell, value: cellValueFor(setting, found.current, checked.value) });
  }
  if (moved.length) return { status: "changed_in_sheet", keys: moved };
  const start = plan.find((p) => p.key === "call_start_hour")?.value ?? locateSetting(rows, "call_start_hour")?.current;
  const end = plan.find((p) => p.key === "call_end_hour")?.value ?? locateSetting(rows, "call_end_hour")?.current;
  if (start != null && end != null && String(start) !== "" && String(end) !== "" && Number(start) >= Number(end)) {
    return { status: "problem", message: "Calling must stop at a later hour than it starts.", saved: [] };
  }
  const saved: string[] = [];
  for (const step of plan) {
    try {
      await write(step.cell, step.value);
      saved.push(step.key);
    } catch (error) {
      return { status: "problem", message: error instanceof Error ? error.message : "The sheet could not be changed.", saved };
    }
  }
  return { status: "saved", saved };
}
