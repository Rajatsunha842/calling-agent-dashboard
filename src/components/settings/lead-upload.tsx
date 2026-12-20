"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { FileUp } from "lucide-react";
import { TARGETS, type Mapping, type PlannedRow } from "@/lib/lead-import";
import type { ImportOutcome, ImportPreview } from "@/lib/settings-service";
import { cn } from "@/lib/utils";

const primary = "inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50";
const plain = "inline-flex h-9 items-center rounded-md border bg-card px-3 text-sm font-medium hover:bg-accent disabled:opacity-50";
const MAX_BYTES = 5 * 1024 * 1024;

type Shown = Omit<ImportPreview, "status">;

export function LeadUpload({ blocker, sampleData }: { blocker: string | null; sampleData: boolean }) {
  const router = useRouter();
  const picker = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{ name: string; csv: string } | null>(null);
  const [preview, setPreview] = useState<Shown | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [confirming, setConfirming] = useState(false);

  async function send(csv: string, mapping: Mapping | undefined, confirm: boolean) {
    setBusy(true);
    try {
      const response = await fetch("/api/leads/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csv, mapping, confirm, expected: confirm && preview ? preview.summary : undefined }),
      });
      const result = (await response.json()) as ImportOutcome;
      if (result.status === "problem") setMessage({ ok: false, text: result.message });
      else if (result.status === "done") {
        setMessage({ ok: true, text: `${result.message} Backup file: ${result.backup}.` });
        setFile(null);
        setPreview(null);
        router.refresh();
      } else {
        setPreview(result);
        setMessage(result.status === "changed" ? { ok: false, text: result.message } : null);
      }
    } catch {
      setMessage({ ok: false, text: "The dashboard server could not be reached. Nothing was added." });
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  async function take(chosen: File | undefined) {
    if (!chosen) return;
    setMessage(null);
    setPreview(null);
    setFile(null);
    if (chosen.size > MAX_BYTES) return setMessage({ ok: false, text: "This file is larger than 5 MB. Split it into smaller files." });
    if (!/\.(csv|txt|tsv)$/i.test(chosen.name)) return setMessage({ ok: false, text: "Choose a CSV file. In Excel or Google Sheets, use File, then Download or Save as, then CSV." });
    const csv = await chosen.text();
    setFile({ name: chosen.name, csv });
    await send(csv, undefined, false);
  }

  const remap = (key: keyof Mapping, value: number) => {
    if (!file || !preview) return;
    const mapping = { ...preview.mapping };
    // A CSV column can feed only one Leads column.
    for (const other of TARGETS) if (other.key !== key && value >= 0 && mapping[other.key] === value) mapping[other.key] = -1;
    mapping[key] = value;
    void send(file.csv, mapping, false);
  };

  const table = (rows: PlannedRow[], flagged: boolean) => (
    <div className="max-h-72 overflow-auto rounded-lg border">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-card">
          <tr className="border-b text-left text-xs text-muted-foreground">
            <th className="px-3 py-2 font-medium">File row</th>
            <th className="px-3 py-2 font-medium">Lead ID</th>
            <th className="px-3 py-2 font-medium">Name</th>
            <th className="px-3 py-2 font-medium">Phone</th>
            <th className="px-3 py-2 font-medium">{flagged ? "Why it is skipped" : "Email"}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.csvRow} className="border-b last:border-0">
              <td className="px-3 py-1.5 tabular-nums text-muted-foreground">{row.csvRow}</td>
              <td className="px-3 py-1.5 tabular-nums">{row.leadId || "—"}</td>
              <td className="px-3 py-1.5">{row.name || "—"}</td>
              <td className="px-3 py-1.5 tabular-nums">{row.phone || "—"}</td>
              <td className="px-3 py-1.5">{flagged ? `${row.result === "duplicate" ? "Duplicate" : "Invalid"}: ${row.reason}` : row.email || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      {blocker ? <p className="text-sm text-destructive">{blocker}</p> : null}
      <div
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); void take(e.dataTransfer.files[0]); }}
        className={cn("flex flex-col items-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center", over ? "border-primary bg-primary/5" : "border-border")}
      >
        <FileUp className="size-6 text-muted-foreground" />
        <p className="text-sm">{file ? `Checking ${file.name}` : "Drag a CSV file here"}</p>
        <button type="button" disabled={busy || !!blocker} onClick={() => picker.current?.click()} className={plain}>{file ? "Choose another file" : "Choose a file"}</button>
        <input ref={picker} type="file" accept=".csv,.tsv,.txt,text/csv" className="sr-only" onChange={(e) => { void take(e.target.files?.[0]); e.target.value = ""; }} aria-label="CSV file of leads" />
        <p className="text-xs text-muted-foreground">Up to 5 MB. Choosing a file only checks it. Nothing is added until you confirm.</p>
      </div>

      {message ? <p role="status" className={cn("rounded-lg border px-3 py-2 text-sm", message.ok ? "border-primary/30 bg-primary/5" : "border-destructive/40 bg-destructive/10 text-destructive")}>{message.text}</p> : null}

      {file && preview ? (
        <>
          <div className="flex flex-col gap-2">
            <h4 className="text-sm font-semibold">1. Match the columns</h4>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {TARGETS.map((target) => (
                <label key={target.key} className="flex flex-col gap-1 text-xs text-muted-foreground">
                  {target.label}{target.required ? " (needed)" : ""}
                  <select value={preview.mapping[target.key]} disabled={busy} onChange={(e) => remap(target.key, Number(e.target.value))} className="h-9 rounded-md border bg-background px-2 text-sm text-foreground">
                    <option value={-1}>{target.key === "lead_id" ? "Not in the file (continue the numbering)" : "Not in the file"}</option>
                    {preview.headers.map((header, i) => (
                      <option key={i} value={i}>{header}</option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            {preview.notes.map((note) => (
              <p key={note} className="text-sm text-muted-foreground">{note}</p>
            ))}
            {preview.missingColumns.length > 0 ? <p className="text-sm text-warning">The Leads tab has no column for {preview.missingColumns.join(", ")}, so that part of the file is not added.</p> : null}
          </div>

          <div className="flex flex-col gap-2">
            <h4 className="text-sm font-semibold">2. Check the summary</h4>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { label: "Rows in the file", value: preview.summary.total },
                { label: "New leads", value: preview.summary.new, strong: true },
                { label: "Duplicates (skipped)", value: preview.summary.duplicate },
                { label: "Invalid (skipped)", value: preview.summary.invalid },
              ].map((item) => (
                <div key={item.label} className={cn("rounded-lg border p-3", item.strong && "border-primary/40 bg-primary/5")}>
                  <dt className="text-xs text-muted-foreground">{item.label}</dt>
                  <dd className="text-xl font-semibold tabular-nums">{item.value.toLocaleString("en-IN")}</dd>
                </div>
              ))}
            </dl>
            {preview.newRows.length > 0 ? (
              <>
                <p className="text-sm text-muted-foreground">The first {preview.newRows.length} new leads, as they will be added (phones cleaned to 91 plus ten digits):</p>
                {table(preview.newRows, false)}
              </>
            ) : null}
            {preview.flagged.length > 0 ? (
              <>
                <p className="text-sm text-muted-foreground">Skipped rows{preview.flaggedHidden ? ` (first ${preview.flagged.length}, ${preview.flaggedHidden} more not shown)` : ""}:</p>
                {table(preview.flagged, true)}
              </>
            ) : null}
          </div>

          <div className="flex flex-col gap-2">
            <h4 className="text-sm font-semibold">3. Add the new leads</h4>
            {confirming ? (
              <div className="flex flex-col gap-3 rounded-lg border border-warning/50 bg-warning/10 p-4">
                <p className="text-sm font-medium">
                  {sampleData
                    ? `Add ${preview.summary.new} new leads? This is sample data, so nothing is written to a Google Sheet.`
                    : `Add ${preview.summary.new} new leads to the end of the Leads tab in your Google Sheet? A backup of the tab is saved first. They get status HOLD, so nothing is dialed until you release them. No existing row is changed.`}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={busy} onClick={() => send(file.csv, preview.mapping, true)} className={primary}>{busy ? "Adding…" : `Yes, add ${preview.summary.new} leads`}</button>
                  <button type="button" disabled={busy} onClick={() => setConfirming(false)} className={plain}>Cancel</button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <button type="button" disabled={busy || preview.summary.new === 0 || !!blocker} onClick={() => setConfirming(true)} className={primary}>Add {preview.summary.new} new leads…</button>
                <button type="button" disabled={busy} onClick={() => { setFile(null); setPreview(null); setMessage(null); }} className={plain}>Cancel upload</button>
                {preview.summary.new === 0 ? <span className="text-sm text-muted-foreground">There is nothing new to add from this file.</span> : null}
              </div>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
