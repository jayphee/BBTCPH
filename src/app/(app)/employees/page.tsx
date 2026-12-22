import { employeeDepartments } from "@/lib/departments";
import Link from "next/link";
import { requireAdmin } from "@/lib/supabase/server";
import { formatDate, money } from "@/lib/format";
import { employeeName } from "@/lib/payroll";
import type { Employee, EmployeeRequest, Separation } from "@/lib/types";

const GROUPS = [
  { key: "active", label: "Active", match: (e: Employee) => e.status === "active" || e.status === "inactive" },
  { key: "terminated", label: "Terminated", match: (e: Employee) => e.status === "terminated" },
  { key: "separated", label: "Separated", match: (e: Employee) => e.status === "separated" },
] as const;

export default async function EmployeesPage({ searchParams }: PageProps<"/employees">) {
  const { q, group: g = "active", notice } = await searchParams;
  const group = GROUPS.find((x) => x.key === g) ?? GROUPS[0];
  const supabase = await requireAdmin();
  let query = supabase.from("employees").select("*").order("last_name");
  if (q) {
    const s = String(q).replace(/[%,()]/g, "");
    query = query.or(`last_name.ilike.%${s}%,first_name.ilike.%${s}%,employee_no.ilike.%${s}%`);
  }
  const [{ data }, { data: reqs }, { data: seps }] = await Promise.all([
    query,
    supabase.from("employee_requests").select("*").eq("status", "pending").eq("kind", "create"),
    supabase.from("separations").select("*").in("status", ["pending", "approved"]),
  ]);
  const all = (data ?? []) as Employee[];
  const employees = all.filter(group.match);
  const sepOf = new Map(((seps ?? []) as Separation[]).map((s) => [s.employee_id, s]));
  const pendingNew = (reqs ?? []) as EmployeeRequest[];
  const gone = group.key !== "active";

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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 rounded-xl bg-slate-100 p-1 text-sm">
          {GROUPS.map((x) => (
            <Link key={x.key} href={`/employees?group=${x.key}${q ? `&q=${encodeURIComponent(String(q))}` : ""}`}
              className={`rounded-lg px-4 py-1.5 font-medium ${x.key === group.key ? "bg-white text-red-700 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>
              {x.label} <span className="text-slate-400">({all.filter(x.match).length})</span>
            </Link>
          ))}
        </div>
        <form className="flex gap-2">
          <input type="hidden" name="group" value={group.key} />
          <input className="input max-w-xs" name="q" placeholder="Search name or number" defaultValue={q as string} />
          <button className="btn-secondary">Search</button>
        </form>
      </div>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead>
            <tr>
              <th>No.</th><th>Name</th><th>Position</th><th>Department</th><th className="num">Rate</th>
              {gone ? <><th>{group.key === "terminated" ? "Effective" : "Last day"}</th><th>Reason</th></> : <><th>SSS</th><th>PhilHealth</th><th>Pag-IBIG</th><th>TIN</th></>}
            </tr>
          </thead>
          <tbody>
            {employees.map((e) => {
              const s = sepOf.get(e.id);
              return (
                <tr key={e.id}>
                  <td>{e.employee_no}</td>
                  <td>
                    <Link href={`/employees/${e.id}`} className="link">{employeeName(e)}</Link>
                    {e.status === "inactive" && <span className="badge ml-2 bg-slate-200 text-slate-700">Inactive</span>}
                    {!gone && s?.status === "pending" && <span className="badge ml-2 bg-amber-100 text-amber-800">{s.kind === "terminated" ? "Termination" : "Resignation"} pending</span>}
                  </td>
                  <td>{e.position}</td>
                  <td>{employeeDepartments(e).join(" + ")}</td>
                  <td className="num">{`${money(e.daily_rate)}/day`}</td>
                  {gone
                    ? <><td>{formatDate(e.separation_date)}</td><td className="max-w-md truncate" title={s?.reason}>{s?.reason ?? "—"}</td></>
                    : <><td>{e.sss_no}</td><td>{e.philhealth_no}</td><td>{e.pagibig_no}</td><td>{e.tin}</td></>}
                </tr>
              );
            })}
            {!employees.length && <tr><td colSpan={9} className="text-slate-500">No employees found.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
