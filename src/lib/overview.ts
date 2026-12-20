import "server-only";
import { and, asc, count, desc, eq, gte, isNull, lt, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { istDay, istHour, type DateRange } from "./range";

const { calls, leads, followUps, payments, subscription, agents, appConfig } = schema;

const QUEUE_ORDER = ["NEW", "RETRY", "CALLBACK", "HOLD", "DNC", "DONE"];

export type Overview = ReturnType<typeof getOverview>;

export function getAgentOptions() {
  return db.select({ id: agents.id, name: agents.name }).from(agents).orderBy(asc(agents.archived), asc(agents.name)).all();
}

export function getPlanPrice() {
  const row = db.select().from(appConfig).where(eq(appConfig.key, "plan_price_inr")).get();
  const value = Number(row?.value);
  return Number.isFinite(value) && value > 0 ? value : null;
}

export function getOverview(range: DateRange, agentId: string | null) {
  const rows = db
    .select({
      id: calls.conversationId,
      phone: calls.phone,
      direction: calls.direction,
      startedAt: calls.startedAt,
      outcome: calls.outcome,
      leadStatus: calls.leadStatus,
      credits: calls.credits,
      llmCredits: calls.llmCredits,
      callCredits: calls.callCredits,
    })
    .from(calls)
    .where(and(gte(calls.startedAt, range.from), lt(calls.startedAt, range.to), agentId ? eq(calls.agentId, agentId) : undefined))
    .orderBy(asc(calls.startedAt))
    .all();

  // Calls the agent made. People calling back (inbound) are counted on their own.
  const outbound = rows.filter((c) => c.direction !== "inbound");
  const inbound = rows.length - outbound.length;
  const ringing = outbound.filter((c) => c.outcome === "in_progress").length;
  const answeredCalls = outbound.filter((c) => c.outcome === "answered");
  const placed = outbound.length;
  const answered = answeredCalls.length;
  // Completed: an answered call that got far enough for a lead status to be recorded.
  const completed = answeredCalls.filter((c) => c.leadStatus).length;

  // People by their latest call in the period that recorded a lead status.
  const latestStatus = new Map<string, string>();
  const dialedPeople = new Set<string>();
  const answeredPeople = new Set<string>();
  for (const c of outbound) {
    const person = c.phone ?? c.id;
    dialedPeople.add(person);
    if (c.outcome === "answered") answeredPeople.add(person);
  }
  for (const c of rows) if (c.leadStatus) latestStatus.set(c.phone ?? c.id, c.leadStatus);
  const people = (status: string) => [...latestStatus.values()].filter((s) => s === status).length;
  const hot = people("HOT");
  const warm = people("WARM");
  const cold = people("COLD");

  // Spend
  const creditsSpent = rows.reduce((sum, c) => sum + c.credits, 0);
  const llmCredits = rows.reduce((sum, c) => sum + (c.llmCredits ?? 0), 0);
  const voiceCredits = rows.reduce((sum, c) => sum + (c.callCredits ?? 0), 0);
  const sub = db.select().from(subscription).get();

  // Per day
  const byDay = new Map(range.days.map((day) => [day, { day, answered: 0, noAnswer: 0, failed: 0, credits: 0 }]));
  for (const c of rows) {
    const bucket = byDay.get(istDay(c.startedAt));
    if (!bucket) continue;
    bucket.credits += c.credits;
    if (c.direction === "inbound") continue;
    if (c.outcome === "answered") bucket.answered++;
    else if (c.outcome === "no_answer") bucket.noAnswer++;
    else if (c.outcome === "failed") bucket.failed++;
  }

  // Pickup rate by hour of the day (India time), outbound calls that have finished ringing.
  const byHour = new Map<number, { hour: number; placed: number; answered: number }>();
  for (const c of outbound) {
    if (c.outcome === "in_progress") continue;
    const hour = istHour(c.startedAt);
    const bucket = byHour.get(hour) ?? { hour, placed: 0, answered: 0 };
    bucket.placed++;
    if (c.outcome === "answered") bucket.answered++;
    byHour.set(hour, bucket);
  }
  const hours = [...byHour.values()].sort((a, b) => a.hour - b.hour);

  // Paid: payment links marked paid in the period.
  const paidRows = db
    .select({ phone: payments.phone, key: payments.rowKey, amountRs: payments.amountRs })
    .from(payments)
    .where(
      and(
        sql`lower(${payments.status}) = 'paid'`,
        gte(sql`coalesce(${payments.paidAt}, ${payments.created})`, range.from.getTime()),
        lt(sql`coalesce(${payments.paidAt}, ${payments.created})`, range.to.getTime()),
      ),
    )
    .all();
  const paid = new Set(paidRows.map((p) => p.phone ?? p.key)).size;
  const paidAmountRs = paidRows.reduce((sum, p) => sum + (p.amountRs ?? 0), 0);

  // Leads as they are in the sheet right now (not tied to the period).
  const inSheet = isNull(leads.removedFromSheetAt);
  const totalLeads = db.select({ n: count() }).from(leads).where(inSheet).get()?.n ?? 0;
  const statusCounts = db
    .select({ status: leads.status, n: count() })
    .from(leads)
    .where(inSheet)
    .groupBy(leads.status)
    .all();
  const queue = statusCounts
    .map((row) => ({ status: row.status ?? "(empty)", count: row.n }))
    .sort((a, b) => {
      const ia = QUEUE_ORDER.indexOf(a.status);
      const ib = QUEUE_ORDER.indexOf(b.status);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a.status.localeCompare(b.status);
    });
  for (const status of QUEUE_ORDER) if (!queue.some((q) => q.status === status)) queue.push({ status, count: 0 });
  queue.sort((a, b) => {
    const ia = QUEUE_ORDER.indexOf(a.status);
    const ib = QUEUE_ORDER.indexOf(b.status);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });

  // Action lists
  const leadColumns = {
    leadId: leads.leadId,
    name: leads.name,
    phone: leads.phone,
    lastCall: leads.lastCall,
    callbackText: leads.callbackText,
    callbackTime: leads.callbackTime,
    summary: leads.summary,
  };
  const waitingForCallback = and(inSheet, sql`(upper(${leads.status}) = 'CALLBACK' or upper(${leads.leadStatus}) = 'CALLBACK')`);
  const callbacks = db.select(leadColumns).from(leads).where(waitingForCallback).orderBy(asc(leads.lastCall)).limit(8).all();
  const callbackCount = db.select({ n: count() }).from(leads).where(waitingForCallback).get()?.n ?? 0;
  const isHot = and(inSheet, sql`upper(${leads.leadStatus}) = 'HOT'`);
  const hotLeads = db.select({ ...leadColumns, paymentStatus: leads.paymentStatus }).from(leads).where(isHot).orderBy(desc(leads.lastCall)).limit(8).all();
  const hotLeadCount = db.select({ n: count() }).from(leads).where(isHot).get()?.n ?? 0;
  const isOpen = sql`lower(coalesce(${followUps.status}, '')) not in ('answered', 'done', 'closed')`;
  const openFollowUps = db.select().from(followUps).where(isOpen).orderBy(desc(followUps.date)).limit(8).all();
  const openFollowUpCount = db.select({ n: count() }).from(followUps).where(isOpen).get()?.n ?? 0;

  return {
    tiles: { placed, answered, ringing, completed, hot, warm, cold, inbound, creditsSpent },
    plan: sub
      ? {
          tier: sub.tier,
          creditsUsed: sub.creditsUsed ?? 0,
          creditsLimit: sub.creditsLimit ?? 0,
          creditsLeft: Math.max(0, (sub.creditsLimit ?? 0) - (sub.creditsUsed ?? 0)),
          resetsAt: sub.resetsAt?.getTime() ?? null,
        }
      : null,
    spend: {
      creditsSpent,
      voiceCredits,
      llmCredits,
      // Credits of calls whose detailed charges are not known (for example, not fetched yet).
      otherCredits: Math.max(0, creditsSpent - voiceCredits - llmCredits),
      perCall: placed + inbound > 0 ? creditsSpent / (placed + inbound) : null,
      perAnswered: answered > 0 ? creditsSpent / answered : null,
      perHot: hot > 0 ? creditsSpent / hot : null,
    },
    days: [...byDay.values()],
    hours,
    funnel: [
      { stage: "Leads in sheet", value: totalLeads, note: "Everyone in the Leads tab today" },
      { stage: "Dialed", value: dialedPeople.size, note: "People called in this period" },
      { stage: "Answered", value: answeredPeople.size, note: "People who picked up" },
      { stage: "WARM or better", value: warm + hot, note: "WARM or HOT on their latest call" },
      { stage: "HOT", value: hot, note: "HOT on their latest call" },
      { stage: "Paid", value: paid, note: "People whose payment link was paid in this period" },
    ],
    paidAmountRs,
    queue,
    totalLeads,
    lists: { callbacks, callbackCount, hotLeads, hotLeadCount, openFollowUps, openFollowUpCount },
    hasCalls: rows.length > 0,
  };
}
