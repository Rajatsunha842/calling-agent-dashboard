import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import * as schema from "@/db/schema";
import { getAgent, isSampleData } from "@/lib/agents";
import { isLoggedIn } from "@/lib/auth";
import { sampleTone } from "@/lib/sample-audio";
import { ElevenLabsError, elevenLabsConfig } from "@/sync/elevenlabs/client";
import { TEST_LINE_LIMIT, speakTestLine } from "@/sync/elevenlabs/write";

const audio = (data: Buffer, type: string) => new NextResponse(new Uint8Array(data), { headers: { "Content-Type": type, "Cache-Control": "no-store" } });
const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });

/**
 * Speaks a typed test line in a voice. Runs only when someone presses
 * "Speak", because it uses ElevenLabs credits. With `?sample=1` it only
 * serves the placeholder tone used with the sample data.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isLoggedIn())) return refuse("Not logged in", 401);
  const { id } = await params;
  const voice = getDb().select().from(schema.voices).where(eq(schema.voices.id, id)).get();
  if (!voice) return refuse("This voice is not in the dashboard.", 404);
  if (isSampleData()) return audio(sampleTone(), "audio/wav");

  const body = (await request.json().catch(() => null)) as { text?: unknown; agentId?: unknown } | null;
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!text) return refuse("Type a line to hear first.", 400);
  if ([...text].length > TEST_LINE_LIMIT) return refuse(`Keep the test line under ${TEST_LINE_LIMIT} characters.`, 400);
  if (!elevenLabsConfig()) return refuse("ElevenLabs is not connected, so the line cannot be spoken.", 503);
  // Use the chosen agent's speech model, so the line sounds the way it would on a call.
  const model = typeof body?.agentId === "string" && body.agentId ? (getAgent(body.agentId)?.ttsModel ?? null) : null;
  try {
    return audio(await speakTestLine(id, text, model), "audio/mpeg");
  } catch (error) {
    return refuse(error instanceof ElevenLabsError ? error.message : "ElevenLabs could not be reached. Try again in a minute.", 502);
  }
}
