import type { Grid } from "./xls";

export interface DeviceRecord {
  userId: string;      // "User ID" from the device = employee no.
  name: string;
  date: string;        // YYYY-MM-DD
  punches: string[];   // sorted HH:MM
  timeIn: string | null;
  timeOut: string | null;
  note: string | null;
}

export interface DeviceExport {
  periodStart: string;
  periodEnd: string;
  employees: { userId: string; name: string }[];
  records: DeviceRecord[];
}

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const pad = (n: number) => String(n).padStart(2, "0");

function datesBetween(start: string, end: string) {
  const out: string[] = [];
  const d = new Date(`${start}T00:00:00Z`);
  const e = new Date(`${end}T00:00:00Z`);
  while (d <= e && out.length < 62) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

/** Turns one day's punches into time in / time out. Taps within 5 minutes of each other count once. */
export function punchesToTimes(raw: string[]) {
  const sorted = [...new Set(raw)].sort();
  const punches: string[] = [];
  for (const t of sorted) if (!punches.length || toMin(t) - toMin(punches[punches.length - 1]) > 5) punches.push(t);
  if (!punches.length) return { punches, timeIn: null, timeOut: null, note: null };
  if (punches.length === 1) {
    const t = punches[0];
    return toMin(t) < 12 * 60
      ? { punches, timeIn: t, timeOut: null, note: "Only one punch (no time out)" }
      : { punches, timeIn: null, timeOut: t, note: "Only one punch (no time in)" };
  }
  return {
    punches,
    timeIn: punches[0],
    timeOut: punches[punches.length - 1],
    note: punches.length > 2 ? `${punches.length} punches: ${punches.join(", ")}` : null,
  };
}

/** Reads the "Employee Attendance Record" sheet exported by the fingerprint device. */
export function parseDeviceExport(grid: Grid): DeviceExport {
  const text = (r: number, c: number) => String(grid[r]?.[c] ?? "").trim();
  let periodStart = "", periodEnd = "";
  for (const row of grid) for (const cell of row ?? []) {
    const m = String(cell).match(/Attendance date:\s*(\d{4}-\d{2}-\d{2})\s*~\s*(\d{4}-\d{2}-\d{2})/i);
    if (m) [, periodStart, periodEnd] = m;
  }
  if (!periodStart) throw new Error("Couldn't find the \"Attendance date\" range. Upload the Employee Attendance Record file from the fingerprint device.");
  const dates = datesBetween(periodStart, periodEnd);

  const employees: DeviceExport["employees"] = [];
  const records: DeviceRecord[] = [];
  for (let r = 0; r < grid.length; r++) {
    const row = grid[r] ?? [];
    const idCol = row.findIndex((c) => /^User ID:?$/i.test(String(c).trim()));
    if (idCol < 0) continue;
    const after = (label: RegExp) => {
      const i = row.findIndex((c) => label.test(String(c).trim()));
      if (i < 0) return "";
      for (let c = i + 1; c < row.length; c++) if (text(r, c)) return text(r, c);
      return "";
    };
    let userId = "";
    for (let c = idCol + 1; c < row.length; c++) if (text(r, c)) { userId = text(r, c).replace(/\.0+$/, ""); break; }
    const name = after(/^Name:?$/i);
    if (!userId) continue;
    employees.push({ userId, name });

    // Next row: day numbers per column. Rows after it (until the next "User ID") hold the punches.
    const dayRow = grid[r + 1] ?? [];
    const colDate = new Map<number, string>();
    dayRow.forEach((v, c) => {
      const day = Number(String(v).trim());
      if (!Number.isInteger(day) || day < 1 || day > 31 || !String(v).trim()) return;
      const date = dates.find((d) => Number(d.slice(8)) === day && !Array.from(colDate.values()).includes(d));
      if (date) colDate.set(c, date);
    });
    const punchesByCol = new Map<number, string[]>();
    for (let rr = r + 2; rr < grid.length; rr++) {
      const prow = grid[rr] ?? [];
      if (prow.some((c) => /^User ID:?$/i.test(String(c).trim()))) break;
      prow.forEach((v, c) => {
        if (!colDate.has(c)) return;
        const times = String(v).match(/\b\d{1,2}:\d{2}\b/g) ?? [];
        if (times.length) punchesByCol.set(c, [...(punchesByCol.get(c) ?? []), ...times.map((t) => t.padStart(5, "0"))]);
      });
    }
    for (const [c, raw] of punchesByCol) {
      const t = punchesToTimes(raw);
      if (!t.punches.length) continue;
      records.push({ userId, name, date: colDate.get(c)!, ...t });
    }
  }
  if (!employees.length) throw new Error("No employees found in the file. Upload the Employee Attendance Record file from the fingerprint device.");
  records.sort((a, b) => a.date.localeCompare(b.date) || a.userId.localeCompare(b.userId, undefined, { numeric: true }));
  return { periodStart, periodEnd, employees, records };
}

/** Employee numbers match if they're equal ignoring leading zeros and spaces ("007" = "7"). */
export const normalizeId = (s: string) => s.trim().toUpperCase().replace(/^0+(?=.)/, "");

export { pad };
