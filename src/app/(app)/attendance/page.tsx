import { requireAdmin } from "@/lib/supabase/server";
import { formatDate, todayPH, WEEKDAYS } from "@/lib/format";
import { employeeName, weekday } from "@/lib/payroll";
import type { AttendanceRow, Employee, Holiday } from "@/lib/types";
import { saveAttendance } from "./actions";
import { LEAVE_TYPES } from "@/lib/leave";

const STATUS = [
  ["present", "Present"],
  ["absent", "Absent"],
  ["off", "Day off / not working"],
  ...Object.entries(LEAVE_TYPES).map(([k, l]) => [`paid_leave:${k}`, `Paid leave: ${l}`] as const),
  ["unpaid_leave", "Unpaid leave"],
] as const;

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
  const employees = (emps ?? []) as Employee[];
  const byEmp = new Map(((rows ?? []) as AttendanceRow[]).map((r) => [r.employee_id, r]));
  const holiday = hol as Holiday | null;
  const wd = weekday(date);

  return (
    <div className="space-y-4">
      <h1 className="h1">Attendance</h1>
      <p className="text-sm text-slate-600">
        Monthly-rated employees are paid in full unless you record otherwise. Record absences, lates,
        undertime, overtime, and work done on rest days or holidays. Days you never open count as a normal day.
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
      {sp.saved && <p className="rounded bg-emerald-50 p-2 text-sm text-emerald-800">Saved.</p>}
      {sp.error && <p className="rounded bg-red-50 p-2 text-sm text-red-700">{String(sp.error)}</p>}

      <form action={saveAttendance.bind(null, date)} className="card overflow-x-auto p-0">
        <table className="table">
          <thead>
            <tr><th>Employee</th><th>Status</th><th className="num">Hours (max 8)</th><th className="num">Late (min)</th><th className="num">Undertime (min)</th><th className="num">OT (hrs)</th><th className="num">Night diff (hrs)</th><th>Remarks</th></tr>
          </thead>
          <tbody>
            {employees.map((e) => {
              const r = byEmp.get(e.id);
              const isRest = wd === e.rest_day;
              const defaultStatus = r
                ? r.status === "paid_leave" ? `paid_leave:${r.leave_type ?? "Other"}` : r.status
                : isRest || holiday ? "off" : "present";
              return (
                <tr key={e.id} className={r ? "" : "bg-slate-50/50"}>
                  <td>
                    <input type="hidden" name="employee_id" value={e.id} />
                    {employeeName(e)}
                    {isRest && <span className="badge ml-1 bg-slate-100 text-slate-600">rest day</span>}
                  </td>
                  <td>
                    <select className="input" name={`${e.id}.status`} defaultValue={defaultStatus}>
                      {STATUS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                  </td>
                  <td><input className="input num w-20" type="number" step="0.25" min="0" max="8" name={`${e.id}.hours_worked`} defaultValue={r?.hours_worked ?? 8} /></td>
                  <td><input className="input num w-20" type="number" min="0" name={`${e.id}.late_minutes`} defaultValue={r?.late_minutes ?? 0} /></td>
                  <td><input className="input num w-20" type="number" min="0" name={`${e.id}.undertime_minutes`} defaultValue={r?.undertime_minutes ?? 0} /></td>
                  <td><input className="input num w-20" type="number" step="0.25" min="0" name={`${e.id}.overtime_hours`} defaultValue={r?.overtime_hours ?? 0} /></td>
                  <td><input className="input num w-20" type="number" step="0.25" min="0" name={`${e.id}.night_diff_hours`} defaultValue={r?.night_diff_hours ?? 0} /></td>
                  <td><input className="input min-w-32" name={`${e.id}.remarks`} defaultValue={r?.remarks ?? ""} /></td>
                </tr>
              );
            })}
            {!employees.length && <tr><td colSpan={8} className="text-slate-500">Add employees first.</td></tr>}
          </tbody>
        </table>
        <div className="p-3"><button className="btn" type="submit">Save attendance for {formatDate(date)}</button></div>
      </form>
    </div>
  );
}
