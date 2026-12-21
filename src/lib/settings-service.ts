import "server-only";
import fs from "node:fs";
import path from "node:path";
import { asc, eq, inArray, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { databasePath } from "@/db/client";
import { appsScriptConfig, lastKnownWrites, scriptAppendLeads, scriptSetSetting } from "@/sync/sheet/apps-script";
import { SheetConnectionError, fetchSheet, fetchTabAsShown, sheetConnected } from "@/sync/sheet/client";
import type { Cell, Rows } from "@/sync/sheet/parse";
import { createSheetWriter } from "@/sync/sheet/write";
import { CALL_SETTINGS, CALL_SETTING_BY_KEY, applyCallSettings, canonical, checkInput, locateSetting, type SettingChange } from "./call-settings";
import { rowsToCsv } from "./csv";
import { MAX_CSV_BYTES, MAX_CSV_ROWS, NEW_LEAD_STATUS, buildSheetRows, guessMapping, parseCsv, planImport, readExisting, summarise, TARGETS, type Mapping, type PlannedRow } from "./lead-import";
import { istDay } from "./range";

const { sheetSettings, leads, appConfig } = schema;

export const isSampleData = () => db.select().from(appConfig).where(eq(appConfig.key, "data_mode")).get()?.value === "sample";

/** Why the sheet cannot be changed right now, or null when it can. With sample data nothing is sent, so that is fine. */
export function sheetWriteBlocker(kind: "settings" | "leads" = "settings") {
  if (isSampleData()) return null;
  if (!sheetConnected()) return "The Google Sheet is not connected, so nothing can be saved to it. Connect it below first.";
  // Through the Apps Script the connection starts read-only; the owner switches writing on inside the script.
  if (appsScriptConfig() && lastKnownWrites()?.[kind] === false) {
    return kind === "settings"
      ? "The sheet connection is read-only for now, so call settings can be viewed here but not changed."
      : "The sheet connection is read-only for now, so a file can be checked here but leads cannot be added.";
  }
  return null;
}

// ------------------------------------------------------------ call settings

export function getSheetSettings() {
  const rows = db.select().from(sheetSettings).orderBy(asc(sheetSettings.key)).all();
  const byKey = new Map(rows.map((r) => [r.key.trim().toLowerCase(), r]));
  return {
    editable: CALL_SETTINGS.map((setting) => {
      const row = byKey.get(setting.key);
      return { setting, present: Boolean(row), value: row ? canonical(setting, row.value) : "" };
    }),
    others: rows.filter((r) => !CALL_SETTING_BY_KEY.has(r.key.trim().toLowerCase())),
  };
}

export type SaveSettingsResult = { ok: boolean; message: string };

export async function saveCallSettings(changes: SettingChange[]): Promise<SaveSettingsResult> {
  const label = (keys: string[]) => keys.map((k) => CALL_SETTING_BY_KEY.get(k)?.label ?? k).join(", ");
  const now = new Date();
  const store = (key: string, value: string) => db.update(sheetSettings).set({ value, syncedAt: now }).where(eq(sheetSettings.key, key)).run();

  if (isSampleData()) {
    for (const change of changes) {
      const setting = CALL_SETTING_BY_KEY.get(change.key);
      const checked = setting ? checkInput(setting, change.value) : { problem: "Unknown setting." };
      if ("problem" in checked) return { ok: false, message: checked.problem };
      store(change.key, checked.value);
    }
    return { ok: true, message: "Saved in the sample data only. Nothing was written to a Google Sheet." };
  }
  const blocker = sheetWriteBlocker();
  if (blocker) return { ok: false, message: blocker };
  try {
    // Read the tab as it is this second, then write only the changed cells.
    const live = (await fetchSheet(["Settings"])).tabs.Settings;
    if (!live) return { ok: false, message: 'The sheet has no "Settings" tab. Nothing was changed.' };
    const viaScript = appsScriptConfig() !== null;
    const writer = viaScript ? null : createSheetWriter();
    // Through the Apps Script a change names the setting, its row and the value it should still hold.
    const byCell = new Map(changes.map((c) => [locateSetting(live, c.key)?.cell, { key: c.key, current: locateSetting(live, c.key)?.current }]));
    const result = await applyCallSettings(live, changes, async (cell, value) => {
      if (writer) return writer.updateCell("Settings", cell, value);
      const target = byCell.get(cell);
      if (!target) throw new SheetConnectionError("That setting could not be found in the sheet. Nothing was changed.");
      const outcome = await scriptSetSetting({ key: target.key, row: Number(cell.replace(/^[A-Z]+/, "")), expected: target.current, value: value as string | number | boolean });
      if (outcome === "changed") throw new SheetConnectionError("Someone changed this setting in the sheet a moment ago. Nothing was saved for it. Sync, check the value, and save again.");
    });
    const saved = result.status === "changed_in_sheet" ? [] : result.saved;
    for (const key of saved) store(key, changes.find((c) => c.key === key)!.value);
    if (result.status === "saved") return { ok: true, message: saved.length ? `Saved to the sheet: ${label(saved)}.` : "Nothing needed changing." };
    if (result.status === "changed_in_sheet") {
      // Bring the newest values in, so the page shows them.
      for (const key of result.keys) {
        const found = locateSetting(live, key);
        if (found) store(key, String(found.current ?? ""));
      }
      return { ok: false, message: `Nothing was saved. Someone changed ${label(result.keys)} in the sheet since this page was loaded. The page now shows the newest values. Check them and save again.` };
    }
    return { ok: false, message: `${result.message}${saved.length ? ` Already saved before the problem: ${label(saved)}.` : ""}` };
  } catch (error) {
    return { ok: false, message: error instanceof SheetConnectionError ? error.message : "Google Sheets could not be reached. Nothing was changed by this try." };
  }
}

// ------------------------------------------------------------------ backups

const backupFolder = () => path.join(path.dirname(databasePath()), "backups");
const BACKUP_NAME = /^leads-[0-9]{4}-[0-9]{2}-[0-9]{2}-[0-9]{6}-[a-z-]+\.csv$/;
const LEAD_COLUMNS = ["lead_id", "name", "phone", "webinar_minutes", "consent", "status", "attempts", "next_call_time", "lead_status", "last_call", "conversation_id", "summary", "link_sent", "payment_status", "callback_time", "email"];

/** Saves a copy of the Leads tab as it is right now. Returns the file name and its contents. */
export async function createLeadsBackup(reason: "manual" | "before-import") {
  let rows: Rows;
  if (isSampleData() || !sheetConnected()) {
    // No sheet to read: back up the dashboard's own copy of the leads.
    const stored = db.select().from(leads).where(isNull(leads.removedFromSheetAt)).orderBy(asc(leads.sheetRow)).all();
    const when = (d: Date | null) => (d ? d.toISOString() : "");
    rows = [LEAD_COLUMNS, ...stored.map((l) => [l.leadId, l.name, l.phone, l.webinarMinutes, l.consent, l.status, l.attempts, when(l.nextCallTime), l.leadStatus, when(l.lastCall), l.conversationId, l.summary, l.linkSent, l.paymentStatus, l.callbackText ?? when(l.callbackTime), l.email])];
  } else {
    rows = await fetchTabAsShown("Leads");
  }
  const now = new Date();
  const time = new Date(now.getTime() + 5.5 * 3600 * 1000).toISOString().slice(11, 19).replace(/:/g, "");
  const name = `leads-${istDay(now)}-${time}-${reason}.csv`;
  const csv = rowsToCsv(rows);
  fs.mkdirSync(backupFolder(), { recursive: true });
  fs.writeFileSync(path.join(backupFolder(), name), csv, { mode: 0o600 });
  // Keep the newest 30.
  for (const old of listBackups().slice(30)) fs.rmSync(path.join(backupFolder(), old.name), { force: true });
  return { name, csv, rows: Math.max(0, rows.length) };
}

export function listBackups() {
  let names: string[] = [];
  try {
    names = fs.readdirSync(backupFolder()).filter((n) => BACKUP_NAME.test(n));
  } catch {
    // No backups yet.
  }
  return names
    .map((name) => {
      const stat = fs.statSync(path.join(backupFolder(), name));
      return { name, madeAt: stat.mtime, bytes: stat.size, beforeImport: name.includes("before-import") };
    })
    .sort((a, b) => b.madeAt.getTime() - a.madeAt.getTime());
}

export function readBackup(name: string) {
  if (!BACKUP_NAME.test(name)) return null;
  try {
    return fs.readFileSync(path.join(backupFolder(), name), "utf8");
  } catch {
    return null;
  }
}

// -------------------------------------------------------------- lead upload

type LeadsTab = { header: string[]; headerRow: number; data: Cell[][] };

/** The Leads tab as it is right now (or the dashboard's copy, with sample data). */
async function currentLeads(): Promise<LeadsTab> {
  if (isSampleData()) {
    const stored = db.select({ leadId: leads.leadId, phone: leads.phone }).from(leads).where(isNull(leads.removedFromSheetAt)).all();
    return { header: LEAD_COLUMNS, headerRow: 3, data: stored.map((l) => [l.leadId, "", l.phone]) };
  }
  if (!sheetConnected()) throw new SheetConnectionError("The Google Sheet is not connected, so leads cannot be checked against it or added to it.");
  const rows = (await fetchSheet(["Leads"])).tabs.Leads;
  if (!rows) throw new SheetConnectionError('The sheet has no "Leads" tab.');
  const headerIndex = rows.slice(0, 15).findIndex((row) => {
    const cells = (row ?? []).map((c) => String(c ?? "").trim().toLowerCase());
    return cells.includes("lead_id") && cells.includes("phone") && cells.includes("status");
  });
  if (headerIndex === -1) throw new SheetConnectionError('The "Leads" tab has no header row with lead_id, phone and status.');
  const header = rows[headerIndex].map((h) => String(h ?? "").trim());
  if (header[0] === "") throw new SheetConnectionError('The "Leads" table does not start in column A, so rows cannot be added safely. Nothing was changed.');
  const data = rows.slice(headerIndex + 1).filter((r) => (r ?? []).some((c) => String(c ?? "").trim() !== ""));
  return { header, headerRow: headerIndex + 1, data };
}

export type ImportPreview = {
  status: "preview";
  headers: string[];
  mapping: Mapping;
  summary: ReturnType<typeof summarise>;
  /** New leads first rows, then every flagged row (capped), for the on-screen check. */
  newRows: PlannedRow[];
  flagged: PlannedRow[];
  flaggedHidden: number;
  missingColumns: string[];
  notes: string[];
};
export type ImportOutcome = ImportPreview | { status: "problem"; message: string } | { status: "done"; message: string; added: number; backup: string } | (Omit<ImportPreview, "status"> & { status: "changed"; message: string });

function readFile(csvText: string, wanted?: Partial<Mapping>) {
  if (Buffer.byteLength(csvText, "utf8") > MAX_CSV_BYTES) return { problem: "This file is larger than 5 MB. Split it into smaller files." } as const;
  const rows = parseCsv(csvText);
  if (rows.length < 2) return { problem: "The file needs a header row and at least one lead below it." } as const;
  if (rows.length - 1 > MAX_CSV_ROWS) return { problem: `This file has more than ${MAX_CSV_ROWS.toLocaleString("en-IN")} leads. Split it into smaller files.` } as const;
  const headers = rows[0].map((h, i) => h.trim() || `Column ${i + 1}`);
  const mapping = guessMapping(headers);
  for (const target of TARGETS) {
    const chosen = wanted?.[target.key];
    if (typeof chosen === "number" && Number.isInteger(chosen) && chosen >= -1 && chosen < headers.length) mapping[target.key] = chosen;
  }
  return { rows, headers, mapping } as const;
}

function describe(file: { rows: string[][]; headers: string[]; mapping: Mapping }, tab: LeadsTab) {
  const planned = planImport(file.rows, file.mapping, readExisting(tab.header, tab.data));
  const lookup = tab.header.map((h) => h.toLowerCase());
  const flagged = planned.filter((r) => r.result !== "new");
  const notes: string[] = [];
  if (file.mapping.lead_id === -1) notes.push("The file has no lead ID column, so new leads continue the numbering after the highest ID in the sheet.");
  if (file.mapping.consent === -1) notes.push("The file has no consent column, so consent is left empty for these leads.");
  return {
    planned,
    preview: {
      headers: file.headers,
      mapping: file.mapping,
      summary: summarise(planned),
      newRows: planned.filter((r) => r.result === "new").slice(0, 10),
      flagged: flagged.slice(0, 200),
      flaggedHidden: Math.max(0, flagged.length - 200),
      // Mapped columns the sheet has no place for.
      missingColumns: TARGETS.filter((t) => file.mapping[t.key] >= 0 && !lookup.includes(t.key)).map((t) => t.label),
      notes,
    },
  };
}

export async function previewImport(csvText: string, wanted?: Partial<Mapping>): Promise<ImportOutcome> {
  const file = readFile(csvText, wanted);
  if ("problem" in file) return { status: "problem", message: file.problem! };
  if (file.mapping.phone === -1) {
    return { status: "preview", headers: file.headers, mapping: file.mapping, summary: { total: file.rows.length - 1, new: 0, duplicate: 0, invalid: 0 }, newRows: [], flagged: [], flaggedHidden: 0, missingColumns: [], notes: ["Choose which column holds the phone number to continue."] };
  }
  try {
    return { status: "preview", ...describe(file, await currentLeads()).preview };
  } catch (error) {
    return { status: "problem", message: error instanceof SheetConnectionError ? error.message : "Google Sheets could not be reached, so the file could not be checked against your leads." };
  }
}

/** Adds the new leads. Runs only after the person has seen the summary and confirmed it. */
export async function confirmImport(csvText: string, wanted: Partial<Mapping>, expected: { new: number; duplicate: number; invalid: number }): Promise<ImportOutcome> {
  const file = readFile(csvText, wanted);
  if ("problem" in file) return { status: "problem", message: file.problem! };
  if (file.mapping.phone === -1) return { status: "problem", message: "Choose which column holds the phone number." };
  const sample = isSampleData();
  try {
    // Check against the sheet as it is this second, not as it was at preview time.
    const tab = await currentLeads();
    const { planned, preview } = describe(file, tab);
    const s = preview.summary;
    if (s.new !== expected.new || s.duplicate !== expected.duplicate || s.invalid !== expected.invalid) {
      return { ...preview, status: "changed", message: "Nothing was added. The Leads tab changed since the summary was shown, so the numbers are different now. Check the new summary and confirm again." };
    }
    if (s.new === 0) return { status: "problem", message: "There are no new leads to add in this file." };
    const backup = await createLeadsBackup("before-import");
    const rows = buildSheetRows(planned, tab.header, tab.data.slice(-200));
    if (!sample) {
      if (appsScriptConfig()) await scriptAppendLeads(tab.header, rows as (string | number | boolean | null)[][]);
      else await createSheetWriter().appendRows("Leads", `A${tab.headerRow}`, rows);
    }

    // Show them in the dashboard straight away. The next sync fills in the rest.
    const now = new Date();
    const fresh = planned.filter((r) => r.result === "new");
    const known = new Set(fresh.length ? db.select({ id: leads.leadId }).from(leads).where(inArray(leads.leadId, fresh.map((r) => r.leadId).slice(0, 900))).all().map((l) => l.id) : []);
    const insert = fresh.filter((r) => !known.has(r.leadId)).map((r) => ({
      leadId: r.leadId, name: r.name || null, phone: r.phone, email: r.email || null, consent: r.consent || null,
      webinarMinutes: r.webinarMinutes ? Math.round(Number(r.webinarMinutes)) : null, status: NEW_LEAD_STATUS, attempts: 0, firstSeenAt: now, syncedAt: now,
    }));
    for (let i = 0; i < insert.length; i += 200) db.insert(leads).values(insert.slice(i, i + 200)).onConflictDoNothing().run();
    return {
      status: "done",
      added: s.new,
      backup: backup.name,
      message: sample
        ? `Added ${s.new} leads to the sample data only, with status ${NEW_LEAD_STATUS}. Nothing was written to a Google Sheet.`
        : `Added ${s.new} leads to the end of the Leads tab with status ${NEW_LEAD_STATUS}. Nothing is dialed until you release them in the sheet. A backup was saved first.`,
    };
  } catch (error) {
    return { status: "problem", message: error instanceof SheetConnectionError ? error.message : "Google Sheets could not be reached. Check the Leads tab before trying again, in case some rows were added." };
  }
}
