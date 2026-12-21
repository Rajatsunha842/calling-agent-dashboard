import type { Metadata } from "next";
import Link from "next/link";
import { Download, Search } from "lucide-react";
import { LeadStatusBadge, QueueBadge } from "@/components/data/badges";
import { LeadDetailView } from "@/components/data/lead-detail";
import { Pager, buttonClass, fieldClass, labelClass } from "@/components/data/pager";
import { SidePanel } from "@/components/data/side-panel";
import { formatNumber } from "@/lib/format";
import { getLeadDetail, leadFilterOptions, leadFilterQuery, listLeads, readLeadFilters } from "@/lib/leads";
import { param, queryString } from "@/lib/people";
import { formatDateTime } from "@/lib/time";

export const metadata: Metadata = { title: "Leads" };

function Select({ name, label, value, options }: { name: string; label: string; value?: string; options: string[] }) {
  const all = value && !options.includes(value.toUpperCase()) && value !== "(empty)" ? [...options, value.toUpperCase()] : options;
  return (
    <label className={labelClass}>
      {label}
      <select name={name} defaultValue={value?.toUpperCase() ?? ""} className={fieldClass}>
        <option value="">Any</option>
        {all.map((option) => (
          <option key={option} value={option}>{option}</option>
        ))}
      </select>
    </label>
  );
}

export default async function LeadsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const filters = readLeadFilters(params);
  const query = leadFilterQuery(filters);
  const { rows, total, page, pages } = listLeads(filters);
  const options = leadFilterOptions();
  const openId = param(params, "lead");
  const detail = openId ? getLeadDetail(openId) : null;
  const filtered = Object.values(query).some(Boolean);
  const listHref = `/leads${queryString({ ...query, page: page > 1 ? page : undefined })}`;

  return (
    <div className="flex flex-col gap-4">
      <form action="/leads" className="flex flex-wrap items-end gap-3">
        <label className={`${labelClass} min-w-48 flex-1 sm:max-w-xs`}>
          Search
          <span className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
            <input name="q" defaultValue={filters.q} placeholder="Name, phone, email or lead ID" className={`${fieldClass} w-full pl-8`} />
          </span>
        </label>
        <Select name="status" label="Status" value={filters.status} options={options.statuses} />
        <Select name="lead_status" label="Lead status" value={filters.leadStatus} options={options.leadStatuses} />
        <Select name="payment" label="Payment status" value={filters.payment} options={options.payments} />
        <label className="flex h-9 items-center gap-2 text-sm">
          <input type="checkbox" name="followups" value="open" defaultChecked={filters.followups === "open"} className="size-4" />
          Has an open question
        </label>
        <label className="flex h-9 items-center gap-2 text-sm">
          <input type="checkbox" name="removed" value="yes" defaultChecked={filters.removed === "yes"} className="size-4" />
          Include removed leads
        </label>
        <button type="submit" className="h-9 rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground hover:bg-primary/90">Apply</button>
        {filtered ? <Link href="/leads" className="h-9 py-2 text-sm text-link hover:underline">Clear</Link> : null}
        <a href={`/api/leads/export${queryString(query)}`} className={`${buttonClass} sm:ml-auto`}>
          <Download className="size-4" /> Export {formatNumber(total)} to CSV
        </a>
      </form>

      {total === 0 ? (
        <p className="rounded-xl border border-dashed bg-card px-4 py-12 text-center text-sm text-muted-foreground">
          {filtered ? "No leads match these filters." : "No leads yet. They appear here after the first sync with the Google Sheet."}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="px-4 py-2.5 font-medium">Lead</th>
                <th className="px-3 py-2.5 font-medium">Status</th>
                <th className="px-3 py-2.5 font-medium">Lead status</th>
                <th className="px-3 py-2.5 text-right font-medium">Attempts</th>
                <th className="px-3 py-2.5 font-medium">Last call</th>
                <th className="px-4 py-2.5 font-medium">Payment</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((lead) => (
                <tr key={lead.leadId} className={`relative border-b last:border-0 hover:bg-accent/50 ${openId === lead.leadId ? "bg-accent/60" : ""}`}>
                  <td className="px-4 py-2.5">
                    <Link href={`/leads${queryString({ ...query, page: page > 1 ? page : undefined, lead: lead.leadId })}`} scroll={false} className="font-medium after:absolute after:inset-0">
                      {lead.name || "No name"}
                    </Link>
                    <div className="text-xs text-muted-foreground">
                      {lead.phone || "No phone"}
                      {lead.removedFromSheetAt ? " · removed from sheet" : ""}
                    </div>
                  </td>
                  <td className="px-3 py-2.5"><QueueBadge value={lead.status} /></td>
                  <td className="px-3 py-2.5"><LeadStatusBadge value={lead.leadStatus} /></td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{lead.attempts}</td>
                  <td className="px-3 py-2.5 whitespace-nowrap">{formatDateTime(lead.lastCall)}</td>
                  <td className="px-4 py-2.5">{lead.paymentStatus || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Pager path="/leads" query={query} page={page} pages={pages} total={total} noun="leads" />

      {openId ? (
        <SidePanel title={detail?.lead.name || (detail ? "No name" : "Lead not found")} description={detail ? `Lead ${detail.lead.leadId}` : undefined} closeHref={listHref}>
          {detail ? <LeadDetailView detail={detail} /> : <p className="text-sm text-muted-foreground">This lead is not in the dashboard. It may have been typed wrongly in the address.</p>}
        </SidePanel>
      ) : null}
    </div>
  );
}
