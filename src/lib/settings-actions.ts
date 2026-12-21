"use server";

import { revalidatePath } from "next/cache";
import { requireLogin } from "./auth";
import type { SettingChange } from "./call-settings";
import { saveAppsScriptLink, saveAppsScriptSecret, saveElevenLabsKey, saveServiceAccount, saveSheetId, testAppsScript, testElevenLabs, testSheet, type TestResult } from "./connections";
import { saveCallSettings, type SaveSettingsResult } from "./settings-service";

/** Saves call settings to the sheet. Called only from the confirm step. */
export async function saveCallSettingsAction(changes: SettingChange[], confirmed: boolean): Promise<SaveSettingsResult> {
  await requireLogin();
  if (!confirmed) return { ok: false, message: "Saving needs your confirmation." };
  if (!Array.isArray(changes) || changes.length === 0 || changes.length > 20) return { ok: false, message: "There is nothing to save." };
  const result = await saveCallSettings(changes.map((c) => ({ key: String(c.key), expected: String(c.expected), value: String(c.value) })));
  revalidatePath("/settings");
  revalidatePath("/");
  return result;
}

export async function testConnectionAction(which: "elevenlabs" | "sheet" | "apps-script"): Promise<TestResult> {
  await requireLogin();
  return which === "elevenlabs" ? testElevenLabs() : which === "apps-script" ? testAppsScript() : testSheet();
}

export async function saveConnectionAction(which: "elevenlabs" | "sheet" | "service-account" | "apps-script-link" | "apps-script-secret", value: string): Promise<TestResult> {
  await requireLogin();
  const text = String(value ?? "");
  if (text.length > 20000) return { ok: false, message: "That is too long to be the right value." };
  const result =
    which === "elevenlabs" ? saveElevenLabsKey(text) : which === "sheet" ? saveSheetId(text) : which === "apps-script-link" ? saveAppsScriptLink(text) : which === "apps-script-secret" ? saveAppsScriptSecret(text) : saveServiceAccount(text);
  revalidatePath("/settings");
  return result;
}
