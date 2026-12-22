import { notFound } from "next/navigation";
import { currentAdmin } from "@/lib/supabase/server";
import { formatDate, money, runTitle } from "@/lib/format";
import { round2 } from "@/lib/payroll";
import type { PayrollRun, Payslip } from "@/lib/types";
import ReportShell from "@/components/ReportShell";
import { departmentSections } from "@/lib/payroll/sections";
import { paperOf } from "@/lib/paper";
import type { BranchInfo } from "@/components/DocHeader";

type D = Payslip["details"];
const COLS: { label: string; get: (d: D) => number }[] = [
  { label: "Gross salary", get: (d) => d.basicPay - (d.paidNotWorked ?? 0) },
  { label: "Absent", get: (d) => -((d.notEmployedDeduction ?? 0) + d.absenceDeduction) },
  { label: "Late", get: (d) => -(d.lateFines ?? (d.undertimeDeduction == null ? d.lateUndertimeDeduction : 0)) },
  { label: "Undertime", get: (d) => -(d.undertimeDeduction ?? 0) },
  { label: "Net salary", get: (d) => d.basicPay - (d.paidNotWorked ?? 0) - (d.notEmployedDeduction ?? 0) - d.absenceDeduction - d.lateUndertimeDeduction },
  { label: "OT", get: (d) => d.overtimePay },
  { label: "Holiday / RD / ND", get: (d) => (d.paidNotWorked ?? 0) + d.holidayRestDayPremium + d.nightDiffPay },
  { label: "Allowances / 13th", get: (d) => d.taxableAllowances + d.nonTaxableAllowances },
  { label: "Total earnings", get: (d) => d.grossPay },
  { label: "SSS", get: (d) => d.sss.employee },
  { label: "PhilHealth", get: (d) => d.philhealth.employee },
  { label: "Pag-IBIG", get: (d) => d.pagibig.employee },
  { label: "Tax", get: (d) => d.withholdingTax },
  { label: "Loans / other", get: (d) => d.otherDeductions },
  { label: "Net pay", get: (d) => d.netPay },
];

/** Payroll summary for one cutoff: every employee's pay on one sheet, with totals. */
export default async function Tally({ params, searchParams }: PageProps<"/print/tally/[id]">) {
  const { id } = await params;
  const { department } = await searchParams;
  const { supabase, profile, email } = await currentAdmin();
  const { data: run } = await supabase.from("payroll_runs").select("*").eq("id", id).maybeSingle();
  if (!run) notFound();
  const r = run as PayrollRun;
  const [{ data: slipData }, { data: branch }] = await Promise.all([
    supabase.from("payslips").select("*").eq("payroll_run_id", id),
    supabase.from("branches").select("name, address, tin").eq("id", r.branch_id).maybeSingle(),
  ]);
  const slips = ((slipData ?? []) as Payslip[]).sort((a, b) => a.employee_snapshot.name.localeCompare(b.employee_snapshot.name));
  // One section per department; ?department=GSM prints only that one.
  const sections = departmentSections(slips).filter((sec) => !department || sec.department === String(department));
  const rows = sections.flatMap((sec) => sec.rows);
  const total = (f: (d: D) => number) => round2(rows.reduce((t, r) => t + f(r.d), 0));
  const people = new Set(rows.map((r) => r.slip.id)).size;
  const er = {
    sss: total((d) => d.sss.employer + d.sss.ec), ph: total((d) => d.philhealth.employer), pi: total((d) => d.pagibig.employer),
  };
  const approved = r.status === "finalized" || r.status === "paid";

  const { data: paperRow } = await supabase.from("app_settings").select("paper_size").maybeSingle();
  return (
    <ReportShell paperSize={paperOf(paperRow?.paper_size)} branch={branch as BranchInfo} landscape title="PAYROLL SUMMARY"
      subtitle={<>{department ? `${String(department)} · ` : ""}{runTitle(r)} · Pay date {formatDate(r.pay_date)} · {people} employee{people === 1 ? "" : "s"}{!approved && <b className="text-red-700"> · NOT YET APPROVED</b>}</>}
      preparedBy={{ ...profile, email }} note="Payroll summary for this cutoff. Prints landscape.">
      <table className="rpt compact w-full border-collapse text-[8.5px]">
        <thead>
          <tr><th>#</th><th>Employee</th><th className="n">Days</th>{COLS.map((c) => <th key={c.label} className="n">{c.label}</th>)}<th>Signature</th></tr>
        </thead>
        {sections.map((sec) => {
          const st = (f: (d: D) => number) => round2(sec.rows.reduce((t, r) => t + f(r.d), 0));
          return (
            <tbody key={sec.department}>
              {(sections.length > 1 || !department) && (
                <tr><td colSpan={COLS.length + 4} className="bg-slate-100 font-bold">{sec.department} ({sec.rows.length})</td></tr>
              )}
              {sec.rows.map((r, i) => (
                <tr key={r.slip.id}>
                  <td>{i + 1}</td>
                  <td className="min-w-[90px]">
                    {r.slip.employee_snapshot.name}<span className="text-slate-500"> ({r.slip.employee_snapshot.employee_no})</span>
                    {r.shared && <span className="text-slate-500"> · split</span>}
                  </td>
                  <td className="n">{round2(r.days)}</td>
                  {COLS.map((c) => <td key={c.label} className={`n ${c.label === "Net pay" || c.label === "Total earnings" || c.label === "Net salary" ? "font-semibold" : ""}`}>{money(c.get(r.d))}</td>)}
                  <td className="w-14 min-w-14" />
                </tr>
              ))}
              <tr className="font-bold">
                <td colSpan={3}>{sections.length > 1 ? `${sec.department} TOTAL` : "TOTAL"}</td>
                {COLS.map((c) => <td key={c.label} className="n">{money(st(c.get))}</td>)}
                <td />
              </tr>
            </tbody>
          );
        })}
        {sections.length > 1 && (
          <tbody>
            <tr className="font-bold">
              <td colSpan={3}>GRAND TOTAL</td>
              {COLS.map((c) => <td key={c.label} className="n">{money(total(c.get))}</td>)}
              <td />
            </tr>
          </tbody>
        )}
      </table>
      <p className="mt-2 text-[10px] text-slate-700">
        Employer share (not deducted from pay): SSS + EC ₱{money(er.sss)} · PhilHealth ₱{money(er.ph)} · Pag-IBIG ₱{money(er.pi)} ·
        Total ₱{money(er.sss + er.ph + er.pi)}. Total cash needed for net pay: <b>₱{money(total((d) => d.netPay))}</b>.
        {rows.some((r) => r.shared) && " Split = worked in more than one department this cutoff; each section shows that department's share."}
      </p>
    </ReportShell>
  );
}
