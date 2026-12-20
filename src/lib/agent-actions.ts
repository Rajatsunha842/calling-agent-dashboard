"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { ElevenLabsError } from "@/sync/elevenlabs/client";
import { AGENT_FIELDS, FIELD_BY_KEY, parseAgentForm } from "./agent-fields";
import { discardDraft, draftFromVersion, publishAgentDraft, saveDraft } from "./agent-publish";
import { liveAccess, publishBlocker } from "./agents";
import { requireLogin } from "./auth";

export type ActionResult = { ok: boolean; message: string };

const labels = (keys: string[]) => keys.map((k) => FIELD_BY_KEY.get(k)?.label ?? k).join(", ");
const refresh = (agentId: string) => {
  revalidatePath("/agents");
  revalidatePath(`/agents/${agentId}`);
};

/** Saves the editor as a draft. Nothing is sent to ElevenLabs. */
export async function saveAgentDraft(agentId: string, form: Record<string, string>): Promise<ActionResult> {
  await requireLogin();
  const parsed = parseAgentForm((key) => (key in form ? form[key] : null));
  if ("problem" in parsed) return { ok: false, message: parsed.problem };
  if (Object.keys(parsed.values).length !== AGENT_FIELDS.length) return { ok: false, message: "Some settings were missing. Reload the page and try again." };
  const db = getDb();
  discardDraft(db, agentId);
  const saved = saveDraft(db, agentId, parsed.values, "edit");
  if (!saved.ok) return { ok: false, message: saved.problem };
  refresh(agentId);
  return { ok: true, message: saved.changed === 0 ? "Nothing differs from the live agent, so there is no draft." : "Draft saved. Nothing is live yet." };
}

export async function discardAgentDraft(agentId: string): Promise<ActionResult> {
  await requireLogin();
  discardDraft(getDb(), agentId);
  refresh(agentId);
  return { ok: true, message: "Draft discarded. The live agent was not changed." };
}

/** The one action that changes the live agent. Runs only from the confirm step. */
export async function publishAgent(agentId: string, confirmed: boolean): Promise<ActionResult> {
  await requireLogin();
  if (!confirmed) return { ok: false, message: "Publishing needs your confirmation." };
  const blocker = publishBlocker();
  if (blocker) return { ok: false, message: blocker };
  try {
    const result = await publishAgentDraft(getDb(), agentId, liveAccess());
    refresh(agentId);
    switch (result.status) {
      case "published":
        if (!result.sent) return { ok: true, message: `Published in the sample data only (${labels(result.fields)}). Nothing was sent to ElevenLabs.` };
        if (result.notApplied.length) return { ok: false, message: `Published, but ElevenLabs did not keep these as sent: ${labels(result.notApplied)}. Check them below.` };
        return { ok: true, message: `Published. The next call uses the new ${labels(result.fields)}. The previous version is kept below for rollback.` };
      case "changed_elsewhere":
        return { ok: false, message: `Not published. The agent was changed on ElevenLabs since this draft was started (${labels(result.fields)}). The comparison below now shows the newest live values. Check it and publish again.` };
      case "nothing":
        return { ok: false, message: "There was nothing to publish: the draft matches the live agent." };
      default:
        return { ok: false, message: result.message };
    }
  } catch (error) {
    refresh(agentId);
    return { ok: false, message: `Not published. ${error instanceof ElevenLabsError ? error.message : "ElevenLabs could not be reached. The live agent was not changed by this try."}` };
  }
}

/** Prepares a draft that puts back an earlier version. It still has to be published. */
export async function restoreAgentVersion(versionId: number): Promise<ActionResult> {
  await requireLogin();
  const result = draftFromVersion(getDb(), versionId);
  if (!result.ok) return { ok: false, message: result.problem };
  refresh(result.agentId);
  return { ok: true, message: result.changed === 0 ? "The live agent already matches that version." : "The earlier values are now a draft. Check the comparison, then publish to make them live." };
}

/** "Use this voice for agent X": makes a draft with the new voice and opens the agent. */
export async function useVoiceForAgent(formData: FormData) {
  await requireLogin();
  const agentId = String(formData.get("agentId") ?? "");
  const voiceId = String(formData.get("voiceId") ?? "");
  const db = getDb();
  const voice = db.select().from(schema.voices).where(eq(schema.voices.id, voiceId)).get();
  if (!voice || !agentId) redirect("/voices");
  saveDraft(db, agentId, { voiceId }, "voice");
  refresh(agentId);
  redirect(`/agents/${encodeURIComponent(agentId)}?from=voice#draft`);
}

export async function setVoiceFavourite(voiceId: string, favourite: boolean) {
  await requireLogin();
  getDb().update(schema.voices).set({ favourite }).where(eq(schema.voices.id, voiceId)).run();
  revalidatePath("/voices");
}
