/**
 * Calling Dashboard: sheet bridge
 *
 * A separate, standalone Apps Script project. It is NOT part of the script
 * that places the AI calls, and it never touches that script or its triggers.
 *
 * What it does: lets the Calling Dashboard read the Google Sheet through a
 * web address, protected by a long secret. It starts READ-ONLY.
 *
 * Settings live in Project Settings > Script Properties, never in this code:
 *   SHEET_ID              the ID of the Google Sheet (from its address)
 *   DASHBOARD_SECRET      a long random secret, at least 32 characters
 *   ALLOW_SETTINGS_WRITE  leave out, or anything but "yes": call settings cannot be changed
 *   ALLOW_LEAD_WRITE      leave out, or anything but "yes": leads cannot be added
 *
 * Safety rules built into the code:
 *   - Every request must carry the secret in its body. No secret, no answer.
 *   - Only doPost exists. Opening the address in a browser shows nothing.
 *   - It can read six named tabs and nothing else.
 *   - From the Settings tab it sends only the six call settings. Rows holding
 *     keys, tokens, passwords, IDs or message templates are never sent.
 *   - The only writes it can ever make are: the value of one of the six call
 *     settings, and new lead rows added at the end with status HOLD.
 *   - It has no code that deletes, sorts, clears or overwrites lead rows.
 *   - It writes nothing to any log.
 */

var VERSION = 1;
var READABLE_TABS = ["Leads", "Call Answers", "Follow-ups", "Settings", "Calls", "Payments"];
var CALL_SETTINGS = ["calling_enabled", "calls_per_run", "max_attempts", "retry_after_minutes", "call_start_hour", "call_end_hour"];
var LEAD_COLUMNS_THE_DASHBOARD_MAY_FILL = ["lead_id", "name", "phone", "webinar_minutes", "consent", "email"];
var NEW_LEAD_STATUS = "HOLD";
var MAX_ROWS_PER_REQUEST = 2000;
var MAX_LEADS_PER_REQUEST = 20000;

/** The only way in. Apps Script calls this for every POST request to the web app. */
function doPost(e) {
  var answer;
  try {
    answer = handle_(e);
  } catch (err) {
    // No details are returned or logged, so nothing private can leak.
    answer = { ok: false, code: "error" };
  }
  return ContentService.createTextOutput(JSON.stringify(answer)).setMimeType(ContentService.MimeType.JSON);
}

function handle_(e) {
  var body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    return { ok: false, code: "bad_request" };
  }
  if (!body || typeof body !== "object") return { ok: false, code: "bad_request" };

  var props = PropertiesService.getScriptProperties();
  var secret = props.getProperty("DASHBOARD_SECRET");
  if (!secret || secret.length < 32) return { ok: false, code: "not_set_up" };
  if (!sameText_(String(body.secret || ""), secret)) return { ok: false, code: "bad_secret" };

  var sheetId = props.getProperty("SHEET_ID");
  if (!sheetId) return { ok: false, code: "not_set_up" };
  var book;
  try {
    book = SpreadsheetApp.openById(sheetId);
  } catch (err) {
    return { ok: false, code: "no_sheet" };
  }

  var writes = {
    settings: props.getProperty("ALLOW_SETTINGS_WRITE") === "yes",
    leads: props.getProperty("ALLOW_LEAD_WRITE") === "yes",
  };

  if (body.action === "status") return status_(book, writes);
  if (body.action === "read") return read_(book, body);
  if (body.action === "set_setting") return writes.settings ? setSetting_(book, body) : { ok: false, code: "writes_off" };
  if (body.action === "append_leads") return writes.leads ? appendLeads_(book, body) : { ok: false, code: "writes_off" };
  return { ok: false, code: "bad_request" };
}

/** Compares two texts without stopping at the first difference. */
function sameText_(a, b) {
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function status_(book, writes) {
  var names = book.getSheets().map(function (sheet) { return sheet.getName(); });
  return {
    ok: true,
    version: VERSION,
    title: book.getName(),
    timeZone: book.getSpreadsheetTimeZone(),
    // Only the names of the tabs the dashboard may read.
    tabNames: names.filter(function (name) { return READABLE_TABS.indexOf(name) !== -1; }),
    writes: writes,
    pageSize: MAX_ROWS_PER_REQUEST,
  };
}

// ---------------------------------------------------------------- reading

function read_(book, body) {
  var tab = String(body.tab || "");
  if (READABLE_TABS.indexOf(tab) === -1) return { ok: false, code: "tab_not_allowed" };
  var sheet = book.getSheetByName(tab);
  if (!sheet) return { ok: false, code: "no_tab", tab: tab };
  var timeZone = book.getSpreadsheetTimeZone();
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (tab === "Settings") return readSettings_(sheet, lastRow, timeZone);

  var start = Math.max(1, parseInt(body.start, 10) || 1);
  var limit = Math.min(MAX_ROWS_PER_REQUEST, Math.max(1, parseInt(body.limit, 10) || MAX_ROWS_PER_REQUEST));
  var count = Math.min(limit, lastRow - start + 1);
  var rows = [];
  if (count > 0 && lastCol > 0) {
    var range = sheet.getRange(start, 1, count, lastCol);
    // "shown" gives the cells as people see them, for backups. Otherwise the raw values.
    var values = body.shown === true ? range.getDisplayValues() : range.getValues();
    rows = values.map(function (row) { return tidyRow_(row, timeZone); });
  }
  return { ok: true, tab: tab, start: start, rows: rows, total: lastRow, timeZone: timeZone };
}

/**
 * The Settings tab holds many things. Only the title row and the six call
 * settings are sent, each with its row number. Nothing else leaves the sheet.
 */
function readSettings_(sheet, lastRow, timeZone) {
  var rows = [];
  var rowNumbers = [];
  var count = Math.min(lastRow, 1000);
  if (count > 0) {
    var values = sheet.getRange(1, 1, count, Math.min(3, Math.max(1, sheet.getLastColumn()))).getValues();
    for (var i = 0; i < values.length; i++) {
      var first = String(values[i][0]).trim().toLowerCase();
      var isTitle = first === "setting";
      if (isTitle || CALL_SETTINGS.indexOf(first) !== -1) {
        rows.push(tidyRow_(values[i], timeZone));
        rowNumbers.push(i + 1);
      }
    }
  }
  return { ok: true, tab: "Settings", rows: rows, rowNumbers: rowNumbers, total: lastRow, timeZone: timeZone };
}

/** Dates become the sheet's own day number, and empty cells at the end of a row are dropped. */
function tidyRow_(row, timeZone) {
  var out = row.map(function (cell) {
    if (Object.prototype.toString.call(cell) === "[object Date]") return dateToSerial_(cell, timeZone);
    return cell;
  });
  while (out.length > 0 && (out[out.length - 1] === "" || out[out.length - 1] === null)) out.pop();
  return out;
}

/** A date as the number a sheet stores for it (days since 30 Dec 1899, in the sheet's time zone). */
function dateToSerial_(date, timeZone) {
  var p = Utilities.formatDate(date, timeZone, "yyyy-MM-dd-HH-mm-ss").split("-").map(Number);
  return Date.UTC(p[0], p[1] - 1, p[2], p[3], p[4], p[5]) / 86400000 + 25569;
}

// ---------------------------------------------------------------- writing
// Both kinds of writing are switched off unless their Script Property is "yes".

/** Changes the value of ONE of the six call settings, and only if it still holds what the person saw. */
function setSetting_(book, body) {
  var key = String(body.key || "").trim().toLowerCase();
  if (CALL_SETTINGS.indexOf(key) === -1) return { ok: false, code: "setting_not_allowed" };
  var value = body.value;
  var kind = typeof value;
  if (!(kind === "boolean" || (kind === "number" && isFinite(value)) || (kind === "string" && value.length <= 20 && !/^[=+@-]/.test(value)))) {
    return { ok: false, code: "bad_request" };
  }
  var sheet = book.getSheetByName("Settings");
  if (!sheet) return { ok: false, code: "no_tab", tab: "Settings" };
  var row = parseInt(body.row, 10);
  if (!(row >= 1 && row <= sheet.getLastRow())) return { ok: false, code: "moved" };

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    // The row must still be that setting, and still hold the value the person looked at.
    if (String(sheet.getRange(row, 1).getValue()).trim().toLowerCase() !== key) return { ok: false, code: "moved" };
    var cell = sheet.getRange(row, 2);
    if (String(cell.getValue()) !== String(body.expected)) return { ok: false, code: "changed" };
    cell.setValue(value);
    return { ok: true, key: key };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Adds new leads BELOW the last row of the Leads tab. Existing rows are never
 * touched. Every new row gets status HOLD, whatever was sent.
 */
function appendLeads_(book, body) {
  var sheet = book.getSheetByName("Leads");
  if (!sheet) return { ok: false, code: "no_tab", tab: "Leads" };
  var rows = body.rows;
  if (!Array.isArray(rows) || rows.length === 0 || rows.length > MAX_LEADS_PER_REQUEST) return { ok: false, code: "bad_request" };

  // Find the header row (it is row 3 in this sheet) by its column names.
  var top = sheet.getRange(1, 1, Math.min(15, Math.max(1, sheet.getLastRow())), Math.max(1, sheet.getLastColumn())).getValues();
  var header = null;
  for (var i = 0; i < top.length; i++) {
    var names = top[i].map(function (cell) { return String(cell).trim().toLowerCase(); });
    if (names.indexOf("lead_id") !== -1 && names.indexOf("phone") !== -1 && names.indexOf("status") !== -1) {
      header = names;
      break;
    }
  }
  if (!header || header[0] === "") return { ok: false, code: "layout_changed" };
  while (header.length > 0 && header[header.length - 1] === "") header.pop();
  // The dashboard says which columns it saw. If the sheet's columns differ now, stop.
  var seen = Array.isArray(body.header) ? body.header.map(function (h) { return String(h).trim().toLowerCase(); }) : [];
  while (seen.length > 0 && seen[seen.length - 1] === "") seen.pop();
  if (seen.join("\n") !== header.join("\n")) return { ok: false, code: "layout_changed" };

  var statusCol = header.indexOf("status");
  var out = [];
  for (var r = 0; r < rows.length; r++) {
    if (!Array.isArray(rows[r])) return { ok: false, code: "bad_request" };
    var line = [];
    for (var c = 0; c < header.length; c++) {
      var cell = "";
      if (c === statusCol) cell = NEW_LEAD_STATUS;
      else if (LEAD_COLUMNS_THE_DASHBOARD_MAY_FILL.indexOf(header[c]) !== -1) cell = safeCell_(rows[r][c]);
      line.push(cell);
    }
    out.push(line);
  }

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var firstNewRow = sheet.getLastRow() + 1;
    sheet.getRange(firstNewRow, 1, out.length, header.length).setValues(out);
    return { ok: true, added: out.length, firstRow: firstNewRow };
  } finally {
    lock.releaseLock();
  }
}

/** Only plain text and numbers go into the sheet. Text can never turn into a formula. */
function safeCell_(value) {
  if (typeof value === "number" && isFinite(value)) return value;
  if (typeof value !== "string") return "";
  var text = value.slice(0, 500);
  return /^[=+@-]/.test(text) ? "'" + text : text;
}
