import { requireAdmin } from "@/lib/supabase/server";
import { formatDate, money, todayPH } from "@/lib/format";
import { employeeName } from "@/lib/payroll";
import type { Deduction, Employee } from "@/lib/types";
import { addDeduction, setDeductionActive } from "./actions";

const TYPES = ["SSS Salary Loan", "SSS Calamity Loan", "Pag-IBIG Multi-Purpose Loan", "Pag-IBIG Calamity Loan", "Cash Advance", "Company Loan", "Shortage", "Uniform", "Other"];

export default async function DeductionsPage({ searchParams }: PageProps<"/deductions">) {
  const { show = "active", error } = await searchParams;
  const supabase = await requireAdmin();
  const [{ data: emps }, { data: deds }] = await Promise.all([
    supabase.from("employees").select("*").order("last_name"),
    (show === "all"
      ? supabase.from("deductions").select("*")
      : supabase.from("deductions").select("*").eq("active", true)
    ).order("created_at", { ascending: false }),
  ]);
  const employees = (emps ?? []) as Employee[];
  const byId = new Map(employees.map((e) => [e.id, e]));

  return (
    <div className="space-y-4">
      <h1 className="h1">Loans and recurring deductions</h1>
      <p className="text-sm text-slate-600">
        These are deducted every payday until the balance reaches zero. Leave the total blank for a deduction
        with no end. One-time deductions and allowances are added inside a payroll run.
      </p>
      {error && <p className="rounded bg-red-50 p-2 text-sm text-red-700">{String(error)}</p>}
      <form action={addDeduction} className="card grid gap-3 sm:grid-cols-6">
        <div className="sm:col-span-2">
          <label className="label">Employee</label>
          <select className="input" name="employee_id" required>
            {employees.filter((e) => e.status === "active").map((e) => <option key={e.id} value={e.id}>{employeeName(e)}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Type</label>
          <select className="input" name="type">{TYPES.map((t) => <option key={t}>{t}</option>)}</select>
        </div>
        <div><label className="label">Per payday (₱)</label><input className="input" name="amount_per_payday" type="number" step="0.01" min="0.01" required /></div>
        <div><label className="label">Total to pay (₱)</label><input className="input" name="total_amount" type="number" step="0.01" min="0" /></div>
        <div><label className="label">Start date</label><input className="input" name="start_date" type="date" defaultValue={todayPH()} required /></div>
        <div className="sm:col-span-5"><label className="label">Description</label><input className="input" name="description" /></div>
        <div className="flex items-end"><button className="btn w-full justify-center">Add</button></div>
      </form>
      <div className="flex gap-2 text-sm">
        <a className={show === "all" ? "btn-secondary" : "btn"} href="/deductions">Active</a>
        <a className={show === "all" ? "btn" : "btn-secondary"} href="/deductions?show=all">All</a>
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Employee</th><th>Type</th><th>Description</th><th className="num">Per payday</th><th className="num">Total</th><th className="num">Balance</th><th>Start</th><th /></tr></thead>
          <tbody>
            {((deds ?? []) as Deduction[]).map((d) => {
              const e = byId.get(d.employee_id);
              return (
                <tr key={d.id} className={d.active ? "" : "text-slate-400"}>
                  <td>{e ? employeeName(e) : ""}</td>
                  <td>{d.type}</td>
                  <td>{d.description}</td>
                  <td className="num">{money(d.amount_per_payday)}</td>
                  <td className="num">{d.total_amount === null ? "No end" : money(d.total_amount)}</td>
                  <td className="num">{d.balance === null ? "" : money(d.balance)}</td>
                  <td>{formatDate(d.start_date)}</td>
                  <td>
                    <form action={setDeductionActive.bind(null, d.id, !d.active)}>
                      <button className="text-xs text-emerald-700 hover:underline">{d.active ? "Stop" : "Resume"}</button>
                    </form>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
