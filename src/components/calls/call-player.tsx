"use client";

import { useEffect, useRef, useState } from "react";
import { Download, Play } from "lucide-react";
import type { TranscriptTurn } from "@/db/schema";
import { clock } from "@/lib/clock";
import { cn } from "@/lib/utils";

const button = "inline-flex h-9 items-center gap-1.5 rounded-md border bg-card px-3 text-sm font-medium hover:bg-accent hover:text-accent-foreground";

/**
 * The recording and the conversation side by side. Clicking a time in the
 * conversation jumps the recording to that moment, and the line being
 * spoken is highlighted while it plays.
 */
export function CallPlayer({ callId, turns, hasAudio, sampleData, highlight, children }: { callId: string; turns: TranscriptTurn[]; hasAudio: boolean; sampleData: boolean; highlight?: string; children?: React.ReactNode }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [now, setNow] = useState(0);
  const [started, setStarted] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const src = `/api/calls/${encodeURIComponent(callId)}/audio`;

  // When the recording cannot be played, ask the server why, in plain words.
  async function explain() {
    try {
      const response = await fetch(src, { headers: { Range: "bytes=0-0" } });
      if (response.ok) return setProblem("The recording could not be played in this browser. Try the download button.");
      setProblem(((await response.json()) as { error?: string }).error ?? "The recording could not be loaded.");
    } catch {
      setProblem("The recording could not be loaded. Check the connection and try again.");
    }
  }

  function jump(secs: number) {
    const el = audio.current;
    if (!el) return;
    el.currentTime = secs;
    setNow(secs);
    void el.play().catch(() => undefined);
  }

  let active = -1;
  if (started) turns.forEach((turn, i) => turn.timeInCallSecs <= now + 0.25 && (active = i));

  const activeRef = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (started && audio.current && !audio.current.paused) activeRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [active, started]);

  const needle = highlight?.toLowerCase();
  const mark = (text: string) => {
    if (!needle) return text;
    const at = text.toLowerCase().indexOf(needle);
    if (at < 0) return text;
    return (
      <>
        {text.slice(0, at)}
        <mark className="rounded-xs bg-warning/30 text-inherit">{text.slice(at, at + needle.length)}</mark>
        {text.slice(at + needle.length)}
      </>
    );
  };

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
      <div className="flex flex-col gap-4 lg:sticky lg:top-20">
        <section className="flex flex-col gap-3 rounded-xl border bg-card p-4 shadow-xs">
          <h2 className="font-semibold">Recording</h2>
          {!hasAudio ? (
            <p className="text-sm text-muted-foreground">This call has no recording.</p>
          ) : problem ? (
            <p className="text-sm text-destructive">{problem}</p>
          ) : (
            <>
              <audio
                ref={audio}
                controls
                preload="none"
                src={src}
                className="w-full"
                onTimeUpdate={(event) => setNow(event.currentTarget.currentTime)}
                onPlay={() => setStarted(true)}
                onError={explain}
              />
              {sampleData ? <p className="text-xs text-muted-foreground">Sample data has no real recordings, so this one is silent. It is the right length, so you can try the time jumps.</p> : null}
            </>
          )}
          <div className="flex flex-wrap gap-2">
            {hasAudio && !problem ? (
              <a href={`${src}?download=1`} className={button}>
                <Download className="size-4" /> Recording
              </a>
            ) : null}
            {turns.length > 0 ? (
              <a href={`/api/calls/${encodeURIComponent(callId)}/transcript`} className={button}>
                <Download className="size-4" /> Transcript
              </a>
            ) : null}
          </div>
        </section>
        {children}
      </div>

      <section className="rounded-xl border bg-card p-4 shadow-xs">
        <h2 className="font-semibold">Conversation</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          {turns.length === 0 ? "" : hasAudio && !problem ? "Agent on the left, prospect on the right. Click a time to hear that moment." : "Agent on the left, prospect on the right."}
        </p>
        {turns.length === 0 ? (
          <p className="rounded-lg border border-dashed px-4 py-10 text-center text-sm text-muted-foreground">There is no transcript for this call. Nothing was said, or its details have not been synced yet.</p>
        ) : (
          <ol className="flex flex-col gap-3">
            {turns.map((turn, i) => {
              const agent = turn.role === "agent";
              const time = clock(turn.timeInCallSecs);
              return (
                <li key={i} ref={i === active ? activeRef : undefined} className={cn("flex max-w-[85%] flex-col gap-1", agent ? "items-start self-start" : "items-end self-end")}>
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span>{agent ? "Agent" : "Prospect"}</span>
                    {hasAudio && !problem ? (
                      <button type="button" onClick={() => jump(turn.timeInCallSecs)} className="inline-flex items-center gap-1 rounded-sm tabular-nums text-primary hover:underline" aria-label={`Play from ${time}`}>
                        <Play className="size-3" />
                        {time}
                      </button>
                    ) : (
                      <span className="tabular-nums">{time}</span>
                    )}
                    {turn.interrupted ? <span>(interrupted)</span> : null}
                  </div>
                  <div
                    className={cn(
                      "rounded-2xl px-3.5 py-2 text-sm whitespace-pre-wrap",
                      agent ? "rounded-tl-sm bg-muted" : "rounded-tr-sm bg-primary text-primary-foreground",
                      i === active && "ring-2 ring-ring ring-offset-2 ring-offset-card",
                    )}
                  >
                    {mark(turn.message)}
                  </div>
                  {turn.tools?.length ? <div className="text-xs text-muted-foreground">Agent action: {turn.tools.join(", ")}</div> : null}
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}
