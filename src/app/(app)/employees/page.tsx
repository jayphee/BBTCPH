import Link from "next/link";
import { requireAdmin } from "@/lib/supabase/server";
import { money } from "@/lib/format";
import { employeeName } from "@/lib/payroll";
import type { Employee, EmployeeRequest } from "@/lib/types";

export default async function EmployeesPage({ searchParams }: PageProps<"/employees">) {
  const { q, status = "active", notice } = await searchParams;
  const supabase = await requireAdmin();
  let query = supabase.from("employees").select("*").order("last_name");
  if (status !== "all") query = query.eq("status", String(status));
  if (q) {
    const s = String(q).replace(/[%,()]/g, "");
    query = query.or(`last_name.ilike.%${s}%,first_name.ilike.%${s}%,employee_no.ilike.%${s}%`);
  }
  const { data } = await query;
  const employees = (data ?? []) as Employee[];
  const { data: reqs } = await supabase.from("employee_requests").select("*").eq("status", "pending").eq("kind", "create");
  const pendingNew = (reqs ?? []) as EmployeeRequest[];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="h1">Employees</h1>
        <Link href="/employees/new" className="btn">Add employee</Link>
      </div>
      {notice && <p className="notice">{String(notice)}</p>}
      {pendingNew.length > 0 && (
        <p className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-800">
          Waiting for approval: {pendingNew.map((r) => `${r.data.last_name}, ${r.data.first_name}`).join("; ")}.{" "}
          <Link className="link" href="/approvals">View approvals</Link>
        </p>
      )}
      <form className="flex gap-2">
        <input className="input max-w-xs" name="q" placeholder="Search name or number" defaultValue={q as string} />
        <select className="input max-w-[10rem]" name="status" defaultValue={status as string}>
          <option value="active">Active</option><option value="inactive">Inactive</option><option value="all">All</option>
        </select>
        <button className="btn-secondary">Filter</button>
      </form>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>No.</th><th>Name</th><th>Position</th><th className="num">Rate</th><th>SSS</th><th>PhilHealth</th><th>Pag-IBIG</th><th>TIN</th></tr></thead>
          <tbody>
            {employees.map((e) => (
              <tr key={e.id}>
                <td>{e.employee_no}</td>
                <td><Link href={`/employees/${e.id}`} className="link">{employeeName(e)}</Link></td>
                <td>{e.position}</td>
                <td className="num">{e.pay_basis === "hourly" ? `${money(e.hourly_rate)}/hr` : `${money(e.monthly_rate)}/mo`}</td>
                <td>{e.sss_no}</td><td>{e.philhealth_no}</td><td>{e.pagibig_no}</td><td>{e.tin}</td>
              </tr>
            ))}
            {!employees.length && <tr><td colSpan={8} className="text-slate-500">No employees found.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
