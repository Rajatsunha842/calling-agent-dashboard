import { NextResponse, type NextRequest } from "next/server";
import { isLoggedIn } from "@/lib/auth";
import { nextLeadToCall } from "@/lib/call-sheet";

/** The best person to call next. */
export async function GET(request: NextRequest) {
  if (!(await isLoggedIn())) return NextResponse.json({ error: "Not logged in" }, { status: 401 });
  return NextResponse.json({ leadId: nextLeadToCall(request.nextUrl.searchParams.get("skip") ?? undefined) }, { headers: { "Cache-Control": "no-store" } });
}
