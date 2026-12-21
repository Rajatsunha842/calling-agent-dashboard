"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Copy, Phone, X } from "lucide-react";
import { StatusDot } from "@/components/data/badges";
import { MY_CALL, RATINGS, formatShortTime, toFieldTime, type EditableField, type SheetRow } from "@/lib/call-sheet-shared";
import { cn } from "@/lib/utils";

const choice = "min-h-11 rounded-lg border px-2 text-sm hover:border-input aria-pressed:border-foreground/70 aria-pressed:bg-accent aria-pressed:font-medium";
const wide = "inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border bg-card px-4 text-sm font-medium hover:border-input";

/** "+91 55555 00016" for reading, "+915555500016" for the phone dialer. */
export function phoneForms(phone: string | null) {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (!digits) return { shown: "No phone number", dial: null };
  const full = digits.length === 10 ? `91${digits}` : digits;
  const shown = full.length === 12 && full.startsWith("91") ? `+91 ${full.slice(2, 7)} ${full.slice(7)}` : `+${full}`;
  return { shown, dial: `+${full}` };
}

/**
 * The panel a caller works in: who to call, what the AI agent learned, and
 * what happened on the call. Calls are placed on the caller's own phone.
 */
export function CallPanel({
  row, loading, onCall, detailsHref, edit, onStart, onCopy, onNext, onClose,
}: {
  row: SheetRow | null;
  loading: boolean;
  onCall: boolean;
  detailsHref: string;
  edit: (field: EditableField, value: string) => void;
  onStart: () => void;
  onCopy: () => void;
  /** Saves the notes, then opens the next person. Returns a message when something is still missing. */
  onNext: (notes: string) => "result" | "time" | null;
  onClose: (notes: string) => void;
}) {
  const [notes, setNotes] = useState(row?.notes ?? "");
  const [missing, setMissing] = useState<"result" | "time" | null>(null);
  const time = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    panel.current?.focus({ preventScroll: true });
  }, []);
  const keys = (event: React.KeyboardEvent) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      onClose(notes);
    }
  };
  const frame = "enter-side flex w-full flex-col outline-none gap-5 overflow-y-auto border-l bg-card p-5 max-[1119px]:fixed max-[1119px]:inset-y-0 max-[1119px]:right-0 max-[1119px]:z-40 sm:w-[352px] sm:shrink-0";
  if (!row) {
    return (
      <aside ref={panel} tabIndex={-1} onKeyDown={keys} aria-label="Call panel" className={frame}>
        {loading ? (
          <div role="status" aria-label="Loading this lead" className="flex flex-col gap-4">
            <div className="shimmer h-5 w-2/3 rounded-md" />
            <div className="shimmer h-4 w-1/2 rounded-md" />
            <div className="shimmer h-20 rounded-xl" />
            <div className="shimmer h-24 rounded-xl" />
          </div>
        ) : (
          <>
            <p className="font-medium">This lead is not in the dashboard.</p>
            <button type="button" onClick={() => onClose("")} className={wide}>Close</button>
          </>
        )}
      </aside>
    );
  }
  const phone = phoneForms(row.phone);
  const blocked = row.queue === "DNC";
  const next = () => {
    const problem = onNext(notes);
    setMissing(problem);
    if (problem === "time") time.current?.focus();
  };

  return (
    <aside ref={panel} tabIndex={-1} onKeyDown={keys} aria-label="Call panel" className={frame}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg leading-tight font-semibold">{row.name || "No name"}</h2>
          <p className="mt-0.5 text-base text-muted-foreground tabular-nums">{phone.shown}</p>
        </div>
        <button type="button" onClick={() => onClose(notes)} aria-label="Close panel" className="grid size-10 shrink-0 place-items-center rounded-lg hover:bg-accent">
          <X className="size-4" />
        </button>
      </div>

      {blocked ? <p className="rounded-xl bg-accent px-4 py-3 text-sm">This person asked not to be called. They are marked do not call in the sheet.</p> : null}

      {phone.dial && !blocked ? (
        <div className="flex gap-2">
          {onCall ? (
            <p className="flex min-h-11 flex-1 items-center justify-center rounded-lg bg-accent px-3 text-sm">Call in progress on your phone</p>
          ) : (
            <a href={`tel:${phone.dial}`} onClick={onStart} className={cn(wide, "flex-1 border-foreground/70")}>
              <Phone className="size-4" /> Start call
            </a>
          )}
          <button type="button" onClick={onCopy} aria-label="Copy the phone number" title="Copy the number" className="grid min-h-11 w-11 shrink-0 place-items-center rounded-lg border hover:border-input">
            <Copy className="size-4" />
          </button>
        </div>
      ) : null}

      <div className="rounded-xl bg-background px-4 py-3 text-sm">
        <p className="mb-1 text-xs font-medium text-muted-foreground">{row.lastCall ? `AI agent spoke to them ${formatShortTime(row.lastCall)}` : "The AI agent has not spoken to them yet"}</p>
        {row.summary || <span className="text-muted-foreground">No summary from the AI agent.</span>}
      </div>

      <div>
        <p id="cp-result" className={cn("mb-2 text-xs", missing === "result" ? "text-destructive" : "text-muted-foreground")}>
          {missing === "result" ? "Choose what happened on your call first." : "What happened on your call?"}
        </p>
        <div role="group" aria-labelledby="cp-result" className="grid grid-cols-2 gap-2">
          {MY_CALL.slice(1).map((result) => (
            <button key={result} type="button" aria-pressed={row.myCall === result} onClick={() => { setMissing(null); edit("myCall", row.myCall === result ? "Not called" : result); }} className={choice}>
              {result}
            </button>
          ))}
        </div>
      </div>

      {row.myCall === "Call back" ? (
        <label className={cn("flex flex-col gap-2 text-xs", missing === "time" ? "text-destructive" : "text-muted-foreground")}>
          {missing === "time" ? "Choose the date and time to call back." : "When should we call back? (India time)"}
          <input
            ref={time}
            key={row.leadId}
            type="datetime-local"
            defaultValue={toFieldTime(row.callAgain)}
            onChange={(e) => { setMissing(null); if (e.target.value) edit("callAgain", e.target.value); }}
            className="h-11 rounded-lg border bg-card px-3 text-base text-foreground"
          />
        </label>
      ) : null}

      <div>
        <p id="cp-rating" className="mb-2 text-xs text-muted-foreground">How interested are they?</p>
        <div role="group" aria-labelledby="cp-rating" className="grid grid-cols-3 gap-2">
          {RATINGS.map((rating) => (
            <button key={rating} type="button" aria-pressed={row.rating === rating} onClick={() => edit("rating", rating)} className={cn(choice, "inline-flex items-center justify-center gap-2")}>
              <StatusDot value={rating} />
              {rating}
            </button>
          ))}
        </div>
      </div>

      <label className="flex flex-col gap-2 text-xs text-muted-foreground">
        My notes
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          onBlur={() => notes !== row.notes && edit("notes", notes)}
          maxLength={2000}
          placeholder="Write what they said"
          className="min-h-20 resize-y rounded-lg border bg-card px-3 py-2.5 text-base text-foreground"
        />
      </label>

      <button type="button" onClick={next} className={wide}>Save and open next lead</button>
      <Link href={detailsHref} scroll={false} className="text-center text-sm text-link hover:underline">Full details and call history</Link>
    </aside>
  );
}

/** The small bar shown while a call is being timed. The only glass surface in the dashboard. */
export function LiveCallBar({ name, startedAt, onEnd }: { name: string; startedAt: number; onEnd: (seconds: number) => void }) {
  const [now, setNow] = useState(startedAt);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.round((now - startedAt) / 1000));
  return (
    <div role="status" aria-label={`Timing your call with ${name}`} className="live-bar enter fixed bottom-16 left-1/2 z-50 flex max-w-[calc(100%-1.5rem)] -translate-x-1/2 items-center gap-4 rounded-2xl border py-2.5 pr-2.5 pl-5">
      <span aria-hidden className="size-2 shrink-0 rounded-full bg-success" />
      <b className="truncate font-medium">{name}</b>
      <time className="text-muted-foreground tabular-nums">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</time>
      <button type="button" onClick={() => onEnd(seconds)} className="inline-flex h-10 shrink-0 items-center rounded-lg border border-destructive bg-destructive px-4 text-sm font-medium text-card">
        Call ended
      </button>
    </div>
  );
}
