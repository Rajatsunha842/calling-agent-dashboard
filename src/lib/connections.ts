import "server-only";
import { createElevenLabsApi, elevenLabsConfig, ElevenLabsError } from "@/sync/elevenlabs/client";
import { appsScriptConfig, scriptStatus } from "@/sync/sheet/apps-script";
import { SheetConnectionError, fetchSheet, forgetSheetLogin, sheetConfig } from "@/sync/sheet/client";
import { saveEnvValues } from "./env-file";

const SHEET_TABS = ["Leads", "Call Answers", "Follow-ups", "Settings"];

/** What is connected, without ever revealing a key. */
export function connectionStatus() {
  const key = process.env.ELEVENLABS_API_KEY?.trim() ?? "";
  return {
    elevenLabs: { set: key !== "", hint: key.length >= 8 ? `ends in ${key.slice(-4)}` : key ? "set" : "" },
    // Only whether each is saved. The link and the secret themselves never leave the server.
    appsScript: { linkSet: Boolean(process.env.APPS_SCRIPT_URL?.trim()), secretSet: Boolean(process.env.APPS_SCRIPT_SECRET?.trim()) },
    sheet: {
      sheetId: process.env.GOOGLE_SHEET_ID?.trim() ?? "",
      serviceAccount: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim() ?? "",
      keySet: Boolean(process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.trim()),
      ready: sheetConfig() !== null,
    },
  };
}

export type TestResult = { ok: boolean; message: string };

export async function testElevenLabs(): Promise<TestResult> {
  if (!elevenLabsConfig()) return { ok: false, message: "No ElevenLabs key is saved yet." };
  try {
    const sub = await createElevenLabsApi().get<{ tier?: string; character_count?: number; character_limit?: number }>("/v1/user/subscription");
    const used = sub.character_count ?? 0;
    const limit = sub.character_limit ?? 0;
    return { ok: true, message: `Connected. Plan: ${sub.tier ?? "unknown"}. ${Math.max(0, limit - used).toLocaleString("en-IN")} of ${limit.toLocaleString("en-IN")} credits left.` };
  } catch (error) {
    return { ok: false, message: error instanceof ElevenLabsError ? error.message : "ElevenLabs could not be reached. Check the internet connection of the server." };
  }
}

/** Checks the Apps Script web app: the link, the secret, and that the needed tabs are there. Reads only. */
export async function testAppsScript(): Promise<TestResult> {
  const saved = connectionStatus().appsScript;
  if (!saved.linkSet) return { ok: false, message: "No Apps Script link is saved yet." };
  if (!saved.secretSet) return { ok: false, message: "No secret is saved yet." };
  try {
    const status = await scriptStatus();
    const missing = SHEET_TABS.filter((tab) => !status.tabNames.includes(tab));
    if (missing.length) return { ok: false, message: `Connected to "${status.title}", but it has no tab named ${missing.join(", ")}.` };
    const writing = status.writes.settings || status.writes.leads ? `Writing is switched on for: ${[status.writes.settings ? "call settings" : "", status.writes.leads ? "adding leads" : ""].filter(Boolean).join(" and ")}.` : "The connection is read-only: the dashboard cannot change the sheet.";
    return { ok: true, message: `Connected to "${status.title}" and all the needed tabs are there. ${writing}` };
  } catch (error) {
    return { ok: false, message: error instanceof SheetConnectionError ? error.message : "Google could not be reached. Check the internet connection of the server." };
  }
}

const SCRIPT_LINK = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,200}\/exec$/;

export function saveAppsScriptLink(raw: string): TestResult {
  const link = raw.trim();
  // A link from a stand-in server is accepted only while the automated tests run.
  const forTests = process.env.APPS_SCRIPT_ALLOW_ANY_LINK === "1" && /^http:\/\/127\.0\.0\.1:\d+\//.test(link);
  if (!SCRIPT_LINK.test(link) && !forTests) {
    return { ok: false, message: "That is not a web app link. It starts with https://script.google.com/macros/s/ and ends in /exec. Copy it from the Apps Script: Deploy, then Manage deployments." };
  }
  try {
    saveEnvValues({ APPS_SCRIPT_URL: link });
  } catch (error) {
    return { ok: false, message: (error as Error).message };
  }
  return { ok: true, message: "Link saved on the server. Save the secret too, then press Test." };
}

export function saveAppsScriptSecret(raw: string): TestResult {
  const secret = raw.trim();
  if (secret.length < 32 || secret.length > 200 || /\s/.test(secret)) return { ok: false, message: "The secret must be one piece of text of at least 32 characters, with no spaces. Copy it from Script Properties (DASHBOARD_SECRET)." };
  try {
    saveEnvValues({ APPS_SCRIPT_SECRET: secret });
  } catch (error) {
    return { ok: false, message: (error as Error).message };
  }
  return { ok: true, message: "Secret saved on the server. It is never shown again. Press Test to check it." };
}

export async function testSheet(): Promise<TestResult> {
  if (appsScriptConfig()) return testAppsScript();
  const status = connectionStatus().sheet;
  if (!status.sheetId) return { ok: false, message: "No sheet ID is saved yet." };
  if (!status.ready) return { ok: false, message: "The Google service account is not set up yet. Paste its JSON key file below." };
  try {
    const sheet = await fetchSheet([]);
    const missing = SHEET_TABS.filter((tab) => !sheet.tabNames.includes(tab));
    if (missing.length) return { ok: false, message: `Connected to "${sheet.title}", but it has no tab named ${missing.join(", ")}.` };
    return { ok: true, message: `Connected to "${sheet.title}" and all the needed tabs are there. This checks reading only: saving settings and adding leads also needs the service account to be an Editor of the sheet.` };
  } catch (error) {
    return { ok: false, message: error instanceof SheetConnectionError ? error.message : "Google Sheets could not be reached. Check the internet connection of the server." };
  }
}

export function saveElevenLabsKey(raw: string): TestResult {
  const key = raw.trim();
  if (!/^[A-Za-z0-9_\-]{20,200}$/.test(key)) return { ok: false, message: "That does not look like an ElevenLabs API key. Copy it again from ElevenLabs, with no spaces." };
  try {
    saveEnvValues({ ELEVENLABS_API_KEY: key });
  } catch (error) {
    return { ok: false, message: (error as Error).message };
  }
  return { ok: true, message: "Key saved on the server. Press Test to check it." };
}

/** Accepts the sheet's ID or its whole address. */
export function saveSheetId(raw: string): TestResult {
  const text = raw.trim();
  const id = /\/spreadsheets\/d\/([A-Za-z0-9_-]+)/.exec(text)?.[1] ?? text;
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(id)) return { ok: false, message: "That does not look like a Google Sheet ID. Paste the sheet's address from the browser, or the long ID inside it." };
  try {
    saveEnvValues({ GOOGLE_SHEET_ID: id });
  } catch (error) {
    return { ok: false, message: (error as Error).message };
  }
  return { ok: true, message: "Sheet ID saved on the server. Press Test to check it." };
}

/** Takes the contents of the JSON key file Google gives for a service account. */
export function saveServiceAccount(raw: string): TestResult {
  let parsed: { client_email?: unknown; private_key?: unknown };
  try {
    parsed = JSON.parse(raw) as typeof parsed;
  } catch {
    return { ok: false, message: "That is not the JSON key file. Open the file Google gave you, copy everything in it, and paste it here." };
  }
  const email = typeof parsed.client_email === "string" ? parsed.client_email.trim() : "";
  const key = typeof parsed.private_key === "string" ? parsed.private_key.trim() : "";
  if (!/^[^@\s]+@[^@\s]+\.iam\.gserviceaccount\.com$/.test(email) || !key.includes("BEGIN PRIVATE KEY")) {
    return { ok: false, message: "The file has no service account email and private key in it. Make sure it is the key file of a service account." };
  }
  try {
    saveEnvValues({ GOOGLE_SERVICE_ACCOUNT_EMAIL: email, GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: key });
  } catch (error) {
    return { ok: false, message: (error as Error).message };
  }
  forgetSheetLogin();
  return { ok: true, message: `Service account saved on the server. Share the sheet with ${email} as an Editor, then press Test.` };
}
