import fs from "node:fs";
import { Readable } from "node:stream";
import { NextResponse, type NextRequest } from "next/server";
import { isLoggedIn } from "@/lib/auth";
import { getCall, isSampleData } from "@/lib/calls";
import { getRecording, RecordingUnavailable } from "@/lib/recordings";

/** Plays or downloads a call recording. Supports jumping to a point in the audio. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isLoggedIn())) return NextResponse.json({ error: "Not logged in" }, { status: 401 });
  const { id } = await params;
  const found = getCall(id);
  if (!found) return NextResponse.json({ error: "This call is not in the dashboard." }, { status: 404 });

  let recording;
  try {
    recording = await getRecording(found.call, isSampleData());
  } catch (error) {
    if (error instanceof RecordingUnavailable) return NextResponse.json({ error: error.message }, { status: 404 });
    const message = error instanceof Error ? error.message : "The recording could not be fetched.";
    return NextResponse.json({ error: message }, { status: 502 });
  }

  const size = fs.statSync(recording.file).size;
  const headers: Record<string, string> = {
    "Content-Type": recording.contentType,
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=3600",
  };
  if (request.nextUrl.searchParams.has("download")) {
    headers["Content-Disposition"] = `attachment; filename="call-${id.replace(/[^A-Za-z0-9_-]/g, "_")}${recording.extension}"`;
  }
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
  if (range && (range[1] || range[2])) {
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start >= size || start > end) return new NextResponse(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    const stream = Readable.toWeb(fs.createReadStream(recording.file, { start, end })) as ReadableStream;
    return new NextResponse(stream, { status: 206, headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) } });
  }
  const stream = Readable.toWeb(fs.createReadStream(recording.file)) as ReadableStream;
  return new NextResponse(stream, { headers: { ...headers, "Content-Length": String(size) } });
}
