import { requireAdmin } from "@/lib/supabase/server";
import { todayPH } from "@/lib/format";
import { employeeName } from "@/lib/payroll";
import { LEAVE_TYPES, SIL_DAYS, type LeaveType } from "@/lib/leave";
import type { AttendanceRow, Employee, LeaveCredit } from "@/lib/types";
import { grantSil, setCredit } from "./actions";

const TYPES = Object.keys(LEAVE_TYPES) as LeaveType[];

export default async function LeavePage({ searchParams }: PageProps<"/leave">) {
  const sp = await searchParams;
  const year = Number(sp.year) || Number(todayPH().slice(0, 4));
  const supabase = await requireAdmin();
  const [{ data: emps }, { data: credits }, { data: used }] = await Promise.all([
    supabase.from("employees").select("*").eq("status", "active").order("last_name"),
    supabase.from("leave_credits").select("*").eq("year", year),
    supabase.from("attendance").select("employee_id, leave_type, date").eq("status", "paid_leave")
      .gte("date", `${year}-01-01`).lte("date", `${year}-12-31`),
  ]);
  const employees = (emps ?? []) as Employee[];
  const key = (e: string, t: string) => `${e}|${t}`;
  const granted = new Map(((credits ?? []) as LeaveCredit[]).map((c) => [key(c.employee_id, c.leave_type), Number(c.days)]));
  const usedMap = new Map<string, number>();
  for (const u of (used ?? []) as Pick<AttendanceRow, "employee_id" | "leave_type">[]) {
    const k = key(u.employee_id, u.leave_type ?? "Other");
    usedMap.set(k, (usedMap.get(k) ?? 0) + 1);
  }

  return (
    <div className="space-y-4">
      <h1 className="h1">Leave balances, {year}</h1>
      <p className="text-sm text-slate-600">
        Leave is used when you mark a day as paid leave on the Attendance page. By law, employees with at least one
        year of service get {SIL_DAYS} days of service incentive leave (SIL) a year, and unused SIL must be paid in cash
        at year end (add it as a one-time earning in a payroll run).
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <form className="flex gap-2">
          <input className="input w-24" type="number" name="year" defaultValue={year} />
          <button className="btn-secondary">Show year</button>
        </form>
        <form action={grantSil.bind(null, year)}>
          <button className="btn">Give {SIL_DAYS} days SIL to everyone eligible for {year}</button>
        </form>
      </div>
      <form action={setCredit} className="card grid gap-2 sm:grid-cols-6">
        <input type="hidden" name="year" value={year} />
        <div className="sm:col-span-2"><label className="label">Employee</label>
          <select className="input" name="employee_id">{employees.map((e) => <option key={e.id} value={e.id}>{employeeName(e)}</option>)}</select>
        </div>
        <div><label className="label">Leave type</label>
          <select className="input" name="leave_type">{TYPES.map((t) => <option key={t} value={t}>{LEAVE_TYPES[t]}</option>)}</select>
        </div>
        <div><label className="label">Days for {year}</label><input className="input" type="number" step="0.5" min="0" name="days" required /></div>
        <div><label className="label">Note</label><input className="input" name="note" /></div>
        <div className="flex items-end"><button className="btn w-full justify-center">Set credits</button></div>
      </form>
      <div className="card overflow-x-auto p-0">
        <table className="table whitespace-nowrap">
          <thead>
            <tr>
              <th>Employee</th>
              {TYPES.map((t) => <th key={t} className="num">{t} left / given</th>)}
            </tr>
          </thead>
          <tbody>
            {employees.map((e) => (
              <tr key={e.id}>
                <td>{employeeName(e)}</td>
                {TYPES.map((t) => {
                  const g = granted.get(key(e.id, t)) ?? 0;
                  const u = usedMap.get(key(e.id, t)) ?? 0;
                  const left = g - u;
                  return (
                    <td key={t} className={`num ${left < 0 ? "font-semibold text-red-600" : ""}`}>
                      {g || u ? `${left} / ${g}` : "-"}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
