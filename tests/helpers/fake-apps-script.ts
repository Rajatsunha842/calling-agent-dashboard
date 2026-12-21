/**
 * A stand-in for Google, for tests. It runs the REAL apps-script/Code.gs
 * against an invented sheet, and answers like an Apps Script web app does:
 * a POST gets a redirect to a one-time address, which returns the reply.
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import vm from "node:vm";

export type FakeTab = unknown[][];
export type FakeBook = { title: string; timeZone: string; tabs: Record<string, FakeTab> };

function parts(date: Date, timeZone: string) {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
  const p = Object.fromEntries(f.formatToParts(date).map((x) => [x.type, x.value]));
  return [p.year, p.month, p.day, p.hour, p.minute, p.second];
}

function sheetFor(book: FakeBook, name: string) {
  const rows = book.tabs[name];
  const cell = (r: number, c: number) => rows[r - 1]?.[c - 1] ?? "";
  return {
    getName: () => name,
    getLastRow: () => rows.length,
    getLastColumn: () => rows.reduce((m, r) => Math.max(m, r.length), 0),
    getRange: (row: number, col: number, numRows = 1, numCols = 1) => ({
      getValues: () => Array.from({ length: numRows }, (_, i) => Array.from({ length: numCols }, (_, j) => cell(row + i, col + j))),
      getDisplayValues: () =>
        Array.from({ length: numRows }, (_, i) => Array.from({ length: numCols }, (_, j) => { const v = cell(row + i, col + j); return v instanceof Date ? parts(v, book.timeZone).join("-") : String(v); })),
      getValue: () => cell(row, col),
      setValue: (value: unknown) => {
        while (rows.length < row) rows.push([]);
        rows[row - 1][col - 1] = value;
      },
      setValues: (values: unknown[][]) => {
        values.forEach((line, i) => {
          while (rows.length < row + i) rows.push([]);
          line.forEach((v, j) => (rows[row + i - 1][col + j - 1] = v));
        });
      },
    }),
  };
}

export async function startFakeAppsScript(book: FakeBook, properties: Record<string, string>) {
  const code = fs.readFileSync(path.resolve("apps-script/Code.gs"), "utf8");
  const sandbox = {
    SpreadsheetApp: {
      openById: (id: string) => {
        if (id !== "fake-sheet-id") throw new Error("not found");
        return {
          getName: () => book.title,
          getSpreadsheetTimeZone: () => book.timeZone,
          getSheets: () => Object.keys(book.tabs).map((n) => sheetFor(book, n)),
          getSheetByName: (n: string) => (book.tabs[n] ? sheetFor(book, n) : null),
        };
      },
    },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => properties[k] ?? null }) },
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: (text: string) => ({ text, setMimeType() { return this; } }) },
    Utilities: { formatDate: (date: Date, tz: string) => parts(date, tz).join("-") },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  const doPost = (sandbox as unknown as { doPost: (e: unknown) => { text: string } }).doPost;

  const replies = new Map<string, string>();
  /** Every request seen: the address asked for, and the body with the secret taken out. */
  const seen: { method: string; url: string; action?: string; body?: Record<string, unknown> }[] = [];
  const mode = { htmlInstead: false, delayMs: 0, failNext: 0 };
  let next = 0;
  const server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", async () => {
      const url = req.url ?? "";
      if (req.method === "POST" && url === "/macros/s/fake/exec") {
        let body: Record<string, unknown> = {};
        try { body = JSON.parse(raw); } catch { /* the script answers bad_request */ }
        const { secret: _secret, ...rest } = body;
        void _secret;
        seen.push({ method: "POST", url, action: String(body.action ?? ""), body: rest });
        if (mode.delayMs) await new Promise((r) => setTimeout(r, mode.delayMs));
        if (mode.failNext > 0) { mode.failNext--; res.writeHead(503); return res.end("busy"); }
        if (mode.htmlInstead) { res.writeHead(200, { "content-type": "text/html" }); return res.end("<html><body>Sign in to continue</body></html>"); }
        const id = String(++next);
        replies.set(id, doPost({ postData: { contents: raw } }).text);
        res.writeHead(302, { location: `/macros/echo?user_content_key=${id}` });
        return res.end();
      }
      if (req.method === "GET" && url.startsWith("/macros/echo")) {
        seen.push({ method: "GET", url });
        const text = replies.get(new URL(url, "http://x").searchParams.get("user_content_key") ?? "");
        res.writeHead(text ? 200 : 404, { "content-type": "application/json" });
        return res.end(text ?? "{}");
      }
      res.writeHead(405, { "content-type": "text/html" });
      res.end("<html>Script function not found: doGet</html>");
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as { port: number }).port;
  return { url: `http://127.0.0.1:${port}/macros/s/fake/exec`, seen, mode, replies, properties, close: () => new Promise((r) => server.close(r)) };
}

/** An invented sheet with the same layout as the real one: notes above the Leads header, which sits in row 3. */
export function fakeBook(leadCount = 5): FakeBook {
  const leads: FakeTab = [
    ["One row per person. Columns A to E come from the CRM."],
    [],
    ["lead_id", "name", "phone", "webinar_minutes", "consent", "status", "attempts", "next_call_time", "lead_status", "last_call", "conversation_id", "summary", "link_sent", "payment_status", "callback_time", "email"],
  ];
  for (let i = 1; i <= leadCount; i++) {
    leads.push([1000 + i, `Test Person ${i}`, 915555500000 + i, 30 + (i % 40), "", i % 5 === 0 ? "DNC" : i % 2 ? "DONE" : "NEW", i % 3, "", i % 2 ? "HOT" : "", i % 2 ? new Date(Date.UTC(2026, 11, 18, 10, 30, 0)) : "", "", i % 2 ? "Wants to join" : "", "", "", "", `person${i}@example.com`]);
  }
  return {
    title: "Fake calling sheet",
    timeZone: "America/Los_Angeles",
    tabs: {
      Leads: leads,
      "Call Answers": [["S.No", "Date", "Name", "Email", "", "Phone", "Status", "Q1: What do you do?", "Call back / Note", "Recording"], [1, new Date(Date.UTC(2026, 11, 18, 10, 30, 0)), "Test Person 1", "person1@example.com", "", 915555500001, "HOT", "Bakery", "", ""]],
      "Follow-ups": [["Date", "Lead ID", "Name", "Email", "Phone", "Question", "Type", "Status", "Answered by", "Answer"], [new Date(Date.UTC(2026, 11, 18, 11, 0, 0)), 1001, "Test Person 1", "", 915555500001, "Is there a certificate?", "question", "open", "", ""]],
      Settings: [
        ["setting", "value", "what it is"],
        ["calling_enabled", "no", "Master switch"],
        ["elevenlabs_api_key", "sk_fake_never_send_this_0000000000", "A key that must stay in the sheet"],
        ["whatsapp_token", "token_fake_never_send_this", "Another secret"],
        ["call_start_hour", 9, ""],
        ["call_end_hour", 21, ""],
        ["max_attempts", 6, ""],
        ["agent_id", "agent_fake_do_not_send", "An ID"],
        ["retry_after_minutes", 60, ""],
        ["calls_per_run", 8, "How many calls at the same time"],
      ],
    },
  };
}
