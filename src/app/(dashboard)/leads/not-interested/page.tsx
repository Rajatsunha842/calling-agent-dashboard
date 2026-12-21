import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Download } from "lucide-react";
import { EmptyState } from "@/components/data/empty-state";
import { notInterestedStillCallable } from "@/lib/call-sheet";
import { formatNumber } from "@/lib/format";
import { getSyncStatus } from "@/lib/data";
import { formatTimeAgo } from "@/lib/time";

export const metadata: Metadata = { title: "Not interested, still callable" };

/** People the team marked "Not interested" whom the AI agent could still call. The dashboard changes nothing in the sheet. */
export default function NotInterestedPage() {
  const people = notInterestedStillCallable();
  const sync = getSyncStatus();
  return (
    <div className="flex flex-col gap-5">
      <Link href="/leads" className="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Leads
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="max-w-2xl">
          <h2 className="text-lg font-semibold">
            <span className="tabular-nums">{formatNumber(people.length)}</span> {people.length === 1 ? "person" : "people"} to mark as DNC in the sheet
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Your team marked these people Not interested, but the sheet does not show them as DNC, so the AI agent could still call them. In the sheet, set their status to DNC. A person leaves this list by itself once the sheet shows DNC and the dashboard has synced
            {sync.lastSyncedAt ? ` (last synced ${formatTimeAgo(sync.lastSyncedAt)})` : ""}. The dashboard does not change the sheet here.
          </p>
        </div>
        {people.length > 0 ? (
          <a href="/api/leads/not-interested" className="inline-flex h-9 items-center gap-1.5 rounded-lg border bg-card px-3 text-sm font-medium hover:border-input">
            <Download className="size-4" /> Export to CSV
          </a>
        ) : null}
      </div>
      {people.length === 0 ? (
        <EmptyState message="Nobody needs marking: everyone your team marked Not interested is already DNC in the sheet." href="/leads" label="Back to Leads" />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card px-2 py-1.5">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[13px] text-muted-foreground">
                <th className="h-10 border-b px-3.5 font-medium">Lead ID</th>
                <th className="h-10 border-b px-3.5 font-medium">Name</th>
                <th className="h-10 border-b px-3.5 font-medium">Phone</th>
                <th className="h-10 border-b px-3.5 font-medium">Status in the sheet now</th>
              </tr>
            </thead>
            <tbody>
              {people.map((person) => (
                <tr key={person.leadId} className="group">
                  <td className="h-12 border-b px-3.5 font-medium tabular-nums group-last:border-0">{person.leadId}</td>
                  <td className="border-b px-3.5 group-last:border-0">{person.name || "No name"}</td>
                  <td className="border-b px-3.5 tabular-nums group-last:border-0">{person.phone || "No number"}</td>
                  <td className="border-b px-3.5 group-last:border-0">{person.status ? person.status.toUpperCase() : "(empty)"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
