"use client";

import { EmptyState } from "@/components/data/empty-state";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Play, Search, Square, Star } from "lucide-react";
import { setVoiceFavourite, useVoiceForAgent as assignVoiceToAgent } from "@/lib/agent-actions";
import { cn } from "@/lib/utils";

export type VoiceItem = {
  id: string;
  name: string;
  category: string | null;
  description: string | null;
  language: string | null;
  accent: string | null;
  labels: Record<string, string>;
  previewUrl: string | null;
  favourite: boolean;
};
type AgentItem = { id: string; name: string; voiceId: string | null; draftVoiceId: string | null };

const field = "h-9 rounded-lg border bg-card px-2 text-sm";
const plain = "inline-flex h-9 items-center gap-1.5 rounded-md border bg-card px-3 text-sm font-medium hover:bg-accent disabled:opacity-50";
const LIMIT = 300;

export function VoiceGrid({ voices, agents, sampleData }: { voices: VoiceItem[]; agents: AgentItem[]; sampleData: boolean }) {
  const [search, setSearch] = useState("");
  const [language, setLanguage] = useState("");
  const [onlyFavourites, setOnlyFavourites] = useState(false);
  const [stars, setStars] = useState(() => new Map(voices.map((v) => [v.id, v.favourite])));
  const [, startTransition] = useTransition();

  // One player for the whole page, so two voices never talk over each other.
  const player = useRef<HTMLAudioElement | null>(null);
  const blobUrl = useRef<string | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ id: string; text: string } | null>(null);

  const [line, setLine] = useState("");
  const [lineAgent, setLineAgent] = useState(agents[0]?.id ?? "");

  useEffect(() => () => {
    player.current?.pause();
    if (blobUrl.current) URL.revokeObjectURL(blobUrl.current);
  }, []);

  function stop() {
    player.current?.pause();
    setPlaying(null);
  }

  async function play(key: string, voiceId: string, source: string | { text: string }) {
    stop();
    setProblem(null);
    let url: string;
    if (typeof source === "string") url = source;
    else {
      setBusy(key);
      try {
        const response = await fetch(`/api/voices/${encodeURIComponent(voiceId)}/speak`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: source.text, agentId: lineAgent }),
        });
        if (!response.ok) {
          const body = (await response.json().catch(() => ({}))) as { error?: string };
          setProblem({ id: voiceId, text: body.error ?? "The line could not be spoken." });
          return;
        }
        if (blobUrl.current) URL.revokeObjectURL(blobUrl.current);
        url = blobUrl.current = URL.createObjectURL(await response.blob());
      } catch {
        setProblem({ id: voiceId, text: "The line could not be spoken. Check the connection and try again." });
        return;
      } finally {
        setBusy(null);
      }
    }
    const el = (player.current ??= new Audio());
    el.src = url;
    el.onended = () => setPlaying(null);
    el.onerror = () => {
      setPlaying(null);
      setProblem({ id: voiceId, text: "This sound could not be played." });
    };
    setPlaying(key);
    void el.play().catch(() => setPlaying(null));
  }

  const languages = useMemo(() => [...new Set(voices.map((v) => v.language).filter((l): l is string => !!l))].sort(), [voices]);
  const shown = voices.filter((v) => {
    if (onlyFavourites && !stars.get(v.id)) return false;
    if (language && v.language !== language) return false;
    const needle = search.trim().toLowerCase();
    return !needle || [v.name, v.language, v.accent, v.description, v.category, ...Object.values(v.labels)].some((t) => t?.toLowerCase().includes(needle));
  });
  const lineLength = [...line.trim()].length;

  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-3 rounded-xl border bg-card p-5">
        <div>
          <h2 className="font-semibold">Test line</h2>
          <p className="text-sm text-muted-foreground">
            Type a line in Hindi or English, then press &quot;Speak my line&quot; on any voice below.{" "}
            {sampleData ? "With sample data you hear a placeholder tone instead of speech, and nothing is charged." : "Each time you press it, ElevenLabs charges credits (roughly one per character)."}
          </p>
        </div>
        <textarea value={line} onChange={(e) => setLine(e.target.value)} rows={2} maxLength={LIMIT * 2} placeholder="Namaste, main webinar team se bol rahi hoon. Kya abhi do minute baat ho sakti hai?" className="w-full rounded-lg border bg-card px-3 py-2 text-sm" aria-label="Test line" />
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className={cn("tabular-nums", lineLength > LIMIT ? "text-destructive" : "text-muted-foreground")}>{lineLength} of {LIMIT} characters</span>
          {agents.length > 0 ? (
            <label className="flex items-center gap-2 text-muted-foreground">
              Sound like calls from
              <select value={lineAgent} onChange={(e) => setLineAgent(e.target.value)} className={field}>
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
            </label>
          ) : null}
        </div>
      </section>

      <div className="flex flex-wrap items-end gap-3">
        <label className="relative min-w-48 flex-1 sm:max-w-xs">
          <span className="sr-only">Search voices</span>
          <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, accent or label" className={cn(field, "w-full pl-8")} />
        </label>
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          Language
          <select value={language} onChange={(e) => setLanguage(e.target.value)} className={field}>
            <option value="">Any</option>
            {languages.map((l) => (
              <option key={l} value={l}>{l}</option>
            ))}
          </select>
        </label>
        <label className="flex h-9 items-center gap-2 text-sm">
          <input type="checkbox" checked={onlyFavourites} onChange={(e) => setOnlyFavourites(e.target.checked)} className="size-4" />
          Favourites only
        </label>
        <span className="text-sm text-muted-foreground sm:ml-auto">{shown.length} of {voices.length} voices</span>
      </div>

      {shown.length === 0 ? (
voices.length === 0 ? (
          <EmptyState message="No voices yet. They appear here after the first sync with ElevenLabs." href="/settings" label="Open Settings" />
        ) : (
          <EmptyState message="No voice matches your search or filters." label="Clear search and filters" onAction={() => { setSearch(""); setLanguage(""); setOnlyFavourites(false); }} />
        )
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((voice) => {
            const starred = stars.get(voice.id) ?? false;
            const usedBy = agents.filter((a) => a.voiceId === voice.id);
            const drafted = agents.filter((a) => a.draftVoiceId === voice.id);
            const others = agents.filter((a) => a.voiceId !== voice.id);
            return (
              <li key={voice.id} className="flex flex-col gap-3 rounded-xl border bg-card p-5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate font-semibold">{voice.name}</h3>
                    <p className="text-sm text-muted-foreground">{[voice.language, voice.accent].filter(Boolean).join(" · ") || "Language not given"}</p>
                  </div>
                  <button
                    type="button"
                    aria-pressed={starred}
                    aria-label={starred ? `Remove ${voice.name} from favourites` : `Mark ${voice.name} as a favourite`}
                    onClick={() => {
                      setStars((m) => new Map(m).set(voice.id, !starred));
                      startTransition(() => setVoiceFavourite(voice.id, !starred));
                    }}
                    className="rounded-md p-1.5 hover:bg-accent"
                  >
                    <Star className={cn("size-5", starred ? "fill-foreground text-foreground" : "text-muted-foreground")} />
                  </button>
                </div>
                <ul className="flex flex-wrap gap-1.5">
                  {[voice.category, ...Object.entries(voice.labels).filter(([k]) => k !== "language" && k !== "accent").map(([, v]) => v)].filter(Boolean).map((label, i) => (
                    <li key={i} className="rounded-full border px-2 py-0.5 text-xs text-muted-foreground">{label}</li>
                  ))}
                </ul>
                {voice.description ? <p className="line-clamp-2 text-sm text-muted-foreground">{voice.description}</p> : null}
                {usedBy.length || drafted.length ? (
                  <p className="text-xs text-muted-foreground">
                    {usedBy.length ? `Live voice of ${usedBy.map((a) => a.name).join(", ")}. ` : ""}
                    {drafted.length ? `In an unpublished draft for ${drafted.map((a) => a.name).join(", ")}.` : ""}
                  </p>
                ) : null}
                <div className="mt-auto flex flex-wrap gap-2">
                  {playing === `s:${voice.id}` ? (
                    <button type="button" onClick={stop} className={plain}><Square className="size-3.5" /> Stop</button>
                  ) : (
                    <button
                      type="button"
                      disabled={!voice.previewUrl && !sampleData}
                      title={!voice.previewUrl && !sampleData ? "ElevenLabs gives no sample for this voice" : undefined}
                      onClick={() => (voice.previewUrl ? play(`s:${voice.id}`, voice.id, voice.previewUrl) : play(`s:${voice.id}`, voice.id, { text: "sample" }))}
                      className={plain}
                    >
                      <Play className="size-3.5" /> Sample
                    </button>
                  )}
                  {playing === `l:${voice.id}` ? (
                    <button type="button" onClick={stop} className={plain}><Square className="size-3.5" /> Stop</button>
                  ) : (
                    <button type="button" disabled={busy !== null || lineLength === 0 || lineLength > LIMIT} title={lineLength === 0 ? "Type a test line at the top first" : undefined} onClick={() => play(`l:${voice.id}`, voice.id, { text: line.trim() })} className={plain}>
                      <Play className="size-3.5" /> {busy === `l:${voice.id}` ? "Speaking…" : "Speak my line"}
                    </button>
                  )}
                </div>
                {problem?.id === voice.id ? <p role="alert" className="text-sm text-destructive">{problem.text}</p> : null}
                {others.length > 0 ? (
                  <form action={assignVoiceToAgent} className="flex flex-wrap items-center gap-2 border-t pt-3">
                    <input type="hidden" name="voiceId" value={voice.id} />
                    <label className="sr-only" htmlFor={`use-${voice.id}`}>Agent to use this voice</label>
                    <select id={`use-${voice.id}`} name="agentId" className={cn(field, "min-w-0 flex-1")}>
                      {others.map((a) => (
                        <option key={a.id} value={a.id}>{a.name}</option>
                      ))}
                    </select>
                    <button type="submit" className={plain}>Use this voice…</button>
                  </form>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
