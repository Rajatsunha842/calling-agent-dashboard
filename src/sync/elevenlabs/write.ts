/**
 * The only file that can change anything on ElevenLabs or spend credits
 * outside of phone calls. It has exactly two actions:
 *
 *   PATCH /v1/convai/agents/{agent_id}     publish edited agent settings
 *   POST  /v1/text-to-speech/{voice_id}    speak a test line in a voice
 *
 * Both are only called after a person presses a button in the dashboard.
 * Nothing here can place a phone call. Endpoints checked against the
 * official SDK definitions.
 */
import { ElevenLabsError, elevenLabsConfig } from "./client";
import type { ApiAgentDetail } from "./map";

function config() {
  const found = elevenLabsConfig();
  if (!found) throw new ElevenLabsError("ElevenLabs is not connected yet.");
  return found;
}

/** Turns an ElevenLabs error answer into one readable sentence. */
async function explain(response: Response, doing: string) {
  if (response.status === 401) return "ElevenLabs did not accept the API key. Check ELEVENLABS_API_KEY in .env.";
  if (response.status === 403) return `The ElevenLabs API key is not allowed to ${doing}. Give the key write access for this.`;
  let detail = "";
  try {
    const body = (await response.json()) as { detail?: unknown };
    const d = body.detail;
    if (typeof d === "string") detail = d;
    else if (Array.isArray(d)) detail = d.map((item: { msg?: string; loc?: unknown[] }) => `${(item.loc ?? []).slice(1).join(" > ")}: ${item.msg ?? ""}`).join("; ");
    else if (d && typeof d === "object") detail = String((d as { message?: unknown }).message ?? JSON.stringify(d));
  } catch {
    // no readable body
  }
  return `ElevenLabs refused to ${doing} (${response.status})${detail ? `: ${detail}` : "."}`;
}

export type AgentWriter = { patchAgent: (agentId: string, body: unknown) => Promise<ApiAgentDetail> };

export function createAgentWriter(): AgentWriter {
  const { apiKey, base } = config();
  return {
    async patchAgent(agentId, body) {
      const response = await fetch(`${base}/v1/convai/agents/${encodeURIComponent(agentId)}`, {
        method: "PATCH",
        headers: { "xi-api-key": apiKey, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) throw new ElevenLabsError(await explain(response, "save the agent"));
      return (await response.json()) as ApiAgentDetail;
    },
  };
}

export const TEST_LINE_LIMIT = 300;

/** Speaks a short test line. This uses ElevenLabs credits (about one per character). */
export async function speakTestLine(voiceId: string, text: string, modelId?: string | null) {
  const { apiKey, base } = config();
  const response = await fetch(`${base}/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({ text, ...(modelId ? { model_id: modelId } : {}) }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) throw new ElevenLabsError(await explain(response, "speak the test line"));
  return Buffer.from(await response.arrayBuffer());
}
