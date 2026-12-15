/** Date helpers that work on YYYY-MM-DD strings, avoiding time zone surprises. */

export function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

const pad = (n: number) => String(n).padStart(2, "0");
export const ymd = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

/** Semi-monthly period: cutoff 1 = 1st to 15th paid on the 15th; cutoff 2 = 16th to end paid on the 30th (or last day). */
export function payPeriod(year: number, month: number, cutoff: 1 | 2) {
  const last = lastDayOfMonth(year, month);
  return cutoff === 1
    ? { start: ymd(year, month, 1), end: ymd(year, month, 15), payDate: ymd(year, month, 15) }
    : { start: ymd(year, month, 16), end: ymd(year, month, last), payDate: ymd(year, month, Math.min(30, last)) };
}

export function datesBetween(start: string, end: string): string[] {
  const out: string[] = [];
  const d = new Date(`${start}T00:00:00Z`);
  const e = new Date(`${end}T00:00:00Z`);
  while (d <= e) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

/** 0 = Sunday ... 6 = Saturday */
export function weekday(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}
