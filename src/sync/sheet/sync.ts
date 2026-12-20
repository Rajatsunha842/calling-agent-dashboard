import { and, isNull, notInArray } from "drizzle-orm";
import type { Db } from "../../db/client";
import * as s from "../../db/schema";
import { chunk, switchToLiveData, takeNewValues } from "../store-helpers";
import { fetchSheet, type SheetSnapshot } from "./client";
import {
  SheetFormatError,
  parseCallAnswers,
  parseFollowUps,
  parseLeads,
  parsePayments,
  parseSettings,
  parseSheetCalls,
} from "./parse";

/** Tabs the dashboard cannot work without, then the optional ones. */
const REQUIRED_TABS = ["Leads", "Call Answers", "Follow-ups", "Settings"] as const;
const OPTIONAL_TABS = ["Calls", "Payments"] as const;
export const SHEET_TABS = [...REQUIRED_TABS, ...OPTIONAL_TABS];

export type SheetSyncOutcome = { ok: boolean; message: string };

/** Reads the sheet (read only) and stores a copy. */
export async function syncSheet(db: Db): Promise<SheetSyncOutcome> {
  const snapshot = await fetchSheet(SHEET_TABS);
  return storeSheet(db, snapshot, new Date());
}

/** Split out from `syncSheet` so it can be tested without Google. */
export function storeSheet(db: Db, snapshot: SheetSnapshot, now: Date): SheetSyncOutcome {
  const { tabs, timeZone } = snapshot;
  const problems: string[] = [];
  const notes: string[] = [];
  const counts: string[] = [];

  function read<T>(tab: string, required: boolean, parse: () => T): T | null {
    if (!(tab in tabs)) {
      if (required) problems.push(`The "${tab}" tab was not found in the sheet.`);
      return null;
    }
    try {
      return parse();
    } catch (error) {
      if (error instanceof SheetFormatError) {
        problems.push(error.message);
        return null;
      }
      throw error;
    }
  }

  const leads = read("Leads", true, () => parseLeads(tabs["Leads"], timeZone));
  const answers = read("Call Answers", true, () => parseCallAnswers(tabs["Call Answers"], timeZone));
  const followUps = read("Follow-ups", true, () => parseFollowUps(tabs["Follow-ups"], timeZone));
  const settings = read("Settings", true, () => parseSettings(tabs["Settings"]));
  const sheetCalls = read("Calls", false, () => parseSheetCalls(tabs["Calls"], timeZone));
  const payments = read("Payments", false, () => parsePayments(tabs["Payments"], timeZone));

  if (leads?.duplicates) notes.push(`${leads.duplicates} row(s) in Leads repeat a lead_id and were skipped.`);
  if (leads?.withoutId) notes.push(`${leads.withoutId} row(s) in Leads have no lead_id and were skipped.`);

  db.transaction((tx) => {
    switchToLiveData(tx);

    if (leads) {
      const rows = leads.leads.map((lead) => ({ ...lead, firstSeenAt: now, syncedAt: now, removedFromSheetAt: null }));
      for (const part of chunk(rows, 200)) {
        tx.insert(s.leads)
          .values(part)
          .onConflictDoUpdate({ target: s.leads.leadId, set: takeNewValues(s.leads, ["id", "leadId", "firstSeenAt"]) })
          .run();
      }
      // Leads that left the sheet are kept, with a note of when they disappeared.
      const ids = rows.map((r) => r.leadId);
      const gone = tx
        .update(s.leads)
        .set({ removedFromSheetAt: now })
        .where(and(isNull(s.leads.removedFromSheetAt), ids.length ? notInArray(s.leads.leadId, ids) : undefined))
        .run();
      counts.push(`${rows.length} leads`);
      if (gone.changes > 0) counts.push(`${gone.changes} no longer in the sheet`);
    }

    if (answers) {
      tx.delete(s.callAnswers).run();
      for (const part of chunk(answers, 200)) {
        tx.insert(s.callAnswers).values(part.map((row) => ({ ...row, syncedAt: now }))).run();
      }
      counts.push(`${answers.length} call answers`);
    }

    if (followUps) {
      tx.delete(s.followUps).run();
      for (const part of chunk(followUps, 200)) {
        tx.insert(s.followUps).values(part.map((row) => ({ ...row, syncedAt: now }))).run();
      }
      counts.push(`${followUps.length} follow-ups`);
    }

    if (settings) {
      tx.delete(s.sheetSettings).run();
      if (settings.length) tx.insert(s.sheetSettings).values(settings.map((row) => ({ ...row, syncedAt: now }))).run();
      counts.push(`${settings.length} settings`);
    }

    if (sheetCalls) {
      for (const part of chunk(sheetCalls, 200)) {
        tx.insert(s.sheetCalls)
          .values(part.map((row) => ({ ...row, syncedAt: now })))
          .onConflictDoUpdate({ target: s.sheetCalls.rowKey, set: takeNewValues(s.sheetCalls, ["rowKey"]) })
          .run();
      }
      counts.push(`${sheetCalls.length} call rows`);
    }

    if (payments) {
      for (const part of chunk(payments, 200)) {
        tx.insert(s.payments)
          .values(part.map((row) => ({ ...row, syncedAt: now })))
          .onConflictDoUpdate({ target: s.payments.rowKey, set: takeNewValues(s.payments, ["rowKey"]) })
          .run();
      }
      counts.push(`${payments.length} payments`);
    }
  });

  const summary = counts.length ? `Read ${counts.join(", ")}.` : "Nothing could be read.";
  return { ok: problems.length === 0, message: [summary, ...problems, ...notes].join(" ") };
}
