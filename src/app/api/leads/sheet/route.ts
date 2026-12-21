import { NextResponse, type NextRequest } from "next/server";
import { isLoggedIn } from "@/lib/auth";
import { isTab, listSheet } from "@/lib/call-sheet";
import { COLUMNS } from "@/lib/call-sheet-shared";
import { readLeadFilters } from "@/lib/leads";

/** One slice of the call sheet. The page asks for more as the user scrolls. */
export async function GET(request: NextRequest) {
  if (!(await isLoggedIn())) return NextResponse.json({ error: "Not logged in" }, { status: 401 });
  const params = Object.fromEntries(request.nextUrl.searchParams);
  const number = (key: string, fallback: number, max: number) => Math.min(max, Math.max(0, Number.parseInt(params[key] ?? "", 10) || fallback));
  const sort = COLUMNS.some((c) => c.key === params.sort) ? params.sort : undefined;
  const page = listSheet({
    filters: readLeadFilters(params),
    tab: isTab(params.tab) ? params.tab : "to-call",
    sort,
    dir: params.dir === "desc" ? "desc" : "asc",
    offset: number("offset", 0, 1_000_000),
    limit: number("limit", 100, 200) || 100,
  });
  return NextResponse.json(page, { headers: { "Cache-Control": "no-store" } });
}
