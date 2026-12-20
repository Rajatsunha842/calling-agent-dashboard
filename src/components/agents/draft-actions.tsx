"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { AlertTriangle } from "lucide-react";
import { discardAgentDraft, publishAgent, restoreAgentVersion, type ActionResult } from "@/lib/agent-actions";
import { cn } from "@/lib/utils";

const primary = "inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50";
const plain = "inline-flex h-9 items-center rounded-md border bg-card px-3 text-sm font-medium hover:bg-accent disabled:opacity-50";

export function Notice({ result }: { result: ActionResult | null }) {
  if (!result) return null;
  return (
    <p role="status" className={cn("rounded-lg border px-3 py-2 text-sm", result.ok ? "border-primary/30 bg-primary/5" : "border-destructive/40 bg-destructive/10 text-destructive")}>
      {result.message}
    </p>
  );
}

/** Publish (with a confirm step) and Discard, for an agent that has a draft. */
export function DraftActions({ agentId, agentName, fieldCount, blocker, sampleData }: { agentId: string; agentName: string; fieldCount: number; blocker: string | null; sampleData: boolean }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, startTransition] = useTransition();
  const run = (action: () => Promise<ActionResult>) =>
    startTransition(async () => {
      const done = await action();
      setResult(done);
      setConfirming(false);
      router.refresh();
    });

  return (
    <div className="flex flex-col gap-3">
      <Notice result={result} />
      {blocker ? <p className="text-sm text-destructive">{blocker}</p> : null}
      {confirming ? (
        <div className="flex flex-col gap-3 rounded-lg border border-warning/50 bg-warning/10 p-4">
          <p className="flex items-start gap-2 text-sm font-medium">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
            {sampleData
              ? `Publish ${fieldCount} change${fieldCount === 1 ? "" : "s"} to "${agentName}"? This is sample data, so nothing is sent to ElevenLabs.`
              : `Publish ${fieldCount} change${fieldCount === 1 ? "" : "s"} to the live agent "${agentName}"? The very next phone call will use ${fieldCount === 1 ? "it" : "them"}.`}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={pending} onClick={() => run(() => publishAgent(agentId, true))} className={primary}>
              {pending ? "Publishing…" : "Yes, publish now"}
            </button>
            <button type="button" disabled={pending} onClick={() => setConfirming(false)} className={plain}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={pending || !!blocker} onClick={() => { setResult(null); setConfirming(true); }} className={primary}>
            Publish…
          </button>
          <button type="button" disabled={pending} onClick={() => run(() => discardAgentDraft(agentId))} className={plain}>
            Discard draft
          </button>
        </div>
      )}
    </div>
  );
}

/** Shown when there is no draft, so the result of the last action is still visible. */
export function RestoreButton({ versionId }: { versionId: number }) {
  const router = useRouter();
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <span className="flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={pending}
        className={plain}
        onClick={() =>
          startTransition(async () => {
            const done = await restoreAgentVersion(versionId);
            setResult(done);
            router.refresh();
            if (done.ok) document.getElementById("draft")?.scrollIntoView({ behavior: "smooth" });
          })
        }
      >
        {pending ? "Preparing…" : "Restore this version"}
      </button>
      {result && !result.ok ? <span className="text-xs text-destructive">{result.message}</span> : null}
    </span>
  );
}
