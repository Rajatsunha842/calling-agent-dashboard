import { NextResponse } from "next/server";
import { isLoggedIn } from "@/lib/auth";
import { notInterestedStillCallable } from "@/lib/call-sheet";
import { toCsv } from "@/lib/csv";
import { istDay } from "@/lib/range";

/** The "mark as DNC" list as a CSV file. */
export async function GET() {
  if (!(await isLoggedIn())) return NextResponse.json({ error: "Not logged in" }, { status: 401 });
  const csv = toCsv(["lead_id", "name", "phone", "status_in_sheet"], notInterestedStillCallable().map((p) => [p.leadId, p.name, p.phone, p.status]));
  return new NextResponse(csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="mark-as-dnc-${istDay(new Date())}.csv"`, "Cache-Control": "no-store" },
  });
}
