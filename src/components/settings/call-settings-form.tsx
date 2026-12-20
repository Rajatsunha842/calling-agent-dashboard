"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { AlertTriangle } from "lucide-react";
import { checkInput, shownValue, startsOrAddsCalls, type CallSetting } from "@/lib/call-settings";
import { saveCallSettingsAction } from "@/lib/settings-actions";
import { cn } from "@/lib/utils";

const primary = "inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50";
const plain = "inline-flex h-9 items-center rounded-md border bg-card px-3 text-sm font-medium hover:bg-accent disabled:opacity-50";

type Item = { setting: CallSetting; present: boolean; value: string };

export function CallSettingsForm({ items, blocker, sampleData }: { items: Item[]; blocker: string | null; sampleData: boolean }) {
  const router = useRouter();
  const [values, setValues] = useState(() => Object.fromEntries(items.map((i) => [i.setting.key, i.value])));
  const [reviewing, setReviewing] = useState(false);
  const [understood, setUnderstood] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const changed = items.filter((i) => i.present && values[i.setting.key].trim() !== i.value);
  const problems = changed.map((i) => checkInput(i.setting, values[i.setting.key])).flatMap((c) => ("problem" in c ? [c.problem] : []));
  const startHour = Number(values.call_start_hour);
  const endHour = Number(values.call_end_hour);
  if (items.some((i) => i.setting.key === "call_start_hour" && i.present) && items.some((i) => i.setting.key === "call_end_hour" && i.present) && startHour >= endHour) problems.push("Calling must stop at a later hour than it starts.");
  const risky = changed.filter((i) => startsOrAddsCalls(i.setting, i.value, i.setting.kind === "yesno" ? values[i.setting.key] : String(Number(values[i.setting.key]))));
  const set = (key: string, value: string) => {
    setValues((v) => ({ ...v, [key]: value }));
    setReviewing(false);
    setUnderstood(false);
    setResult(null);
  };

  function save() {
    startTransition(async () => {
      const done = await saveCallSettingsAction(changed.map((i) => ({ key: i.setting.key, expected: i.value, value: values[i.setting.key].trim() })), true);
      setResult(done);
      setReviewing(false);
      setUnderstood(false);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {items.map(({ setting, present, value }) => (
          <div key={setting.key} className="flex flex-col gap-1.5">
            <label htmlFor={`cs-${setting.key}`} className="flex items-center gap-2 text-sm font-medium">
              {setting.label}
              {present && values[setting.key].trim() !== value ? <span className="rounded-full border border-warning/40 bg-warning/10 px-1.5 text-[11px] font-normal text-warning">changed</span> : null}
            </label>
            {!present ? (
              <p className="text-sm text-muted-foreground">Not in the sheet&apos;s Settings tab ({setting.key}).</p>
            ) : setting.kind === "yesno" ? (
              <select id={`cs-${setting.key}`} value={values[setting.key]} onChange={(e) => set(setting.key, e.target.value)} className="h-9 w-32 rounded-md border bg-background px-2 text-sm">
                <option value="no">Off</option>
                <option value="yes">On</option>
              </select>
            ) : (
              <span className="flex items-center gap-2">
                <input id={`cs-${setting.key}`} type="number" inputMode="numeric" step={1} min={setting.min} max={setting.max} value={values[setting.key]} onChange={(e) => set(setting.key, e.target.value)} className="h-9 w-28 rounded-md border bg-background px-2 text-sm" />
                {setting.unit ? <span className="text-sm text-muted-foreground">{setting.unit}</span> : null}
              </span>
            )}
            <p className="text-xs text-muted-foreground">{setting.help}</p>
          </div>
        ))}
      </div>

      {result ? <p role="status" className={cn("rounded-lg border px-3 py-2 text-sm", result.ok ? "border-primary/30 bg-primary/5" : "border-destructive/40 bg-destructive/10 text-destructive")}>{result.message}</p> : null}
      {blocker ? <p className="text-sm text-destructive">{blocker}</p> : null}
      {problems.length > 0 ? <p className="text-sm text-destructive">{problems[0]}</p> : null}

      {reviewing && changed.length > 0 && problems.length === 0 ? (
        <div className={cn("flex flex-col gap-3 rounded-lg border p-4", risky.length ? "border-warning/50 bg-warning/10" : "bg-muted/40")}>
          <p className="text-sm font-medium">{sampleData ? "Save these changes? This is sample data, so nothing is written to a Google Sheet." : "Save these changes to the Settings tab of your Google Sheet?"}</p>
          <ul className="text-sm">
            {changed.map((i) => (
              <li key={i.setting.key} className="flex flex-wrap gap-x-2">
                <span className="text-muted-foreground">{i.setting.label}:</span>
                <span>{shownValue(i.setting, i.value)}</span>
                <span aria-hidden>→</span>
                <span className="font-medium">{shownValue(i.setting, values[i.setting.key])}</span>
              </li>
            ))}
          </ul>
          {risky.length > 0 ? (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} className="mt-0.5 size-4" />
              <span className="flex items-start gap-1.5">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" />
                {risky.some((i) => i.setting.key === "calling_enabled")
                  ? "I understand that turning calling on makes the sheet start real phone calls, which cost money."
                  : "I understand that more calls at a time means more real phone calls running at once, which cost money."}
              </span>
            </label>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={pending || (risky.length > 0 && !understood)} onClick={save} className={primary}>{pending ? "Saving…" : "Yes, save"}</button>
            <button type="button" disabled={pending} onClick={() => setReviewing(false)} className={plain}>Cancel</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" disabled={changed.length === 0 || problems.length > 0 || !!blocker} onClick={() => { setResult(null); setReviewing(true); }} className={primary}>Review changes…</button>
          <button type="button" disabled={changed.length === 0} onClick={() => { setValues(Object.fromEntries(items.map((i) => [i.setting.key, i.value]))); setResult(null); }} className={plain}>Undo edits</button>
          <span className="text-sm text-muted-foreground">{changed.length === 0 ? "These are the values from the last sync." : `${changed.length} change${changed.length === 1 ? "" : "s"} not saved yet.`}</span>
        </div>
      )}
    </div>
  );
}
