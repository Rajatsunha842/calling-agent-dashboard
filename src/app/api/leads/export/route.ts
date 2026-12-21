import { NextResponse, type NextRequest } from "next/server";
import { isLoggedIn } from "@/lib/auth";
import { toCsv } from "@/lib/csv";
import { teamEntries } from "@/lib/call-sheet";
import { allLeads, readLeadFilters } from "@/lib/leads";
import { istDay } from "@/lib/range";
import { formatDateTime } from "@/lib/time";

/** Downloads the leads matching the current filters as a CSV file. */
export async function GET(request: NextRequest) {
  if (!(await isLoggedIn())) return NextResponse.json({ error: "Not logged in" }, { status: 401 });
  const filters = readLeadFilters(Object.fromEntries(request.nextUrl.searchParams));
  const when = (value: Date | null) => (value ? formatDateTime(value) : "");
  const team = teamEntries();
  const csv = toCsv(
    ["lead_id", "name", "phone", "email", "status", "lead_status", "attempts", "last_call", "next_call_time", "callback_time", "payment_status", "link_sent", "summary", "conversation_id", "my_call", "my_rating", "my_notes", "call_again"],
    allLeads(filters).map((l) => [l, team.get(l.leadId)] as const).map(([l, mine]) => [
      l.leadId, l.name, l.phone, l.email, l.status, l.leadStatus, l.attempts, when(l.lastCall), when(l.nextCallTime),
      l.callbackText ?? when(l.callbackTime), l.paymentStatus, l.linkSent, l.summary, l.conversationId,
      mine?.myCall ?? "Not called", mine?.rating ?? "", mine?.notes ?? "", when(mine?.callAgainAt ?? null),
    ]),
  );
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="leads-${istDay(new Date())}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
