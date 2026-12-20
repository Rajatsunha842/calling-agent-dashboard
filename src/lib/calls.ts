import "server-only";
import { and, asc, count, desc, eq, gte, isNull, like, lt, or, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { PAGE_SIZE, param, phoneKey } from "./people";
import { resolveRange } from "./range";

const { calls, leads, agents } = schema;

const OUTCOMES = ["answered", "no_answer", "failed", "in_progress"] as const;
const isDay = (value?: string) => !!value && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));

export type CallFilters = {
  from?: string;
  to?: string;
  outcome?: (typeof OUTCOMES)[number];
  leadStatus?: string;
  minSecs?: number;
  agent?: string;
  direction?: "outbound" | "inbound";
  completed?: "yes";
  q?: string;
  page: number;
};

export function readCallFilters(params: Record<string, string | string[] | undefined>): CallFilters {
  const outcome = param(params, "outcome");
  const direction = param(params, "direction");
  const minSecs = Number.parseInt(param(params, "min_secs") ?? "", 10);
  const from = param(params, "from");
  const to = param(params, "to");
  return {
    from: isDay(from) ? from : undefined,
    to: isDay(to) ? to : undefined,
    outcome: OUTCOMES.find((o) => o === outcome),
    leadStatus: param(params, "lead_status"),
    minSecs: Number.isFinite(minSecs) && minSecs > 0 ? minSecs : undefined,
    agent: param(params, "agent") === "all" ? undefined : param(params, "agent"),
    direction: direction === "outbound" || direction === "inbound" ? direction : undefined,
    completed: param(params, "completed") === "yes" ? "yes" : undefined,
    q: param(params, "q"),
    page: Math.max(1, Number.parseInt(param(params, "page") ?? "1", 10) || 1),
  };
}

export const callFilterQuery = (f: CallFilters) => ({
  from: f.from,
  to: f.to,
  outcome: f.outcome,
  lead_status: f.leadStatus,
  min_secs: f.minSecs,
  agent: f.agent,
  direction: f.direction,
  completed: f.completed,
  q: f.q,
});

function where(f: CallFilters) {
  const parts: (SQL | undefined)[] = [];
  // Days are India days, the same way the Overview counts them.
  if (f.from) parts.push(gte(calls.startedAt, resolveRange({ range: "custom", from: f.from, to: f.from }).from));
  if (f.to) parts.push(lt(calls.startedAt, resolveRange({ range: "custom", from: f.to, to: f.to }).to));
  if (f.outcome) parts.push(eq(calls.outcome, f.outcome));
  if (f.leadStatus) parts.push(sql`upper(coalesce(${calls.leadStatus}, '')) = ${f.leadStatus.toUpperCase()}`);
  if (f.minSecs) parts.push(gte(calls.durationSecs, f.minSecs));
  if (f.agent) parts.push(eq(calls.agentId, f.agent));
  if (f.direction === "inbound") parts.push(eq(calls.direction, "inbound"));
  if (f.direction === "outbound") parts.push(sql`coalesce(${calls.direction}, '') <> 'inbound'`);
  if (f.completed) parts.push(and(eq(calls.outcome, "answered"), sql`coalesce(${calls.leadStatus}, '') <> ''`));
  if (f.q) {
    const text = `%${f.q.replace(/[%_]/g, "")}%`;
    // Looks inside what was said on the call and its summary.
    parts.push(or(sql`exists (select 1 from json_each(${calls.transcript}) where json_extract(value, '$.message') like ${text})`, like(calls.summary, text)));
  }
  return and(...parts);
}

/** Lead names by phone, so a call can show who it was with. */
function leadsByPhone() {
  const map = new Map<string, { leadId: string; name: string | null }>();
  const rows = db.select({ leadId: leads.leadId, name: leads.name, phone: leads.phone, removed: leads.removedFromSheetAt }).from(leads).orderBy(asc(sql`${leads.removedFromSheetAt} is null`)).all();
  for (const row of rows) {
    const key = phoneKey(row.phone);
    if (key) map.set(key, { leadId: row.leadId, name: row.name });
  }
  return map;
}

export function listCalls(f: CallFilters) {
  const total = db.select({ n: count() }).from(calls).where(where(f)).get()?.n ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(f.page, pages);
  const people = leadsByPhone();
  const rows = db
    .select({
      id: calls.conversationId,
      startedAt: calls.startedAt,
      phone: calls.phone,
      direction: calls.direction,
      durationSecs: calls.durationSecs,
      outcome: calls.outcome,
      leadStatus: calls.leadStatus,
      credits: calls.credits,
      agentName: calls.agentName,
      // For a text search: the first thing said that matches.
      match: f.q
        ? sql<string | null>`(select json_extract(value, '$.message') from json_each(${calls.transcript}) where json_extract(value, '$.message') like ${`%${f.q.replace(/[%_]/g, "")}%`} limit 1)`
        : sql<null>`null`,
    })
    .from(calls)
    .where(where(f))
    .orderBy(desc(calls.startedAt))
    .limit(PAGE_SIZE)
    .offset((page - 1) * PAGE_SIZE)
    .all()
    .map((row) => ({ ...row, lead: people.get(phoneKey(row.phone) ?? "") ?? null }));
  return { rows, total, page, pages };
}

export function callFilterOptions() {
  return {
    agents: db.select({ id: agents.id, name: agents.name }).from(agents).orderBy(asc(agents.archived), asc(agents.name)).all(),
    leadStatuses: db
      .selectDistinct({ value: sql<string>`upper(${calls.leadStatus})` })
      .from(calls)
      .where(sql`coalesce(${calls.leadStatus}, '') <> ''`)
      .all()
      .map((r) => r.value)
      .sort(),
  };
}

export function getCall(id: string) {
  const call = db.select().from(calls).where(eq(calls.conversationId, id)).get();
  if (!call) return null;
  const key = phoneKey(call.phone);
  const byConversation = db.select({ leadId: leads.leadId, name: leads.name, phone: leads.phone }).from(leads).where(eq(leads.conversationId, id)).get();
  const lead =
    byConversation ??
    (key
      ? db
          .select({ leadId: leads.leadId, name: leads.name, phone: leads.phone })
          .from(leads)
          .orderBy(desc(isNull(leads.removedFromSheetAt)))
          .all()
          .find((l) => phoneKey(l.phone) === key)
      : undefined) ??
    null;
  return { call, lead };
}

export function isSampleData() {
  return db.select().from(schema.appConfig).where(eq(schema.appConfig.key, "data_mode")).get()?.value === "sample";
}
