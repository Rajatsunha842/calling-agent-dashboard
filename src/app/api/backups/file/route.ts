import { NextResponse, type NextRequest } from "next/server";
import { isLoggedIn } from "@/lib/auth";
import { readBackup } from "@/lib/settings-service";

/** Downloads a backup that was saved earlier. */
export async function GET(request: NextRequest) {
  if (!(await isLoggedIn())) return NextResponse.json({ error: "Not logged in" }, { status: 401 });
  const name = request.nextUrl.searchParams.get("name") ?? "";
  const csv = readBackup(name);
  if (csv == null) return NextResponse.json({ error: "That backup was not found." }, { status: 404 });
  return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" } });
}
