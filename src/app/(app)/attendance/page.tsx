import { requireAdmin } from "@/lib/supabase/server";
import { formatDate, todayPH, WEEKDAYS } from "@/lib/format";
import { datesBetween, employeeName, hoursFromTimes, notEmployedOn, payPeriod, weekday } from "@/lib/payroll";
import { missingLabel, missingPunches } from "@/lib/missingPunches";
import Link from "next/link";
import { LEAVE_TYPES } from "@/lib/leave";
import type { AttendanceRow, Employee, Holiday } from "@/lib/types";
import { saveAttendance } from "./actions";
import FillSchedule from "./FillSchedule";
import HighlightMissing from "./HighlightMissing";
import { employeeDepartments } from "@/lib/departments";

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
    supabase.from("employees").select("*").neq("status", "inactive").order("last_name"),
    supabase.from("attendance").select("*").eq("date", date),
    supabase.from("holidays").select("*").eq("date", date).maybeSingle(),
  ]);
  // Terminated or separated employees still appear up to their effective date.
  const employees = ((emps ?? []) as Employee[]).filter((e) => !notEmployedOn(e, date)
    && (e.status === "active" || (e.separation_date !== null && e.separation_date >= date)));
  const byEmp = new Map(((rows ?? []) as AttendanceRow[]).map((r) => [r.employee_id, r]));
  const holiday = hol as Holiday | null;
  const wd = weekday(date);

  // Needs attention: forgotten punches (these block payroll) and working days with nothing recorded,
  // from the start of the previous pay period up to yesterday.
  const today = todayPH();
  const [ty, tm, td] = today.split("-").map(Number);
  const prev = td <= 15 ? payPeriod(tm === 1 ? ty - 1 : ty, tm === 1 ? 12 : tm - 1, 2) : payPeriod(ty, tm, 1);
  const yesterday = shiftDate(today, -1);
  const since = shiftDate(today, -120);
  const [missing, { data: recent }, { data: recentHol }, { data: allActive }] = await Promise.all([
    missingPunches(supabase, since, today),
    supabase.from("attendance").select("employee_id, date").gte("date", prev.start).lte("date", yesterday),
    supabase.from("holidays").select("date").eq("observed", true).gte("date", prev.start).lte("date", yesterday),
    supabase.from("employees").select("id, last_name, first_name, middle_name, rest_day, hire_date, separation_date, rehire_date, previous_separation_date").neq("status", "inactive"),
  ]);
  const recorded = new Set((recent ?? []).map((r) => `${r.employee_id}|${r.date}`));
  const holidayDates = new Set((recentHol ?? []).map((h) => h.date));
  const noRecord = (yesterday >= prev.start ? datesBetween(prev.start, yesterday) : [])
    .filter((d) => !holidayDates.has(d))
    .map((d) => ({
      date: d,
      names: ((allActive ?? []) as Employee[])
        .filter((e) => weekday(d) !== e.rest_day && !notEmployedOn(e, d))
        .filter((e) => !recorded.has(`${e.id}|${d}`))
        .map((e) => employeeName(e)),
    }))
    .filter((x) => x.names.length)
    .reverse();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="h1">Attendance</h1>
        <a className="btn" href="/attendance/upload">Upload attendance file</a>
      </div>
      <section className={`card space-y-3 ${missing.length ? "border-red-300" : ""}`}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="h2">Needs attention</h2>
          <span className="text-xs text-slate-500">Checked from {formatDate(prev.start)} (previous pay period) to yesterday</span>
        </div>
        {!missing.length && !noRecord.length && <p className="text-sm text-green-700">All caught up. Nothing is missing.</p>}
        {missing.length > 0 && (
          <div>
            <p className="text-sm font-medium text-red-800">
              Missing time in or time out, or department to choose ({missing.length}). <span className="font-normal">Payroll can&apos;t be generated for these periods until they&apos;re fixed.</span>
            </p>
            <ul className="mt-1 divide-y divide-slate-100 text-sm">
              {missing.map((m) => (
                <li key={`${m.employee_id}|${m.date}|${m.missing}`} className={`flex flex-wrap items-center gap-2 py-1.5 ${m.date === date ? "bg-amber-50" : ""}`}>
                  <span className="w-28 font-medium">{formatDate(m.date)}</span>
                  <span className="min-w-40">{m.name}</span>
                  <span className="badge bg-red-100 text-red-800">{missingLabel(m)}</span>
                  <a className="link ml-auto" href={`/attendance?date=${m.date}#day`}>{m.date === date ? "Fix below" : "Fix"}</a>
                </li>
              ))}
            </ul>
          </div>
        )}
        {noRecord.length > 0 && (
          <details open={!missing.length}>
            <summary className="cursor-pointer text-sm font-medium text-amber-800">
              Working days with no attendance recorded ({noRecord.reduce((t, x) => t + x.names.length, 0)}).{" "}
              <span className="font-normal text-slate-600">Not blocking, but these days are unpaid unless you record them (present, absent or leave).</span>
            </summary>
            <ul className="mt-1 divide-y divide-slate-100 text-sm">
              {noRecord.map((x) => (
                <li key={x.date} className={`flex flex-wrap items-center gap-2 py-1.5 ${x.date === date ? "bg-amber-50" : ""}`}>
                  <span className="w-28 font-medium">{formatDate(x.date)}</span>
                  <span className="flex-1 text-slate-700">{x.names.join(" · ")}</span>
                  <Link className="link" href={`/attendance?date=${x.date}#day`}>Open day</Link>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <p className="text-sm text-slate-600">
        Enter each person&apos;s time in and time out. Hours, late, overtime (in 15-minute blocks) and night
        differential are computed from their shift. Arriving before the shift starts is not counted.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <a className="btn-secondary" href={`/attendance?date=${shiftDate(date, -1)}`}>Previous day</a>
        {/* key: remount on a new date, so the inputs show that day's values after an in-app link. */}
        <form key={date} className="flex gap-2">
          <input className="input" type="date" name="date" defaultValue={date} />
          <button className="btn-secondary">Go</button>
        </form>
        <a className="btn-secondary" href={`/attendance?date=${shiftDate(date, 1)}`}>Next day</a>
        <span className="font-medium">{WEEKDAYS[wd]}, {formatDate(date)}</span>
        {holiday && (
          <span className="badge bg-amber-100 text-amber-800">
            {holiday.name} ({holiday.type === "special" ? "special non-working" : holiday.type === "double" ? "double holiday" : "regular holiday"}){holiday.observed === false && " · not observed, ordinary working day"}
          </span>
        )}
      </div>
      {sp.saved && <p className="rounded bg-red-50 p-2 text-sm text-red-800">Saved.</p>}
      {sp.error && <p className="rounded bg-red-50 p-2 text-sm text-red-700">{String(sp.error)}</p>}

      <form key={date} id="day" action={saveAttendance.bind(null, date)} className="card scroll-mt-4 overflow-x-auto p-0">
        <div className="flex flex-wrap gap-2 p-3">
          <FillSchedule />
          <button className="btn" type="submit">Save attendance for {formatDate(date)}</button>
          <HighlightMissing formId="day" />
          <span className="self-center text-xs text-slate-500">
            <span className="mr-1 inline-block h-3 w-3 rounded-sm bg-red-100 align-middle ring-1 ring-red-300" />Missing time in/out or department
            <span className="ml-3 mr-1 inline-block h-3 w-3 rounded-sm bg-amber-100 align-middle ring-1 ring-amber-300" />Absent/leave: times will be cleared on save
          </span>
        </div>
        <table className="table whitespace-nowrap">
          <thead>
            <tr>
              <th>Employee</th><th>Shift</th><th>Department</th><th>Status</th><th>Time in</th><th>Time out</th><th>Break (min)</th>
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
                <tr key={e.id} data-row>
                  <td>
                    <input type="hidden" name="employee_id" value={e.id} />
                    {employeeName(e)}
                    <span data-tag className="hidden" />
                    {isRest && <span className="badge ml-1 bg-slate-100 text-slate-600">rest day</span>}
                  </td>
                  <td className="text-xs text-slate-500">{hhmm(e.shift_start)}–{hhmm(e.shift_end)}</td>
                  <td>
                    {employeeDepartments(e).length > 1 ? (
                      <select className="input min-w-32" name={`${e.id}.department`} defaultValue={r?.department ?? ""}>
                        <option value="">Choose…</option>
                        {employeeDepartments(e).map((d) => <option key={d}>{d}</option>)}
                      </select>
                    ) : <span className="text-xs text-slate-500">{e.department ?? "—"}</span>}
                  </td>
                  <td>
                    <select className="input min-w-32" name={`${e.id}.status`} defaultValue={status}>
                      {STATUS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                  </td>
                  <td><input className="input w-28" type="time" name={`${e.id}.time_in`} defaultValue={hhmm(r?.time_in)} data-default={hhmm(e.shift_start)} /></td>
                  <td><input className="input w-28" type="time" name={`${e.id}.time_out`} defaultValue={hhmm(r?.time_out)} data-default={hhmm(e.shift_end)} /></td>
                  <td><input className="input num w-20" type="number" min="0" max="240" name={`${e.id}.break_minutes`} defaultValue={r?.break_minutes ?? ""} placeholder={String(e.break_minutes)} /></td>
                  <td className="num">{calc ? calc.hoursWorked : ""}</td>
                  <td className="num">{calc?.overtimeHours || ""}</td>
                  <td className="num">{calc?.lateMinutes ? `${calc.lateMinutes} min` : ""}</td>
                  <td><input className="input min-w-32" name={`${e.id}.remarks`} defaultValue={r?.remarks?.replace(/^Fingerprint/, "Attendance upload") ?? ""} /></td>
                </tr>
              );
            })}
            {!employees.length && <tr><td colSpan={11} className="text-slate-500">Add employees first.</td></tr>}
          </tbody>
        </table>
        <div className="p-3"><button className="btn" type="submit">Save attendance for {formatDate(date)}</button></div>
      </form>
    </div>
  );
}
