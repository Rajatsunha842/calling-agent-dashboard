/**
 * Lead upload: reading a CSV, matching its columns, cleaning phone numbers
 * and deciding which rows are new, duplicate or invalid. This file only
 * works things out. It never writes anywhere.
 */
import type { Cell, Rows } from "@/sync/sheet/parse";
import type { CellValue } from "@/sync/sheet/write";
import { phoneKey } from "./people";

export const MAX_CSV_BYTES = 5 * 1024 * 1024;
export const MAX_CSV_ROWS = 20000;

/** Reads CSV text into rows. Handles quotes, commas inside quotes, and ; or tab separators. */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, "");
  const firstLine = text.slice(0, text.search(/\r?\n|$/));
  const count = (ch: string) => firstLine.split(ch).length - 1;
  const separator = count("\t") > count(",") && count("\t") >= count(";") ? "\t" : count(";") > count(",") ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === separator) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

/** The Leads columns a CSV column can be matched to. Phone is the only one required. */
export const TARGETS = [
  { key: "phone", label: "Phone", required: true, hints: ["phone", "mobile", "contact", "whatsapp", "number", "cell"] },
  { key: "name", label: "Name", required: false, hints: ["name", "full name", "lead name", "customer"] },
  { key: "lead_id", label: "Lead ID", required: false, hints: ["lead_id", "lead id", "leadid", "id", "crm id"] },
  { key: "email", label: "Email", required: false, hints: ["email", "e-mail", "mail"] },
  { key: "webinar_minutes", label: "Webinar minutes", required: false, hints: ["webinar_minutes", "webinar minutes", "minutes", "watch time", "duration"] },
  { key: "consent", label: "Consent", required: false, hints: ["consent", "opt in", "optin", "permission"] },
] as const;
export type TargetKey = (typeof TARGETS)[number]["key"];
/** For each Leads column, the position of the CSV column feeding it (or -1 for none). */
export type Mapping = Record<TargetKey, number>;

/** A first guess at which CSV column is which, from the header text. */
export function guessMapping(headers: string[]): Mapping {
  const clean = headers.map((h) => h.trim().toLowerCase().replace(/[_\-.]+/g, " ").replace(/\s+/g, " "));
  const taken = new Set<number>();
  const mapping = {} as Mapping;
  for (const target of TARGETS) {
    const hints = target.hints.map((h) => h.replace(/[_\-.]+/g, " "));
    let found = clean.findIndex((h, i) => !taken.has(i) && hints.includes(h));
    if (found === -1) found = clean.findIndex((h, i) => !taken.has(i) && hints.some((hint) => hint.length > 2 && h.includes(hint)));
    mapping[target.key] = found;
    if (found !== -1) taken.add(found);
  }
  return mapping;
}

/**
 * Cleans a phone number to the Indian format: 91 followed by 10 digits.
 * Indian mobile numbers start with 6, 7, 8 or 9.
 */
export function cleanPhone(raw: string): { phone: string } | { problem: string } {
  let digits = String(raw ?? "").replace(/\D/g, "");
  if (digits === "") return { problem: "No phone number" };
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  if (digits.length === 13 && digits.startsWith("910")) digits = digits.slice(3);
  if (digits.length !== 10) return { problem: `Not 10 digits (${String(raw).trim()})` };
  if (!/^[6-9]/.test(digits)) return { problem: `Not an Indian mobile number (${String(raw).trim()})` };
  return { phone: `91${digits}` };
}

export type PlannedRow = {
  /** Row number in the CSV file, counting the header as row 1. */
  csvRow: number;
  result: "new" | "duplicate" | "invalid";
  reason?: string;
  leadId: string;
  name: string;
  phone: string;
  email: string;
  webinarMinutes: string;
  consent: string;
};

/** `idPrefix` and `idWidth` describe how the highest ID is written, e.g. "L0320" is prefix "L", width 4. */
export type Existing = { phones: Set<string>; ids: Set<string>; highestId: number; idPrefix?: string; idWidth?: number };

const ID_SHAPE = /^(\D*)(\d+)$/;

/** What the sheet already holds, read from the live Leads tab rows. */
export function readExisting(header: string[], dataRows: Cell[][]): Existing {
  const lookup = header.map((h) => h.trim().toLowerCase());
  const idCol = lookup.indexOf("lead_id");
  const phoneCol = lookup.indexOf("phone");
  const existing: Existing = { phones: new Set(), ids: new Set(), highestId: 0 };
  for (const row of dataRows) {
    const key = phoneKey(String(row[phoneCol] ?? ""));
    if (key) existing.phones.add(key);
    const id = String(row[idCol] ?? "").trim();
    if (id) existing.ids.add(id);
    const shape = ID_SHAPE.exec(id);
    if (shape && Number(shape[2]) > existing.highestId) {
      existing.highestId = Number(shape[2]);
      existing.idPrefix = shape[1];
      existing.idWidth = shape[2].startsWith("0") ? shape[2].length : 0;
    }
  }
  return existing;
}

/** Sorts every CSV row into new, duplicate or invalid. Leads with no ID get the next free numbers. */
export function planImport(rows: string[][], mapping: Mapping, existing: Existing): PlannedRow[] {
  const cell = (row: string[], key: TargetKey) => (mapping[key] >= 0 ? (row[mapping[key]] ?? "").trim() : "");
  const seenPhones = new Set<string>();
  const seenIds = new Set<string>();
  let nextId = existing.highestId;
  const prefix = existing.idPrefix ?? "";
  const written = (n: number) => prefix + String(n).padStart(existing.idWidth ?? 0, "0");
  const numberOf = (id: string) => {
    const shape = ID_SHAPE.exec(id);
    return shape && shape[1] === prefix ? Number(shape[2]) : null;
  };
  const planned = rows.slice(1).map((row, i): PlannedRow => {
    const base = { csvRow: i + 2, leadId: cell(row, "lead_id"), name: cell(row, "name"), phone: cell(row, "phone"), email: cell(row, "email"), webinarMinutes: cell(row, "webinar_minutes"), consent: cell(row, "consent") };
    const cleaned = cleanPhone(base.phone);
    if ("problem" in cleaned) return { ...base, result: "invalid", reason: cleaned.problem };
    const key = cleaned.phone.slice(-10);
    const row2 = { ...base, phone: cleaned.phone };
    if (existing.phones.has(key)) return { ...row2, result: "duplicate", reason: "This phone number is already in the Leads tab" };
    if (seenPhones.has(key)) return { ...row2, result: "duplicate", reason: "This phone number appears earlier in the file" };
    if (base.leadId && existing.ids.has(base.leadId)) return { ...row2, result: "invalid", reason: `Lead ID ${base.leadId} is already used by another lead in the sheet` };
    if (base.leadId && seenIds.has(base.leadId)) return { ...row2, result: "invalid", reason: `Lead ID ${base.leadId} appears earlier in the file` };
    if (base.webinarMinutes && !/^\d+(\.\d+)?$/.test(base.webinarMinutes)) return { ...row2, result: "invalid", reason: `Webinar minutes is not a number (${base.webinarMinutes})` };
    seenPhones.add(key);
    if (base.leadId) {
      seenIds.add(base.leadId);
      nextId = Math.max(nextId, numberOf(base.leadId) ?? 0);
    }
    return { ...row2, result: "new" };
  });
  // Number the leads that came without an ID, after every ID already taken.
  for (const row of planned) {
    if (row.result !== "new" || row.leadId) continue;
    do nextId++;
    while (existing.ids.has(written(nextId)) || seenIds.has(written(nextId)));
    row.leadId = written(nextId);
  }
  return planned;
}

export const summarise = (planned: PlannedRow[]) => ({
  total: planned.length,
  new: planned.filter((r) => r.result === "new").length,
  duplicate: planned.filter((r) => r.result === "duplicate").length,
  invalid: planned.filter((r) => r.result === "invalid").length,
});

export const NEW_LEAD_STATUS = "HOLD";

/**
 * Lays the new leads out in the order of the sheet's own header row.
 * Columns the upload does not fill are left empty. Numbers are written
 * the way the sheet already holds them (as numbers or as text).
 */
export function buildSheetRows(planned: PlannedRow[], header: string[], sample: Cell[][]): CellValue[][] {
  const lookup = header.map((h) => h.trim().toLowerCase());
  const numeric = (name: string) => {
    const col = lookup.indexOf(name);
    const filled = sample.map((r) => r[col]).filter((v) => v != null && v !== "");
    return filled.length > 0 && filled.filter((v) => typeof v === "number").length >= filled.length / 2;
  };
  const asHeld = (name: string, value: string): CellValue => (value !== "" && numeric(name) && /^\d+(\.\d+)?$/.test(value) ? Number(value) : value);
  return planned
    .filter((r) => r.result === "new")
    .map((r) => {
      const values: Record<string, CellValue> = {
        lead_id: asHeld("lead_id", r.leadId), name: r.name, phone: asHeld("phone", r.phone), email: r.email,
        webinar_minutes: asHeld("webinar_minutes", r.webinarMinutes), consent: r.consent, status: NEW_LEAD_STATUS,
      };
      return lookup.map((name) => values[name] ?? "");
    });
}

export type { Rows };
