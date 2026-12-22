import Link from "next/link";
import { employeeDepartments } from "@/lib/departments";
import { notFound } from "next/navigation";
import { currentAdmin } from "@/lib/supabase/server";
import { money } from "@/lib/format";
import { employeeName } from "@/lib/payroll";
import type { Employee, EmployeeLog, EmployeeRequest } from "@/lib/types";
import StatusBadge from "@/components/StatusBadge";
import { saveSavings } from "../actions";

const when = (t: string | null) => (t ? new Date(t).toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" }) : "—");

/** One employee's savings: current amount, edit, and the full change log (including requests waiting or rejected). */
export default async function EmployeeSavings({ params, searchParams }: PageProps<"/savings/[id]">) {
  const { id } = await params;
  const { notice, error } = await searchParams;
  const { supabase, isSuper } = await currentAdmin();
  const [{ data: emp }, { data: logData }, { data: reqData }] = await Promise.all([
    supabase.from("employees").select("*").eq("id", id).maybeSingle(),
    supabase.from("employee_logs").select("*").eq("employee_id", id).order("changed_at", { ascending: false }).limit(500),
    supabase.from("employee_requests").select("*").eq("employee_id", id).order("requested_at", { ascending: false }).limit(200),
  ]);
  if (!emp) notFound();
  const e = emp as Employee;
  const logs = ((logData ?? []) as EmployeeLog[]).filter((l) => l.changes && "savings" in l.changes);
  const reqs = ((reqData ?? []) as EmployeeRequest[]).filter((r) => (r.data as Record<string, unknown>)?.savings !== undefined && r.status !== "approved");
  const backTo = `/savings/${id}`;

  return (
    <div className="space-y-4">
      <div>
        <Link className="link text-sm" href="/savings">← All savings</Link>
        <h1 className="h1">Savings: {employeeName(e)}</h1>
        <p className="text-sm text-slate-600">{e.employee_no} · {e.position ?? ""} · {employeeDepartments(e).join(" + ")}</p>
      </div>
      {notice && <p className="notice">{String(notice)}</p>}
      {error && <p className="error">{String(error)}</p>}

      <div className="grid gap-4 md:grid-cols-2">
        <div className="card">
          <div className="text-sm text-slate-600">Current savings</div>
          <div className="text-3xl font-semibold">₱{money(e.savings)}</div>
        </div>
        <form action={saveSavings.bind(null, id, backTo)} className="card space-y-2">
          <label className="label" htmlFor="savings">New amount (₱)</label>
          <div className="flex gap-2">
            <input className="input" id="savings" name="savings" type="number" step="0.01" min="0" defaultValue={Number(e.savings ?? 0)} />
            <button className="btn">{isSuper ? "Save" : "Request change"}</button>
          </div>
          <p className="text-xs text-slate-500">{isSuper ? "Saved right away and logged." : "The super admin approves it first. It is logged once approved."}</p>
        </form>
      </div>

      {reqs.length > 0 && (
        <section className="card overflow-x-auto p-0">
          <h2 className="h2 p-4 pb-2">Requests waiting or rejected</h2>
          <table className="table whitespace-nowrap">
            <thead><tr><th>Requested</th><th className="num">New amount</th><th>Requested by</th><th>Status</th><th>Reviewed by</th><th>Note</th></tr></thead>
            <tbody>
              {reqs.map((r) => (
                <tr key={r.id}>
                  <td>{when(r.requested_at)}</td>
                  <td className="num">{money(Number((r.data as Record<string, unknown>).savings))}</td>
                  <td>{r.requested_by}</td><td><StatusBadge status={r.status} /></td><td>{r.reviewed_by ?? "—"}</td><td>{r.review_note ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section className="card overflow-x-auto p-0">
        <h2 className="h2 p-4 pb-2">Savings log</h2>
        <table className="table whitespace-nowrap">
          <thead><tr><th>Date changed</th><th className="num">From</th><th className="num">To</th><th className="num">Difference</th><th>Changed by</th><th>Approved by</th></tr></thead>
          <tbody>
            {logs.map((l) => {
              const [from, to] = l.changes.savings as [unknown, unknown];
              const diff = Number(to ?? 0) - Number(from ?? 0);
              return (
                <tr key={l.id}>
                  <td>{when(l.changed_at)}</td>
                  <td className="num">{money(Number(from ?? 0))}</td>
                  <td className="num font-semibold">{money(Number(to ?? 0))}</td>
                  <td className={`num ${diff < 0 ? "text-red-700" : "text-emerald-700"}`}>{diff > 0 ? "+" : ""}{money(diff)}</td>
                  <td>{l.changed_by ?? "—"}</td><td>{l.approved_by ?? "—"}</td>
                </tr>
              );
            })}
            {!logs.length && <tr><td colSpan={6} className="text-slate-500">No changes yet.</td></tr>}
          </tbody>
        </table>
      </section>
    </div>
  );
}
