import Link from "next/link";
import { currentAdmin } from "@/lib/supabase/server";
import { formatDate, runTitle, todayPH } from "@/lib/format";
import { employeeName } from "@/lib/payroll";
import type { Employee, PayrollRun } from "@/lib/types";
import StatusBadge from "@/components/StatusBadge";


function EmployeeSelect({ employees }: { employees: Employee[] }) {
  return (
    <div>
      <label className="label">Employee</label>
      <select className="input" name="employee" defaultValue="">
        <option value="">All employees</option>
        {employees.map((e) => <option key={e.id} value={e.id}>{employeeName(e)} ({e.employee_no})</option>)}
      </select>
    </div>
  );
}

const Details = () => (
  <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" name="details" value="1" /> Daily details for everyone</label>
);

export default async function ReportsPage() {
  const { supabase, branch } = await currentAdmin();
  const today = todayPH();
  const year = Number(today.slice(0, 4));
  const [{ data: runData }, { data: empData }] = await Promise.all([
    supabase.from("payroll_runs").select("*").order("period_start", { ascending: false }).limit(24),
    supabase.from("employees").select("*").order("last_name"),
  ]);
  const runs = (runData ?? []) as PayrollRun[];
  const employees = (empData ?? []) as Employee[];
  const years = Array.from({ length: 4 }, (_, i) => year - i);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h1">Reports{branch && <span className="text-slate-400"> · {branch.name}</span>}</h1>
        <p className="text-sm text-slate-600">Each report opens in a new tab, ready to print.</p>
      </div>

      <section className="card space-y-3">
        <h2 className="h2">Payroll summary per cutoff</h2>
        <p className="text-sm text-slate-600">Every employee&apos;s pay for one payday on one sheet, with totals and the employer share.</p>
        <table className="table">
          <thead><tr><th>Period</th><th>Pay date</th><th>Status</th><th /></tr></thead>
          <tbody>
            {runs.map((r) => (
              <tr key={r.id}>
                <td>{runTitle(r)}</td><td>{formatDate(r.pay_date)}</td><td><StatusBadge status={r.status} /></td>
                <td className="text-right"><Link className="btn-secondary py-1" href={`/print/tally/${r.id}`} target="_blank">Print summary</Link></td>
              </tr>
            ))}
            {!runs.length && <tr><td colSpan={4} className="text-slate-500">No payrolls yet.</td></tr>}
          </tbody>
        </table>
      </section>

      <section className="card space-y-3">
        <h2 className="h2">Whole-year payroll summary</h2>
        <p className="text-sm text-slate-600">Totals per employee and per payday for the year: gross, OT, 13th month, contributions, tax and net pay. Approved payrolls only.</p>
        <form action="/print/year" target="_blank" className="flex flex-wrap items-end gap-3">
          <div><label className="label">Year</label>
            <select className="input" name="year" defaultValue={year}>{years.map((y) => <option key={y}>{y}</option>)}</select></div>
          <button className="btn">Print year summary</button>
        </form>
      </section>

      <section className="card space-y-4">
        <h2 className="h2">Attendance</h2>
        <p className="text-sm text-slate-600">Days present, absences, late (with fines), undertime and overtime. Choose one employee to include their daily time in and out.</p>
        <form action="/print/attendance" target="_blank" className="flex flex-wrap items-end gap-3 border-b border-slate-100 pb-4">
          <div className="w-full text-sm font-medium">By month</div>
          <div><label className="label">Month</label>
            <input className="input" type="month" name="month" defaultValue={today.slice(0, 7)} required /></div>
          <EmployeeSelect employees={employees} />
          <Details />
          <button className="btn">Print month</button>
        </form>
        <form action="/print/attendance" target="_blank" className="flex flex-wrap items-end gap-3 border-b border-slate-100 pb-4">
          <div className="w-full text-sm font-medium">By year</div>
          <div><label className="label">Year</label>
            <select className="input" name="year" defaultValue={year}>{years.map((y) => <option key={y}>{y}</option>)}</select></div>
          <EmployeeSelect employees={employees} />
          <button className="btn">Print year</button>
        </form>
        <form action="/print/attendance" target="_blank" className="flex flex-wrap items-end gap-3">
          <div className="w-full text-sm font-medium">Custom dates</div>
          <div><label className="label">From</label><input className="input" type="date" name="from" defaultValue={`${today.slice(0, 7)}-01`} required /></div>
          <div><label className="label">To</label><input className="input" type="date" name="to" defaultValue={today} required /></div>
          <EmployeeSelect employees={employees} />
          <Details />
          <button className="btn">Print</button>
        </form>
      </section>
    </div>
  );
}
