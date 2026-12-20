/**
 * Phone numbers are written differently in the sheet and in ElevenLabs
 * (with or without +91, spaces or dashes). Two numbers are treated as the
 * same person when their last ten digits match.
 */
export function phoneKey(phone: string | null | undefined) {
  const digits = (phone ?? "").replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : digits || null;
}

export const param = (params: Record<string, string | string[] | undefined>, key: string) => {
  const value = params[key];
  return typeof value === "string" && value.trim() !== "" ? value.trim() : undefined;
};

/** Builds "?a=1&b=2" from the values that are set. */
export function queryString(values: Record<string, string | number | undefined | null>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) if (value != null && value !== "") search.set(key, String(value));
  const text = search.toString();
  return text ? `?${text}` : "";
}

export const PAGE_SIZE = 50;
