import { NextResponse } from "next/server";
import { isLoggedIn } from "@/lib/auth";
import type { Mapping } from "@/lib/lead-import";
import { confirmImport, previewImport } from "@/lib/settings-service";

type Body = { csv?: unknown; mapping?: unknown; confirm?: unknown; expected?: { new?: unknown; duplicate?: unknown; invalid?: unknown } };

/**
 * Lead upload. Without `confirm` it only checks the file and answers with a
 * summary. With `confirm` it adds the new leads, and only if the summary is
 * still the one the person saw.
 */
export async function POST(request: Request) {
  if (!(await isLoggedIn())) return NextResponse.json({ status: "problem", message: "Not logged in" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as Body | null;
  if (!body || typeof body.csv !== "string") return NextResponse.json({ status: "problem", message: "No file was received." }, { status: 400 });
  const mapping = (body.mapping && typeof body.mapping === "object" ? body.mapping : undefined) as Partial<Mapping> | undefined;
  if (body.confirm !== true) return NextResponse.json(await previewImport(body.csv, mapping));
  const n = (v: unknown) => (typeof v === "number" ? v : -1);
  return NextResponse.json(await confirmImport(body.csv, mapping ?? {}, { new: n(body.expected?.new), duplicate: n(body.expected?.duplicate), invalid: n(body.expected?.invalid) }));
}
