import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/supabase/server";
import { formatDate, money } from "@/lib/format";
import { round2 } from "@/lib/payroll";
import type { Adjustment, PayrollRun, Payslip } from "@/lib/types";
import { addAdjustment, deleteDraftRun, finalizeRun, markPaid, recompute, removeAdjustment } from "../actions";

const KIND_LABEL = { taxable_allowance: "Taxable earning", nontaxable_allowance: "Non-taxable allowance", deduction: "Deduction" };

export default async function RunPage({ params, searchParams }: PageProps<"/payroll/[id]">) {
  const { id } = await params;
  const { error } = await searchParams;
  const supabase = await requireAdmin();
  const { data: runData } = await supabase.from("payroll_runs").select("*").eq("id", id).maybeSingle();
  if (!runData) notFound();
  const run = runData as PayrollRun;
  const [{ data: slipData }, { data: adjData }] = await Promise.all([
    supabase.from("payslips").select("*").eq("payroll_run_id", id),
    supabase.from("adjustments").select("*").eq("payroll_run_id", id),
  ]);
  const slips = ((slipData ?? []) as Payslip[]).sort((a, b) => a.employee_snapshot.name.localeCompare(b.employee_snapshot.name));
  const adjustments = (adjData ?? []) as Adjustment[];
  const nameOf = new Map(slips.map((s) => [s.employee_id, s.employee_snapshot.name]));
  const draft = run.status === "draft";

  const total = (f: (s: Payslip) => number) => round2(slips.reduce((t, s) => t + f(s), 0));
  const T = {
    basic: total((s) => s.details.basicPay),
    gross: total((s) => s.details.grossPay),
    sssEe: total((s) => s.details.sss.employee), sssEr: total((s) => s.details.sss.employer + s.details.sss.ec),
    phEe: total((s) => s.details.philhealth.employee), phEr: total((s) => s.details.philhealth.employer),
    piEe: total((s) => s.details.pagibig.employee), piEr: total((s) => s.details.pagibig.employer),
    tax: total((s) => s.details.withholdingTax),
    other: total((s) => s.details.otherDeductions),
    net: total((s) => s.details.netPay),
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="h1">Payroll: {formatDate(run.period_start)} to {formatDate(run.period_end)}</h1>
          <p className="text-sm text-slate-600">Pay date {formatDate(run.pay_date)} · <span className="capitalize">{run.status}</span></p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link className="btn" href={`/print/${id}`} target="_blank">Print all payslips</Link>
          {draft && <form action={recompute.bind(null, id)}><button className="btn-secondary">Recompute</button></form>}
          {draft && <form action={finalizeRun.bind(null, id)}><button className="btn-secondary">Finalize and lock</button></form>}
          {run.status === "finalized" && <form action={markPaid.bind(null, id)}><button className="btn-secondary">Mark as paid</button></form>}
          {draft && <form action={deleteDraftRun.bind(null, id)}><button className="btn-danger">Delete draft</button></form>}
        </div>
      </div>
      {error && <p className="rounded bg-red-50 p-2 text-sm text-red-700">{String(error)}</p>}
      {draft && (
        <p className="rounded bg-amber-50 p-2 text-sm text-amber-800">
          Draft. Click Recompute after changing attendance, employees or loans. Finalizing locks the payslips and
          reduces loan balances.
        </p>
      )}

      <div className="card overflow-x-auto p-0">
        <table className="table whitespace-nowrap">
          <thead>
            <tr>
              <th>Employee</th><th className="num">Basic</th><th className="num">Absent/late</th><th className="num">OT/ND/holiday</th>
              <th className="num">Allowances</th><th className="num">Gross</th><th className="num">SSS</th><th className="num">PhilHealth</th>
              <th className="num">Pag-IBIG</th><th className="num">Tax</th><th className="num">Loans/other</th><th className="num">Net pay</th><th />
            </tr>
          </thead>
          <tbody>
            {slips.map((s) => {
              const d = s.details;
              return (
                <tr key={s.id}>
                  <td>{s.employee_snapshot.name}</td>
                  <td className="num">{money(d.basicPay)}</td>
                  <td className="num">{money(-(d.absenceDeduction + d.lateUndertimeDeduction))}</td>
                  <td className="num">{money(d.overtimePay + d.nightDiffPay + d.holidayRestDayPremium)}</td>
                  <td className="num">{money(d.taxableAllowances + d.nonTaxableAllowances)}</td>
                  <td className="num font-medium">{money(d.grossPay)}</td>
                  <td className="num">{money(d.sss.employee)}</td>
                  <td className="num">{money(d.philhealth.employee)}</td>
                  <td className="num">{money(d.pagibig.employee)}</td>
                  <td className="num">{money(d.withholdingTax)}</td>
                  <td className="num">{money(d.otherDeductions)}</td>
                  <td className="num font-semibold">{money(d.netPay)}</td>
                  <td><Link className="text-emerald-700 hover:underline" href={`/print/${id}?employee=${s.employee_id}`} target="_blank">Print</Link></td>
                </tr>
              );
            })}
            {!slips.length && <tr><td colSpan={13} className="text-slate-500">No employees in this period.</td></tr>}
          </tbody>
          <tfoot className="font-semibold">
            <tr>
              <td className="px-2 py-2">Total ({slips.length})</td>
              <td className="num px-2">{money(T.basic)}</td><td /><td /><td />
              <td className="num px-2">{money(T.gross)}</td><td className="num px-2">{money(T.sssEe)}</td>
              <td className="num px-2">{money(T.phEe)}</td><td className="num px-2">{money(T.piEe)}</td>
              <td className="num px-2">{money(T.tax)}</td><td className="num px-2">{money(T.other)}</td>
              <td className="num px-2">{money(T.net)}</td><td />
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="card">
        <h2 className="mb-2 font-semibold">Employer share for this payday</h2>
        <div className="grid gap-2 text-sm sm:grid-cols-3">
          <div>SSS (incl. EC): <b>{money(T.sssEr)}</b> · total remit {money(T.sssEr + T.sssEe)}</div>
          <div>PhilHealth: <b>{money(T.phEr)}</b> · total remit {money(T.phEr + T.phEe)}</div>
          <div>Pag-IBIG: <b>{money(T.piEr)}</b> · total remit {money(T.piEr + T.piEe)}</div>
        </div>
      </div>

      <div className="card space-y-3">
        <h2 className="font-semibold">One-time earnings and deductions</h2>
        {draft && (
          <form action={addAdjustment.bind(null, id)} className="grid gap-2 sm:grid-cols-5">
            <select className="input" name="employee_id" required>
              {slips.map((s) => <option key={s.employee_id} value={s.employee_id}>{s.employee_snapshot.name}</option>)}
            </select>
            <select className="input" name="kind">
              {Object.entries(KIND_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
            <input className="input" name="label" placeholder="e.g. Rice allowance, Bonus, Breakage" required />
            <input className="input" name="amount" type="number" step="0.01" min="0.01" placeholder="Amount" required />
            <button className="btn justify-center">Add</button>
          </form>
        )}
        <table className="table">
          <tbody>
            {adjustments.map((a) => (
              <tr key={a.id}>
                <td>{nameOf.get(a.employee_id)}</td><td>{KIND_LABEL[a.kind]}</td><td>{a.label}</td>
                <td className="num">{money(a.amount)}</td>
                <td>{draft && <form action={removeAdjustment.bind(null, id, a.id)}><button className="text-xs text-red-600 hover:underline">Remove</button></form>}</td>
              </tr>
            ))}
            {!adjustments.length && <tr><td className="text-slate-500">None.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
