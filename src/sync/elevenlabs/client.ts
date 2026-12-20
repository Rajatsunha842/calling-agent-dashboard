/**
 * Read-only access to the ElevenLabs API. This file can only send GET
 * requests, so nothing here can place a call or change an agent.
 *
 * Endpoints used (checked against the official SDK definitions):
 *   GET /v1/user/subscription
 *   GET /v1/convai/agents            GET /v1/convai/agents/{agent_id}
 *   GET /v2/voices
 *   GET /v1/convai/conversations     GET /v1/convai/conversations/{conversation_id}
 *   GET /v1/convai/conversations/{conversation_id}/audio   (the recording, fetched when someone plays it)
 */

export class ElevenLabsError extends Error {}

export function elevenLabsConfig() {
  const apiKey = process.env.ELEVENLABS_API_KEY?.trim();
  if (!apiKey) return null;
  const base = (process.env.ELEVENLABS_API_BASE?.trim() || "https://api.elevenlabs.io").replace(/\/+$/, "");
  return { apiKey, base };
}

export type Params = Record<string, string | number | boolean | undefined>;
export type ElevenLabsApi = {
  get: <T>(path: string, params?: Params) => Promise<T>;
  /** Fetches a file (a call recording). Still a GET, so it changes nothing. */
  getFile: (path: string) => Promise<{ data: Buffer; contentType: string } | null>;
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function createElevenLabsApi(): ElevenLabsApi {
  const config = elevenLabsConfig();
  if (!config) throw new ElevenLabsError("ElevenLabs is not connected yet.");

  async function get<T>(path: string, params: Params = {}): Promise<T> {
    const url = new URL(`${config!.base}${path}`);
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
    for (let attempt = 1; ; attempt++) {
      const response = await fetch(url, {
        method: "GET",
        headers: { "xi-api-key": config!.apiKey },
        signal: AbortSignal.timeout(30_000),
      });
      if (response.ok) return (await response.json()) as T;
      // Too many requests or a hiccup on their side: wait and try again a few times.
      if ((response.status === 429 || response.status >= 500) && attempt < 4) {
        await sleep(attempt * 1500);
        continue;
      }
      if (response.status === 401) {
        throw new ElevenLabsError("ElevenLabs did not accept the API key. Check ELEVENLABS_API_KEY in .env.");
      }
      if (response.status === 403) {
        throw new ElevenLabsError("The ElevenLabs API key is not allowed to read this. Give the key read access to Agents, Voices and User.");
      }
      if (response.status === 429) throw new ElevenLabsError("ElevenLabs is receiving too many requests. The next sync will try again.");
      throw new ElevenLabsError(`ElevenLabs answered with an error (${response.status}) for ${path}.`);
    }
  }
  async function getFile(path: string) {
    const response = await fetch(`${config!.base}${path}`, {
      method: "GET",
      headers: { "xi-api-key": config!.apiKey },
      signal: AbortSignal.timeout(120_000),
    });
    if (response.status === 404) return null;
    if (response.status === 401) throw new ElevenLabsError("ElevenLabs did not accept the API key. Check ELEVENLABS_API_KEY in .env.");
    if (!response.ok) throw new ElevenLabsError(`ElevenLabs answered with an error (${response.status}) for the recording.`);
    return { data: Buffer.from(await response.arrayBuffer()), contentType: response.headers.get("content-type") ?? "audio/mpeg" };
  }
  return { get, getFile };
}
