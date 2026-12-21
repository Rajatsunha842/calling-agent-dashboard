import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CallsPerDayChart, CreditsPerDayChart, PickupByHourChart } from "@/components/overview/charts";
import { OverviewFilters } from "@/components/overview/filters";
import { StatusDot } from "@/components/data/badges";
import { PlanPriceForm } from "@/components/overview/plan-price-form";
import { formatNumber, formatPercent, formatRupees } from "@/lib/format";
import { getAgentOptions, getOverview, getPlanPrice } from "@/lib/overview";
import { resolveRange } from "@/lib/range";
import { formatDate, formatDateTime } from "@/lib/time";

export const metadata: Metadata = { title: "Overview" };

type Search = Promise<Record<string, string | string[] | undefined>>;

/** One card holding several related numbers, split by thin dividers. */
function Group({ label, columns, children }: { label: string; columns: string; children: React.ReactNode }) {
  return (
    <section aria-label={label} className="h-full overflow-hidden rounded-xl border bg-card">
      <div className={`-mr-px -mb-px grid h-[calc(100%+1px)] ${columns}`}>{children}</div>
    </section>
  );
}

function Tile({ label, value, note, href, dot }: { label: string; value: string; note?: string; href: string; dot?: boolean }) {
  return (
    <Link href={href} className="group flex flex-col gap-1.5 border-r border-b p-4 transition-colors hover:bg-accent/60 sm:p-6">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        {dot ? <StatusDot value={label} /> : null}
        {label}
        <ArrowRight className="ml-auto size-3.5 opacity-0 transition-opacity group-hover:opacity-100" />
      </div>
      <div className="text-3xl leading-tight font-semibold tracking-tight tabular-nums">{value}</div>
      {note ? <div className="text-xs text-muted-foreground">{note}</div> : null}
    </Link>
  );
}

function Figure({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b py-2 last:border-0">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="text-right">
        <span className="font-medium tabular-nums">{value}</span>
        {note ? <span className="block text-xs text-muted-foreground tabular-nums">{note}</span> : null}
      </span>
    </div>
  );
}

function ListCard({ title, description, count, href, empty, children }: { title: string; description: string; count: number; href: string; empty: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-3">
        <div className="flex flex-col gap-1.5">
          <CardTitle>
            {title} <span className="font-normal text-muted-foreground tabular-nums">({formatNumber(count)})</span>
          </CardTitle>
          <CardDescription>{description}</CardDescription>
        </div>
        {count > 0 ? (
          <Link href={href} className="shrink-0 text-sm text-link hover:underline">
            See all
          </Link>
        ) : null}
      </CardHeader>
      <CardContent>
        {count === 0 ? <p className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">{empty}</p> : <ul className="divide-y">{children}</ul>}
      </CardContent>
    </Card>
  );
}

export default async function OverviewPage({ searchParams }: { searchParams: Search }) {
  const params = await searchParams;
  const one = (key: string) => (typeof params[key] === "string" ? (params[key] as string) : undefined);
  const range = resolveRange({ range: one("range"), from: one("from"), to: one("to") });
  const agents = getAgentOptions();
  const agentId = agents.some((a) => a.id === one("agent")) ? one("agent")! : null;
  const data = getOverview(range, agentId);
  const planPrice = getPlanPrice();
  const { tiles, plan, spend, lists } = data;

  const rupeesPerCredit = planPrice && plan && plan.creditsLimit > 0 ? planPrice / plan.creditsLimit : null;
  const inRupees = (credits: number | null) => (rupeesPerCredit != null && credits != null ? formatRupees(credits * rupeesPerCredit) : undefined);
  const credits = (value: number | null) => (value == null ? "—" : formatNumber(Math.round(value)));

  const agentParam = agentId ? `&agent=${encodeURIComponent(agentId)}` : "";
  const callsLink = (extra = "") => `/calls?from=${range.fromDay}&to=${range.toDay}${agentParam}${extra}`;
  const settled = tiles.placed - tiles.ringing;
  const funnelMax = Math.max(1, ...data.funnel.map((f) => f.value));
  const splitTotal = spend.voiceCredits + spend.llmCredits;

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        <OverviewFilters range={range} agentId={agentId} agents={agents} />
        <p className="text-sm text-muted-foreground">
          Showing {range.key === "custom" ? range.label : range.label.toLowerCase()}
          {range.key === "custom" ? "" : ` (${formatDate(range.from)}${range.fromDay === range.toDay ? "" : ` to ${formatDate(range.to.getTime() - 1)}`})`}
          {agentId ? `, ${agents.find((a) => a.id === agentId)?.name ?? "one agent"} only` : ", all agents"}. Days are counted in India time.
        </p>
      </div>

      <div className="flex flex-col gap-5">
        <Group label="Calls" columns="grid-cols-3">
          <Tile
            label="Calls placed"
            value={formatNumber(tiles.placed)}
            note={[tiles.ringing ? `${formatNumber(tiles.ringing)} still ringing` : "", tiles.inbound ? `plus ${formatNumber(tiles.inbound)} calls received` : ""].filter(Boolean).join(", ") || "Calls the agent made"}
            href={callsLink("&direction=outbound")}
          />
          <Tile label="Answered" value={formatNumber(tiles.answered)} note={`${formatPercent(tiles.answered, settled)} picked up`} href={callsLink("&direction=outbound&outcome=answered")} />
          <Tile label="Completed" value={formatNumber(tiles.completed)} note={`${formatPercent(tiles.completed, tiles.answered)} of answered calls got a lead status`} href={callsLink("&direction=outbound&completed=yes")} />
        </Group>
        <div className="grid gap-5 lg:grid-cols-5">
          <div className="lg:col-span-3">
            <Group label="People by lead status" columns="grid-cols-3">
              <Tile dot label="HOT" value={formatNumber(tiles.hot)} note="People, by their latest call" href={callsLink("&lead_status=HOT")} />
              <Tile dot label="WARM" value={formatNumber(tiles.warm)} note="People, by their latest call" href={callsLink("&lead_status=WARM")} />
              <Tile dot label="COLD" value={formatNumber(tiles.cold)} note="People, by their latest call" href={callsLink("&lead_status=COLD")} />
            </Group>
          </div>
          <div className="lg:col-span-2">
            <Group label="Credits" columns="grid-cols-2">
              <Tile label="Credits spent" value={formatNumber(tiles.creditsSpent)} note={inRupees(tiles.creditsSpent) ?? "Add the plan price below to see rupees"} href={callsLink()} />
              <Tile
                label="Credits left"
                value={plan ? formatNumber(plan.creditsLeft) : "—"}
                note={plan ? `of ${formatNumber(plan.creditsLimit)} this billing period${plan.resetsAt ? `, resets ${formatDate(plan.resetsAt)}` : ""}` : "Not known until ElevenLabs is connected"}
                href="/settings"
              />
            </Group>
          </div>
        </div>
      </div>

      {!data.hasCalls ? (
        <p className="rounded-xl border bg-card px-4 py-6 text-center text-sm text-muted-foreground">
          No calls were found for this period{agentId ? " and agent" : ""}. Try a longer date range.
        </p>
      ) : null}

      <section aria-labelledby="spend-heading" className="flex flex-col gap-4">
        <h2 id="spend-heading" className="text-lg font-semibold">Spend</h2>
        <div className="grid gap-5 lg:grid-cols-3">
          <CreditsPerDayChart data={data.days} rupeesPerCredit={rupeesPerCredit} className="lg:col-span-2" />
          <Card>
            <CardHeader>
              <CardTitle>What calls cost</CardTitle>
              <CardDescription>Credits in this period, averaged out.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <div>
                <Figure label="Per call" value={credits(spend.perCall)} note={inRupees(spend.perCall)} />
                <Figure label="Per answered call" value={credits(spend.perAnswered)} note={inRupees(spend.perAnswered)} />
                <Figure label="Per HOT lead" value={credits(spend.perHot)} note={inRupees(spend.perHot)} />
              </div>
              {splitTotal > 0 ? (
                <div className="flex flex-col gap-2">
                  <div className="text-sm text-muted-foreground">Where the credits go</div>
                  <div className="flex h-3 gap-0.5 overflow-hidden rounded-sm" role="img" aria-label={`Voice and calling ${formatPercent(spend.voiceCredits, splitTotal)}, language model ${formatPercent(spend.llmCredits, splitTotal)}`}>
                    <div style={{ width: `${(spend.voiceCredits / splitTotal) * 100}%`, background: "var(--chart-answered)" }} />
                    <div className="flex-1" style={{ background: "var(--chart-no-answer)" }} />
                  </div>
                  <ul className="flex flex-col gap-1 text-sm">
                    <li className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-muted-foreground"><span className="size-2.5 rounded-sm" style={{ background: "var(--chart-answered)" }} />Voice and calling</span>
                      <span className="tabular-nums">{formatNumber(spend.voiceCredits)} ({formatPercent(spend.voiceCredits, splitTotal)})</span>
                    </li>
                    <li className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-muted-foreground"><span className="size-2.5 rounded-sm" style={{ background: "var(--chart-no-answer)" }} />Language model</span>
                      <span className="tabular-nums">{formatNumber(spend.llmCredits)} ({formatPercent(spend.llmCredits, splitTotal)})</span>
                    </li>
                  </ul>
                  {spend.otherCredits > 0 ? <p className="text-xs text-muted-foreground">{formatNumber(spend.otherCredits)} more credits are from calls whose breakdown is not known yet.</p> : null}
                </div>
              ) : null}
              <div className="flex flex-col gap-1.5 border-t pt-3">
                <PlanPriceForm price={planPrice} />
                <p className="text-xs text-muted-foreground">
                  {rupeesPerCredit != null
                    ? `1,000 credits are counted as ${formatRupees(rupeesPerCredit * 1000)}: the plan price divided by the ${formatNumber(plan!.creditsLimit)} credits in the plan.`
                    : plan
                      ? "Enter what you pay each month to also see costs in rupees."
                      : "Rupees appear once ElevenLabs is connected and the plan price is entered."}
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      </section>

      <section aria-labelledby="calling-heading" className="flex flex-col gap-4">
        <h2 id="calling-heading" className="text-lg font-semibold">Calling</h2>
        <div className="grid gap-5 lg:grid-cols-3">
          <CallsPerDayChart data={data.days} drillBase={agentParam} className="lg:col-span-2" />
          <Card>
            <CardHeader>
              <CardTitle>From lead to paid</CardTitle>
              <CardDescription>How many people reach each step in this period.</CardDescription>
            </CardHeader>
            <CardContent>
              <ol className="flex flex-col gap-2.5">
                {data.funnel.map((step, i) => (
                  <li key={step.stage} title={step.note}>
                    <div className="flex items-baseline justify-between gap-2 text-sm">
                      <span>{step.stage}</span>
                      <span className="tabular-nums">
                        <span className="font-medium">{formatNumber(step.value)}</span>
                        {i > 0 ? <span className="ml-1.5 text-xs text-muted-foreground">{formatPercent(step.value, data.funnel[i - 1].value)} of previous</span> : null}
                      </span>
                    </div>
                    <div className="mt-1 h-2.5">
                      <div className="h-full rounded-r-sm" style={{ width: `${Math.max(step.value > 0 ? 1 : 0, (step.value / funnelMax) * 100)}%`, background: "var(--chart-answered)" }} />
                    </div>
                  </li>
                ))}
              </ol>
              {data.paidAmountRs > 0 ? <p className="mt-3 text-xs text-muted-foreground">Payments received in this period: {formatRupees(data.paidAmountRs)}.</p> : null}
            </CardContent>
          </Card>
        </div>
        <PickupByHourChart data={data.hours} />
      </section>

      <section aria-labelledby="queue-heading" className="flex flex-col gap-4">
        <div>
          <h2 id="queue-heading" className="text-lg font-semibold">Queue</h2>
          <p className="text-sm text-muted-foreground">Where the {formatNumber(data.totalLeads)} leads in the sheet stand right now.</p>
        </div>
        <Group label="Leads by dialing state" columns="grid-cols-2 sm:grid-cols-4">
          {data.queue.map((item) => (
            <Link key={item.status} href={`/leads?status=${encodeURIComponent(item.status)}`} className="flex flex-col gap-1.5 border-r border-b p-4 transition-colors hover:bg-accent/60 sm:p-5">
              <div className="text-sm text-muted-foreground">{item.status}</div>
              <div className="text-2xl font-semibold tracking-tight tabular-nums">{formatNumber(item.count)}</div>
            </Link>
          ))}
        </Group>
      </section>

      <section aria-labelledby="todo-heading" className="flex flex-col gap-4">
        <h2 id="todo-heading" className="text-lg font-semibold">Needs attention</h2>
        <div className="grid gap-5 lg:grid-cols-3">
          <ListCard title="Callbacks waiting" description="Asked to be called back. Oldest first, in their own words." count={lists.callbackCount} href="/leads?status=CALLBACK" empty="Nobody is waiting for a callback.">
            {lists.callbacks.map((lead) => (
              <li key={lead.leadId} className="py-2.5">
                <Link href={`/leads?lead=${encodeURIComponent(lead.leadId)}`} className="block hover:text-link">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate font-medium">{lead.name || "No name"}</span>
                    <span className="shrink-0 text-sm tabular-nums">{lead.callbackText || (lead.callbackTime ? formatDateTime(lead.callbackTime) : "No time given")}</span>
                  </div>
                  <div className="text-xs text-muted-foreground">{lead.lastCall ? `Asked on ${formatDateTime(lead.lastCall)}` : "Call time not recorded"}</div>
                </Link>
              </li>
            ))}
          </ListCard>
          <ListCard title="Newest HOT leads" description="Most recently called first." count={lists.hotLeadCount} href="/leads?lead_status=HOT" empty="No HOT leads yet.">
            {lists.hotLeads.map((lead) => (
              <li key={lead.leadId} className="py-2.5">
                <Link href={`/leads?lead=${encodeURIComponent(lead.leadId)}`} className="block hover:text-link">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate font-medium">{lead.name || "No name"}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{lead.lastCall ? formatDate(lead.lastCall) : ""}</span>
                  </div>
                  <div className="line-clamp-2 text-xs text-muted-foreground">{lead.summary || "No summary"}</div>
                </Link>
              </li>
            ))}
          </ListCard>
          <ListCard title="Open follow-up questions" description="Questions the agent could not answer on the call." count={lists.openFollowUpCount} href="/leads?followups=open" empty="No open questions.">
            {lists.openFollowUps.map((item) => (
              <li key={item.id} className="py-2.5">
                <div className="line-clamp-2 text-sm">{item.question || "No question text"}</div>
                <div className="text-xs text-muted-foreground">
                  {item.name || "No name"}
                  {item.date ? `, ${formatDate(item.date)}` : ""}
                </div>
              </li>
            ))}
          </ListCard>
        </div>
      </section>
    </div>
  );
}
