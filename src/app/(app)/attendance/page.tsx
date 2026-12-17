import { requireAdmin } from "@/lib/supabase/server";
import { formatDate, todayPH, WEEKDAYS } from "@/lib/format";
import { employeeName, hoursFromTimes, weekday } from "@/lib/payroll";
import { LEAVE_TYPES } from "@/lib/leave";
import type { AttendanceRow, Employee, Holiday } from "@/lib/types";
import { saveAttendance } from "./actions";
import FillSchedule from "./FillSchedule";

const STATUS = [
  ["present", "Present"],
  ["absent", "Absent"],
  ["off", "Day off / not working"],
  ...Object.entries(LEAVE_TYPES).map(([k, l]) => [`paid_leave:${k}`, `Paid leave: ${l}`] as const),
  ["unpaid_leave", "Unpaid leave"],
] as const;

const hhmm = (t: string | null | undefined) => (t ? t.slice(0, 5) : "");

function shiftDate(date: string, days: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export default async function AttendancePage({ searchParams }: PageProps<"/attendance">) {
  const sp = await searchParams;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(sp.date)) ? String(sp.date) : todayPH();
  const supabase = await requireAdmin();
  const [{ data: emps }, { data: rows }, { data: hol }] = await Promise.all([
    supabase.from("employees").select("*").eq("status", "active").order("last_name"),
    supabase.from("attendance").select("*").eq("date", date),
    supabase.from("holidays").select("*").eq("date", date).maybeSingle(),
  ]);
  const employees = ((emps ?? []) as Employee[]).filter((e) => !e.hire_date || e.hire_date <= date);
  const byEmp = new Map(((rows ?? []) as AttendanceRow[]).map((r) => [r.employee_id, r]));
  const holiday = hol as Holiday | null;
  const wd = weekday(date);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="h1">Attendance</h1>
        <a className="btn" href="/attendance/upload">Upload fingerprint file</a>
      </div>
      <p className="text-sm text-slate-600">
        Enter each person&apos;s time in and time out. Hours, late, overtime (in 15-minute blocks) and night
        differential are computed from their shift. Arriving before the shift starts is not counted.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <a className="btn-secondary" href={`/attendance?date=${shiftDate(date, -1)}`}>Previous day</a>
        <form className="flex gap-2">
          <input className="input" type="date" name="date" defaultValue={date} />
          <button className="btn-secondary">Go</button>
        </form>
        <a className="btn-secondary" href={`/attendance?date=${shiftDate(date, 1)}`}>Next day</a>
        <span className="font-medium">{WEEKDAYS[wd]}, {formatDate(date)}</span>
        {holiday && (
          <span className="badge bg-amber-100 text-amber-800">
            {holiday.name} ({holiday.type === "special" ? "special non-working" : holiday.type === "double" ? "double holiday" : "regular holiday"})
          </span>
        )}
      </div>
      {sp.saved && <p className="rounded bg-red-50 p-2 text-sm text-red-800">Saved.</p>}
      {sp.error && <p className="rounded bg-red-50 p-2 text-sm text-red-700">{String(sp.error)}</p>}

      <form action={saveAttendance.bind(null, date)} className="card overflow-x-auto p-0">
        <div className="flex flex-wrap gap-2 p-3">
          <FillSchedule />
          <button className="btn" type="submit">Save attendance for {formatDate(date)}</button>
        </div>
        <table className="table whitespace-nowrap">
          <thead>
            <tr>
              <th>Employee</th><th>Shift</th><th>Status</th><th>Time in</th><th>Time out</th><th>Break (min)</th>
              <th className="num">Hours</th><th className="num">OT</th><th className="num">Late</th><th>Remarks</th>
            </tr>
          </thead>
          <tbody>
            {employees.map((e) => {
              const r = byEmp.get(e.id);
              const isRest = wd === e.rest_day;
              const status = r
                ? r.status === "paid_leave" ? `paid_leave:${r.leave_type ?? "Other"}` : r.status
                : isRest || holiday ? "off" : "present";
              const calc = r?.status === "present" && r.time_in && r.time_out
                ? hoursFromTimes(r.time_in, r.time_out, {
                    shiftStart: e.shift_start, shiftEnd: e.shift_end, breakMinutes: r.break_minutes ?? e.break_minutes,
                  })
                : null;
              return (
                <tr key={e.id}>
                  <td>
                    <input type="hidden" name="employee_id" value={e.id} />
                    {employeeName(e)}
                    {isRest && <span className="badge ml-1 bg-slate-100 text-slate-600">rest day</span>}
                  </td>
                  <td className="text-xs text-slate-500">{hhmm(e.shift_start)}–{hhmm(e.shift_end)}</td>
                  <td>
                    <select className="input" name={`${e.id}.status`} defaultValue={status}>
                      {STATUS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                  </td>
                  <td><input className="input w-28" type="time" name={`${e.id}.time_in`} defaultValue={hhmm(r?.time_in)} data-default={hhmm(e.shift_start)} /></td>
                  <td><input className="input w-28" type="time" name={`${e.id}.time_out`} defaultValue={hhmm(r?.time_out)} data-default={hhmm(e.shift_end)} /></td>
                  <td><input className="input num w-20" type="number" min="0" max="240" name={`${e.id}.break_minutes`} defaultValue={r?.break_minutes ?? ""} placeholder={String(e.break_minutes)} /></td>
                  <td className="num">{calc ? calc.hoursWorked : ""}</td>
                  <td className="num">{calc?.overtimeHours || ""}</td>
                  <td className="num">{calc?.lateMinutes ? `${calc.lateMinutes} min` : ""}</td>
                  <td><input className="input min-w-32" name={`${e.id}.remarks`} defaultValue={r?.remarks ?? ""} /></td>
                </tr>
              );
            })}
            {!employees.length && <tr><td colSpan={10} className="text-slate-500">Add employees first.</td></tr>}
          </tbody>
        </table>
        <div className="p-3"><button className="btn" type="submit">Save attendance for {formatDate(date)}</button></div>
      </form>
    </div>
  );
}
