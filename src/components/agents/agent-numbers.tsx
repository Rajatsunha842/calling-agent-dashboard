import type { AgentStats } from "@/lib/agents";
import { formatDuration, formatNumber, formatPercent } from "@/lib/format";

const STATS_DAYS = 30;

export function AgentNumbers({ stats }: { stats: AgentStats | null }) {
  const items = stats
    ? [
        { label: "Calls", value: formatNumber(stats.placed) },
        { label: "Pickup rate", value: formatPercent(stats.answered, stats.settled) },
        { label: "HOT rate", value: formatPercent(stats.hot, stats.allAnswered), note: "of answered calls" },
        { label: "Average length", value: stats.allAnswered > 0 ? formatDuration(stats.answeredSecs / stats.allAnswered) : "—", note: "answered calls" },
        { label: "Credits per call", value: stats.total > 0 ? formatNumber(Math.round(stats.credits / stats.total)) : "—" },
      ]
    : [];
  if (!stats) return <p className="text-sm text-muted-foreground">No calls in the last {STATS_DAYS} days.</p>;
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-5">
      {items.map((item) => (
        <div key={item.label}>
          <dt className="text-xs text-muted-foreground">{item.label}</dt>
          <dd className="text-lg font-semibold tabular-nums">{item.value}</dd>
          {item.note ? <div className="text-[11px] text-muted-foreground">{item.note}</div> : null}
        </div>
      ))}
    </dl>
  );
}

