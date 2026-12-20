import { Badge } from "@/components/ui/badge";

const OUTCOME_LABEL: Record<string, string> = { answered: "Answered", no_answer: "No answer", failed: "Failed", in_progress: "Ringing" };
export const outcomeLabel = (outcome: string) => OUTCOME_LABEL[outcome] ?? outcome;

export function OutcomeBadge({ outcome }: { outcome: string }) {
  return <Badge variant={outcome === "answered" ? "default" : outcome === "failed" ? "destructive" : "secondary"}>{outcomeLabel(outcome)}</Badge>;
}

/** HOT, WARM, COLD and anything else the agent recorded. */
export function LeadStatusBadge({ value }: { value: string | null | undefined }) {
  if (!value) return <span className="text-muted-foreground">—</span>;
  const v = value.toUpperCase();
  return <Badge variant={v === "HOT" ? "destructive" : v === "WARM" ? "warning" : v === "COLD" ? "secondary" : "outline"}>{v}</Badge>;
}

/** Dialing state from the sheet: NEW, RETRY, CALLBACK, ... */
export function QueueBadge({ value }: { value: string | null | undefined }) {
  if (!value) return <span className="text-muted-foreground">—</span>;
  return <Badge variant="outline">{value.toUpperCase()}</Badge>;
}
