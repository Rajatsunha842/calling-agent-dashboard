import "server-only";
import { and, count, eq, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { MY_CALL, RATINGS, TABS, fromFieldTime, type EditableField, type MyCall, type SheetPage, type SheetRow, type TabKey } from "./call-sheet-shared";
import { leadWhere, type LeadFilters } from "./leads";

const { leads, teamLeads } = schema;

const myCall = sql<string>`coalesce(${teamLeads.myCall}, 'Not called')`;
const rating = sql<string>`upper(coalesce(nullif(${teamLeads.rating}, ''), ${leads.leadStatus}, ''))`;
const notDnc = sql`upper(coalesce(${leads.status}, '')) <> 'DNC'`;
const ratingRank = sql`case ${rating} when 'HOT' then 0 when 'WARM' then 1 when 'COLD' then 2 else 3 end`;

const TAB_WHERE: Record<TabKey, SQL | undefined> = {
  // People on the do-not-call list are never offered for calling.
  "to-call": and(sql`${myCall} in ('Not called', 'No answer')`, notDnc),
  "call-back": sql`${myCall} = 'Call back'`,
  hot: sql`${rating} = 'HOT'`,
  done: sql`${myCall} in ('Talked', 'Not interested')`,
  all: undefined,
};

const SORTS: Record<string, SQL> = {
  name: sql`lower(coalesce(${leads.name}, ''))`,
  phone: sql`coalesce(${leads.phone}, '')`,
  myCall: sql`case ${myCall} when 'Not called' then 0 when 'No answer' then 1 when 'Call back' then 2 when 'Talked' then 3 else 4 end`,
  rating: ratingRank,
  summary: sql`lower(coalesce(${leads.summary}, ''))`,
  notes: sql`lower(coalesce(${teamLeads.notes}, ''))`,
  callAgain: sql`coalesce(${teamLeads.callAgainAt}, 9e15)`,
  lastCall: sql`coalesce(${leads.lastCall}, 0)`,
};

export const isTab = (value: string | undefined): value is TabKey => TABS.some((t) => t.key === value);
export type SheetQuery = { filters: LeadFilters; tab: TabKey; sort?: string; dir?: "asc" | "desc"; offset: number; limit: number };

const base = () => db.select({ lead: leads, team: teamLeads }).from(leads).leftJoin(teamLeads, eq(teamLeads.leadId, leads.leadId));

function toRow({ lead, team }: { lead: typeof leads.$inferSelect; team: typeof teamLeads.$inferSelect | null }): SheetRow {
  const ai = lead.leadStatus ? lead.leadStatus.toUpperCase() : null;
  return {
    leadId: lead.leadId,
    name: lead.name,
    phone: lead.phone,
    queue: lead.status ? lead.status.toUpperCase() : null,
    myCall: MY_CALL.includes(team?.myCall as MyCall) ? (team!.myCall as MyCall) : "Not called",
    rating: team?.rating || ai,
    aiRating: ai,
    summary: lead.summary,
    notes: team?.notes ?? "",
    callAgain: team?.callAgainAt ? team.callAgainAt.getTime() : null,
    lastCall: lead.lastCall ? lead.lastCall.getTime() : null,
    removed: lead.removedFromSheetAt != null,
  };
}

/** One slice of the call sheet, plus the counts shown on the tabs. */
export function listSheet(q: SheetQuery): SheetPage {
  const filter = leadWhere(q.filters);
  const where = and(filter, TAB_WHERE[q.tab]);
  const sortBy = q.sort ? SORTS[q.sort] : undefined;
  const order = sortBy
    ? [q.dir === "desc" ? sql`${sortBy} desc` : sql`${sortBy} asc`, sql`${leads.sheetRow} asc`, sql`${leads.id} asc`]
    : // Default: best people first, then the order of the sheet.
      [sql`${ratingRank} asc`, sql`${leads.sheetRow} is null`, sql`${leads.sheetRow} asc`, sql`${leads.id} asc`];
  const rows = base().where(where).orderBy(...order).limit(q.limit).offset(q.offset).all().map(toRow);
  const countOf = (extra: SQL | undefined) =>
    db.select({ n: count() }).from(leads).leftJoin(teamLeads, eq(teamLeads.leadId, leads.leadId)).where(and(filter, extra)).get()?.n ?? 0;
  const counts = Object.fromEntries(TABS.map((t) => [t.key, countOf(TAB_WHERE[t.key])])) as Record<TabKey, number>;
  // "People left to call" ignores the search and filters, so the number in the heading is stable.
  const toCall = db.select({ n: count() }).from(leads).leftJoin(teamLeads, eq(teamLeads.leadId, leads.leadId)).where(and(leadWhere({ page: 1 }), TAB_WHERE["to-call"])).get()?.n ?? 0;
  return { rows, total: counts[q.tab], counts, toCall, stillCallable: notInterestedStillCallable().length };
}

/**
 * People the team marked "Not interested" whom the AI agent could still call,
 * because the sheet does not show them as DNC. Someone leaves this list by
 * itself once the sheet says DNC and the dashboard has synced.
 */
export function notInterestedStillCallable() {
  return db
    .select({ leadId: leads.leadId, name: leads.name, phone: leads.phone, status: leads.status, sheetRow: leads.sheetRow })
    .from(leads)
    .innerJoin(teamLeads, eq(teamLeads.leadId, leads.leadId))
    .where(and(sql`${teamLeads.myCall} = 'Not interested'`, notDnc, sql`${leads.removedFromSheetAt} is null`))
    .orderBy(sql`${leads.sheetRow} is null`, sql`${leads.sheetRow} asc`, sql`${leads.id} asc`)
    .all();
}

export function getSheetRow(leadId: string): SheetRow | null {
  const found = base().where(eq(leads.leadId, leadId)).get();
  return found ? toRow(found) : null;
}

/** The best person to call next: HOT first, then WARM, then COLD; never anyone on the do-not-call list. */
export function nextLeadToCall(skipLeadId?: string): string | null {
  const found = db
    .select({ id: leads.leadId })
    .from(leads)
    .leftJoin(teamLeads, eq(teamLeads.leadId, leads.leadId))
    .where(and(leadWhere({ page: 1 }), TAB_WHERE["to-call"], sql`coalesce(${leads.phone}, '') <> ''`, skipLeadId ? sql`${leads.leadId} <> ${skipLeadId}` : undefined))
    .orderBy(sql`${ratingRank} asc`, sql`${myCall} = 'No answer'`, sql`${leads.sheetRow} is null`, sql`${leads.sheetRow} asc`, sql`${leads.id} asc`)
    .limit(1)
    .get();
  return found?.id ?? null;
}

export type SaveResult = { ok: true; row: SheetRow } | { ok: false; message: string };

/** Saves one thing the team typed. Only the dashboard's own table is written. */
export function saveTeamField(leadId: string, field: EditableField, value: string): SaveResult {
  const lead = db.select({ id: leads.leadId }).from(leads).where(eq(leads.leadId, leadId)).get();
  if (!lead) return { ok: false, message: "This lead is no longer in the list. Refresh the page." };
  const set: Partial<typeof teamLeads.$inferInsert> = {};
  if (field === "myCall") {
    if (!MY_CALL.includes(value as MyCall)) return { ok: false, message: "Choose one of the call results in the list." };
    set.myCall = value === "Not called" ? null : value;
  } else if (field === "rating") {
    const v = value.trim().toUpperCase();
    if (v && !RATINGS.includes(v as (typeof RATINGS)[number])) return { ok: false, message: "Choose HOT, WARM or COLD." };
    set.rating = v || null;
  } else if (field === "notes") {
    if (value.length > 2000) return { ok: false, message: "Notes can be up to 2,000 characters." };
    set.notes = value.trim() || null;
  } else if (field === "callAgain") {
    const ms = fromFieldTime(value);
    if (ms === undefined) return { ok: false, message: "That is not a date and time." };
    set.callAgainAt = ms == null ? null : new Date(ms);
  } else {
    return { ok: false, message: "This column cannot be edited." };
  }
  const now = new Date();
  db.insert(teamLeads).values({ leadId, ...set, updatedAt: now }).onConflictDoUpdate({ target: teamLeads.leadId, set: { ...set, updatedAt: now } }).run();
  return { ok: true, row: getSheetRow(leadId)! };
}

/** The team's entries for the CSV export, by lead ID. */
export function teamEntries() {
  return new Map(db.select().from(teamLeads).all().map((t) => [t.leadId, t]));
}
