/** Date ranges for the pages, always counted in India days. */

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_CUSTOM_DAYS = 366;

export type RangeKey = "today" | "7d" | "30d" | "custom";
export type DateRange = {
  key: RangeKey;
  /** First and last day, as YYYY-MM-DD in India time. */
  fromDay: string;
  toDay: string;
  /** The same span as moments in time: from is included, to is not. */
  from: Date;
  to: Date;
  label: string;
  /** Every day in the range, oldest first. */
  days: string[];
};

/** The India calendar day (YYYY-MM-DD) a moment falls on. */
export const istDay = (value: Date | number) => new Date(new Date(value).getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
/** The hour of the day (0 to 23) on an India clock. */
export const istHour = (value: Date | number) => new Date(new Date(value).getTime() + IST_OFFSET_MS).getUTCHours();
/** Midnight at the start of an India day. */
const dayStart = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - IST_OFFSET_MS);
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const isDay = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));

const shortDay = new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", day: "numeric", month: "short" });
export const formatDay = (day: string) => shortDay.format(Date.parse(`${day}T00:00:00Z`));

export function resolveRange(params: { range?: unknown; from?: unknown; to?: unknown }, now = new Date()): DateRange {
  const today = istDay(now);
  let key: RangeKey = params.range === "today" || params.range === "30d" || params.range === "custom" ? params.range : "7d";
  let fromDay = today;
  let toDay = today;
  if (key === "custom" && isDay(params.from) && isDay(params.to)) {
    fromDay = params.from <= params.to ? params.from : params.to;
    toDay = params.from <= params.to ? params.to : params.from;
    if (Date.parse(toDay) - Date.parse(fromDay) > (MAX_CUSTOM_DAYS - 1) * DAY_MS) fromDay = addDays(toDay, -(MAX_CUSTOM_DAYS - 1));
  } else {
    if (key === "custom") key = "7d";
    fromDay = key === "today" ? today : addDays(today, key === "7d" ? -6 : -29);
  }
  const days: string[] = [];
  for (let d = fromDay; d <= toDay; d = addDays(d, 1)) days.push(d);
  const label =
    key === "today" ? "Today" : key === "7d" ? "Last 7 days" : key === "30d" ? "Last 30 days" : `${formatDay(fromDay)} to ${formatDay(toDay)}`;
  return { key, fromDay, toDay, from: dayStart(fromDay), to: dayStart(addDays(toDay, 1)), label, days };
}
