import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { isLoggedIn } from "@/lib/auth";
import { runSync } from "@/sync/run";

/** "Sync now": pulls a fresh copy from the connected sources. Read only. */
export async function POST() {
  if (!(await isLoggedIn())) return NextResponse.json({ error: "Not logged in" }, { status: 401 });
  const result = await runSync(getDb());
  if (result.status === "busy") {
    return NextResponse.json({ ok: false, message: "A sync is already running. Try again in a minute." });
  }
  if (result.status === "not_connected") {
    return NextResponse.json({
      ok: false,
      message: "Nothing is connected yet. Add the Google Sheet and ElevenLabs details to the .env file first.",
    });
  }
  const failed = result.results.filter((r) => !r.ok);
  return NextResponse.json({
    ok: result.ok,
    message: result.ok ? "Synced just now." : failed.map((r) => r.message).join(" "),
  });
}
