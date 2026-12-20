"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";

export function SyncNow() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  async function sync() {
    setBusy(true);
    setNote(null);
    try {
      const body = (await (await fetch("/api/sync", { method: "POST" })).json()) as { ok?: boolean; message?: string };
      setNote({ ok: Boolean(body.ok), text: body.message ?? "Could not sync." });
      router.refresh();
    } catch {
      setNote({ ok: false, text: "Could not reach the dashboard server." });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" onClick={sync} disabled={busy} className="inline-flex h-9 items-center gap-1.5 rounded-md border bg-card px-3 text-sm font-medium hover:bg-accent disabled:opacity-50">
        <RefreshCw className={cn("size-4", busy && "animate-spin")} /> {busy ? "Syncing…" : "Sync now"}
      </button>
      {note ? <span role="status" className={cn("text-sm", note.ok ? "text-muted-foreground" : "text-destructive")}>{note.text}</span> : null}
    </div>
  );
}
