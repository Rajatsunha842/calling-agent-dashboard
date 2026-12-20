import Link from "next/link";
import { FileText } from "lucide-react";
import { formatDuration, formatNumber, formatRupees } from "@/lib/format";
import type { LeadDetail } from "@/lib/leads";
import { formatDate, formatDateTime } from "@/lib/time";
import { LeadStatusBadge, OutcomeBadge, QueueBadge } from "./badges";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
    </section>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b py-1.5 text-sm last:border-0">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right break-words">{children}</dd>
    </div>
  );
}

const none = (text: string) => <p className="rounded-lg border border-dashed px-3 py-4 text-center text-sm text-muted-foreground">{text}</p>;

export function LeadDetailView({ detail }: { detail: LeadDetail }) {
  const { lead, calls, answers, questions, payments } = detail;
  return (
    <>
      {lead.removedFromSheetAt ? (
        <p className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-warning">
          This lead is no longer in the sheet (noticed on {formatDate(lead.removedFromSheetAt)}). Its history is kept here.
        </p>
      ) : null}

      <Section title="Contact">
        <dl>
          <Fact label="Phone">{lead.phone ? <a className="text-primary hover:underline" href={`tel:${lead.phone}`}>{lead.phone}</a> : "—"}</Fact>
          <Fact label="Email">{lead.email ? <a className="text-primary hover:underline" href={`mailto:${lead.email}`}>{lead.email}</a> : "—"}</Fact>
          <Fact label="Lead ID">{lead.leadId}</Fact>
          {lead.webinarMinutes != null ? <Fact label="Webinar minutes watched">{formatNumber(lead.webinarMinutes)}</Fact> : null}
          {lead.consent ? <Fact label="Consent">{lead.consent}</Fact> : null}
        </dl>
      </Section>

      <Section title="Where this lead stands">
        <dl>
          <Fact label="Status"><QueueBadge value={lead.status} /></Fact>
          <Fact label="Lead status"><LeadStatusBadge value={lead.leadStatus} /></Fact>
          <Fact label="Attempts">{formatNumber(lead.attempts)}</Fact>
          <Fact label="Last call">{formatDateTime(lead.lastCall)}</Fact>
          <Fact label="Next call time">{formatDateTime(lead.nextCallTime)}</Fact>
          <Fact label="Callback time">{lead.callbackText || (lead.callbackTime ? formatDateTime(lead.callbackTime) : "—")}</Fact>
          <Fact label="Payment link sent">{lead.linkSent || "—"}</Fact>
          <Fact label="Payment status">{lead.paymentStatus || "—"}</Fact>
        </dl>
      </Section>

      <Section title="Summary">
        {lead.summary ? <p className="text-sm whitespace-pre-wrap">{lead.summary}</p> : none("No summary yet.")}
        {lead.conversationId ? (
          <Link href={`/calls/${encodeURIComponent(lead.conversationId)}`} className="inline-flex w-fit items-center gap-1.5 text-sm text-primary hover:underline">
            <FileText className="size-4" /> Open the transcript of the latest call
          </Link>
        ) : null}
      </Section>

      <Section title={`Calls to this lead (${calls.length})`}>
        {calls.length === 0
          ? none("No calls found for this lead.")
          : (
            <ul className="divide-y rounded-lg border">
              {calls.map((call) => (
                <li key={call.id}>
                  <Link href={`/calls/${encodeURIComponent(call.id)}`} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2 text-sm hover:bg-accent/60">
                    <span>
                      {formatDateTime(call.startedAt)}
                      {call.direction === "inbound" ? <span className="text-muted-foreground"> (they called)</span> : null}
                    </span>
                    <span className="flex items-center gap-2">
                      {call.durationSecs > 0 ? <span className="text-muted-foreground tabular-nums">{formatDuration(call.durationSecs)}</span> : null}
                      <OutcomeBadge outcome={call.outcome} />
                      {call.leadStatus ? <LeadStatusBadge value={call.leadStatus} /> : null}
                      {call.hasTranscript ? <span className="text-primary">Transcript</span> : null}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
      </Section>

      <Section title="Question answers">
        {answers.length === 0
          ? none("No answers recorded for this lead.")
          : answers.map((row) => (
            <div key={row.id} className="rounded-lg border p-3">
              <div className="mb-2 text-xs text-muted-foreground">
                {row.date ? formatDate(row.date) : "No date"}
                {row.status ? `, ${row.status}` : ""}
              </div>
              <dl className="flex flex-col gap-2">
                {(row.answers ?? []).filter((a) => a.answer).map((a, i) => (
                  <div key={i} className="text-sm">
                    <dt className="text-muted-foreground">{a.question}</dt>
                    <dd>{a.answer}</dd>
                  </div>
                ))}
                {row.note ? (
                  <div className="text-sm">
                    <dt className="text-muted-foreground">Note</dt>
                    <dd>{row.note}</dd>
                  </div>
                ) : null}
              </dl>
            </div>
          ))}
      </Section>

      {questions.length > 0 ? (
        <Section title="Follow-up questions">
          {questions.map((q) => (
            <div key={q.id} className="rounded-lg border p-3 text-sm">
              <div>{q.question || "No question text"}</div>
              <div className="mt-1 text-xs text-muted-foreground">
                {q.date ? formatDate(q.date) : "No date"}
                {q.status ? `, ${q.status}` : ", open"}
              </div>
              {q.answer ? <div className="mt-1 text-muted-foreground">Answer: {q.answer}</div> : null}
            </div>
          ))}
        </Section>
      ) : null}

      {payments.length > 0 ? (
        <Section title="Payment links">
          <ul className="divide-y rounded-lg border">
            {payments.map((p) => (
              <li key={p.rowKey} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <span>{p.created ? formatDate(p.created) : "No date"}</span>
                <span className="tabular-nums">
                  {p.amountRs != null ? formatRupees(p.amountRs) : ""} <span className="text-muted-foreground">{p.status || ""}</span>
                </span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </>
  );
}
