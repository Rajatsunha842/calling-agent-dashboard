import { NextResponse } from "next/server";
import { isLoggedIn } from "@/lib/auth";
import { getCall } from "@/lib/calls";
import { clock } from "@/lib/clock";
import { formatDuration } from "@/lib/format";
import { formatDateTime } from "@/lib/time";

/** Downloads a call's transcript as a plain text file. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isLoggedIn())) return NextResponse.json({ error: "Not logged in" }, { status: 401 });
  const { id } = await params;
  const found = getCall(id);
  if (!found) return NextResponse.json({ error: "This call is not in the dashboard." }, { status: 404 });
  const { call, lead } = found;
  const lines = [
    `Call on ${formatDateTime(call.startedAt)}`,
    `With: ${lead?.name ?? "Unknown"}${call.phone ? ` (${call.phone})` : ""}`,
    `Agent: ${call.agentName ?? "Unknown"}`,
    `Length: ${formatDuration(call.durationSecs)}`,
    call.leadStatus ? `Lead status: ${call.leadStatus}` : "",
    call.summary ? `\nSummary:\n${call.summary}` : "",
    "\nTranscript:",
    ...(call.transcript ?? []).map((turn) => `[${clock(turn.timeInCallSecs)}] ${turn.role === "agent" ? "Agent" : "Prospect"}: ${turn.message}`),
  ].filter(Boolean);
  return new NextResponse(lines.join("\n") + "\n", {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename="transcript-${id.replace(/[^A-Za-z0-9_-]/g, "_")}.txt"`,
      "Cache-Control": "no-store",
    },
  });
}
