/**
 * Access to the Google Sheet through the owner's Apps Script web app
 * (apps-script/Code.gs). Used when a service account is not allowed.
 *
 * The link and the secret stay on the server. The secret travels in the
 * request body, never in the address. Reads are retried; writes never are.
 */
import { SheetConnectionError } from "./errors";
import type { Cell, Rows } from "./parse";

export function appsScriptConfig() {
  const url = process.env.APPS_SCRIPT_URL?.trim();
  const secret = process.env.APPS_SCRIPT_SECRET?.trim();
  return url && secret ? { url, secret } : null;
}

export type ScriptStatus = { title: string; timeZone: string; tabNames: string[]; writes: { settings: boolean; leads: boolean }; pageSize: number };

// What the script last said about writing, so pages can say "read-only" without asking Google each time.
const memory = globalThis as unknown as { __scriptWrites?: ScriptStatus["writes"] };
export const lastKnownWrites = () => memory.__scriptWrites ?? null;

// The automated tests shorten the wait. Leave APPS_SCRIPT_TIMEOUT_MS unset otherwise.
const timeout = (normal: number) => Number(process.env.APPS_SCRIPT_TIMEOUT_MS) || normal;

const SLOW = "Google took too long to answer. Nothing was changed by this try. Try again in a minute.";
const BLOCKED =
  'Google showed a sign-in or error page instead of data. Check that the Apps Script is deployed as a web app with "Who has access" set to "Anyone", and that the link ends in /exec.';

function problemFor(code: string, tab?: string) {
  switch (code) {
    case "bad_secret":
      return "The secret does not match the one saved in the Apps Script. Copy it again from Script Properties (DASHBOARD_SECRET) and save it here.";
    case "not_set_up":
      return "The Apps Script is not finished: it needs SHEET_ID and a DASHBOARD_SECRET of at least 32 characters in Script Properties.";
    case "no_sheet":
      return "The Apps Script could not open the sheet. Check SHEET_ID in Script Properties, and that the Google account that owns the script can open the sheet.";
    case "no_tab":
      return `The sheet has no tab named "${tab ?? "that"}".`;
    case "writes_off":
      return "The sheet connection is read-only: writing is switched off in the Apps Script. Nothing was changed.";
    case "changed":
      return "CHANGED";
    case "moved":
      return "The Settings tab was rearranged since the dashboard last read it. Nothing was changed. Sync, then try again.";
    case "layout_changed":
      return "The columns of the Leads tab are different from what the dashboard read a moment ago. Nothing was added. Sync, then try again.";
    default:
      return "The Apps Script could not do this. Nothing was changed.";
  }
}

type Answer = { ok?: boolean; code?: string; tab?: string } & Record<string, unknown>;

async function once(body: Record<string, unknown>, timeoutMs: number): Promise<Answer> {
  const config = appsScriptConfig();
  if (!config) throw new SheetConnectionError("The Google Sheet is not connected yet.");
  let response: Response;
  try {
    // Apps Script answers a POST with a redirect to a one-time address; following it fetches the reply.
    response = await fetch(config.url, {
      method: "POST",
      redirect: "follow",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...body, secret: config.secret }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    throw Object.assign(new SheetConnectionError(name === "TimeoutError" || name === "AbortError" ? SLOW : "Google could not be reached. Check the internet connection of the server."), { retry: true });
  }
  if (response.status === 404) throw new SheetConnectionError("Google could not find a web app at that link. Copy the web app link again from the Apps Script (Deploy, Manage deployments).");
  if (response.status === 401 || response.status === 403) throw new SheetConnectionError(BLOCKED);
  if (response.status >= 500 || response.status === 429) throw Object.assign(new SheetConnectionError(`Google answered with a temporary error (${response.status}).`), { retry: true });
  const text = await response.text();
  let answer: Answer;
  try {
    answer = JSON.parse(text) as Answer;
  } catch {
    throw new SheetConnectionError(BLOCKED);
  }
  if (!answer || typeof answer !== "object") throw new SheetConnectionError(BLOCKED);
  return answer;
}

/** Reads may be tried again after a slow or failed reply. */
async function read(body: Record<string, unknown>): Promise<Answer> {
  let last: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, attempt * 1500));
    try {
      const answer = await once(body, timeout(60_000));
      if (answer.ok) return answer;
      throw new SheetConnectionError(problemFor(String(answer.code), typeof answer.tab === "string" ? answer.tab : undefined));
    } catch (error) {
      last = error;
      if (!(error instanceof SheetConnectionError) || !(error as { retry?: boolean }).retry) throw error;
    }
  }
  throw last;
}

/** A write is sent once. If the reply is lost, the person is told to check the sheet; it is never repeated by itself. */
async function write(body: Record<string, unknown>): Promise<Answer> {
  try {
    return await once(body, timeout(120_000));
  } catch (error) {
    if (error instanceof SheetConnectionError && (error as { retry?: boolean }).retry) {
      throw new SheetConnectionError("Google did not confirm the change, so it may or may not have been saved. Check the sheet before trying again. The dashboard does not repeat a change by itself.");
    }
    throw error;
  }
}

export async function scriptStatus(): Promise<ScriptStatus> {
  const answer = await read({ action: "status" });
  const writes = (answer.writes ?? {}) as Partial<ScriptStatus["writes"]>;
  const status: ScriptStatus = {
    title: String(answer.title ?? "the sheet"),
    timeZone: String(answer.timeZone ?? "Asia/Kolkata"),
    tabNames: Array.isArray(answer.tabNames) ? answer.tabNames.map(String) : [],
    writes: { settings: writes.settings === true, leads: writes.leads === true },
    pageSize: Math.min(2000, Math.max(50, Number(answer.pageSize) || 2000)),
  };
  memory.__scriptWrites = status.writes;
  return status;
}

/** One whole tab, asked for in pages. If the tab grows or shrinks while reading, it is read again from the top. */
async function readTab(tab: string, pageSize: number, shown: boolean): Promise<Rows> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const rows: Rows = [];
    let total: number | null = null;
    let steady = true;
    for (let start = 1; total === null || start <= total; start += pageSize) {
      const page = await read({ action: "read", tab, start, limit: pageSize, ...(shown ? { shown: true } : {}) });
      const pageRows = Array.isArray(page.rows) ? (page.rows as Rows) : [];
      if (Array.isArray(page.rowNumbers)) {
        // The Settings tab: only some rows are sent, each with its real row number.
        const numbers = page.rowNumbers as number[];
        const sparse: Rows = [];
        numbers.forEach((n, i) => {
          while (sparse.length < n - 1) sparse.push([]);
          sparse[n - 1] = (pageRows[i] ?? []) as Cell[];
        });
        return sparse;
      }
      const now = Number(page.total) || 0;
      if (total !== null && now !== total) {
        steady = false;
        break;
      }
      total = now;
      rows.push(...pageRows);
      if (pageRows.length === 0) break;
    }
    if (steady) return rows;
  }
  throw new SheetConnectionError(`The "${tab}" tab kept changing while it was being read. Try again in a minute.`);
}

export async function fetchSheetViaScript(wantedTabs: string[]) {
  const status = await scriptStatus();
  const tabs: Record<string, Rows> = {};
  for (const tab of wantedTabs.filter((t) => status.tabNames.includes(t))) tabs[tab] = await readTab(tab, status.pageSize, false);
  return { title: status.title, timeZone: status.timeZone, tabNames: status.tabNames, tabs };
}

export async function fetchTabAsShownViaScript(tab: string): Promise<Rows> {
  const status = await scriptStatus();
  if (!status.tabNames.includes(tab)) throw new SheetConnectionError(`The sheet has no tab named "${tab}".`);
  return readTab(tab, status.pageSize, true);
}

/** Changes one call setting. Returns "changed" when the sheet no longer holds what the person saw. */
export async function scriptSetSetting(change: { key: string; row: number; expected: Cell; value: string | number | boolean }): Promise<"saved" | "changed"> {
  const answer = await write({ action: "set_setting", key: change.key, row: change.row, expected: change.expected ?? "", value: change.value });
  if (answer.ok) return "saved";
  if (answer.code === "changed") return "changed";
  throw new SheetConnectionError(problemFor(String(answer.code), "Settings"));
}

/** Adds lead rows at the end of the Leads tab. The script forces status HOLD. */
export async function scriptAppendLeads(header: string[], rows: (string | number | boolean | null)[][]): Promise<number> {
  const answer = await write({ action: "append_leads", header, rows });
  if (answer.ok) return Number(answer.added) || 0;
  throw new SheetConnectionError(problemFor(String(answer.code), "Leads"));
}
