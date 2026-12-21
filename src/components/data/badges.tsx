import { Badge } from "@/components/ui/badge";

const OUTCOME_LABEL: Record<string, string> = { answered: "Answered", no_answer: "No answer", failed: "Failed", in_progress: "Ringing" };
export const outcomeLabel = (outcome: string) => OUTCOME_LABEL[outcome] ?? outcome;

export function OutcomeBadge({ outcome }: { outcome: string }) {
  return <Badge variant={outcome === "answered" ? "default" : outcome === "failed" ? "destructive" : "secondary"}>{outcomeLabel(outcome)}</Badge>;
}

const DOT: Record<string, string> = { HOT: "bg-hot", WARM: "bg-warm", COLD: "bg-cold" };

/** A small colored dot for HOT, WARM or COLD. The text beside it stays in the normal text color. */
export function StatusDot({ value }: { value: string }) {
  const color = DOT[value.toUpperCase()];
  return color ? <span aria-hidden className={`inline-block size-2 shrink-0 rounded-full ${color}`} /> : null;
}

/** HOT, WARM, COLD and anything else the agent recorded. */
export function LeadStatusBadge({ value }: { value: string | null | undefined }) {
  if (!value) return <span className="text-muted-foreground">—</span>;
  const v = value.toUpperCase();
  if (!DOT[v]) return <Badge variant="outline">{v}</Badge>;
  return (
    <span className="inline-flex items-center gap-1.5 text-sm whitespace-nowrap">
      <StatusDot value={v} />
      {v}
    </span>
  );
}

/** Dialing state from the sheet: NEW, RETRY, CALLBACK, ... */
export function QueueBadge({ value }: { value: string | null | undefined }) {
  if (!value) return <span className="text-muted-foreground">—</span>;
  return <Badge variant="outline">{value.toUpperCase()}</Badge>;
}
