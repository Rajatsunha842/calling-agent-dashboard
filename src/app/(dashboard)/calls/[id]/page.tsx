import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { CallPlayer } from "@/components/calls/call-player";
import { LeadStatusBadge, OutcomeBadge } from "@/components/data/badges";
import { getCall, isSampleData } from "@/lib/calls";
import { formatDuration, formatNumber } from "@/lib/format";
import { param } from "@/lib/people";
import { formatDateTime } from "@/lib/time";

export const metadata: Metadata = { title: "Call" };

/** "income_goal" reads better as "Income goal". */
const readable = (id: string) => {
  const text = id.replace(/[_-]+/g, " ").trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
};
const shown = (value: string | number | boolean | null) => (value === true ? "Yes" : value === false ? "No" : String(value));

export default async function CallPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const found = getCall(decodeURIComponent(id));
  const back = (
    <Link href="/calls" className="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
      <ArrowLeft className="size-4" /> All calls
    </Link>
  );
  if (!found) {
    return (
      <div className="flex flex-col gap-4">
        {back}
        <p className="rounded-xl border border-dashed bg-card px-4 py-12 text-center text-sm text-muted-foreground">
          This call is not in the dashboard. It may be too new (try Sync), or the address may be wrong.
        </p>
      </div>
    );
  }
  const { call, lead } = found;
  const answers = Object.entries(call.dataCollection ?? {}).filter(([, value]) => value != null && value !== "");
  const checks = Object.entries(call.evaluation ?? {});

  return (
    <div className="flex flex-col gap-4">
      {back}
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-semibold">
          {lead ? (
            <Link href={`/leads?lead=${encodeURIComponent(lead.leadId)}`} className="hover:text-primary hover:underline">{lead.name || "No name"}</Link>
          ) : (
            "Not in the sheet"
          )}
          {call.phone ? <span className="ml-2 text-base font-normal text-muted-foreground">{call.phone}</span> : null}
        </h2>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-muted-foreground">
          <span>{formatDateTime(call.startedAt)}</span>
          <span>{call.direction === "inbound" ? "They called" : "The agent called"}</span>
          {call.durationSecs > 0 ? <span>{formatDuration(call.durationSecs)}</span> : null}
          <OutcomeBadge outcome={call.outcome} />
          {call.leadStatus ? <LeadStatusBadge value={call.leadStatus} /> : null}
          <span>{formatNumber(call.credits)} credits</span>
          {call.agentName ? <span>Agent: {call.agentName}</span> : null}
        </div>
      </div>

      <CallPlayer callId={call.conversationId} turns={call.transcript ?? []} hasAudio={call.hasAudio} sampleData={isSampleData()} highlight={param(await searchParams, "q")}>
        <section className="flex flex-col gap-2 rounded-xl border bg-card p-4 shadow-xs">
          <h2 className="font-semibold">Summary</h2>
          {call.summaryTitle ? <div className="text-sm font-medium">{call.summaryTitle}</div> : null}
          <p className="text-sm whitespace-pre-wrap text-muted-foreground">{call.summary || "No summary for this call."}</p>
        </section>
        <section className="flex flex-col gap-2 rounded-xl border bg-card p-4 shadow-xs">
          <h2 className="font-semibold">Collected answers</h2>
          {answers.length === 0 ? (
            <p className="text-sm text-muted-foreground">The agent did not record any answers on this call.</p>
          ) : (
            <dl>
              {answers.map(([key, value]) => (
                <div key={key} className="flex items-baseline justify-between gap-4 border-b py-1.5 text-sm last:border-0">
                  <dt className="shrink-0 text-muted-foreground">{readable(key)}</dt>
                  <dd className="min-w-0 text-right break-words">{shown(value)}</dd>
                </div>
              ))}
            </dl>
          )}
          {checks.length > 0 ? (
            <>
              <h3 className="mt-2 text-sm font-medium">Quality checks</h3>
              <dl>
                {checks.map(([key, value]) => (
                  <div key={key} className="flex items-baseline justify-between gap-4 border-b py-1.5 text-sm last:border-0">
                    <dt className="text-muted-foreground">{readable(key)}</dt>
                    <dd>{value === "success" ? "Passed" : value === "failure" ? "Not passed" : "Unclear"}</dd>
                  </div>
                ))}
              </dl>
            </>
          ) : null}
          {call.terminationReason ? <p className="text-xs text-muted-foreground">How the call ended: {call.terminationReason}</p> : null}
        </section>
      </CallPlayer>
    </div>
  );
}
