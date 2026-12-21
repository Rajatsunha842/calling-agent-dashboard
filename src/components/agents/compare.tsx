import type { AgentValues } from "@/db/schema";
import { FIELD_BY_KEY } from "@/lib/agent-fields";
import { diffLines } from "@/lib/diff";

/** Before and after, side by side for short values and line by line for long text. */
export function Compare({ before, after, keys, voiceNames, afterLabel = "Draft" }: { before: AgentValues; after: AgentValues; keys: string[]; voiceNames: Map<string, string>; afterLabel?: string }) {
  const show = (key: string, value: string | number | null | undefined) => {
    if (value == null || value === "") return <span className="text-muted-foreground">(empty)</span>;
    const field = FIELD_BY_KEY.get(key);
    if (field?.kind === "voice") return voiceNames.get(String(value)) ?? `Voice ${value}`;
    return `${value}${field?.unit ? ` ${field.unit}` : ""}`;
  };
  const long = keys.filter((k) => FIELD_BY_KEY.get(k)?.kind === "longtext" || String(before[k] ?? "").includes("\n") || String(after[k] ?? "").includes("\n"));
  const short = keys.filter((k) => !long.includes(k));
  return (
    <div className="flex flex-col gap-4">
      {short.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="py-1.5 pr-3 font-medium">Setting</th>
                <th className="py-1.5 pr-3 font-medium">{afterLabel === "Draft" ? "Live now" : "Before"}</th>
                <th className="py-1.5 font-medium">{afterLabel}</th>
              </tr>
            </thead>
            <tbody>
              {short.map((key) => (
                <tr key={key} className="border-b align-top last:border-0">
                  <td className="py-2 pr-3 text-muted-foreground">{FIELD_BY_KEY.get(key)?.label ?? key}</td>
                  <td className="py-2 pr-3 break-words">{show(key, before[key])}</td>
                  <td className="py-2 font-medium break-words">{show(key, after[key])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {long.map((key) => {
        const lines = diffLines(String(before[key] ?? ""), String(after[key] ?? ""));
        return (
          <div key={key} className="flex flex-col gap-1.5">
            <div className="text-sm text-muted-foreground">
              {FIELD_BY_KEY.get(key)?.label ?? key}: {lines.filter((l) => l.kind === "removed").length} lines removed, {lines.filter((l) => l.kind === "added").length} added
            </div>
            <pre className="max-h-96 overflow-auto rounded-lg border bg-background p-2 text-[13px] leading-relaxed whitespace-pre-wrap">
              {lines.map((line, i) => (
                <div key={i} className={line.kind === "added" ? "bg-success/10" : line.kind === "removed" ? "bg-destructive/10 text-muted-foreground line-through decoration-destructive/50" : ""}>
                  <span className="inline-block w-5 text-center text-muted-foreground select-none" aria-hidden>{line.kind === "added" ? "+" : line.kind === "removed" ? "−" : ""}</span>
                  <span className="sr-only">{line.kind === "added" ? "Added: " : line.kind === "removed" ? "Removed: " : ""}</span>
                  {line.text || " "}
                </div>
              ))}
            </pre>
          </div>
        );
      })}
    </div>
  );
}
