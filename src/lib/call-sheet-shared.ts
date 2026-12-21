/** Shared by the server and the browser: the call sheet's columns, lists and row shape. */

export const MY_CALL = ["Not called", "No answer", "Call back", "Talked", "Not interested"] as const;
export type MyCall = (typeof MY_CALL)[number];
export const RATINGS = ["HOT", "WARM", "COLD"] as const;

export const TABS = [
  { key: "to-call", label: "To call" },
  { key: "call-back", label: "Call back" },
  { key: "hot", label: "Hot leads" },
  { key: "done", label: "Done" },
  { key: "all", label: "All leads" },
] as const;
export type TabKey = (typeof TABS)[number]["key"];

export const COLUMNS = [
  { key: "name", label: "Name", width: 220, edit: null },
  { key: "phone", label: "Phone", width: 150, edit: null },
  { key: "myCall", label: "My call", width: 140, edit: "choice" },
  { key: "rating", label: "Lead", width: 110, edit: "choice" },
  { key: "summary", label: "AI agent noted", width: 320, edit: null },
  { key: "notes", label: "My notes", width: 240, edit: "text" },
  { key: "callAgain", label: "Call again", width: 190, edit: "time" },
  { key: "lastCall", label: "AI call", width: 190, edit: null },
] as const;
export type ColumnKey = (typeof COLUMNS)[number]["key"];
export type EditableField = "myCall" | "rating" | "notes" | "callAgain";

export type SheetRow = {
  leadId: string;
  name: string | null;
  phone: string | null;
  /** The AI's dialing state from the sheet, e.g. DNC. */
  queue: string | null;
  myCall: MyCall;
  /** What is shown: the team's rating when set, otherwise the AI agent's. */
  rating: string | null;
  aiRating: string | null;
  summary: string | null;
  notes: string;
  /** Milliseconds, or null. */
  callAgain: number | null;
  lastCall: number | null;
  removed: boolean;
};

/** `stillCallable`: people the team marked Not interested whom the sheet does not yet show as DNC. */
export type SheetPage = { rows: SheetRow[]; total: number; counts: Record<TabKey, number>; toCall: number; stillCallable: number };

/** "2026-12-21T17:30" in India time, for a date and time field. */
export function toFieldTime(ms: number | null) {
  if (ms == null) return "";
  return new Date(ms + 5.5 * 3600_000).toISOString().slice(0, 16);
}

/** Reads a date and time field as India time. Returns null when empty, undefined when not a date. */
export function fromFieldTime(text: string): number | null | undefined {
  const value = text.trim();
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(value);
  if (!match) return undefined;
  const [, y, mo, d, h, mi] = match.map(Number);
  const ms = Date.UTC(y, mo - 1, d, h, mi) - 5.5 * 3600_000;
  return Number.isNaN(ms) ? undefined : ms;
}

const shortTime = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true });
/** "21 Dec, 5:30 pm" in India time. */
export const formatShortTime = (ms: number | null) => (ms == null ? "" : shortTime.format(ms));

export type SheetState = {
  tab: TabKey;
  q: string;
  status: string;
  leadStatus: string;
  payment: string;
  followups: boolean;
  removed: boolean;
  sort: ColumnKey | null;
  dir: "asc" | "desc";
};

/** The sheet's view as address values. Used for the page address, the data request and the CSV export. */
export function stateQuery(s: SheetState, withView = true): Record<string, string> {
  const out: Record<string, string> = {};
  if (s.q) out.q = s.q;
  if (s.status) out.status = s.status;
  if (s.leadStatus) out.lead_status = s.leadStatus;
  if (s.payment) out.payment = s.payment;
  if (s.followups) out.followups = "open";
  if (s.removed) out.removed = "yes";
  if (withView) {
    out.tab = s.tab;
    if (s.sort) {
      out.sort = s.sort;
      out.dir = s.dir;
    }
  }
  return out;
}
