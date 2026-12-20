/**
 * Turns the raw rows of each sheet tab into tidy records.
 *
 * Columns are found by their header TEXT, never by position, because columns
 * in the sheet move and get added. The header row is found by looking for it,
 * because some tabs have notes above it.
 */
import { cellToDate } from "./dates";

export type Cell = string | number | boolean | null | undefined;
export type Rows = Cell[][];

export class SheetFormatError extends Error {}

const norm = (value: Cell) => String(value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
const text = (value: Cell) => {
  const s = String(value ?? "").trim();
  return s === "" ? null : s;
};
const whole = (value: Cell) => {
  const n = typeof value === "number" ? value : Number(String(value ?? "").replace(/,/g, "").trim());
  return value === "" || value == null || !Number.isFinite(n) ? null : Math.round(n);
};
const decimal = (value: Cell) => {
  const n = typeof value === "number" ? value : Number(String(value ?? "").replace(/[₹,\s]/g, ""));
  return value === "" || value == null || !Number.isFinite(n) ? null : n;
};

type Table = {
  /** Header text as written in the sheet, by column. */
  headers: string[];
  /** 1-based sheet row number of each data row, with its cells. */
  rows: { sheetRow: number; cells: Cell[] }[];
  /** Column position for a header, matched without regard to case. */
  col: (name: string) => number;
};

/** Finds the header row (within the first rows) and the data below it. */
export function readTable(tab: string, rows: Rows, mustHave: string[]): Table {
  const wanted = mustHave.map((h) => h.toLowerCase());
  const headerIndex = rows.slice(0, 15).findIndex((row) => {
    const cells = (row ?? []).map(norm);
    return wanted.every((h) => cells.includes(h));
  });
  if (headerIndex === -1) {
    throw new SheetFormatError(
      `The "${tab}" tab has no header row with the column${mustHave.length > 1 ? "s" : ""} ${mustHave.join(", ")}.`,
    );
  }
  const headers = rows[headerIndex].map((h) => String(h ?? "").trim());
  const lookup = headers.map(norm);
  const data = rows
    .slice(headerIndex + 1)
    .map((cells, i) => ({ sheetRow: headerIndex + 2 + i, cells: cells ?? [] }))
    .filter((row) => row.cells.some((c) => text(c) !== null));
  return { headers, rows: data, col: (name) => lookup.indexOf(name.toLowerCase()) };
}

/** Reads the columns we know by name and collects the rest under their header text. */
function splitRow(table: Table, cells: Cell[], known: string[]) {
  const knownSet = new Set(known.map((k) => k.toLowerCase()));
  const get = (name: string): Cell => {
    const i = table.col(name);
    return i === -1 ? null : cells[i];
  };
  const rest: Record<string, string> = {};
  table.headers.forEach((header, i) => {
    if (!header || knownSet.has(norm(header))) return;
    const value = text(cells[i]);
    if (value !== null) rest[header] = value;
  });
  return { get, rest };
}

// ---------------------------------------------------------------- Leads

const LEAD_COLUMNS = [
  "lead_id", "name", "phone", "webinar_minutes", "consent", "status", "attempts", "next_call_time",
  "lead_status", "last_call", "conversation_id", "summary", "link_sent", "payment_status", "callback_time", "email",
];

export function parseLeads(rows: Rows, timeZone: string) {
  const table = readTable("Leads", rows, ["lead_id", "phone"]);
  const seen = new Set<string>();
  const leads = [];
  let duplicates = 0;
  let withoutId = 0;
  for (const { sheetRow, cells } of table.rows) {
    const { get, rest } = splitRow(table, cells, LEAD_COLUMNS);
    const leadId = text(get("lead_id"));
    if (!leadId) {
      withoutId++;
      continue;
    }
    if (seen.has(leadId)) {
      duplicates++;
      continue;
    }
    seen.add(leadId);
    leads.push({
      leadId,
      name: text(get("name")),
      phone: text(get("phone")),
      email: text(get("email")),
      webinarMinutes: whole(get("webinar_minutes")),
      consent: text(get("consent")),
      status: text(get("status"))?.toUpperCase() ?? null,
      attempts: whole(get("attempts")) ?? 0,
      nextCallTime: cellToDate(get("next_call_time"), timeZone),
      leadStatus: text(get("lead_status"))?.toUpperCase() ?? null,
      lastCall: cellToDate(get("last_call"), timeZone),
      conversationId: text(get("conversation_id")),
      summary: text(get("summary")),
      linkSent: text(get("link_sent")),
      paymentStatus: text(get("payment_status")),
      callbackTime: cellToDate(get("callback_time"), timeZone),
      callbackText: typeof get("callback_time") === "number" ? null : text(get("callback_time")),
      sheetRow,
      extra: rest,
    });
  }
  return { leads, duplicates, withoutId };
}

// ---------------------------------------------------------------- Call Answers

const ANSWER_COLUMNS = ["s.no", "date", "name", "email", "phone", "status", "call back / note", "recording"];

export function parseCallAnswers(rows: Rows, timeZone: string) {
  const table = readTable("Call Answers", rows, ["date", "phone", "status"]);
  const known = new Set(ANSWER_COLUMNS);
  // Every other column with a header is a question, shown with the sheet's own wording.
  const questionColumns = table.headers
    .map((header, i) => ({ header, i }))
    .filter(({ header }) => header && !known.has(norm(header)));
  return table.rows.map(({ cells }) => {
    const { get } = splitRow(table, cells, ANSWER_COLUMNS);
    return {
      serial: whole(get("s.no")),
      date: cellToDate(get("date"), timeZone),
      name: text(get("name")),
      email: text(get("email")),
      phone: text(get("phone")),
      status: text(get("status")),
      answers: questionColumns.map(({ header, i }) => ({ question: header, answer: text(cells[i]) ?? "" })),
      note: text(get("call back / note")),
      recordingLink: text(get("recording")),
    };
  });
}

// ---------------------------------------------------------------- Follow-ups

const FOLLOW_UP_COLUMNS = ["date", "lead_id", "name", "email", "phone", "question", "type", "status", "answered_by", "answer"];

export function parseFollowUps(rows: Rows, timeZone: string) {
  const table = readTable("Follow-ups", rows, ["question", "status"]);
  return table.rows.map(({ cells }) => {
    const { get } = splitRow(table, cells, FOLLOW_UP_COLUMNS);
    return {
      date: cellToDate(get("date"), timeZone),
      leadId: text(get("lead_id")),
      name: text(get("name")),
      email: text(get("email")),
      phone: text(get("phone")),
      question: text(get("question")),
      type: text(get("type")),
      status: text(get("status")),
      answeredBy: text(get("answered_by")),
      answer: text(get("answer")),
    };
  });
}

// ---------------------------------------------------------------- Settings

/** Key in column A, value in column B, optional explanation in column C. */
export function parseSettings(rows: Rows) {
  const settings = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const key = text(row?.[0]);
    if (!key || seen.has(key)) continue;
    // Skip the title row ("setting | value | what it is").
    if (norm(key) === "setting" && norm(row[1]) === "value") continue;
    seen.add(key);
    settings.push({ key, value: text(row[1]) ?? "", description: text(row[2]) });
  }
  return settings;
}

// ---------------------------------------------------------------- Calls tab

const SHEET_CALL_COLUMNS = [
  "date_time", "lead_id", "phone", "duration_sec", "result", "lead_status", "callback_time",
  "do_not_call", "summary", "conversation_id", "link_sent", "payment_status",
];

export function parseSheetCalls(rows: Rows, timeZone: string) {
  const table = readTable("Calls", rows, ["date_time", "result"]);
  const byKey = new Map<string, ReturnType<typeof build>>();
  function build(sheetRow: number, cells: Cell[]) {
    const { get, rest } = splitRow(table, cells, SHEET_CALL_COLUMNS);
    const conversationId = text(get("conversation_id"));
    const phone = text(get("phone"));
    return {
      rowKey: conversationId ?? `${get("date_time") ?? ""}|${phone ?? ""}|${sheetRow}`,
      dateTime: cellToDate(get("date_time"), timeZone),
      leadId: text(get("lead_id")),
      phone,
      durationSec: whole(get("duration_sec")),
      result: text(get("result"))?.toLowerCase() ?? null,
      leadStatus: text(get("lead_status"))?.toUpperCase() ?? null,
      callbackText: text(get("callback_time")),
      doNotCall: text(get("do_not_call")),
      summary: text(get("summary")),
      conversationId,
      linkSent: text(get("link_sent")),
      paymentStatus: text(get("payment_status")),
      fields: rest,
      sheetRow,
    };
  }
  // If a conversation appears twice, the later row wins.
  for (const { sheetRow, cells } of table.rows) {
    const row = build(sheetRow, cells);
    byKey.set(row.rowKey, row);
  }
  return [...byKey.values()];
}

// ---------------------------------------------------------------- Payments

const PAYMENT_COLUMNS = ["created", "link_id", "phone", "amount_rs", "status", "paid_at", "gateway"];

export function parsePayments(rows: Rows, timeZone: string) {
  const table = readTable("Payments", rows, ["link_id", "status"]);
  const byKey = new Map<string, ReturnType<typeof build>>();
  function build(sheetRow: number, cells: Cell[]) {
    const { get, rest } = splitRow(table, cells, PAYMENT_COLUMNS);
    const linkId = text(get("link_id"));
    const phone = text(get("phone"));
    return {
      rowKey: linkId ?? `${get("created") ?? ""}|${phone ?? ""}|${sheetRow}`,
      created: cellToDate(get("created"), timeZone),
      linkId,
      phone,
      amountRs: decimal(get("amount_rs")),
      status: text(get("status")),
      paidAt: cellToDate(get("paid_at"), timeZone),
      gateway: text(get("gateway")),
      extra: rest,
      sheetRow,
    };
  }
  for (const { sheetRow, cells } of table.rows) {
    const row = build(sheetRow, cells);
    byKey.set(row.rowKey, row);
  }
  return [...byKey.values()];
}
