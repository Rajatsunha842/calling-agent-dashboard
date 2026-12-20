/**
 * Google Sheets stores a date as a "serial number": days since 30 Dec 1899,
 * read as clock time in the SPREADSHEET's own time zone (File → Settings).
 * These helpers turn that into a real moment in time.
 */

const DAY_MS = 86_400_000;
/** Serial number of 1 Jan 1970. */
const UNIX_EPOCH_SERIAL = 25_569;

/** How far ahead of UTC the zone's clock is at the given moment, in ms. */
function zoneOffsetMs(timeZone: string, utcMs: number) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(utcMs);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

export function serialToDate(serial: number, timeZone: string): Date {
  const wallClockMs = Math.round((serial - UNIX_EPOCH_SERIAL) * DAY_MS);
  // Two passes settle the answer around daylight-saving changes.
  let utcMs = wallClockMs - zoneOffsetMs(timeZone, wallClockMs);
  utcMs = wallClockMs - zoneOffsetMs(timeZone, utcMs);
  return new Date(utcMs);
}

/** A sheet cell to a date. Text that is not a real date cell gives null. */
export function cellToDate(cell: unknown, timeZone: string): Date | null {
  if (typeof cell !== "number" || !Number.isFinite(cell) || cell < 1) return null;
  return serialToDate(cell, timeZone);
}
