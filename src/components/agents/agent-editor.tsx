"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { AgentValues } from "@/db/schema";
import { saveAgentDraft, type ActionResult } from "@/lib/agent-actions";
import { AGENT_FIELDS, GROUPS, sameValue, type AgentField } from "@/lib/agent-fields";
import { cn } from "@/lib/utils";

const input = "w-full rounded-md border bg-background px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";
const LANGUAGE_NAMES: Record<string, string> = { en: "English", hi: "Hindi" };

type Option = { value: string; label: string };

export function AgentEditor({ agentId, live, draft, voices, llms }: { agentId: string; live: AgentValues; draft: AgentValues; voices: Option[]; llms: string[] }) {
  const router = useRouter();
  const start = () => Object.fromEntries(AGENT_FIELDS.map((f) => [f.key, String(draft[f.key] ?? live[f.key] ?? "")]));
  const [values, setValues] = useState<Record<string, string>>(start);
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, startTransition] = useTransition();

  const differs = (f: AgentField) => (f.kind === "number" ? !sameValue(Number(values[f.key]), live[f.key] as number) || values[f.key].trim() === "" : (values[f.key] ?? "") !== String(live[f.key] ?? "").replace(/\r\n/g, "\n"));
  const changed = AGENT_FIELDS.filter(differs);
  const set = (key: string, value: string) => {
    setValues((v) => ({ ...v, [key]: value }));
    setResult(null);
  };

  function options(f: AgentField): Option[] {
    const base: Option[] =
      f.kind === "voice" ? voices : f.kind === "llm" ? llms.map((l) => ({ value: l, label: l })) : ["en", "hi"].map((c) => ({ value: c, label: `${LANGUAGE_NAMES[c]} (${c})` }));
    const extra = [values[f.key], String(live[f.key] ?? "")].filter((v) => v && !base.some((o) => o.value === v));
    return [...base, ...[...new Set(extra)].map((v) => ({ value: v, label: f.kind === "voice" ? `Voice not in your library (${v})` : (LANGUAGE_NAMES[v] ?? v) }))];
  }

  function control(f: AgentField) {
    const id = `field-${f.key}`;
    if (f.kind === "longtext") return <textarea id={id} value={values[f.key]} onChange={(e) => set(f.key, e.target.value)} rows={16} className={cn(input, "font-mono text-[13px] leading-relaxed")} />;
    if (f.kind === "text") return <textarea id={id} value={values[f.key]} onChange={(e) => set(f.key, e.target.value)} rows={2} className={input} />;
    if (f.kind === "number") {
      return (
        <span className="flex items-center gap-2">
          <input id={id} type="number" value={values[f.key]} onChange={(e) => set(f.key, e.target.value)} min={f.min} max={f.max} step={f.step} className={cn(input, "w-32")} />
          {f.unit ? <span className="text-sm text-muted-foreground">{f.unit}</span> : null}
        </span>
      );
    }
    return (
      <select id={id} value={values[f.key]} onChange={(e) => set(f.key, e.target.value)} className={cn(input, "max-w-md")}>
        {options(f).map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    );
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        startTransition(async () => {
          const saved = await saveAgentDraft(agentId, values);
          setResult(saved);
          if (saved.ok) router.refresh();
        });
      }}
    >
      {GROUPS.map((group) => (
        <fieldset key={group} className="rounded-xl border bg-card p-4 shadow-xs">
          <legend className="px-1 text-sm font-semibold">{group}</legend>
          <div className={cn("grid gap-4", group !== "Conversation" && "sm:grid-cols-2 lg:grid-cols-3")}>
            {AGENT_FIELDS.filter((f) => f.group === group).map((f) => (
              <div key={f.key} className="flex flex-col gap-1.5">
                <label htmlFor={`field-${f.key}`} className="flex items-center gap-2 text-sm font-medium">
                  {f.label}
                  {differs(f) ? <span className="rounded-full border border-warning/40 bg-warning/10 px-1.5 text-[11px] font-normal text-warning">changed</span> : null}
                </label>
                {control(f)}
                {f.help ? <p className="text-xs text-muted-foreground">{f.help}</p> : null}
              </div>
            ))}
          </div>
        </fieldset>
      ))}
      <div className="sticky bottom-0 -mx-1 flex flex-wrap items-center gap-3 border-t bg-background/95 px-1 py-3 backdrop-blur">
        <button type="submit" disabled={pending} className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50">
          {pending ? "Saving…" : "Save as draft"}
        </button>
        <button type="button" disabled={pending || changed.length === 0} onClick={() => { setValues(Object.fromEntries(AGENT_FIELDS.map((f) => [f.key, String(live[f.key] ?? "")]))); setResult(null); }} className="inline-flex h-9 items-center rounded-md border bg-card px-3 text-sm font-medium hover:bg-accent disabled:opacity-50">
          Reset to live values
        </button>
        <span role="status" className={cn("text-sm", result && !result.ok ? "text-destructive" : "text-muted-foreground")}>
          {result ? result.message : changed.length === 0 ? "Same as the live agent." : `${changed.length} setting${changed.length === 1 ? "" : "s"} differ from the live agent. Saving makes a draft; it does not change the live agent.`}
        </span>
      </div>
    </form>
  );
}
