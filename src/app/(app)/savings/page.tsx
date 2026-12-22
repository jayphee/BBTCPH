import Link from "next/link";
import { employeeDepartments } from "@/lib/departments";
import { currentAdmin } from "@/lib/supabase/server";
import { formatDate, money } from "@/lib/format";
import { employeeName, round2 } from "@/lib/payroll";
import type { Employee, EmployeeLog } from "@/lib/types";
import { saveSavings } from "./actions";

/** Savings summary for every employee in the branch, with a quick edit per employee. */
export default async function SavingsPage({ searchParams }: PageProps<"/savings">) {
  const { show = "active", notice, error } = await searchParams;
  const { supabase, isSuper } = await currentAdmin();
  const [{ data: emps }, { data: reqs }, { data: logs }] = await Promise.all([
    supabase.from("employees").select("*").order("last_name"),
    supabase.from("employee_requests").select("employee_id, data, requested_by").eq("status", "pending"),
    supabase.from("employee_logs").select("employee_id, changes, changed_at").order("changed_at", { ascending: false }).limit(1000),
  ]);
  const employees = ((emps ?? []) as Employee[]).filter((e) => show === "all" || e.status === "active");
  const pending = new Map<string, number>();
  for (const r of reqs ?? []) {
    const d = r.data as Record<string, unknown>;
    if (r.employee_id && d?.savings !== undefined) pending.set(r.employee_id, Number(d.savings));
  }
  const lastChange = new Map<string, string>();
  for (const l of (logs ?? []) as Pick<EmployeeLog, "employee_id" | "changes" | "changed_at">[]) {
    if (l.changes && "savings" in l.changes && !lastChange.has(l.employee_id)) lastChange.set(l.employee_id, l.changed_at);
  }
  const total = round2(employees.reduce((t, e) => t + Number(e.savings ?? 0), 0));
  const back = show === "all" ? "/savings?show=all" : "/savings";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="h1">Savings</h1>
          <p className="text-sm text-slate-600">
            Each employee&apos;s savings amount (not deducted from pay). Every change is logged.
            {isSuper ? " Changes by admins wait for your approval on the Approvals page." : " Your changes wait for the super admin's approval."}
          </p>
        </div>
        <div className="flex gap-2 text-sm">
          <Link className={show === "all" ? "link" : "font-semibold"} href="/savings">Active employees</Link>
          <span className="text-slate-300">|</span>
          <Link className={show === "all" ? "font-semibold" : "link"} href="/savings?show=all">All</Link>
        </div>
      </div>
      {notice && <p className="notice">{String(notice)}</p>}
      {error && <p className="error">{String(error)}</p>}
      <div className="card overflow-x-auto p-0">
        <table className="table whitespace-nowrap">
          <thead>
            <tr><th>Employee</th><th>Department</th><th>Position</th><th className="num">Savings</th><th>Last changed</th><th>Edit</th><th /></tr>
          </thead>
          <tbody>
            {employees.map((e) => (
              <tr key={e.id}>
                <td>{employeeName(e)}{e.status !== "active" && <span className="ml-2 text-xs text-slate-500">(inactive)</span>}</td>
                <td>{employeeDepartments(e).join(" + ") || "—"}</td>
                <td>{e.position ?? "—"}</td>
                <td className="num font-semibold">
                  {money(e.savings)}
                  {pending.has(e.id) && <div className="text-xs font-normal text-amber-700">Waiting: {money(pending.get(e.id))}</div>}
                </td>
                <td>{lastChange.has(e.id) ? formatDate(lastChange.get(e.id)!.slice(0, 10)) : "—"}</td>
                <td>
                  <form action={saveSavings.bind(null, e.id, back)} className="flex gap-2">
                    <input className="input w-32 py-1" name="savings" type="number" step="0.01" min="0" defaultValue={Number(e.savings ?? 0)} aria-label={`Savings for ${employeeName(e)}`} />
                    <button className="btn-secondary py-1">{isSuper ? "Save" : "Request"}</button>
                  </form>
                </td>
                <td><Link className="link" href={`/savings/${e.id}`}>Log</Link></td>
              </tr>
            ))}
            {!employees.length && <tr><td colSpan={7} className="text-slate-500">No employees.</td></tr>}
          </tbody>
          <tfoot className="font-semibold">
            <tr><td className="px-2 py-2">Total ({employees.length})</td><td /><td /><td className="num px-2">{money(total)}</td><td /><td /><td /></tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
