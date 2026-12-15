import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/supabase/server";
import { formatDate, money } from "@/lib/format";
import { employeeName } from "@/lib/payroll";
import type { Employee } from "@/lib/types";
import EmployeeForm from "../EmployeeForm";

export default async function EditEmployeePage({ params, searchParams }: PageProps<"/employees/[id]">) {
  const { id } = await params;
  const { error } = await searchParams;
  const supabase = await requireAdmin();
  const { data } = await supabase.from("employees").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const e = data as Employee;
  const { data: slips } = await supabase
    .from("payslips")
    .select("payroll_run_id, net_pay, payroll_runs(period_start, period_end, kind)")
    .eq("employee_id", id)
    .order("created_at", { ascending: false })
    .limit(12);

  return (
    <div className="space-y-4">
      <h1 className="h1">{employeeName(e)}</h1>
      <EmployeeForm employee={e} error={error as string | undefined} />
      <div className="card">
        <h2 className="mb-2 font-semibold">Payslips</h2>
        <table className="table">
          <thead><tr><th>Payroll</th><th className="num">Net pay</th><th /></tr></thead>
          <tbody>
            {(slips ?? []).map((s) => {
              const run = s.payroll_runs as unknown as { period_start: string; period_end: string; kind: string };
              return (
                <tr key={s.payroll_run_id}>
                  <td>{run?.kind === "thirteenth_month" ? `13th month pay ${run.period_start.slice(0, 4)}` : `${formatDate(run?.period_start)} to ${formatDate(run?.period_end)}`}</td>
                  <td className="num">{money(s.net_pay)}</td>
                  <td><Link className="text-emerald-700 hover:underline" href={`/print/${s.payroll_run_id}?employee=${id}`} target="_blank">PDF</Link></td>
                </tr>
              );
            })}
            {!slips?.length && <tr><td colSpan={3} className="text-slate-500">No payslips yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
