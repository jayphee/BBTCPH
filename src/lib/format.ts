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
