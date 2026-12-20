import "server-only";
import fs from "node:fs";
import path from "node:path";
import { databasePath } from "@/db/client";
import { createElevenLabsApi, elevenLabsConfig } from "@/sync/elevenlabs/client";

/**
 * Call recordings. A recording is fetched from ElevenLabs the first time
 * someone plays it, then kept in a folder next to the database so it is
 * not fetched again.
 */

const folder = () => path.join(path.dirname(databasePath()), "recordings");
const safeName = (id: string) => id.replace(/[^A-Za-z0-9_-]/g, "_");
const TYPES: Record<string, string> = { ".mp3": "audio/mpeg", ".wav": "audio/wav" };

export type Recording = { file: string; contentType: string; extension: string };

function cached(id: string): Recording | null {
  for (const [extension, contentType] of Object.entries(TYPES)) {
    const file = path.join(folder(), safeName(id) + extension);
    if (fs.existsSync(file)) return { file, contentType, extension };
  }
  return null;
}

function save(id: string, extension: string, data: Buffer): Recording {
  fs.mkdirSync(folder(), { recursive: true });
  const file = path.join(folder(), safeName(id) + extension);
  // Written under another name first, so a half-written file is never played.
  fs.writeFileSync(`${file}.part`, data);
  fs.renameSync(`${file}.part`, file);
  return { file, contentType: TYPES[extension], extension };
}

/** A silent recording of the right length, used only with the invented sample data. */
function silence(seconds: number) {
  const rate = 8000;
  const samples = Math.min(Math.max(1, Math.round(seconds)), 1800) * rate;
  const wav = Buffer.alloc(44 + samples, 128);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + samples, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); // plain PCM
  wav.writeUInt16LE(1, 22); // one channel
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate, 28);
  wav.writeUInt16LE(1, 32);
  wav.writeUInt16LE(8, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(samples, 40);
  return wav;
}

export class RecordingUnavailable extends Error {}

export async function getRecording(call: { conversationId: string; durationSecs: number; hasAudio: boolean }, sampleData: boolean): Promise<Recording> {
  const existing = cached(call.conversationId);
  if (existing) return existing;
  if (!call.hasAudio) throw new RecordingUnavailable("This call has no recording.");
  if (sampleData) return save(call.conversationId, ".wav", silence(call.durationSecs));
  if (!elevenLabsConfig()) throw new RecordingUnavailable("ElevenLabs is not connected, so the recording cannot be fetched.");
  const audio = await createElevenLabsApi().getFile(`/v1/convai/conversations/${encodeURIComponent(call.conversationId)}/audio`);
  if (!audio) throw new RecordingUnavailable("ElevenLabs no longer has a recording for this call.");
  return save(call.conversationId, audio.contentType.includes("wav") ? ".wav" : ".mp3", audio.data);
}
