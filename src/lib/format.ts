const whole = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const oneDecimal = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 });
const rupees0 = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const rupees2 = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });

export const formatNumber = (value: number) => whole.format(value);

/** A share between 0 and 1 as "42%". Nothing to divide by gives a dash. */
export function formatPercent(part: number, total: number) {
  if (total <= 0) return "—";
  const pct = (part / total) * 100;
  return `${pct > 0 && pct < 10 ? oneDecimal.format(pct) : whole.format(pct)}%`;
}

export const formatRupees = (value: number) => (Math.abs(value) < 100 ? rupees2.format(value) : rupees0.format(value));

export function formatDuration(totalSecs: number) {
  const secs = Math.max(0, Math.round(totalSecs));
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return m > 0 ? `${m}m ${String(s).padStart(2, "0")}s` : `${s}s`;
}
