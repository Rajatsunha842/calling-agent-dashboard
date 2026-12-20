/**
 * The only file that can change the Google Sheet. It has exactly two
 * actions, matching the two places the dashboard may write:
 *
 *   updateCell   one value in the Settings tab
 *                (PUT spreadsheets.values.update, valueInputOption=RAW)
 *   appendRows   new rows at the end of the Leads tab
 *                (POST spreadsheets.values.append, insertDataOption=INSERT_ROWS,
 *                 which adds rows and can never overwrite an existing one)
 *
 * There is no delete and no way to change an existing lead row. Both run
 * only after a person confirms in the dashboard. Endpoints checked against
 * Google's API definition for Sheets v4.
 */
import { SheetConnectionError, accessToken, sheetConfig, sheetsApi } from "./client";

const WRITE_SCOPE = "https://www.googleapis.com/auth/spreadsheets";
export type CellValue = string | number | boolean;

const quoteTab = (tab: string) => `'${tab.replace(/'/g, "''")}'`;

async function send(method: "PUT" | "POST", path: string, body: unknown) {
  const config = sheetConfig();
  if (!config) throw new SheetConnectionError("The Google Sheet is not connected yet.");
  const token = await accessToken(config.email, config.privateKey, WRITE_SCOPE);
  const response = await fetch(`${sheetsApi()}/${encodeURIComponent(config.sheetId)}/${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  });
  if (response.status === 403) {
    throw new SheetConnectionError(
      `Google did not allow the change. Open the sheet's Share box and give ${config.email} the "Editor" role (it only has "Viewer" now), then try again.`,
    );
  }
  if (response.status === 404) throw new SheetConnectionError("Google could not find the sheet. Check the sheet ID.");
  if (!response.ok) throw new SheetConnectionError(`Google Sheets refused the change (${response.status}).`);
  return (await response.json()) as Record<string, unknown>;
}

export type SheetWriter = {
  updateCell: (tab: string, cell: string, value: CellValue) => Promise<void>;
  appendRows: (tab: string, anchor: string, rows: CellValue[][]) => Promise<{ updatedRange: string | null }>;
};

export function createSheetWriter(): SheetWriter {
  return {
    async updateCell(tab, cell, value) {
      if (!/^[A-Z]{1,3}[0-9]+$/.test(cell)) throw new SheetConnectionError("That is not a single cell.");
      const range = encodeURIComponent(`${quoteTab(tab)}!${cell}`);
      await send("PUT", `values/${range}?valueInputOption=RAW`, { values: [[value]] });
    },
    async appendRows(tab, anchor, rows) {
      const range = encodeURIComponent(`${quoteTab(tab)}!${anchor}`);
      const answer = await send("POST", `values/${range}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, { majorDimension: "ROWS", values: rows });
      return { updatedRange: ((answer.updates as { updatedRange?: string } | undefined)?.updatedRange ?? null) as string | null };
    },
  };
}
