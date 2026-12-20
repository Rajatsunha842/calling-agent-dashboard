/**
 * Turns ElevenLabs API responses into the dashboard's own records.
 * Only the fields the dashboard uses are described here.
 */
import type { CallOutcome, TranscriptTurn } from "../../db/schema";

// ---------------------------------------------------------------- API shapes

export type ApiConversationSummary = {
  agent_id: string;
  agent_name?: string | null;
  conversation_id: string;
  start_time_unix_secs: number;
  call_duration_secs: number;
  cost?: number | null;
  message_count?: number | null;
  status: string;
  termination_reason?: string | null;
  call_successful?: string | null;
  transcript_summary?: string | null;
  call_summary_title?: string | null;
  direction?: string | null;
  user_phone_number?: string | null;
};

export type ApiConversationDetail = {
  agent_id: string;
  agent_name?: string | null;
  conversation_id: string;
  status: string;
  has_audio?: boolean;
  metadata: {
    start_time_unix_secs: number;
    call_duration_secs: number;
    cost?: number | null;
    termination_reason?: string | null;
    charging?: { llm_charge?: number | null; call_charge?: number | null } | null;
    phone_call?: { direction?: string | null; external_number?: string | null; call_result?: string | null } | null;
  };
  analysis?: {
    call_successful?: string | null;
    transcript_summary?: string | null;
    call_summary_title?: string | null;
    data_collection_results?: Record<string, { value?: unknown } | null> | null;
    evaluation_criteria_results?: Record<string, { result?: string | null } | null> | null;
  } | null;
  transcript?:
    | {
        role: string;
        message?: string | null;
        time_in_call_secs?: number | null;
        tool_calls?: { tool_name?: string | null }[] | null;
        interrupted?: boolean | null;
      }[]
    | null;
};

export type ApiAgentDetail = {
  agent_id: string;
  name: string;
  tags?: string[] | null;
  conversation_config?: {
    agent?: {
      first_message?: string | null;
      language?: string | null;
      prompt?: { prompt?: string | null; llm?: string | null } | null;
    } | null;
    tts?: { voice_id?: string | null } | null;
  } | null;
  metadata?: { updated_at_unix_secs?: number | null } | null;
};

export type ApiVoice = {
  voice_id: string;
  name?: string | null;
  category?: string | null;
  description?: string | null;
  labels?: Record<string, string> | null;
  preview_url?: string | null;
  verified_languages?: { language?: string | null; accent?: string | null }[] | null;
};

export type ApiSubscription = {
  tier?: string | null;
  status?: string | null;
  character_count?: number | null;
  character_limit?: number | null;
  next_character_count_reset_unix?: number | null;
  billing_period?: string | null;
};

// ---------------------------------------------------------------- helpers

/** A call that has not connected after this long is counted as not answered. */
export const RINGING_LIMIT_MS = 15 * 60 * 1000;

export const digitsOnly = (phone: string | null | undefined) => {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits === "" ? null : digits;
};

const fromUnix = (secs: number) => new Date(secs * 1000);

/**
 * The dashboard's simple reading of a call:
 * answered, no_answer, failed, or in_progress while it may still connect.
 */
export function deriveOutcome(
  call: { status: string; callResult?: string | null; durationSecs: number; messageCount: number; startedAt: Date },
  now: Date,
): CallOutcome {
  if (call.status === "failed") return "failed";
  switch (call.callResult) {
    case "answered":
      return "answered";
    case "failed":
      return "failed";
    case "no_answer":
    case "busy":
    case "voicemail":
      return "no_answer";
  }
  if (call.status === "done") return call.durationSecs > 0 && call.messageCount > 0 ? "answered" : "no_answer";
  // initiated, in-progress or processing
  return now.getTime() - call.startedAt.getTime() < RINGING_LIMIT_MS ? "in_progress" : "no_answer";
}

/** A call needs no more checking once ElevenLabs has finished with it. */
export function isSettled(call: { status: string; detailFetchedAt: Date | null; startedAt: Date }, now: Date) {
  if (call.status === "failed") return true;
  if (call.status === "done") return call.detailFetchedAt !== null;
  // Calls that never connected stay "initiated" for good. Stop re-checking after six hours.
  return now.getTime() - call.startedAt.getTime() > 6 * 60 * 60 * 1000;
}

// ---------------------------------------------------------------- mappers

export function mapSummary(c: ApiConversationSummary, now: Date) {
  const startedAt = fromUnix(c.start_time_unix_secs);
  const base = {
    conversationId: c.conversation_id,
    agentId: c.agent_id,
    agentName: c.agent_name ?? null,
    phone: digitsOnly(c.user_phone_number),
    direction: c.direction ?? null,
    startedAt,
    durationSecs: Math.round(c.call_duration_secs ?? 0),
    status: c.status,
    terminationReason: c.termination_reason || null,
    callSuccessful: c.call_successful ?? null,
    messageCount: c.message_count ?? 0,
    credits: c.cost ?? 0,
    summary: c.transcript_summary || null,
    summaryTitle: c.call_summary_title || null,
    syncedAt: now,
  };
  return { ...base, outcome: deriveOutcome({ ...base, callResult: null }, now) };
}

function simpleValue(value: unknown): string | number | boolean | null {
  if (value == null) return null;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
  return JSON.stringify(value);
}

export function mapDetail(d: ApiConversationDetail, now: Date) {
  const startedAt = fromUnix(d.metadata.start_time_unix_secs);
  const durationSecs = Math.round(d.metadata.call_duration_secs ?? 0);
  const callResult = d.metadata.phone_call?.call_result ?? null;

  const transcript: TranscriptTurn[] = [];
  for (const turn of d.transcript ?? []) {
    const tools = (turn.tool_calls ?? []).map((t) => t.tool_name).filter((n): n is string => Boolean(n));
    const message = turn.message?.trim() ?? "";
    if (!message && tools.length === 0) continue;
    transcript.push({
      role: turn.role === "user" ? "user" : "agent",
      message,
      timeInCallSecs: turn.time_in_call_secs ?? 0,
      ...(tools.length ? { tools } : {}),
      ...(turn.interrupted ? { interrupted: true } : {}),
    });
  }
  const messageCount = transcript.filter((t) => t.message).length;

  const dataCollection: Record<string, string | number | boolean | null> = {};
  for (const [id, item] of Object.entries(d.analysis?.data_collection_results ?? {})) {
    dataCollection[id] = simpleValue(item?.value);
  }
  const evaluation: Record<string, string> = {};
  for (const [id, item] of Object.entries(d.analysis?.evaluation_criteria_results ?? {})) {
    if (item?.result) evaluation[id] = item.result;
  }
  const leadStatus = typeof dataCollection.lead_status === "string" ? dataCollection.lead_status.trim().toUpperCase() : null;

  return {
    conversationId: d.conversation_id,
    agentId: d.agent_id,
    ...(d.agent_name ? { agentName: d.agent_name } : {}),
    ...(digitsOnly(d.metadata.phone_call?.external_number) ? { phone: digitsOnly(d.metadata.phone_call?.external_number) } : {}),
    ...(d.metadata.phone_call?.direction ? { direction: d.metadata.phone_call.direction } : {}),
    startedAt,
    durationSecs,
    status: d.status,
    callResult,
    outcome: deriveOutcome({ status: d.status, callResult, durationSecs, messageCount, startedAt }, now),
    terminationReason: d.metadata.termination_reason || null,
    callSuccessful: d.analysis?.call_successful ?? null,
    messageCount,
    leadStatus: leadStatus || null,
    credits: d.metadata.cost ?? 0,
    llmCredits: d.metadata.charging?.llm_charge ?? null,
    callCredits: d.metadata.charging?.call_charge ?? null,
    summary: d.analysis?.transcript_summary || null,
    summaryTitle: d.analysis?.call_summary_title || null,
    dataCollection,
    evaluation,
    transcript,
    hasAudio: Boolean(d.has_audio),
    detailFetchedAt: now,
    syncedAt: now,
  };
}

export function mapAgent(a: ApiAgentDetail, archived: boolean, now: Date) {
  const updated = a.metadata?.updated_at_unix_secs;
  return {
    id: a.agent_id,
    name: a.name,
    prompt: a.conversation_config?.agent?.prompt?.prompt ?? null,
    firstMessage: a.conversation_config?.agent?.first_message ?? null,
    voiceId: a.conversation_config?.tts?.voice_id ?? null,
    language: a.conversation_config?.agent?.language ?? null,
    llm: a.conversation_config?.agent?.prompt?.llm ?? null,
    tags: a.tags ?? [],
    archived,
    updatedAt: updated ? fromUnix(updated) : null,
    raw: a as unknown as Record<string, unknown>,
    syncedAt: now,
  };
}

export function mapVoice(v: ApiVoice, now: Date) {
  const labels = v.labels ?? {};
  return {
    id: v.voice_id,
    name: v.name || v.voice_id,
    category: v.category ?? null,
    description: v.description ?? null,
    language: labels.language ?? v.verified_languages?.[0]?.language ?? null,
    accent: labels.accent ?? v.verified_languages?.[0]?.accent ?? null,
    labels,
    previewUrl: v.preview_url ?? null,
    syncedAt: now,
  };
}

export function mapSubscription(sub: ApiSubscription, now: Date) {
  return {
    id: 1,
    tier: sub.tier ?? null,
    status: sub.status ?? null,
    creditsUsed: sub.character_count ?? null,
    creditsLimit: sub.character_limit ?? null,
    resetsAt: sub.next_character_count_reset_unix ? fromUnix(sub.next_character_count_reset_unix) : null,
    billingPeriod: sub.billing_period ?? null,
    syncedAt: now,
  };
}
