"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ArrowDown, ArrowUp, Download, Phone, Rows3, Search, SlidersHorizontal, Undo2 } from "lucide-react";
import { StatusDot } from "@/components/data/badges";
import {
  COLUMNS, MY_CALL, RATINGS, TABS, formatShortTime, fromFieldTime, stateQuery, toFieldTime,
  type ColumnKey, type EditableField, type SheetPage, type SheetRow, type SheetState, type TabKey,
} from "@/lib/call-sheet-shared";
import { cn } from "@/lib/utils";
import { CallPanel, LiveCallBar, phoneForms } from "./call-panel";

const PAGE = 100;
const plain = "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border bg-card px-3 text-sm font-medium hover:border-input disabled:opacity-45 disabled:hover:border-border";
const field = "h-9 rounded-lg border bg-card px-2.5 text-sm";

type Options = { statuses: string[]; leadStatuses: string[]; payments: string[] };
type Failed = Record<string, { leadId: string; field: EditableField; value: string; message: string }>;
type UndoStep = { leadId: string; field: EditableField; value: string; name: string };

const search = (values: Record<string, string>) => {
  const text = new URLSearchParams(values).toString();
  return text ? `?${text}` : "";
};

/** The value of an editable cell as the text that is sent when saving. */
function fieldText(row: SheetRow, key: EditableField) {
  if (key === "myCall") return row.myCall;
  if (key === "rating") return row.rating && row.rating !== row.aiRating ? row.rating : row.rating ?? "";
  if (key === "notes") return row.notes;
  return toFieldTime(row.callAgain);
}

/** The row as it looks straight after an edit, before the server has answered. */
function withEdit(row: SheetRow, key: EditableField, value: string): SheetRow {
  if (key === "myCall") return { ...row, myCall: value as SheetRow["myCall"] };
  if (key === "rating") return { ...row, rating: value || row.aiRating };
  if (key === "notes") return { ...row, notes: value };
  return { ...row, callAgain: fromFieldTime(value) ?? null };
}

function copyText(row: SheetRow, key: ColumnKey) {
  if (key === "callAgain") return formatShortTime(row.callAgain);
  if (key === "lastCall") return formatShortTime(row.lastCall);
  return String(row[key] ?? "");
}

const PHONE = "(max-width: 639px)";
/** True on phone-sized screens, where each lead is a simple row and not a grid line. */
function useIsPhone() {
  return useSyncExternalStore(
    (change) => {
      const query = window.matchMedia(PHONE);
      query.addEventListener("change", change);
      return () => query.removeEventListener("change", change);
    },
    () => window.matchMedia(PHONE).matches,
    () => false,
  );
}

export function CallSheet({ initial, initialState, options, openId: firstOpenId, openRow }: { initial: SheetPage; initialState: SheetState; options: Options; openId: string | null; openRow: SheetRow | null }) {
  const [state, setState] = useState(initialState);
  const [typed, setTyped] = useState(initialState.q);
  const [data, setData] = useState(initial);
  const [loading, setLoading] = useState(false);
  const [more, setMore] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [cursor, setCursor] = useState({ r: 0, c: 0 });
  const [editing, setEditing] = useState<{ r: number; c: number; seed?: string } | null>(null);
  const [failed, setFailed] = useState<Failed>({});
  const [undo, setUndo] = useState<UndoStep[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [compact, setCompact] = useState(false);
  const [openId, setOpenId] = useState(firstOpenId);
  const [panelRow, setPanelRow] = useState<SheetRow | null>(openRow);
  const [panelLoading, setPanelLoading] = useState(false);
  const [live, setLive] = useState<{ leadId: string; name: string; startedAt: number } | null>(null);
  const [showFilters, setShowFilters] = useState(Boolean(initialState.status || initialState.leadStatus || initialState.payment || initialState.followups || initialState.removed));
  const phone = useIsPhone();
  const grid = useRef<HTMLDivElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const firstLoad = useRef(true);
  const wantFocus = useRef(false);
  const request = useRef(0);

  const rows = data.rows;
  const key = useMemo(() => search(stateQuery(state)), [state]);
  const filterCount = [state.status, state.leadStatus, state.payment, state.followups, state.removed].filter(Boolean).length;

  const say = useCallback((text: string) => setToast(text), []);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    // Remembered per browser, like a view setting in a spreadsheet.
    setCompact(window.localStorage.getItem("sheet-rows") === "compact");
  }, []);

  // Typing in the search box searches after a short pause.
  useEffect(() => {
    if (typed === state.q) return;
    const timer = setTimeout(() => setState((s) => ({ ...s, q: typed.trim() })), 300);
    return () => clearTimeout(timer);
  }, [typed, state.q]);

  const load = useCallback(async (offset: number, quiet = false) => {
    const id = ++request.current;
    if (offset === 0 && !quiet) setLoading(true);
    if (offset > 0) setMore(true);
    try {
      const response = await fetch(`/api/leads/sheet${search({ ...stateQuery(state), offset: String(offset), limit: String(quiet ? 1 : PAGE) })}`);
      if (response.status === 401) throw new Error("You are logged out. Open the login page in another tab, log in, then try again.");
      if (!response.ok) throw new Error("The list could not be loaded.");
      const page = (await response.json()) as SheetPage;
      if (id !== request.current) return;
      setData((old) => (quiet ? { ...old, counts: page.counts, toCall: page.toCall, stillCallable: page.stillCallable } : offset === 0 ? page : { ...page, rows: [...old.rows, ...page.rows.filter((r) => !old.rows.some((o) => o.leadId === r.leadId))] }));
      setProblem(null);
    } catch (error) {
      if (id === request.current) setProblem(error instanceof Error && error.message ? error.message : "The list could not be loaded.");
    } finally {
      if (id === request.current) {
        setLoading(false);
        setMore(false);
      }
    }
  }, [state]);

  // A new tab, search, filter or sort: start the list again and keep the address in step.
  useEffect(() => {
    if (firstLoad.current) {
      firstLoad.current = false;
      return;
    }
    window.history.replaceState(null, "", `/leads${search({ ...stateQuery(state), ...(openId ? { lead: openId } : {}) })}`);
    setCursor({ r: 0, c: 0 });
    setEditing(null);
    grid.current?.scrollTo({ top: 0 });
    void load(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // Load the next slice when the end of the list scrolls into view.
  useEffect(() => {
    const node = sentinel.current;
    if (!node || rows.length >= data.total || loading || more) return;
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && void load(rows.length), { root: grid.current, rootMargin: "600px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, [rows.length, data.total, loading, more, load]);

  // Keep the keyboard focus on the current cell.
  useEffect(() => {
    if (!wantFocus.current || editing) return;
    wantFocus.current = false;
    const cell = grid.current?.querySelector<HTMLElement>(`[data-r="${cursor.r}"][data-c="${cursor.c}"]`);
    cell?.focus({ preventScroll: true });
    cell?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [cursor, editing, rows]);

  const go = (r: number, c: number) => {
    wantFocus.current = true;
    setCursor({ r: Math.max(0, Math.min(rows.length - 1, r)), c: Math.max(0, Math.min(COLUMNS.length - 1, c)) });
  };

  const save = useCallback(async (leadId: string, fieldKey: EditableField, value: string) => {
    const id = `${leadId}:${fieldKey}`;
    try {
      const response = await fetch("/api/leads/team", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ leadId, field: fieldKey, value }) });
      const body = (await response.json().catch(() => null)) as { ok?: boolean; row?: SheetRow; message?: string } | null;
      if (!response.ok || !body?.ok || !body.row) throw new Error(body?.message ?? "The server did not accept the change.");
      const saved = body.row;
      setData((old) => ({ ...old, rows: old.rows.map((r) => (r.leadId === leadId ? saved : r)) }));
      setPanelRow((old) => (old?.leadId === leadId ? saved : old));
      setFailed((old) => {
        if (!(id in old)) return old;
        const next = { ...old };
        delete next[id];
        return next;
      });
      void load(0, true);
    } catch (error) {
      // What was typed stays in the cell; the bar above the sheet offers to try again.
      const message = error instanceof TypeError ? "The dashboard server could not be reached." : error instanceof Error ? error.message : "Saving failed.";
      setFailed((old) => ({ ...old, [id]: { leadId, field: fieldKey, value, message } }));
    }
  }, [load]);

  const commit = (row: SheetRow, fieldKey: EditableField, value: string, remember = true) => {
    const before = fieldText(row, fieldKey);
    if (value === before) return;
    if (fieldKey === "callAgain" && fromFieldTime(value) === undefined) {
      say("That is not a date and time");
      return;
    }
    if (remember) setUndo((old) => [...old.slice(-49), { leadId: row.leadId, field: fieldKey, value: before, name: row.name || "this lead" }]);
    setData((old) => ({ ...old, rows: old.rows.map((r) => (r.leadId === row.leadId ? withEdit(r, fieldKey, value) : r)) }));
    setPanelRow((old) => (old?.leadId === row.leadId ? withEdit(old, fieldKey, value) : old));
    void save(row.leadId, fieldKey, value);
  };

  const undoLast = () => {
    const step = undo.at(-1);
    if (!step) return;
    setUndo((old) => old.slice(0, -1));
    const row = rows.find((r) => r.leadId === step.leadId) ?? (panelRow?.leadId === step.leadId ? panelRow : undefined);
    if (row) commit(row, step.field, step.value, false);
    else void save(step.leadId, step.field, step.value);
    say(`Undone: ${step.name}`);
  };

  const startEdit = (r: number, c: number, seed?: string) => {
    const column = COLUMNS[c];
    if (!rows[r]) return;
    if (!column.edit) {
      say(column.key === "name" || column.key === "phone" ? "Name and phone come from the Google Sheet" : "This column is filled by the AI agent");
      return;
    }
    setCursor({ r, c });
    setEditing({ r, c, seed: column.edit === "text" ? seed : undefined });
  };

  const endEdit = (value: string | null, dr = 0, dc = 0) => {
    if (!editing) return;
    const row = rows[editing.r];
    const column = COLUMNS[editing.c];
    setEditing(null);
    if (row && value != null) commit(row, column.key as EditableField, value);
    go(editing.r + dr, editing.c + dc);
  };

  const onGridKey = (event: React.KeyboardEvent) => {
    const target = event.target as HTMLElement;
    const inField = /INPUT|SELECT|TEXTAREA/.test(target.tagName);
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z" && !inField) {
      event.preventDefault();
      undoLast();
      return;
    }
    if (event.key === "Escape" && openId && !inField) {
      closePanel(panelRow?.notes ?? "");
      return;
    }
    if (inField || target.dataset.r === undefined) return;
    const move: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1], Home: [0, -99], End: [0, 99], PageDown: [12, 0], PageUp: [-12, 0] };
    const step = move[event.key];
    const column = COLUMNS[cursor.c];
    if (step) {
      event.preventDefault();
      go(cursor.r + step[0], cursor.c + step[1]);
    } else if (event.key === "Tab" && !event.altKey) {
      const next = cursor.c + (event.shiftKey ? -1 : 1);
      if (next >= 0 && next < COLUMNS.length) {
        event.preventDefault();
        go(cursor.r, next);
      }
    } else if (event.key === "Enter" || event.key === "F2") {
      event.preventDefault();
      startEdit(cursor.r, cursor.c);
    } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "c") {
      const row = rows[cursor.r];
      if (row && !window.getSelection()?.toString()) void navigator.clipboard?.writeText(copyText(row, column.key)).then(() => say("Copied"), () => say("Copying is blocked by the browser"));
    } else if ((event.key === "Delete" || event.key === "Backspace") && column.edit === "text") {
      event.preventDefault();
      startEdit(cursor.r, cursor.c, "");
    } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey && event.key !== " ") {
      if (column.edit === "text") {
        event.preventDefault();
        startEdit(cursor.r, cursor.c, event.key);
      } else if (column.edit) {
        event.preventDefault();
        startEdit(cursor.r, cursor.c);
      }
    }
  };

  const openLead = useCallback(async (leadId: string | null) => {
    setOpenId(leadId);
    window.history.replaceState(null, "", `/leads${search({ ...stateQuery(state), ...(leadId ? { lead: leadId } : {}) })}`);
    if (!leadId) {
      setPanelRow(null);
      return;
    }
    const loaded = rows.find((r) => r.leadId === leadId);
    setPanelRow(loaded ?? null);
    if (loaded) return;
    setPanelLoading(true);
    try {
      const body = (await (await fetch(`/api/leads/team${search({ leadId })}`)).json()) as { row?: SheetRow | null };
      setPanelRow((old) => old ?? body.row ?? null);
    } catch {
      say("This lead could not be loaded. Check your connection.");
    } finally {
      setPanelLoading(false);
    }
  }, [rows, state, say]);

  const callNext = async (skip?: string) => {
    try {
      const body = (await (await fetch(`/api/leads/next${skip ? search({ skip }) : ""}`)).json()) as { leadId?: string | null };
      if (!body.leadId) {
        say("Everyone has been called");
        return false;
      }
      // Mark the row, but leave the keyboard focus for the panel that opens.
      const at = rows.findIndex((r) => r.leadId === body.leadId);
      if (at >= 0) {
        setCursor({ r: at, c: 0 });
        grid.current?.querySelector(`[data-r="${at}"][data-c="0"]`)?.scrollIntoView({ block: "nearest" });
      }
      await openLead(body.leadId);
      return true;
    } catch {
      say("The next lead could not be found. Check your connection.");
      return false;
    }
  };

  const closePanel = (notes: string) => {
    if (panelRow && notes !== panelRow.notes) commit(panelRow, "notes", notes);
    const at = rows.findIndex((r) => r.leadId === openId);
    void openLead(null);
    if (at >= 0) go(at, 0);
  };

  const saveAndNext = (notes: string): "result" | "time" | null => {
    if (!panelRow) return null;
    if (panelRow.myCall === "Not called") return "result";
    if (panelRow.myCall === "Call back" && panelRow.callAgain == null) return "time";
    if (notes !== panelRow.notes) commit(panelRow, "notes", notes);
    if (live?.leadId === panelRow.leadId) setLive(null);
    const done = panelRow;
    say(`Saved ${done.name || "this lead"}`);
    void callNext(done.leadId).then((found) => {
      if (!found) void openLead(null);
    });
    return null;
  };

  const copyNumber = () => {
    const dial = phoneForms(panelRow?.phone ?? null).dial;
    if (dial) void navigator.clipboard?.writeText(dial).then(() => say("Number copied"), () => say("Copying is blocked by the browser"));
  };

  const setSort = (column: ColumnKey) =>
    setState((s) => (s.sort !== column ? { ...s, sort: column, dir: "asc" } : s.dir === "asc" ? { ...s, dir: "desc" } : { ...s, sort: null, dir: "asc" }));
  const clearAll = () => {
    setTyped("");
    setState((s) => ({ ...s, q: "", status: "", leadStatus: "", payment: "", followups: false, removed: false }));
  };
  const filtered = Boolean(state.q || filterCount);
  const noLeads = state.tab === "all" || data.counts.all === 0;
  const failures = Object.values(failed);
  const select = (label: string, value: string, list: string[], change: (v: string) => void) => (
    <label className="flex flex-col gap-1 text-xs text-muted-foreground">
      {label}
      <select value={value.toUpperCase()} onChange={(e) => change(e.target.value)} className={field}>
        <option value="">Any</option>
        {(value && !list.includes(value.toUpperCase()) ? [...list, value.toUpperCase()] : list).map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </label>
  );

  return (
    <div className="flex h-[calc(100dvh-3.5rem)] flex-col">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 sm:px-6">
        <p className="mr-auto text-sm text-muted-foreground max-sm:w-full" aria-live="polite">
          <span className="font-medium text-foreground tabular-nums">{data.toCall.toLocaleString("en-IN")}</span> {data.toCall === 1 ? "person" : "people"} left to call
        </p>
        {data.stillCallable > 0 ? (
          <Link href="/leads/not-interested" className={plain} title="People your team marked Not interested whom the AI agent could still call">
            Mark as DNC in the sheet ({data.stillCallable.toLocaleString("en-IN")})
          </Link>
        ) : null}
        <span className="relative min-w-28 flex-1 sm:max-w-64">
          <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
          <input type="search" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Search leads" aria-label="Search leads by name, phone, email or lead ID" className={`${field} w-full pl-8`} />
        </span>
        <button type="button" onClick={() => setShowFilters((v) => !v)} aria-expanded={showFilters} className={plain}>
          <SlidersHorizontal className="size-4" /> Filters{filterCount ? ` (${filterCount})` : ""}
        </button>
        <button type="button" onClick={undoLast} disabled={undo.length === 0} title="Undo (Ctrl+Z)" className={plain}>
          <Undo2 className="size-4" /> <span className="max-sm:sr-only">Undo</span>
        </button>
        <button
          type="button"
          onClick={() => setCompact((v) => { window.localStorage.setItem("sheet-rows", v ? "normal" : "compact"); return !v; })}
          aria-pressed={compact}
          title="Row height"
          aria-label="Switch between normal and compact rows"
          className={cn(plain, "w-9 justify-center px-0 max-sm:hidden")}
        >
          <Rows3 className="size-4" />
        </button>
        <a href={`/api/leads/export${search(stateQuery(state, false))}`} className={plain}>
          <Download className="size-4" /> <span className="max-sm:sr-only">Export to CSV</span>
        </a>
        <button type="button" onClick={() => void callNext(openId ?? undefined)} className="inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground hover:bg-primary/90 max-sm:order-last max-sm:h-12 max-sm:w-full">
          <Phone className="size-4" /> Call next lead
        </button>
      </div>

      {showFilters ? (
        <div className="flex flex-wrap items-end gap-3 px-4 pb-3 sm:px-6">
          {select("Status", state.status, options.statuses, (v) => setState((s) => ({ ...s, status: v })))}
          {select("Lead status", state.leadStatus, options.leadStatuses, (v) => setState((s) => ({ ...s, leadStatus: v })))}
          {select("Payment status", state.payment, options.payments, (v) => setState((s) => ({ ...s, payment: v })))}
          <label className="flex h-9 items-center gap-2 text-sm">
            <input type="checkbox" checked={state.followups} onChange={(e) => setState((s) => ({ ...s, followups: e.target.checked }))} className="size-4" />
            Has an open question
          </label>
          <label className="flex h-9 items-center gap-2 text-sm">
            <input type="checkbox" checked={state.removed} onChange={(e) => setState((s) => ({ ...s, removed: e.target.checked }))} className="size-4" />
            Include removed leads
          </label>
          {filtered ? <button type="button" onClick={clearAll} className="h-9 text-sm text-link hover:underline">Clear</button> : null}
        </div>
      ) : null}

      {failures.length > 0 ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 border-t px-4 py-2.5 text-sm sm:px-6">
          <span className="text-destructive">
            {failures.length === 1 ? "1 change is not saved yet." : `${failures.length} changes are not saved yet.`} {failures[0].message} What you typed is kept.
          </span>
          <button type="button" onClick={() => failures.forEach((f) => void save(f.leadId, f.field, f.value))} className={plain}>Try saving again</button>
        </div>
      ) : null}
      {problem ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 border-t px-4 py-2.5 text-sm sm:px-6">
          <span className="text-destructive">{problem}</span>
          <button type="button" onClick={() => void load(0)} className={plain}>Try again</button>
        </div>
      ) : null}

      <div className="flex min-h-0 flex-1 border-t">
      <div ref={grid} onKeyDown={onGridKey} className="min-h-0 min-w-0 flex-1 overflow-auto bg-card" style={{ scrollPaddingTop: 38, scrollPaddingLeft: 266 }}>
        {!loading && rows.length === 0 ? (
          <div className="flex flex-col items-center gap-3 px-6 py-20 text-center">
            <p className="font-medium">{filtered ? "No lead matches your search or filters." : noLeads ? "No leads yet. They appear here after the first sync with the Google Sheet." : "Nobody is in this list right now."}</p>
            {filtered ? (
              <button type="button" onClick={clearAll} className={plain}>Clear search and filters</button>
            ) : !noLeads ? (
              <button type="button" onClick={() => setState((s) => ({ ...s, tab: "all" }))} className={plain}>Open All leads</button>
            ) : (
              <Link href="/settings" className={plain}>Open Settings</Link>
            )}
          </div>
        ) : phone ? (
          <ul aria-label="Leads">
            {loading
              ? Array.from({ length: 9 }, (_, i) => (
                  <li key={i} aria-hidden className="flex items-center gap-3 border-b px-4 py-3.5">
                    <div className="flex flex-1 flex-col gap-2.5">
                      <div className="shimmer h-3.5 rounded-md" style={{ width: `${40 + ((i * 17) % 35)}%` }} />
                      <div className="shimmer h-3 w-2/5 rounded-md" />
                    </div>
                    <div className="shimmer size-11 rounded-xl" />
                  </li>
                ))
              : rows.map((row, r) => (
                  <li key={row.leadId} className={cn("flex items-center gap-3 border-b px-4 py-2.5", openId === row.leadId && "bg-[var(--sheet-selected)]")}>
                    <button type="button" onClick={() => { setCursor({ r, c: 0 }); void openLead(row.leadId); }} className="min-w-0 flex-1 text-left">
                      <span className="block truncate text-base font-medium">{row.name || "No name"}</span>
                      <span className="block text-sm text-muted-foreground tabular-nums">{phoneForms(row.phone).shown}</span>
                      <span className="mt-0.5 flex items-center gap-3 text-sm">
                        <span className={row.myCall === "Not called" ? "font-medium" : undefined}>{row.queue === "DNC" ? "Do not call" : row.myCall}</span>
                        {row.rating ? <span className="inline-flex items-center gap-1.5"><StatusDot value={row.rating} />{row.rating}</span> : null}
                      </span>
                    </button>
                    <button type="button" onClick={() => void openLead(row.leadId)} aria-label={`Call ${row.name || "this lead"}`} className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent text-link">
                      <Phone className="size-5" />
                    </button>
                  </li>
                ))}
          </ul>
        ) : (
          <table role="grid" aria-label="Call sheet" aria-rowcount={data.total} className="sheet w-full table-fixed border-separate border-spacing-0 text-sm" style={{ minWidth: 46 + COLUMNS.reduce((sum, c) => sum + c.width, 0), ["--row" as string]: compact ? "34px" : "44px" }}>
            <colgroup>
              <col style={{ width: 46 }} />
              {COLUMNS.map((c) => <col key={c.key} style={{ width: c.width }} />)}
            </colgroup>
            <thead>
              <tr>
                <th className="sheet-num sticky top-0 left-0 z-30" />
                {COLUMNS.map((c) => (
                  <th key={c.key} aria-sort={state.sort === c.key ? (state.dir === "asc" ? "ascending" : "descending") : "none"} className={cn("sticky top-0 z-20", c.key === "name" && "left-[46px] z-30")}>
                    <button type="button" onClick={() => setSort(c.key)} className="flex h-full w-full items-center gap-1 px-3 text-left hover:text-foreground">
                      {c.label}
                      {state.sort === c.key ? state.dir === "asc" ? <ArrowUp className="size-3.5" /> : <ArrowDown className="size-3.5" /> : null}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading
                ? Array.from({ length: 14 }, (_, i) => (
                    <tr key={i} aria-hidden>
                      <td className="sheet-num sticky left-0 z-10">{i + 1}</td>
                      {COLUMNS.map((c, j) => (
                        <td key={c.key} className={cn(c.key === "name" && "sticky left-[46px] z-10")}>
                          <div className="shimmer h-3 rounded-md" style={{ width: `${45 + ((i * 17 + j * 23) % 45)}%` }} />
                        </td>
                      ))}
                    </tr>
                  ))
                : rows.map((row, r) => (
                    <tr key={row.leadId} aria-rowindex={r + 2} className={cn(openId === row.leadId && "sheet-open")}>
                      <td className="sheet-num sticky left-0 z-10">{r + 1}</td>
                      {COLUMNS.map((column, c) => {
                        const isCursor = cursor.r === r && cursor.c === c;
                        const isEditing = editing?.r === r && editing.c === c;
                        const unsaved = column.edit ? failed[`${row.leadId}:${column.key}`] : undefined;
                        return (
                          <td
                            key={column.key}
                            role="gridcell"
                            data-r={r}
                            data-c={c}
                            tabIndex={isCursor ? 0 : -1}
                            aria-readonly={column.edit ? undefined : true}
                            title={column.key === "summary" ? row.summary ?? "" : column.key === "notes" ? row.notes : column.key === "rating" && row.aiRating && row.rating !== row.aiRating ? `The AI agent said ${row.aiRating}` : unsaved ? "Not saved yet" : undefined}
                            onClick={() => !isEditing && go(r, c)}
                            onDoubleClick={() => !isEditing && startEdit(r, c)}
                            className={cn(column.key === "name" && "sticky left-[46px] z-10 font-medium", (column.key === "phone" || column.key === "callAgain" || column.key === "lastCall") && "tabular-nums", isEditing && "sheet-editing", unsaved && "sheet-unsaved")}
                          >
                            {isEditing ? (
                              <CellEditor column={column} row={row} seed={editing.seed} end={endEdit} />
                            ) : column.key === "name" ? (
                              <div className="flex items-center gap-1.5">
                                <span className="min-w-0 flex-1 truncate">{row.name || "No name"}</span>
                                {row.queue === "DNC" ? <span className="shrink-0 text-xs font-normal text-muted-foreground">Do not call</span> : null}
                                {row.removed ? <span className="shrink-0 text-xs font-normal text-muted-foreground">removed</span> : null}
<button type="button" onClick={(e) => { e.stopPropagation(); setCursor({ r, c: 0 }); void openLead(row.leadId); }} tabIndex={-1} aria-label={`Call ${row.name || "this lead"}`} title="Open the call panel" className="grid size-8 shrink-0 place-items-center rounded-lg text-link hover:bg-accent">
                                  <Phone className="size-4" />
                                </button>
                              </div>
                            ) : column.key === "myCall" ? (
                              <span className={row.myCall === "Not called" ? "font-medium" : undefined}>{row.myCall}</span>
                            ) : column.key === "rating" ? (
                              row.rating ? <span className="inline-flex items-center gap-2"><StatusDot value={row.rating} />{row.rating}</span> : null
                            ) : column.key === "notes" ? (
                              row.notes || <span className="text-muted-foreground">Add a note</span>
                            ) : column.key === "callAgain" ? (
                              formatShortTime(row.callAgain)
                            ) : column.key === "lastCall" ? (
                              formatShortTime(row.lastCall)
                            ) : (
                              row[column.key]
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
            </tbody>
          </table>
        )}
        {!loading && rows.length > 0 && rows.length < data.total ? (
          <div ref={sentinel} className="px-6 py-3 text-sm text-muted-foreground">{more ? "Loading more…" : `Showing ${rows.length.toLocaleString("en-IN")} of ${data.total.toLocaleString("en-IN")}`}</div>
        ) : null}
      </div>

      {openId ? (
        <CallPanel
          key={`${openId}:${panelRow ? "ready" : "wait"}`}
          row={panelRow}
          loading={panelLoading}
          onCall={live?.leadId === openId}
          detailsHref={`/leads${search({ ...stateQuery(state), lead: openId, view: "details" })}`}
          edit={(fieldKey, value) => panelRow && commit(panelRow, fieldKey, value)}
          onStart={() => panelRow && setLive({ leadId: panelRow.leadId, name: panelRow.name || "This lead", startedAt: Date.now() })}
          onCopy={copyNumber}
          onNext={saveAndNext}
          onClose={closePanel}
        />
      ) : null}
      </div>

      <div className="flex items-stretch overflow-x-auto border-t bg-background px-2 sm:px-4">
        <div role="tablist" aria-label="Lead lists" className="flex">
          {TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={state.tab === tab.key}
              onClick={() => setState((s) => ({ ...s, tab: tab.key as TabKey }))}
              className={cn("-mt-px h-11 shrink-0 border-t-2 px-4 text-sm whitespace-nowrap", state.tab === tab.key ? "border-primary bg-card font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}
            >
              {tab.label}
              <span className="ml-1.5 font-normal text-muted-foreground tabular-nums">{data.counts[tab.key].toLocaleString("en-IN")}</span>
            </button>
          ))}
        </div>
        <p className="ml-auto hidden self-center pl-5 text-xs whitespace-nowrap text-muted-foreground lg:block">Arrow keys move, Enter edits, Esc cancels, Ctrl+Z undoes</p>
      </div>

      {live ? (
        <LiveCallBar
          name={live.name}
          startedAt={live.startedAt}
          onEnd={(seconds) => {
            setLive(null);
            say(`Call ended after ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}. Choose what happened.`);
          }}
        />
      ) : null}
      {toast ? (
        <div role="status" className="pointer-events-none fixed inset-x-0 top-4 z-50 flex justify-center px-4">
          <p className="enter rounded-xl bg-primary px-4 py-2 text-sm text-primary-foreground">{toast}</p>
        </div>
      ) : null}
    </div>
  );
}

function CellEditor({ column, row, seed, end }: { column: (typeof COLUMNS)[number]; row: SheetRow; seed?: string; end: (value: string | null, dr?: number, dc?: number) => void }) {
  const done = useRef(false);
  const finish = (value: string | null, dr = 0, dc = 0) => {
    if (done.current) return;
    done.current = true;
    end(value, dr, dc);
  };
  const keys = (event: React.KeyboardEvent<HTMLInputElement | HTMLSelectElement>) => {
    event.stopPropagation();
    if (event.key === "Escape") finish(null);
    else if (event.key === "Enter") {
      event.preventDefault();
      finish(event.currentTarget.value, 1, 0);
    } else if (event.key === "Tab") {
      event.preventDefault();
      finish(event.currentTarget.value, 0, event.shiftKey ? -1 : 1);
    }
  };
  const fieldKey = column.key as EditableField;
  if (column.edit === "choice") {
    const list = fieldKey === "myCall" ? [...MY_CALL] : [...RATINGS];
    const current = fieldKey === "myCall" ? row.myCall : row.rating ?? "";
    return (
      <select autoFocus aria-label={column.label} defaultValue={current} onKeyDown={keys} onChange={(e) => finish(e.target.value)} onBlur={() => finish(null)}>
        {fieldKey === "rating" && !current ? <option value="">Choose</option> : null}
        {list.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    );
  }
  return (
    <input
      autoFocus
      aria-label={column.label}
      type={column.edit === "time" ? "datetime-local" : "text"}
      defaultValue={column.edit === "time" ? toFieldTime(row.callAgain) : seed ?? row.notes}
      maxLength={column.edit === "text" ? 2000 : undefined}
      onFocus={(e) => column.edit === "text" && e.currentTarget.setSelectionRange(e.currentTarget.value.length, e.currentTarget.value.length)}
      onKeyDown={keys}
      onBlur={(e) => finish(e.currentTarget.value)}
    />
  );
}
