import { NextResponse, type NextRequest } from "next/server";
import { isLoggedIn } from "@/lib/auth";
import { saveTeamField } from "@/lib/call-sheet";
import type { EditableField } from "@/lib/call-sheet-shared";

/** Saves one cell the team edited. Writes only to the dashboard's own database. */
export async function PATCH(request: NextRequest) {
  if (!(await isLoggedIn())) return NextResponse.json({ ok: false, message: "You are logged out. Log in again in another tab, then retry." }, { status: 401 });
  let body: { leadId?: unknown; field?: unknown; value?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, message: "The change could not be read." }, { status: 400 });
  }
  if (typeof body.leadId !== "string" || typeof body.field !== "string" || typeof body.value !== "string") {
    return NextResponse.json({ ok: false, message: "The change could not be read." }, { status: 400 });
  }
  const result = saveTeamField(body.leadId, body.field as EditableField, body.value);
  return NextResponse.json(result, { status: result.ok ? 200 : 422 });
}
