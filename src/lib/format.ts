const peso = new Intl.NumberFormat("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const money = (n: number | string | null | undefined) => peso.format(Number(n ?? 0) || 0);

export function formatDate(d: string | null | undefined) {
  if (!d) return "";
  return new Date(`${d}T00:00:00Z`).toLocaleDateString("en-PH", {
    timeZone: "UTC", year: "numeric", month: "short", day: "numeric",
  });
}

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Today's date in the Philippines, as YYYY-MM-DD. */
export function todayPH() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
}

export function runTitle(r: { kind?: string; period_start: string; period_end: string }) {
  return r.kind === "thirteenth_month"
    ? `13th month pay ${r.period_start.slice(0, 4)}`
    : `${formatDate(r.period_start)} to ${formatDate(r.period_end)}`;
}

/** Memo reference number, e.g. 2026-0007. */
export function memoNo(no: number, date: string) {
  return `${date.slice(0, 4)}-${String(no).padStart(4, "0")}`;
}
