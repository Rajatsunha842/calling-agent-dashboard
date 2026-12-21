import Link from "next/link";
import type { DateRange } from "@/lib/range";
import { cn } from "@/lib/utils";

const PRESETS = [
  { key: "today", label: "Today" },
  { key: "7d", label: "7 days" },
  { key: "30d", label: "30 days" },
] as const;

const field = "h-9 rounded-lg border bg-card px-2.5 text-sm text-foreground";

/** Date range and agent filter. Choices live in the page address, so a view can be bookmarked or shared. */
export function OverviewFilters({ range, agentId, agents }: { range: DateRange; agentId: string | null; agents: { id: string; name: string | null }[] }) {
  const agentParam = agentId ? `&agent=${encodeURIComponent(agentId)}` : "";
  return (
    <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
      <div className="inline-flex rounded-lg bg-accent p-1" role="group" aria-label="Date range">
        {PRESETS.map((preset) => (
          <Link
            key={preset.key}
            href={`/?range=${preset.key}${agentParam}`}
            aria-current={range.key === preset.key ? "true" : undefined}
            className={cn(
              "rounded-md px-3.5 py-1 text-sm",
              range.key === preset.key ? "bg-card font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {preset.label}
          </Link>
        ))}
      </div>
      <form action="/" className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="range" value="custom" />
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          From
          <input type="date" name="from" defaultValue={range.fromDay} className={field} required />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          To
          <input type="date" name="to" defaultValue={range.toDay} className={field} required />
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Agent
          <select name="agent" defaultValue={agentId ?? "all"} className={cn(field, "max-w-48")}>
            <option value="all">All agents</option>
            {agents.map((agent) => (
              <option key={agent.id} value={agent.id}>
                {agent.name ?? "Unnamed agent"}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="h-9 rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground hover:bg-primary/90">
          Apply
        </button>
      </form>
    </div>
  );
}
