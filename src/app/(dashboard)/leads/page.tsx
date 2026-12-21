import type { Metadata } from "next";
import { LeadDetailView } from "@/components/data/lead-detail";
import { SidePanel } from "@/components/data/side-panel";
import { CallSheet } from "@/components/leads/call-sheet";
import { getSheetRow, isTab, listSheet } from "@/lib/call-sheet";
import { COLUMNS, stateQuery, type ColumnKey, type SheetState } from "@/lib/call-sheet-shared";
import { getLeadDetail, leadFilterOptions, readLeadFilters } from "@/lib/leads";
import { param, queryString } from "@/lib/people";

export const metadata: Metadata = { title: "Leads" };

export default async function LeadsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const filters = readLeadFilters(params);
  const filtered = Boolean(filters.q || filters.status || filters.leadStatus || filters.payment || filters.followups || filters.removed);
  const tabParam = param(params, "tab");
  const sortParam = param(params, "sort");
  const state: SheetState = {
    // A link that arrives with a filter (for example from the Overview) shows every matching lead.
    tab: isTab(tabParam) ? tabParam : filtered ? "all" : "to-call",
    q: filters.q ?? "",
    status: filters.status ?? "",
    leadStatus: filters.leadStatus ?? "",
    payment: filters.payment ?? "",
    followups: filters.followups === "open",
    removed: filters.removed === "yes",
    sort: COLUMNS.some((c) => c.key === sortParam) ? (sortParam as ColumnKey) : null,
    dir: param(params, "dir") === "desc" ? "desc" : "asc",
  };
  const initial = listSheet({ filters, tab: state.tab, sort: state.sort ?? undefined, dir: state.dir, offset: 0, limit: 100 });
  const openId = param(params, "lead");
  // The full, read-only details open on top of the call panel.
  const showDetails = Boolean(openId) && param(params, "view") === "details";
  const detail = showDetails ? getLeadDetail(openId!) : null;
  const listHref = `/leads${queryString({ ...stateQuery(state), lead: openId })}`;

  return (
    <>
      <CallSheet initial={initial} initialState={state} options={leadFilterOptions()} openId={openId ?? null} openRow={openId ? getSheetRow(openId) : null} />
      {showDetails ? (
        <SidePanel title={detail?.lead.name || (detail ? "No name" : "Lead not found")} description={detail ? `Lead ${detail.lead.leadId}` : undefined} closeHref={listHref}>
          {detail ? <LeadDetailView detail={detail} /> : <p className="text-sm text-muted-foreground">This lead is not in the dashboard. It may have been typed wrongly in the address.</p>}
        </SidePanel>
      ) : null}
    </>
  );
}
