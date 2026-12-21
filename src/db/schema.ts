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

/**
 * What the sales team records about a lead: their own call result, rating,
 * notes and when to call again. It lives only in the dashboard. The Google
 * Sheet is never written with these, so the AI's dialing is not affected.
 */
export const teamLeads = sqliteTable("team_leads", {
  leadId: text("lead_id").primaryKey(),
  /** Empty means "Not called". Otherwise: No answer, Call back, Talked, Not interested. */
  myCall: text("my_call"),
  /** The team's own HOT, WARM or COLD. Empty means the AI agent's rating is shown. */
  rating: text("rating"),
  notes: text("notes"),
  callAgainAt: ts("call_again_at"),
  updatedAt: ts("updated_at").notNull(),
});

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
  llm: text("llm"),
  tags: text("tags", { mode: "json" }).$type<string[]>(),
  archived: integer("archived", { mode: "boolean" }).notNull().default(false),
  updatedAt: ts("updated_at"),
  /** Full settings as returned by the API, for the editor in phase 5. */
  raw: text("raw", { mode: "json" }).$type<Record<string, unknown>>(),
  syncedAt: ts("synced_at").notNull(),
});

/** ElevenLabs voices. */
export const voices = sqliteTable("voices", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  category: text("category"),
  description: text("description"),
  language: text("language"),
  accent: text("accent"),
  labels: text("labels", { mode: "json" }).$type<Record<string, string>>(),
  previewUrl: text("preview_url"),
  /** The dashboard's own favourites mark. Never overwritten by a sync. */
  favourite: integer("favourite", { mode: "boolean" }).notNull().default(false),
  syncedAt: ts("synced_at").notNull(),
});

export type TranscriptTurn = {
  role: "agent" | "user";
  message: string;
  /** Seconds from the start of the call. */
  timeInCallSecs: number;
  /** Names of tools the agent used on this turn, such as end_call. */
  tools?: string[];
  interrupted?: boolean;
};

/** answered, no_answer, failed, or in_progress while a call is still running. */
export type CallOutcome = "answered" | "no_answer" | "failed" | "in_progress";

/** ElevenLabs conversations (phone calls). */
export const calls = sqliteTable(
  "calls",
  {
    conversationId: text("conversation_id").primaryKey(),
    agentId: text("agent_id"),
    agentName: text("agent_name"),
    /** The other person's number, digits only. Links the call to a lead. */
    phone: text("phone"),
    /** outbound or inbound. */
    direction: text("direction"),
    startedAt: ts("started_at").notNull(),
    durationSecs: integer("duration_secs").notNull().default(0),
    /** ElevenLabs status: initiated, in-progress, processing, done, failed. */
    status: text("status").notNull(),
    /** ElevenLabs phone result when given: answered, voicemail, busy, no_answer, failed. */
    callResult: text("call_result"),
    /** The dashboard's simple reading of the two fields above. */
    outcome: text("outcome").$type<CallOutcome>().notNull(),
    terminationReason: text("termination_reason"),
    /** ElevenLabs success evaluation: success, failure, unknown. */
    callSuccessful: text("call_successful"),
    messageCount: integer("message_count").notNull().default(0),
    /** From the agent's data collection: HOT, WARM, COLD, ... */
    leadStatus: text("lead_status"),
    /** Total credits charged for the call. */
    credits: real("credits").notNull().default(0),
    /** The part of the credits spent on the language model. */
    llmCredits: real("llm_credits"),
    /** The part of the credits spent on the voice call itself. */
    callCredits: real("call_credits"),
    summary: text("summary"),
    summaryTitle: text("summary_title"),
    /** Data collection results: field id to value. */
    dataCollection: text("data_collection", { mode: "json" }).$type<Record<string, string | number | boolean | null>>(),
    /** Evaluation criteria: criteria id to success, failure or unknown. */
    evaluation: text("evaluation", { mode: "json" }).$type<Record<string, string>>(),
    transcript: text("transcript", { mode: "json" }).$type<TranscriptTurn[]>(),
    hasAudio: integer("has_audio", { mode: "boolean" }).notNull().default(false),
    /** When the full details (transcript, charges) were fetched. Empty until then. */
    detailFetchedAt: ts("detail_fetched_at"),
    syncedAt: ts("synced_at").notNull(),
  },
  (t) => [
    index("calls_started_at_idx").on(t.startedAt),
    index("calls_agent_idx").on(t.agentId),
    index("calls_phone_idx").on(t.phone),
    index("calls_outcome_idx").on(t.outcome),
  ],
);

/** The ElevenLabs plan and credit usage. One row, replaced at every sync. */
export const subscription = sqliteTable("subscription", {
  id: integer("id").primaryKey(),
  tier: text("tier"),
  status: text("status"),
  creditsUsed: integer("credits_used"),
  creditsLimit: integer("credits_limit"),
  /** When the credits reset for the next billing period. */
  resetsAt: ts("resets_at"),
  billingPeriod: text("billing_period"),
  syncedAt: ts("synced_at").notNull(),
});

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

/** The agent settings the dashboard can edit, keyed by field name. */
export type AgentValues = Record<string, string | number | null>;

/**
 * Edits to an agent that are not live yet. One draft per agent. Nothing
 * here reaches ElevenLabs until someone presses Publish and confirms.
 */
export const agentDrafts = sqliteTable("agent_drafts", {
  agentId: text("agent_id").primaryKey(),
  /** Only the fields that differ from the live agent. */
  changes: text("changes", { mode: "json" }).$type<AgentValues>().notNull(),
  /** The live values when the draft was started, to notice changes made elsewhere. */
  base: text("base", { mode: "json" }).$type<AgentValues>().notNull(),
  /** Why the draft exists: edit, voice (picked on the Voices page) or restore. */
  origin: text("origin").notNull().default("edit"),
  updatedAt: ts("updated_at").notNull(),
});

/** One row per publish: what the agent was before and after, for rollback. */
export const agentVersions = sqliteTable(
  "agent_versions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    agentId: text("agent_id").notNull(),
    publishedAt: ts("published_at").notNull(),
    /** edit, voice or restore. */
    origin: text("origin").notNull(),
    /** Every editable value just before this publish. */
    before: text("before", { mode: "json" }).$type<AgentValues>().notNull(),
    /** Every editable value just after it. */
    after: text("after", { mode: "json" }).$type<AgentValues>().notNull(),
    changedFields: text("changed_fields", { mode: "json" }).$type<string[]>().notNull(),
    /** False when it was only tried on the sample data. */
    sentToElevenLabs: integer("sent_to_elevenlabs", { mode: "boolean" }).notNull().default(false),
  },
  (t) => [index("agent_versions_agent_idx").on(t.agentId)],
);
