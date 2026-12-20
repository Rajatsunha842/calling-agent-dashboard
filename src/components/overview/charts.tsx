"use client";

import { useRouter } from "next/navigation";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatNumber, formatPercent, formatRupees } from "@/lib/format";
import { formatDay } from "@/lib/range";
import { ChartCard, DataTable } from "./chart-card";

export type DayPoint = { day: string; answered: number; noAnswer: number; failed: number; credits: number };
export type HourPoint = { hour: number; placed: number; answered: number };

const OUTCOMES = [
  { key: "answered", label: "Answered", color: "var(--chart-answered)", param: "answered" },
  { key: "noAnswer", label: "No answer", color: "var(--chart-no-answer)", param: "no_answer" },
  { key: "failed", label: "Failed", color: "var(--chart-failed)", param: "failed" },
] as const;

const axisTick = { fill: "var(--muted-foreground)", fontSize: 12 };
const axisLine = { stroke: "var(--chart-axis)" };

export const hourLabel = (hour: number) => `${hour % 12 === 0 ? 12 : hour % 12} ${hour < 12 ? "am" : "pm"}`;

function TooltipBox({ title, rows }: { title: string; rows: { label: string; value: string; color?: string }[] }) {
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
      <div className="mb-1 font-medium">{title}</div>
      {rows.map((row) => (
        <div key={row.label} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            {row.color ? <span className="size-2 rounded-sm" style={{ background: row.color }} /> : null}
            {row.label}
          </span>
          <span className="tabular-nums">{row.value}</span>
        </div>
      ))}
    </div>
  );
}

/** One piece of a stacked bar: a 2px gap below it, and a rounded top when it is the top piece. */
function StackPiece(props: { x?: number; y?: number; width?: number; height?: number; fill?: string; payload?: DayPoint; dataKey?: string }) {
  const { x = 0, y = 0, width = 0, fill, payload, dataKey } = props;
  const height = props.height ?? 0;
  if (height <= 0 || !payload) return null;
  const keys = OUTCOMES.map((o) => o.key);
  const index = keys.indexOf(dataKey as (typeof keys)[number]);
  const isTop = keys.slice(index + 1).every((k) => payload[k] === 0);
  const isBottom = keys.slice(0, index).every((k) => payload[k] === 0);
  const h = Math.max(1, height - (isBottom ? 0 : 2));
  const r = isTop ? Math.min(4, h, width / 2) : 0;
  return (
    <path
      d={`M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + width - r} Q${x + width},${y} ${x + width},${y + r} V${y + h} Z`}
      fill={fill}
      className="cursor-pointer"
    />
  );
}

export function CallsPerDayChart({ data, drillBase, className }: { data: DayPoint[]; drillBase: string; className?: string }) {
  const router = useRouter();
  const total = data.reduce((sum, d) => sum + d.answered + d.noAnswer + d.failed, 0);
  return (
    <ChartCard
      className={className}
      title="Calls per day"
      description="Calls the agent made, by how they ended. Click a bar to see those calls."
      empty={total === 0 && "No calls were made in this period."}
      table={
        <DataTable
          head={["Day", "Answered", "No answer", "Failed"]}
          rows={data.map((d) => [formatDay(d.day), d.answered, d.noAnswer, d.failed])}
        />
      }
    >
      <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {OUTCOMES.map((o) => (
          <li key={o.key} className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm" style={{ background: o.color }} />
            {o.label}
          </li>
        ))}
      </ul>
      <ResponsiveContainer width="100%" height={240}>
        <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: -16 }}>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="day" tickFormatter={formatDay} tick={axisTick} tickLine={false} axisLine={axisLine} minTickGap={16} />
          <YAxis allowDecimals={false} tick={axisTick} tickLine={false} axisLine={false} />
          <Tooltip
            cursor={{ fill: "var(--muted)", opacity: 0.6 }}
            content={({ active, payload }) => {
              const d = payload?.[0]?.payload as DayPoint | undefined;
              if (!active || !d) return null;
              return (
                <TooltipBox
                  title={formatDay(d.day)}
                  rows={[
                    ...OUTCOMES.map((o) => ({ label: o.label, value: formatNumber(d[o.key]), color: o.color })),
                    { label: "Picked up", value: formatPercent(d.answered, d.answered + d.noAnswer + d.failed) },
                  ]}
                />
              );
            }}
          />
          {OUTCOMES.map((o) => (
            <Bar
              key={o.key}
              dataKey={o.key}
              name={o.label}
              stackId="calls"
              fill={o.color}
              maxBarSize={24}
              isAnimationActive={false}
              shape={(props: object) => <StackPiece {...props} dataKey={o.key} />}
              onClick={(entry: { payload?: DayPoint }) => {
                const day = entry.payload?.day;
                if (day) router.push(`/calls?from=${day}&to=${day}&outcome=${o.param}${drillBase}`);
              }}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

export function CreditsPerDayChart({ data, rupeesPerCredit, className }: { data: DayPoint[]; rupeesPerCredit: number | null; className?: string }) {
  const total = data.reduce((sum, d) => sum + d.credits, 0);
  const money = (credits: number) => formatRupees(credits * (rupeesPerCredit ?? 0));
  return (
    <ChartCard
      className={className}
      title="Credits per day"
      description="ElevenLabs credits used by calls each day."
      empty={total === 0 && "No credits were used in this period."}
      table={
        <DataTable
          head={rupeesPerCredit ? ["Day", "Credits", "Rupees"] : ["Day", "Credits"]}
          rows={data.map((d) => [formatDay(d.day), formatNumber(d.credits), ...(rupeesPerCredit ? [money(d.credits)] : [])])}
        />
      }
    >
      <ResponsiveContainer width="100%" height={240}>
        <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="day" tickFormatter={formatDay} tick={axisTick} tickLine={false} axisLine={axisLine} minTickGap={16} />
          <YAxis
            tick={axisTick}
            tickLine={false}
            axisLine={false}
            width={44}
            tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 100) / 10}k` : String(v))}
          />
          <Tooltip
            cursor={{ fill: "var(--muted)", opacity: 0.6 }}
            content={({ active, payload }) => {
              const d = payload?.[0]?.payload as DayPoint | undefined;
              if (!active || !d) return null;
              return (
                <TooltipBox
                  title={formatDay(d.day)}
                  rows={[
                    { label: "Credits", value: formatNumber(d.credits), color: "var(--chart-answered)" },
                    ...(rupeesPerCredit ? [{ label: "In rupees", value: money(d.credits) }] : []),
                  ]}
                />
              );
            }}
          />
          <Bar dataKey="credits" fill="var(--chart-answered)" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

export function PickupByHourChart({ data }: { data: HourPoint[] }) {
  const points = data.map((d) => ({ ...d, rate: d.placed > 0 ? Math.round((d.answered / d.placed) * 1000) / 10 : 0 }));
  return (
    <ChartCard
      title="Pickup rate by hour"
      description="Share of calls that were picked up, by the hour they were made (India time)."
      empty={points.length === 0 && "No finished calls in this period."}
      table={
        <DataTable
          head={["Hour", "Calls", "Answered", "Picked up"]}
          rows={points.map((d) => [hourLabel(d.hour), d.placed, d.answered, formatPercent(d.answered, d.placed)])}
        />
      }
    >
      <ResponsiveContainer width="100%" height={240}>
        <BarChart data={points} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="hour" tickFormatter={hourLabel} tick={axisTick} tickLine={false} axisLine={axisLine} minTickGap={12} />
          <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tickFormatter={(v: number) => `${v}%`} tick={axisTick} tickLine={false} axisLine={false} width={44} />
          <Tooltip
            cursor={{ fill: "var(--muted)", opacity: 0.6 }}
            content={({ active, payload }) => {
              const d = payload?.[0]?.payload as (HourPoint & { rate: number }) | undefined;
              if (!active || !d) return null;
              return (
                <TooltipBox
                  title={`${hourLabel(d.hour)} to ${hourLabel((d.hour + 1) % 24)}`}
                  rows={[
                    { label: "Picked up", value: formatPercent(d.answered, d.placed), color: "var(--chart-answered)" },
                    { label: "Answered", value: `${formatNumber(d.answered)} of ${formatNumber(d.placed)}` },
                  ]}
                />
              );
            }}
          />
          <Bar dataKey="rate" fill="var(--chart-answered)" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}
