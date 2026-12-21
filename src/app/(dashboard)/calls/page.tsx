import type { Metadata } from "next";
import Link from "next/link";
import { Search } from "lucide-react";
import { LeadStatusBadge, outcomeLabel } from "@/components/data/badges";
import { EmptyState } from "@/components/data/empty-state";
import { Pager, fieldClass, labelClass } from "@/components/data/pager";
import { callFilterOptions, callFilterQuery, listCalls, readCallFilters } from "@/lib/calls";
import { formatDuration } from "@/lib/format";
import { queryString } from "@/lib/people";
import { formatDateTime } from "@/lib/time";

export const metadata: Metadata = { title: "Calls" };

export default async function CallsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const filters = readCallFilters(await searchParams);
  const query = callFilterQuery(filters);
  const { rows, total, page, pages } = listCalls(filters);
  const options = callFilterOptions();
  const filtered = Object.values(query).some((v) => v != null && v !== "");
  const leadStatuses = filters.leadStatus && !options.leadStatuses.includes(filters.leadStatus.toUpperCase()) ? [...options.leadStatuses, filters.leadStatus.toUpperCase()] : options.leadStatuses;

  return (
    <div className="flex flex-col gap-4">
      <form action="/calls" className="flex flex-wrap items-end gap-3">
        <label className={`${labelClass} min-w-48 flex-1 sm:max-w-xs`}>
          Search what was said
          <span className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
            <input name="q" defaultValue={filters.q} placeholder="A word or phrase" className={`${fieldClass} w-full pl-8`} />
          </span>
        </label>
        <label className={labelClass}>
          From
          <input type="date" name="from" defaultValue={filters.from} className={fieldClass} />
        </label>
        <label className={labelClass}>
          To
          <input type="date" name="to" defaultValue={filters.to} className={fieldClass} />
        </label>
        <label className={labelClass}>
          Outcome
          <select name="outcome" defaultValue={filters.outcome ?? ""} className={fieldClass}>
            <option value="">Any</option>
            <option value="answered">Answered</option>
            <option value="no_answer">No answer</option>
            <option value="failed">Failed</option>
            <option value="in_progress">Ringing</option>
          </select>
        </label>
        <label className={labelClass}>
          Lead status
          <select name="lead_status" defaultValue={filters.leadStatus?.toUpperCase() ?? ""} className={fieldClass}>
            <option value="">Any</option>
            {leadStatuses.map((value) => (
              <option key={value} value={value}>{value}</option>
            ))}
          </select>
        </label>
        <label className={labelClass}>
          At least (seconds)
          <input type="number" name="min_secs" min={0} step={1} defaultValue={filters.minSecs} placeholder="0" className={`${fieldClass} w-28`} />
        </label>
        <label className={labelClass}>
          Agent
          <select name="agent" defaultValue={filters.agent ?? ""} className={`${fieldClass} max-w-44`}>
            <option value="">All agents</option>
            {options.agents.map((agent) => (
              <option key={agent.id} value={agent.id}>{agent.name ?? "Unnamed agent"}</option>
            ))}
          </select>
        </label>
        <label className={labelClass}>
          Who called
          <select name="direction" defaultValue={filters.direction ?? ""} className={fieldClass}>
            <option value="">Either</option>
            <option value="outbound">The agent called</option>
            <option value="inbound">They called</option>
          </select>
        </label>
        <label className="flex h-9 items-center gap-2 text-sm">
          <input type="checkbox" name="completed" value="yes" defaultChecked={filters.completed === "yes"} className="size-4" />
          Completed only
        </label>
        <button type="submit" className="h-9 rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground hover:bg-primary/90">Apply</button>
        {filtered ? <Link href="/calls" className="h-9 py-2 text-sm text-link hover:underline">Clear</Link> : null}
      </form>

      {total === 0 ? (
        filtered ? (
          <EmptyState message="No calls match these filters." href="/calls" label="Clear the filters" />
        ) : (
          <EmptyState message="No calls yet. They appear here after the first sync with ElevenLabs." href="/settings" label="Open Settings" />
        )
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card px-2 py-1.5">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[13px] text-muted-foreground">
                <th className="h-10 border-b px-3.5 font-medium">Time</th>
                <th className="h-10 border-b px-3.5 font-medium">Person</th>
                <th className="h-10 border-b px-3.5 font-medium max-sm:hidden">Called by</th>
                <th className="h-10 border-b px-3.5 font-medium">Result</th>
                <th className="h-10 border-b px-3.5 font-medium max-sm:hidden">Length</th>
                <th className="h-10 border-b px-3.5 font-medium">Lead</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((call) => (
                <tr key={call.id} className="group relative transition-colors duration-150 hover:bg-accent/50">
                  <td className="h-12 border-b px-3.5 whitespace-nowrap tabular-nums group-last:border-0">
                    <Link href={`/calls/${encodeURIComponent(call.id)}${queryString({ q: filters.q })}`} className="after:absolute after:inset-0">
                      {formatDateTime(call.startedAt)}
                    </Link>
                  </td>
                  <td className="border-b px-3.5 py-2 group-last:border-0">
                    <div className="font-medium">{call.lead?.name || (call.lead ? "No name" : "Not in the sheet")}</div>
                    <div className="text-xs text-muted-foreground tabular-nums">{call.phone || "No number"}</div>
                    {call.match ? <div className="mt-1 line-clamp-2 max-w-md text-xs text-muted-foreground">“{call.match}”</div> : null}
                  </td>
                  <td className="border-b px-3.5 group-last:border-0 max-sm:hidden">{call.direction === "inbound" ? "They called" : "AI agent"}</td>
                  <td className="border-b px-3.5 group-last:border-0">{outcomeLabel(call.outcome)}</td>
                  <td className="border-b px-3.5 tabular-nums group-last:border-0 max-sm:hidden">{call.durationSecs > 0 ? formatDuration(call.durationSecs) : "—"}</td>
                  <td className="border-b px-3.5 group-last:border-0"><LeadStatusBadge value={call.leadStatus} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Pager path="/calls" query={query} page={page} pages={pages} total={total} noun="calls" />
    </div>
  );
}
