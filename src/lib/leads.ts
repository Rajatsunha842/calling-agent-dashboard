import "server-only";
import { and, asc, count, desc, eq, isNull, like, or, sql, type AnyColumn, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { PAGE_SIZE, param, phoneKey } from "./people";

const { leads, calls, callAnswers, followUps, payments } = schema;

export type LeadFilters = {
  q?: string;
  status?: string;
  leadStatus?: string;
  payment?: string;
  followups?: "open";
  removed?: "yes";
  page: number;
};

export function readLeadFilters(params: Record<string, string | string[] | undefined>): LeadFilters {
  return {
    q: param(params, "q"),
    status: param(params, "status"),
    leadStatus: param(params, "lead_status"),
    payment: param(params, "payment"),
    followups: param(params, "followups") === "open" ? "open" : undefined,
    removed: param(params, "removed") === "yes" ? "yes" : undefined,
    page: Math.max(1, Number.parseInt(param(params, "page") ?? "1", 10) || 1),
  };
}

/** The filters as address values, for links (paging, export, opening a lead). */
export const leadFilterQuery = (f: LeadFilters) => ({
  q: f.q,
  status: f.status,
  lead_status: f.leadStatus,
  payment: f.payment,
  followups: f.followups,
  removed: f.removed,
});

export const OPEN_FOLLOW_UP = sql`lower(coalesce(${followUps.status}, '')) not in ('answered', 'done', 'closed')`;

const sameText = (column: AnyColumn, value: string) =>
  value === "(empty)" ? sql`coalesce(${column}, '') = ''` : sql`upper(coalesce(${column}, '')) = ${value.toUpperCase()}`;

export const leadWhere = (f: LeadFilters) => where(f);

function where(f: LeadFilters) {
  const parts: (SQL | undefined)[] = [];
  if (!f.removed) parts.push(isNull(leads.removedFromSheetAt));
  if (f.status) parts.push(sameText(leads.status, f.status));
  if (f.leadStatus) parts.push(sameText(leads.leadStatus, f.leadStatus));
  if (f.payment) parts.push(sameText(leads.paymentStatus, f.payment));
  if (f.q) {
    const text = `%${f.q.replace(/[%_]/g, "")}%`;
    const digits = f.q.replace(/\D/g, "");
    parts.push(
      or(
        like(leads.name, text),
        like(leads.email, text),
        like(leads.leadId, text),
        like(leads.phone, text),
        digits.length >= 4 ? sql`replace(replace(replace(coalesce(${leads.phone}, ''), ' ', ''), '-', ''), '+', '') like ${`%${digits}%`}` : undefined,
      ),
    );
  }
  if (f.followups) {
    parts.push(sql`${leads.leadId} in (select ${followUps.leadId} from ${followUps} where ${OPEN_FOLLOW_UP} and ${followUps.leadId} is not null)`);
  }
  return and(...parts);
}

const order = [sql`${leads.lastCall} is null`, desc(leads.lastCall), asc(leads.sheetRow)];

export function listLeads(f: LeadFilters) {
  const total = db.select({ n: count() }).from(leads).where(where(f)).get()?.n ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(f.page, pages);
  const rows = db
    .select()
    .from(leads)
    .where(where(f))
    .orderBy(...order)
    .limit(PAGE_SIZE)
    .offset((page - 1) * PAGE_SIZE)
    .all();
  return { rows, total, page, pages };
}

/** Every lead matching the filters, for the CSV export. */
export const allLeads = (f: LeadFilters) => db.select().from(leads).where(where(f)).orderBy(...order).all();

/** The values that exist in the data, to fill the filter lists. */
export function leadFilterOptions() {
  const distinct = (column: AnyColumn) =>
    db
      .selectDistinct({ value: sql<string>`upper(${column})` })
      .from(leads)
      .where(sql`coalesce(${column}, '') <> ''`)
      .all()
      .map((r) => r.value)
      .sort();
  return { statuses: distinct(leads.status), leadStatuses: distinct(leads.leadStatus), payments: distinct(leads.paymentStatus) };
}

export function getLeadDetail(leadId: string) {
  const lead = db.select().from(leads).where(eq(leads.leadId, leadId)).get();
  if (!lead) return null;
  const key = phoneKey(lead.phone);
  const leadCalls = db
    .select({
      id: calls.conversationId,
      startedAt: calls.startedAt,
      durationSecs: calls.durationSecs,
      outcome: calls.outcome,
      direction: calls.direction,
      leadStatus: calls.leadStatus,
      credits: calls.credits,
      hasTranscript: sql<number>`coalesce(json_array_length(${calls.transcript}), 0) > 0`,
    })
    .from(calls)
    .where(
      or(
        lead.conversationId ? eq(calls.conversationId, lead.conversationId) : undefined,
        key && key.length === 10 ? sql`substr(${calls.phone}, -10) = ${key}` : undefined,
      ) ?? sql`0`,
    )
    .orderBy(desc(calls.startedAt))
    .all();
  const matches = (row: { phone: string | null; email?: string | null }) =>
    (key != null && phoneKey(row.phone) === key) || (!!lead.email && !!row.email && row.email.trim().toLowerCase() === lead.email.trim().toLowerCase());
  const answers = db.select().from(callAnswers).orderBy(desc(callAnswers.date)).all().filter(matches);
  const questions = db
    .select()
    .from(followUps)
    .orderBy(desc(followUps.date))
    .all()
    .filter((row) => row.leadId === lead.leadId || (!row.leadId && matches(row)));
  const leadPayments = db.select().from(payments).orderBy(desc(payments.created)).all().filter((row) => matches(row));
  return { lead, calls: leadCalls, answers, questions, payments: leadPayments };
}

export type LeadDetail = NonNullable<ReturnType<typeof getLeadDetail>>;
