import { NextResponse } from "next/server";
import { isLoggedIn } from "@/lib/auth";
import { createLeadsBackup } from "@/lib/settings-service";
import { SheetConnectionError } from "@/sync/sheet/client";

/** Makes a fresh backup of the Leads tab and downloads it. Reads only. */
export async function GET() {
  if (!(await isLoggedIn())) return NextResponse.json({ error: "Not logged in" }, { status: 401 });
  try {
    const backup = await createLeadsBackup("manual");
    return new NextResponse(backup.csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${backup.name}"`, "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof SheetConnectionError ? error.message : "Google Sheets could not be reached, so no backup was made.";
    return new NextResponse(`The backup could not be made. ${message}`, { status: 502, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }
}
