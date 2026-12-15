import Link from "next/link";
import { requireAdmin } from "@/lib/supabase/server";
import { formatDate, money } from "@/lib/format";
import type { PayrollRun } from "@/lib/types";

export default async function Dashboard() {
  const supabase = await requireAdmin();
  const [{ count: active }, { data: runs }, { count: loans }] = await Promise.all([
    supabase.from("employees").select("*", { count: "exact", head: true }).eq("status", "active"),
    supabase.from("payroll_runs").select("*").order("period_start", { ascending: false }).limit(5),
    supabase.from("deductions").select("*", { count: "exact", head: true }).eq("active", true),
  ]);
  const runIds = (runs ?? []).map((r) => r.id);
  const { data: totals } = runIds.length
    ? await supabase.from("payslips").select("payroll_run_id, net_pay").in("payroll_run_id", runIds)
    : { data: [] };
  const netByRun = new Map<string, number>();
  for (const t of totals ?? []) netByRun.set(t.payroll_run_id, (netByRun.get(t.payroll_run_id) ?? 0) + Number(t.net_pay));

  return (
    <div className="space-y-6">
      <h1 className="h1">Dashboard</h1>
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Active employees" value={active ?? 0} href="/employees" />
        <Stat label="Active loans & deductions" value={loans ?? 0} href="/deductions" />
        <Stat label="Payroll runs" value={runs?.length ? "View" : "None yet"} href="/payroll" />
      </div>
      <div className="card">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-semibold">Recent payroll</h2>
          <Link href="/payroll" className="btn-secondary">New payroll run</Link>
        </div>
        <table className="table">
          <thead><tr><th>Period</th><th>Pay date</th><th>Status</th><th className="num">Total net pay</th></tr></thead>
          <tbody>
            {(runs as PayrollRun[] | null)?.map((r) => (
              <tr key={r.id}>
                <td><Link className="text-emerald-700 hover:underline" href={`/payroll/${r.id}`}>{formatDate(r.period_start)} to {formatDate(r.period_end)}</Link></td>
                <td>{formatDate(r.pay_date)}</td>
                <td className="capitalize">{r.status}</td>
                <td className="num">{money(netByRun.get(r.id) ?? 0)}</td>
              </tr>
            ))}
            {!runs?.length && <tr><td colSpan={4} className="text-slate-500">No payroll runs yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Stat({ label, value, href }: { label: string; value: number | string; href: string }) {
  return (
    <Link href={href} className="card hover:border-emerald-600">
      <div className="text-xs uppercase text-slate-500">{label}</div>
      <div className="text-2xl font-semibold">{value}</div>
    </Link>
  );
}
