import Link from "next/link";
import { notFound } from "next/navigation";
import { currentAdmin } from "@/lib/supabase/server";
import { formatDate, money, runTitle, todayPH } from "@/lib/format";
import StatusBadge from "@/components/StatusBadge";
import { employeeName, isEmployedDuring, round2 } from "@/lib/payroll";
import type { Adjustment, Employee, PayrollRun, Payslip } from "@/lib/types";
import { addAdjustment, approveRun, deleteDraftRun, deletePayslip, deleteRun, markPaid, recompute, releaseFinalPay, removeAdjustment, returnRun, submitRun } from "../actions";
import ConfirmDelete from "@/components/ConfirmDelete";
import MissingPunchList from "@/components/MissingPunchList";
import { departmentSections } from "@/lib/payroll/sections";
import { missingPunches } from "@/lib/missingPunches";

const KIND_LABEL = {
  taxable_allowance: "Taxable earning",
  nontaxable_allowance: "Non-taxable allowance",
  deduction: "Deduction",
  prior_basic: "Basic salary earned before this system",
  prior_net_salary: "Net salary for contributions, from payroll before this system",
};

export default async function RunPage({ params, searchParams }: PageProps<"/payroll/[id]">) {
  const { id } = await params;
  const { error, notice } = await searchParams;
  const { supabase, isSuper } = await currentAdmin();
  const { data: runData } = await supabase.from("payroll_runs").select("*").eq("id", id).maybeSingle();
  if (!runData) notFound();
  const run = runData as PayrollRun;
  const [{ data: slipData }, { data: adjData }, { data: empData }] = await Promise.all([
    supabase.from("payslips").select("*").eq("payroll_run_id", id),
    supabase.from("adjustments").select("*").eq("payroll_run_id", id),
    supabase.from("employees").select("*").order("last_name"),
  ]);
  const slips = ((slipData ?? []) as Payslip[]).sort((a, b) => a.employee_snapshot.name.localeCompare(b.employee_snapshot.name));
  const adjustments = (adjData ?? []) as Adjustment[];
  const employees = ((empData ?? []) as Employee[]).filter((e) => isEmployedDuring(e, run.period_start, run.period_end));
  const nameOf = new Map(employees.map((e) => [e.id, employeeName(e)]));
  const draft = run.status === "draft";
  const printable = run.status === "finalized" || run.status === "paid";
  const is13th = run.kind === "thirteenth_month";
  // Forgotten punches block recomputing, submitting and approving until fixed on the Attendance page.
  const missingList = !is13th && (draft || run.status === "submitted") ? await missingPunches(supabase, run.period_start, run.period_end) : [];
  const has13th = !is13th && slips.some((s) => s.details.nonTaxableAllowanceItems?.some((i) => i.label.startsWith("13th month")));
  const kinds = (is13th ? ["prior_basic", "deduction"]
    : ["taxable_allowance", "nontaxable_allowance", "deduction", "prior_net_salary", ...(has13th ? ["prior_basic"] : [])]) as (keyof typeof KIND_LABEL)[];

  const finals = slips.filter((s) => s.final_pay);
  const sections = departmentSections(slips);
  const total = (f: (s: Payslip) => number) => round2(slips.reduce((t, s) => t + f(s), 0));
  const T = {
    basic: total((s) => s.details.basicPay - (s.details.paidNotWorked ?? 0)),
    absent: total((s) => s.details.absenceDeduction + s.details.lateUndertimeDeduction + (s.details.notEmployedDeduction ?? 0)),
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
          <h1 className="h1">{is13th ? runTitle(run) : `Payroll: ${runTitle(run)}`}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-slate-600">
            Pay date {formatDate(run.pay_date)} <StatusBadge status={run.status} />
            {run.submitted_by && <span>· submitted by {run.submitted_by}</span>}
            {run.approved_by && <span>· approved by {run.approved_by}</span>}
            {run.released_at && <span>· released {formatDate(run.released_at)}</span>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {printable && <Link className="btn" href={`/print/${id}`} target="_blank">Print all payslips</Link>}
          <Link className="btn-secondary" href={`/print/tally/${id}`} target="_blank">Print summary</Link>
          {draft && <form action={recompute.bind(null, id)}><button className="btn-secondary">Recompute</button></form>}
          {draft && !isSuper && <form action={submitRun.bind(null, id)}><button className="btn">Submit for approval</button></form>}
          {isSuper && (draft || run.status === "submitted") && (
            <form action={approveRun.bind(null, id)}><button className="btn">Approve payroll</button></form>
          )}
          {isSuper && run.status === "submitted" && (
            <form action={returnRun.bind(null, id)}><button className="btn-secondary">Send back for changes</button></form>
          )}
          {run.status === "finalized" && (
            <form action={markPaid.bind(null, id)} className="flex items-center gap-1">
              <input className="input w-36" type="date" name="released_at" defaultValue={todayPH()} />
              <button className="btn-secondary" title={finals.length ? "Final pays stay on hold and are released separately" : undefined}>
                Mark as released (cash){finals.some((s) => !s.released_at) && " · final pay stays on hold"}
              </button>
            </form>
          )}
          {isSuper ? (
            <ConfirmDelete
              action={deleteRun.bind(null, id)}
              label="Delete payroll"
              title="Delete this whole payroll?"
              warning={<>All {slips.length} payslip(s) in {runTitle(run)} will be deleted.{!draft && " Loan amounts deducted in it will be added back to the loan balances."}</>}
            />
          ) : draft && (
            <ConfirmDelete
              action={deleteDraftRun.bind(null, id)}
              label="Delete draft"
              title="Delete this draft payroll?"
              warning={<>The draft for {runTitle(run)} and its {slips.length} payslip(s) will be deleted. You can generate it again later.</>}
            />
          )}
        </div>
      </div>
      {error && <p className="error">{String(error)}</p>}
      {notice && <p className="notice">{String(notice)}</p>}
      <MissingPunchList items={missingList} />
      {finals.length > 0 && (
        <section className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <h2 className="font-semibold">Final pay on hold ({finals.length})</h2>
          <p className="mt-1 text-xs">
            These employees resigned or were terminated within this period. Their final payslip is not released with the rest of
            this payroll. Release it after clearance, no later than the &quot;release by&quot; date (DOLE: within 30 days after the last day).
          </p>
          <ul className="mt-3 space-y-2">
            {finals.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-3">
                <span className="font-medium">{s.employee_snapshot.name}</span>
                <span>Net pay ₱{money(s.net_pay)}</span>
                {s.released_at ? (
                  <span className="badge bg-green-100 text-green-800">Released {formatDate(s.released_at)}</span>
                ) : (
                  <>
                    <span className={s.release_by && s.release_by < todayPH() ? "font-semibold text-red-700" : ""}>
                      Release by {formatDate(s.release_by)}{s.release_by && s.release_by < todayPH() && " (overdue)"}
                    </span>
                    {(run.status === "finalized" || run.status === "paid") && (
                      <form action={releaseFinalPay.bind(null, id, s.id)} className="flex items-center gap-1">
                        <input className="input w-36" type="date" name="released_at" defaultValue={todayPH()} required />
                        <button className="btn-secondary">Mark final pay released</button>
                      </form>
                    )}
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {has13th && (
        <p className="notice">
          This payday includes 13th month pay (basic pay earned this year ÷ 12). For months paid before this system,
          add the employee&apos;s earlier basic salary below as &quot;{KIND_LABEL.prior_basic}&quot;.
        </p>
      )}
      {draft && (
        <p className="rounded bg-amber-50 p-2 text-sm text-amber-800">
          Draft. Click Recompute after changing attendance, employees or loans.{" "}
          {isSuper ? "Approving locks the payslips, allows printing and reduces loan balances." : "When it looks right, submit it for the super admin's approval."}
        </p>
      )}
      {run.status === "submitted" && (
        <p className="rounded bg-sky-50 p-2 text-sm text-sky-800">
          Waiting for super admin approval. Payslips can be printed once approved.
        </p>
      )}

      {is13th ? (
        <div className="card overflow-x-auto p-0">
          <table className="table whitespace-nowrap">
            <thead>
              <tr>
                <th>Employee</th><th className="num">Basic earned (payroll)</th><th className="num">Earlier basic</th>
                <th className="num">13th month</th><th className="num">Non-taxable</th><th className="num">Taxable excess</th>
                <th className="num">Deductions</th><th className="num">Net pay</th><th />
              </tr>
            </thead>
            <tbody>
              {slips.map((s) => {
                const t = s.details.thirteenth!;
                return (
                  <tr key={s.id}>
                    <td>{s.employee_snapshot.name}{s.final_pay && <span className="badge ml-2 bg-amber-100 text-amber-800">Final pay</span>}</td>
                    <td className="num">{money(t.basicTotal - (t.priorBasic ?? 0))}</td>
                    <td className="num">{money(t.priorBasic ?? 0)}</td>
                    <td className="num font-medium">{money(t.amount)}</td>
                    <td className="num">{money(t.exempt)}</td>
                    <td className="num">{money(t.taxableExcess)}</td>
                    <td className="num">{money(s.details.otherDeductions)}</td>
                    <td className="num font-semibold">{money(s.details.netPay)}</td>
                    <td>
                    <div className="flex items-center gap-3">
                      {printable && <Link className="link" href={`/print/${id}?employee=${s.employee_id}`} target="_blank">Print</Link>}
                      {isSuper && (
                        <ConfirmDelete small action={deletePayslip.bind(null, id, s.id)} label="Delete"
                          title={`Delete ${s.employee_snapshot.name}'s payslip?`}
                          warning={<>Net pay {money(s.net_pay)} for {runTitle(run)}.{draft ? " Recompute will create it again." : " Loan amounts deducted in it will be added back."}</>} />
                      )}
                    </div>
                  </td>
                  </tr>
                );
              })}
              {!slips.length && <tr><td colSpan={9} className="text-slate-500">No basic salary recorded for this year yet.</td></tr>}
            </tbody>
            <tfoot className="font-semibold">
              <tr><td className="px-2 py-2">Total ({slips.length})</td><td /><td />
                <td className="num px-2">{money(T.gross)}</td><td /><td />
                <td className="num px-2">{money(T.other)}</td><td className="num px-2">{money(T.net)}</td><td /></tr>
            </tfoot>
          </table>
          <p className="p-3 text-xs text-slate-500">
            Up to ₱90,000 of 13th month pay and other benefits is tax-free. Any taxable excess is not withheld here;
            include it in the year-end tax adjustment.
          </p>
        </div>
      ) : (<>
      {sections.map((sec) => {
        const st = (f: (d: Payslip["details"]) => number) => round2(sec.rows.reduce((t, r) => t + f(r.d), 0));
        const S = {
          basic: st((d) => d.basicPay - (d.paidNotWorked ?? 0)),
          absent: st((d) => d.absenceDeduction + d.lateUndertimeDeduction + (d.notEmployedDeduction ?? 0)),
          gross: st((d) => d.grossPay), sssEe: st((d) => d.sss.employee), sssEr: st((d) => d.sss.employer + d.sss.ec),
          phEe: st((d) => d.philhealth.employee), phEr: st((d) => d.philhealth.employer),
          piEe: st((d) => d.pagibig.employee), piEr: st((d) => d.pagibig.employer),
          tax: st((d) => d.withholdingTax), other: st((d) => d.otherDeductions), net: st((d) => d.netPay),
        };
        return (
      <section key={sec.department} className="space-y-2">
      <div className="card overflow-x-auto p-0">
        <div className="flex flex-wrap items-baseline justify-between gap-2 px-3 pt-3">
          <h2 className="h2">{sec.department} <span className="text-sm font-normal text-slate-500">· {sec.rows.length} employee{sec.rows.length === 1 ? "" : "s"}</span></h2>
          <div className="flex gap-3 text-sm">
            {printable && <Link className="link" href={`/print/${id}?department=${encodeURIComponent(sec.department)}`} target="_blank">Print payslips</Link>}
            <Link className="link" href={`/print/tally/${id}?department=${encodeURIComponent(sec.department)}`} target="_blank">Print summary</Link>
          </div>
        </div>
        <table className="table whitespace-nowrap">
          <thead>
            <tr>
              <th>Employee</th><th className="num">Days</th><th className="num">Gross salary</th><th className="num">Absent/late</th><th className="num">Net salary</th>
              <th className="num">OT/ND/holiday</th><th className="num">Allowances</th><th className="num">Total earnings</th><th className="num">SSS</th><th className="num">PhilHealth</th>
              <th className="num">Pag-IBIG</th><th className="num">Tax</th><th className="num">Loans/other</th><th className="num">Net pay</th><th />
            </tr>
          </thead>
          <tbody>
            {sec.rows.map(({ slip: s, d, shared, days }) => {
              return (
                <tr key={s.id}>
                  <td>
                    {s.employee_snapshot.name}{s.final_pay && <span className="badge ml-2 bg-amber-100 text-amber-800">Final pay</span>}
                    {shared && <span className="badge ml-2 bg-violet-100 text-violet-800" title="Worked in more than one department this cutoff: one payslip per department. Contributions, tax and loans are split by each department's share of earnings.">{s.details.departments!.length} departments · total net {money(s.details.netPay)}</span>}
                  </td>
                  <td className="num">{round2(days)}</td>
                  <td className="num">{money(round2(d.basicPay - (d.paidNotWorked ?? 0)))}</td>
                  <td className="num">{money(-(d.absenceDeduction + d.lateUndertimeDeduction + (d.notEmployedDeduction ?? 0)))}</td>
                  <td className="num font-medium">{money(round2(d.basicPay - (d.paidNotWorked ?? 0) - (d.absenceDeduction + d.lateUndertimeDeduction + (d.notEmployedDeduction ?? 0))))}</td>
                  <td className="num">{money(round2((d.paidNotWorked ?? 0) + d.overtimePay + d.nightDiffPay + d.holidayRestDayPremium))}</td>
                  <td className="num">{money(d.taxableAllowances + d.nonTaxableAllowances)}</td>
                  <td className="num font-medium">{money(d.grossPay)}</td>
                  <td className="num">{money(d.sss.employee)}</td>
                  <td className="num">{money(d.philhealth.employee)}</td>
                  <td className="num">{money(d.pagibig.employee)}</td>
                  <td className="num">{money(d.withholdingTax)}</td>
                  <td className="num">{money(d.otherDeductions)}</td>
                  <td className="num font-semibold">{money(d.netPay)}</td>
                  <td>
                    <div className="flex items-center gap-3">
                      {printable && <Link className="link" href={`/print/${id}?employee=${s.employee_id}`} target="_blank">Print</Link>}
                      {isSuper && (
                        <ConfirmDelete small action={deletePayslip.bind(null, id, s.id)} label="Delete"
                          title={`Delete ${s.employee_snapshot.name}'s payslip?`}
                          warning={<>Net pay {money(s.net_pay)} for {runTitle(run)}{shared ? " (all departments)" : ""}.{draft ? " Recompute will create it again." : " Loan amounts deducted in it will be added back."}</>} />
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot className="font-semibold">
            <tr>
              <td className="px-2 py-2">{sec.department} total ({sec.rows.length})</td><td />
              <td className="num px-2">{money(S.basic)}</td><td className="num px-2">{money(-S.absent)}</td>
              <td className="num px-2">{money(round2(S.basic - S.absent))}</td><td /><td />
              <td className="num px-2">{money(S.gross)}</td><td className="num px-2">{money(S.sssEe)}</td>
              <td className="num px-2">{money(S.phEe)}</td><td className="num px-2">{money(S.piEe)}</td>
              <td className="num px-2">{money(S.tax)}</td><td className="num px-2">{money(S.other)}</td>
              <td className="num px-2">{money(S.net)}</td><td />
            </tr>
          </tfoot>
        </table>
        <p className="px-3 pb-3 text-xs text-slate-500">
          Employer share: SSS (incl. EC) {money(S.sssEr)} · PhilHealth {money(S.phEr)} · Pag-IBIG {money(S.piEr)}
        </p>
      </div>
      </section>
        );
      })}
      {!slips.length && <div className="card text-slate-500">No employees in this period.</div>}

      <div className="card">
        <h2 className="mb-2 font-semibold">All departments ({slips.length} payslip{slips.length === 1 ? "" : "s"})</h2>
        <div className="grid gap-2 text-sm sm:grid-cols-4">
          <div>Total earnings: <b>{money(T.gross)}</b></div>
          <div>Deductions: <b>{money(round2(T.sssEe + T.phEe + T.piEe + T.tax + T.other))}</b></div>
          <div>Net pay (cash needed): <b>{money(T.net)}</b></div>
          <div>Gross salary: <b>{money(T.basic)}</b></div>
        </div>
        <h3 className="mb-1 mt-3 text-sm font-semibold">Employer share for this payday</h3>
        <div className="grid gap-2 text-sm sm:grid-cols-3">
          <div>SSS (incl. EC): <b>{money(T.sssEr)}</b> · total remit {money(T.sssEr + T.sssEe)}</div>
          <div>PhilHealth: <b>{money(T.phEr)}</b> · total remit {money(T.phEr + T.phEe)}</div>
          <div>Pag-IBIG: <b>{money(T.piEr)}</b> · total remit {money(T.piEr + T.piEe)}</div>
        </div>
      </div>
      </>)}

      <div className="card space-y-3">
        <h2 className="font-semibold">One-time earnings and deductions</h2>
        {draft && (
          <form action={addAdjustment.bind(null, id)} className="grid gap-2 sm:grid-cols-5">
            <select className="input" name="employee_id" required>
              {employees.map((e) => <option key={e.id} value={e.id}>{employeeName(e)}</option>)}
            </select>
            <select className="input" name="kind">
              {kinds.map((v) => <option key={v} value={v}>{KIND_LABEL[v]}</option>)}
            </select>
            <input className="input" name="label" placeholder={is13th ? "e.g. Jan to Nov 2026 basic salary" : "e.g. Rice allowance, Bonus, Breakage"} required />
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
