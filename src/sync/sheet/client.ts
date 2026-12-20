/**
 * Read-only access to the Google Sheet through a service account.
 * Only GET requests are made here, with the read-only permission.
 *
 * API reference: Google Sheets API v4, spreadsheets.get and
 * spreadsheets.values.batchGet.
 */
import { SignJWT, importPKCS8 } from "jose";
import type { Rows } from "./parse";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const READ_ONLY_SCOPE = "https://www.googleapis.com/auth/spreadsheets.readonly";
const API = "https://sheets.googleapis.com/v4/spreadsheets";

export class SheetConnectionError extends Error {}

export function sheetConfig() {
  const sheetId = process.env.GOOGLE_SHEET_ID?.trim();
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim();
  // .env files hold the key on one line with "\n" markers.
  const privateKey = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.replace(/\\n/g, "\n").trim();
  if (!sheetId || !email || !privateKey) return null;
  return { sheetId, email, privateKey };
}

let cachedToken: { value: string; expiresAt: number; email: string } | null = null;

async function accessToken(email: string, privateKey: string) {
  if (cachedToken && cachedToken.email === email && cachedToken.expiresAt > Date.now() + 60_000) {
    return cachedToken.value;
  }
  let assertion: string;
  try {
    const key = await importPKCS8(privateKey, "RS256");
    assertion = await new SignJWT({ scope: READ_ONLY_SCOPE })
      .setProtectedHeader({ alg: "RS256", typ: "JWT" })
      .setIssuer(email)
      .setAudience(TOKEN_URL)
      .setIssuedAt()
      .setExpirationTime("55m")
      .sign(key);
  } catch {
    throw new SheetConnectionError(
      "The Google service account key in .env could not be read. Copy private_key from the JSON file again, including the BEGIN and END lines.",
    );
  }
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    throw new SheetConnectionError(
      `Google did not accept the service account (${response.status}). Check GOOGLE_SERVICE_ACCOUNT_EMAIL and the key in .env.`,
    );
  }
  const body = (await response.json()) as { access_token: string; expires_in: number };
  cachedToken = { value: body.access_token, expiresAt: Date.now() + body.expires_in * 1000, email };
  return cachedToken.value;
}

async function get<T>(url: string, token: string): Promise<T> {
  const response = await fetch(url, {
    headers: { authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(30_000),
  });
  if (response.status === 403) {
    throw new SheetConnectionError(
      "Google refused access to the sheet. Share the sheet with the service account's email address, and check that the Google Sheets API is enabled.",
    );
  }
  if (response.status === 404) {
    throw new SheetConnectionError("Google could not find the sheet. Check GOOGLE_SHEET_ID in .env.");
  }
  if (!response.ok) throw new SheetConnectionError(`Google Sheets answered with an error (${response.status}).`);
  return (await response.json()) as T;
}

export type SheetSnapshot = {
  title: string;
  /** The spreadsheet's own time zone. Date cells are in this zone. */
  timeZone: string;
  tabNames: string[];
  /** Raw rows of each requested tab that exists. */
  tabs: Record<string, Rows>;
};

/** Reads the requested tabs in one go. Tabs that do not exist are left out. */
export async function fetchSheet(wantedTabs: string[]): Promise<SheetSnapshot> {
  const config = sheetConfig();
  if (!config) throw new SheetConnectionError("The Google Sheet is not connected yet.");
  const token = await accessToken(config.email, config.privateKey);
  const base = `${API}/${encodeURIComponent(config.sheetId)}`;

  const meta = await get<{
    properties: { title: string; timeZone: string };
    sheets: { properties: { title: string } }[];
  }>(`${base}?fields=properties.title,properties.timeZone,sheets.properties.title`, token);
  const tabNames = meta.sheets.map((s) => s.properties.title);
  const present = wantedTabs.filter((tab) => tabNames.includes(tab));

  const tabs: Record<string, Rows> = {};
  if (present.length > 0) {
    const query = new URLSearchParams({
      // Raw values: dates arrive as serial numbers, numbers as numbers.
      valueRenderOption: "UNFORMATTED_VALUE",
      dateTimeRenderOption: "SERIAL_NUMBER",
      majorDimension: "ROWS",
    });
    for (const tab of present) query.append("ranges", `'${tab.replace(/'/g, "''")}'`);
    const data = await get<{ valueRanges: { values?: Rows }[] }>(`${base}/values:batchGet?${query}`, token);
    present.forEach((tab, i) => {
      tabs[tab] = data.valueRanges[i]?.values ?? [];
    });
  }
  return { title: meta.properties.title, timeZone: meta.properties.timeZone, tabNames, tabs };
}
