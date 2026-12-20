import { currentAdmin } from "@/lib/supabase/server";
import { formatDate, todayPH, WEEKDAYS } from "@/lib/format";
import { datesBetween, employeeName, hoursFromTimes, parseLateTiers, round2, weekday } from "@/lib/payroll";
import type { AttendanceRow, Employee, Holiday } from "@/lib/types";
import ReportShell from "@/components/ReportShell";
import { paperOf } from "@/lib/paper";
import type { BranchInfo } from "@/components/DocHeader";

const STATUS: Record<string, string> = {
  present: "Present", absent: "Absent", off: "Day off", paid_leave: "Paid leave", unpaid_leave: "Unpaid leave",
};
const t12 = (t: string | null) => {
  if (!t) return "";
  const [h, m] = t.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};
const isDate = (s: unknown) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);

type Day = {
  date: string; status: string; timeIn: string | null; timeOut: string | null; hours: number; late: number; fine: number;
  undertime: number; ot: number; otStatus: string; holiday: string | null; remarks: string | null;
};

/** Attendance report for any date range (a month, a year...), for one employee or the whole branch. */
export default async function AttendanceReport({ searchParams }: PageProps<"/print/attendance">) {
  const sp = await searchParams;
  const today = todayPH();
  let from = isDate(sp.from) ? String(sp.from) : `${today.slice(0, 7)}-01`;
  let to = isDate(sp.to) && String(sp.to) >= from ? String(sp.to) : today;
  // Shortcuts: ?month=2026-12 for a whole month, ?year=2026 for a whole year.
  if (typeof sp.month === "string" && /^\d{4}-\d{2}$/.test(sp.month)) {
    const [y, m] = sp.month.split("-").map(Number);
    from = `${sp.month}-01`;
    to = `${sp.month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
  } else if (typeof sp.year === "string" && /^\d{4}$/.test(sp.year)) {
    from = `${sp.year}-01-01`;
    to = `${sp.year}-12-31`;
  }
  const employeeId = typeof sp.employee === "string" && sp.employee ? sp.employee : null;
  const details = sp.details === "1" || Boolean(employeeId);
  const { supabase, profile, email, branch } = await currentAdmin();

  let empQ = supabase.from("employees").select("*").order("last_name");
  if (employeeId) empQ = empQ.eq("id", employeeId);
  const [{ data: empData }, { data: attData }, { data: holData }, { data: otData }, { data: settings }, { data: branchInfo }] = await Promise.all([
    empQ,
    supabase.from("attendance").select("*").gte("date", from).lte("date", to).order("date"),
    supabase.from("holidays").select("*").eq("observed", true).gte("date", from).lte("date", to),
    supabase.from("overtime_requests").select("employee_id, date, hours, status").gte("date", from).lte("date", to),
    supabase.from("app_settings").select("late_tiers").maybeSingle(),
    supabase.from("branches").select("name, address, tin").eq("id", branch?.id ?? "").maybeSingle(),
  ]);
  const tiers = parseLateTiers(settings?.late_tiers);
  const tierMax = Math.max(...tiers.map((t) => t.to));
  const holidays = new Map(((holData ?? []) as Holiday[]).map((h) => [h.date, h]));
  const ot = new Map((otData ?? []).map((o) => [`${o.employee_id}|${o.date}`, o]));
  const att = (attData ?? []) as AttendanceRow[];
  const lastDay = to < today ? to : today; // days after today are not counted as "no record"
  const range = datesBetween(from, lastDay);

  const employees = ((empData ?? []) as Employee[]).filter(
    (e) => (!e.hire_date || e.hire_date <= to) && (!e.separation_date || e.separation_date >= from),
  );
  const report = employees.map((e) => {
    const rows = att.filter((a) => a.employee_id === e.id);
    const byDate = new Map(rows.map((a) => [a.date, a]));
    const days: Day[] = [];
    for (const date of range) {
      if ((e.hire_date && date < e.hire_date) || (e.separation_date && date > e.separation_date)) continue;
      const a = byDate.get(date);
      const hol = holidays.get(date);
      const restDay = weekday(date) === e.rest_day;
      if (!a) {
        if (!restDay && !hol) days.push({ date, status: "No record", timeIn: null, timeOut: null, hours: 0, late: 0, fine: 0, undertime: 0, ot: 0, otStatus: "", holiday: null, remarks: null });
        continue;
      }
      const h = a.status === "present" && a.time_in && a.time_out
        ? hoursFromTimes(a.time_in, a.time_out, { shiftStart: e.shift_start, shiftEnd: e.shift_end, breakMinutes: a.break_minutes ?? e.break_minutes })
        : null;
      const late = a.status === "present" ? (h?.lateMinutes ?? a.late_minutes ?? 0) : 0;
      const fine = late > 0 && late <= tierMax ? (tiers.find((t) => late >= t.from && late <= t.to)?.amount ?? 0) : 0;
      const o = ot.get(`${e.id}|${date}`);
      days.push({
        date, status: STATUS[a.status] ?? a.status, timeIn: a.time_in, timeOut: a.time_out,
        hours: h?.hoursWorked ?? (a.status === "present" ? Number(a.hours_worked) : 0),
        late, fine, undertime: a.status === "present" ? round2((h?.undertimeMinutes ?? a.undertime_minutes ?? 0) / 60) : 0,
        ot: o ? Number(o.hours) : 0, otStatus: o?.status ?? "",
        holiday: hol ? hol.name : restDay ? "Rest day" : null, remarks: a.remarks,
      });
    }
    const count = (s: string) => days.filter((d) => d.status === s).length;
    return {
      e, days,
      present: count("Present"), absent: count("Absent"), leave: count("Paid leave") + count("Unpaid leave"), noRecord: count("No record"),
      lateCount: days.filter((d) => d.late > 0).length, lateMin: days.reduce((t, d) => t + d.late, 0), fines: days.reduce((t, d) => t + d.fine, 0),
      undertime: round2(days.reduce((t, d) => t + d.undertime, 0)),
      otApproved: round2(days.filter((d) => d.otStatus === "approved").reduce((t, d) => t + d.ot, 0)),
      otPending: round2(days.filter((d) => d.otStatus === "pending").reduce((t, d) => t + d.ot, 0)),
    };
  });

  const who = employeeId && employees[0] ? employeeName(employees[0]) : "All employees";
  const { data: paperRow } = await supabase.from("app_settings").select("paper_size").maybeSingle();
  return (
    <ReportShell paperSize={paperOf(paperRow?.paper_size)} branch={branchInfo as BranchInfo} landscape={!employeeId} title="ATTENDANCE REPORT"
      subtitle={<>{who} · {formatDate(from)} to {formatDate(to)}</>}
      preparedBy={{ ...profile, email }} note="Attendance report. Late fines use the tiers in Settings.">
      <h2 className="mb-1 text-[11px] font-bold uppercase tracking-widest">Summary</h2>
      <table className="rpt w-full border-collapse text-[10px]">
        <thead>
          <tr>
            {!employeeId && <th>Employee</th>}<th className="n">Present</th><th className="n">Absent</th><th className="n">Leave</th>
            <th className="n">No record</th><th className="n">Times late</th><th className="n">Late (min)</th><th className="n">Late fines (₱)</th>
            <th className="n">Undertime (hrs)</th><th className="n">OT approved (hrs)</th><th className="n">OT pending (hrs)</th>
          </tr>
        </thead>
        <tbody>
          {report.map((r) => (
            <tr key={r.e.id}>
              {!employeeId && <td className="whitespace-nowrap">{employeeName(r.e)} <span className="text-slate-500">({r.e.employee_no})</span></td>}
              <td className="n">{r.present}</td><td className="n">{r.absent}</td><td className="n">{r.leave}</td><td className="n">{r.noRecord}</td>
              <td className="n">{r.lateCount}</td><td className="n">{r.lateMin}</td><td className="n">{r.fines.toFixed(2)}</td>
              <td className="n">{r.undertime}</td><td className="n">{r.otApproved}</td><td className="n">{r.otPending}</td>
            </tr>
          ))}
          {!report.length && <tr><td colSpan={11} className="text-slate-500">No employees.</td></tr>}
        </tbody>
      </table>

      {details && report.map((r) => (
        <section key={r.e.id} className="mt-4 break-inside-auto">
          <h2 className="mb-1 break-after-avoid text-[11px] font-bold uppercase tracking-widest">
            {employeeName(r.e)} ({r.e.employee_no}) · shift {t12(r.e.shift_start)} to {t12(r.e.shift_end)}
          </h2>
          <table className="rpt w-full border-collapse text-[10px]">
            <thead>
              <tr><th>Date</th><th>Day</th><th>Status</th><th>Time in</th><th>Time out</th><th className="n">Hours</th>
                <th className="n">Late (min)</th><th className="n">Fine</th><th className="n">Undertime (hrs)</th><th className="n">OT (hrs)</th><th>Notes</th></tr>
            </thead>
            <tbody>
              {r.days.map((d) => (
                <tr key={d.date} className={d.status === "No record" || d.status === "Absent" ? "text-red-700" : ""}>
                  <td className="whitespace-nowrap">{formatDate(d.date)}</td><td>{WEEKDAYS[weekday(d.date)].slice(0, 3)}</td>
                  <td>{d.status}</td><td>{t12(d.timeIn)}</td><td>{t12(d.timeOut)}</td>
                  <td className="n">{d.hours || ""}</td><td className="n">{d.late || ""}</td><td className="n">{d.fine ? d.fine.toFixed(2) : ""}</td>
                  <td className="n">{d.undertime || ""}</td><td className="n">{d.ot ? `${d.ot} ${d.otStatus === "approved" ? "✓" : `(${d.otStatus})`}` : ""}</td>
                  <td className="text-[9px]">{[d.holiday, d.late > tierMax ? `Late over ${tierMax} min: deducted per hour` : null, d.remarks && !["Fingerprint", "Attendance upload"].includes(d.remarks) ? d.remarks : null].filter(Boolean).join(" · ")}</td>
                </tr>
              ))}
              {!r.days.length && <tr><td colSpan={11} className="text-slate-500">No attendance in this period.</td></tr>}
            </tbody>
          </table>
        </section>
      ))}
    </ReportShell>
  );
}
