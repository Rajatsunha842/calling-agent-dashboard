"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function SyncButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(null), 8000);
    return () => clearTimeout(timer);
  }, [note]);

  async function sync() {
    setBusy(true);
    setNote(null);
    try {
      const response = await fetch("/api/sync", { method: "POST" });
      const body = (await response.json()) as { ok?: boolean; message?: string; error?: string };
      setNote({ ok: Boolean(body.ok), text: body.message ?? body.error ?? "Could not sync." });
      router.refresh();
    } catch {
      setNote({ ok: false, text: "Could not reach the dashboard server." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button variant="ghost" size="icon" onClick={sync} disabled={busy} aria-label="Sync now" title="Sync now">
        <RefreshCw className={cn(busy && "animate-spin")} />
      </Button>
      {/* Drawn on the page itself, so it sits at the bottom of the screen and not inside the header. */}
      {note
        ? createPortal(
            <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4">
              <p
                className={cn(
                  "pointer-events-auto max-w-md rounded-lg border bg-popover px-4 py-2.5 text-sm shadow-sm",
                  !note.ok && "border-destructive/40 text-destructive",
                )}
              >
                {note.text}
              </p>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
