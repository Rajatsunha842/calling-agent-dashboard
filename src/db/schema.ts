import { integer, real, sqliteTable, text, index } from "drizzle-orm/sqlite-core";

/**
 * Local store for the dashboard. The Google Sheet stays the source of truth
 * for dialing; these tables are a synced copy so pages load fast and history
 * is kept even if the sheet changes.
 *
 * All timestamps are stored as UTC milliseconds and shown in India time.
 */

const ts = (name: string) => integer(name, { mode: "timestamp_ms" });

/** Rows of the sheet's `Leads` tab. */
export const leads = sqliteTable(
  "leads",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    leadId: text("lead_id").notNull().unique(),
    name: text("name"),
    phone: text("phone"),
    email: text("email"),
    webinarMinutes: integer("webinar_minutes"),
    consent: text("consent"),
    /** Dialing state: NEW, CALLING, NO_ANSWER, RETRY, CALLBACK, HOLD, DONE, DNC. */
    status: text("status"),
    attempts: integer("attempts").notNull().default(0),
    nextCallTime: ts("next_call_time"),
    /** Outcome: HOT, WARM, COLD. */
    leadStatus: text("lead_status"),
    lastCall: ts("last_call"),
    conversationId: text("conversation_id"),
    summary: text("summary"),
    linkSent: text("link_sent"),
    paymentStatus: text("payment_status"),
    callbackTime: ts("callback_time"),
    /** The callback cell exactly as written, because it is often free text such as "4:00 p.m.". */
    callbackText: text("callback_text"),
    /** Set when a lead that was synced before is no longer in the sheet. */
    removedFromSheetAt: ts("removed_from_sheet_at"),
    /** Row number in the sheet, for reference. */
    sheetRow: integer("sheet_row"),
    /** Any sheet columns that are not mapped above, keyed by header text. */
    extra: text("extra", { mode: "json" }).$type<Record<string, string>>(),
    firstSeenAt: ts("first_seen_at").notNull(),
    syncedAt: ts("synced_at").notNull(),
  },
  (t) => [
    index("leads_status_idx").on(t.status),
    index("leads_lead_status_idx").on(t.leadStatus),
    index("leads_phone_idx").on(t.phone),
  ],
);

/** Rows of the sheet's `Call Answers` tab: one per answered call. */
export const callAnswers = sqliteTable("call_answers", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  serial: integer("serial"),
  date: ts("date"),
  name: text("name"),
  email: text("email"),
  phone: text("phone"),
  status: text("status"),
  /** Question header text from the sheet, with the answer given. */
  answers: text("answers", { mode: "json" }).$type<{ question: string; answer: string }[]>(),
  note: text("note"),
  recordingLink: text("recording_link"),
  syncedAt: ts("synced_at").notNull(),
});

/** Rows of the sheet's `Follow-ups` tab: questions the agent could not answer. */
export const followUps = sqliteTable("follow_ups", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  date: ts("date"),
  leadId: text("lead_id"),
  name: text("name"),
  email: text("email"),
  phone: text("phone"),
  question: text("question"),
  type: text("type"),
  status: text("status"),
  answeredBy: text("answered_by"),
  answer: text("answer"),
  syncedAt: ts("synced_at").notNull(),
});

/** Copy of the sheet's `Settings` tab (key in column A, value in column B). */
export const sheetSettings = sqliteTable("sheet_settings", {
  key: text("key").primaryKey(),
  value: text("value"),
  /** The sheet's own explanation of the setting (column C). */
  description: text("description"),
  syncedAt: ts("synced_at").notNull(),
});

/** Rows of the sheet's `Calls` tab: one per call, written by the sheet's script. */
export const sheetCalls = sqliteTable(
  "sheet_calls",
  {
    /** conversation_id when the row has one, otherwise date and phone. */
    rowKey: text("row_key").primaryKey(),
    dateTime: ts("date_time"),
    leadId: text("lead_id"),
    phone: text("phone"),
    durationSec: integer("duration_sec"),
    /** As written in the sheet, for example "answered" or "not answered". */
    result: text("result"),
    leadStatus: text("lead_status"),
    callbackText: text("callback_text"),
    doNotCall: text("do_not_call"),
    summary: text("summary"),
    conversationId: text("conversation_id"),
    linkSent: text("link_sent"),
    paymentStatus: text("payment_status"),
    /** Every other column (the agent's collected answers), keyed by header text. */
    fields: text("fields", { mode: "json" }).$type<Record<string, string>>(),
    sheetRow: integer("sheet_row"),
    syncedAt: ts("synced_at").notNull(),
  },
  (t) => [index("sheet_calls_date_idx").on(t.dateTime), index("sheet_calls_conv_idx").on(t.conversationId)],
);

/** Rows of the sheet's `Payments` tab: one per payment link. */
export const payments = sqliteTable("payments", {
  /** link_id when the row has one, otherwise created time and phone. */
  rowKey: text("row_key").primaryKey(),
  created: ts("created"),
  linkId: text("link_id"),
  phone: text("phone"),
  amountRs: real("amount_rs"),
  status: text("status"),
  paidAt: ts("paid_at"),
  gateway: text("gateway"),
  extra: text("extra", { mode: "json" }).$type<Record<string, string>>(),
  sheetRow: integer("sheet_row"),
  syncedAt: ts("synced_at").notNull(),
});

/** ElevenLabs agents. */
export const agents = sqliteTable("agents", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  prompt: text("prompt"),
  firstMessage: text("first_message"),
  voiceId: text("voice_id"),
  language: text("language"),
  /** Full settings as returned by the API. */
  raw: text("raw", { mode: "json" }).$type<Record<string, unknown>>(),
  syncedAt: ts("synced_at").notNull(),
});

/** ElevenLabs voices. */
export const voices = sqliteTable("voices", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  language: text("language"),
  accent: text("accent"),
  labels: text("labels", { mode: "json" }).$type<Record<string, string>>(),
  previewUrl: text("preview_url"),
  favourite: integer("favourite", { mode: "boolean" }).notNull().default(false),
  syncedAt: ts("synced_at").notNull(),
});

export type TranscriptTurn = {
  role: "agent" | "user";
  message: string;
  /** Seconds from the start of the call. */
  timeInCallSecs: number;
};

/** ElevenLabs conversations (phone calls). */
export const calls = sqliteTable(
  "calls",
  {
    conversationId: text("conversation_id").primaryKey(),
    agentId: text("agent_id"),
    leadId: text("lead_id"),
    phone: text("phone"),
    startedAt: ts("started_at").notNull(),
    durationSecs: integer("duration_secs").notNull().default(0),
    /** answered, no_answer or failed. */
    outcome: text("outcome").notNull(),
    /** Whether the conversation ran to its natural end. */
    completed: integer("completed", { mode: "boolean" }).notNull().default(false),
    leadStatus: text("lead_status"),
    credits: real("credits").notNull().default(0),
    summary: text("summary"),
    dataCollection: text("data_collection", { mode: "json" }).$type<Record<string, string>>(),
    transcript: text("transcript", { mode: "json" }).$type<TranscriptTurn[]>(),
    hasAudio: integer("has_audio", { mode: "boolean" }).notNull().default(false),
    syncedAt: ts("synced_at").notNull(),
  },
  (t) => [
    index("calls_started_at_idx").on(t.startedAt),
    index("calls_agent_idx").on(t.agentId),
    index("calls_lead_idx").on(t.leadId),
  ],
);

/** One row per sync attempt, so the dashboard can show "last synced". */
export const syncRuns = sqliteTable("sync_runs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  /** sheet, elevenlabs or sample. */
  source: text("source").notNull(),
  startedAt: ts("started_at").notNull(),
  finishedAt: ts("finished_at"),
  ok: integer("ok", { mode: "boolean" }).notNull().default(false),
  message: text("message"),
});

/** Dashboard-only values that are not secrets, such as the plan price. */
export const appConfig = sqliteTable("app_config", {
  key: text("key").primaryKey(),
  value: text("value"),
});
