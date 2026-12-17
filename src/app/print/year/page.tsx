import { currentAdmin } from "@/lib/supabase/server";
import { formatDate, money, runTitle, todayPH } from "@/lib/format";
import { round2 } from "@/lib/payroll";
import type { PayrollRun, Payslip } from "@/lib/types";
import ReportShell from "@/components/ReportShell";
import { paperOf } from "@/lib/paper";
import type { BranchInfo } from "@/components/DocHeader";

type D = Payslip["details"];
const thirteenth = (d: D) =>
  (d.thirteenth?.amount ?? 0) +
  [...(d.taxableAllowanceItems ?? []), ...(d.nonTaxableAllowanceItems ?? [])]
    .filter((i) => i.label.startsWith("13th month")).reduce((t, i) => t + i.amount, 0);
const COLS: { label: string; get: (d: D) => number }[] = [
  { label: "Total earnings", get: (d) => d.grossPay },
  { label: "OT pay", get: (d) => d.overtimePay },
  { label: "13th month", get: thirteenth },
  { label: "SSS", get: (d) => d.sss.employee },
  { label: "PhilHealth", get: (d) => d.philhealth.employee },
  { label: "Pag-IBIG", get: (d) => d.pagibig.employee },
  { label: "Tax withheld", get: (d) => d.withholdingTax },
  { label: "Loans / other", get: (d) => d.otherDeductions },
  { label: "Net pay", get: (d) => d.netPay },
  { label: "Employer share", get: (d) => d.sss.employer + d.sss.ec + d.philhealth.employer + d.pagibig.employer },
];

/** Whole-year payroll summary: totals per employee and per payday, from approved payrolls. */
export default async function YearSummary({ searchParams }: PageProps<"/print/year">) {
  const sp = await searchParams;
  const year = Number(sp.year) || Number(todayPH().slice(0, 4));
  const { supabase, profile, email, branch } = await currentAdmin();
  const [{ data: runData }, { data: branchInfo }] = await Promise.all([
    supabase.from("payroll_runs").select("*").gte("period_start", `${year}-01-01`).lte("period_start", `${year}-12-31`)
      .in("status", ["finalized", "paid"]).order("period_start"),
    supabase.from("branches").select("name, address, tin").eq("id", branch?.id ?? "").maybeSingle(),
  ]);
  const runs = (runData ?? []) as PayrollRun[];
  const { data: slipData } = runs.length
    ? await supabase.from("payslips").select("*").in("payroll_run_id", runs.map((r) => r.id))
    : { data: [] };
  const slips = (slipData ?? []) as Payslip[];

  const byEmp = new Map<string, { name: string; no: string; slips: Payslip[] }>();
  for (const s of slips) {
    const k = s.employee_id;
    if (!byEmp.has(k)) byEmp.set(k, { name: s.employee_snapshot.name, no: s.employee_snapshot.employee_no, slips: [] });
    byEmp.get(k)!.slips.push(s);
  }
  const emps = [...byEmp.values()].sort((a, b) => a.name.localeCompare(b.name));
  const sum = (list: Payslip[], f: (d: D) => number) => round2(list.reduce((t, s) => t + f(s.details), 0));

  const { data: paperRow } = await supabase.from("app_settings").select("paper_size").maybeSingle();
  return (
    <ReportShell paperSize={paperOf(paperRow?.paper_size)} branch={branchInfo as BranchInfo} landscape title={`PAYROLL SUMMARY ${year}`}
      subtitle={<>{runs.length} approved payroll{runs.length === 1 ? "" : "s"} · {emps.length} employee{emps.length === 1 ? "" : "s"}. Payrolls not yet approved are not included.</>}
      preparedBy={{ ...profile, email }} note={`Whole-year summary for ${year}. Prints landscape.`}>
      <h2 className="mb-1 text-[11px] font-bold uppercase tracking-widest">Per employee</h2>
      <table className="rpt w-full border-collapse text-[10px]">
        <thead><tr><th>#</th><th>Employee</th><th className="n">Paydays</th>{COLS.map((c) => <th key={c.label} className="n">{c.label}</th>)}</tr></thead>
        <tbody>
          {emps.map((e, i) => (
            <tr key={e.no + e.name}>
              <td>{i + 1}</td>
              <td className="whitespace-nowrap">{e.name}<span className="text-slate-500"> ({e.no})</span></td>
              <td className="n">{e.slips.length}</td>
              {COLS.map((c) => <td key={c.label} className={`n ${c.label === "Net pay" ? "font-semibold" : ""}`}>{money(sum(e.slips, c.get))}</td>)}
            </tr>
          ))}
          <tr className="font-bold"><td colSpan={3}>TOTAL</td>{COLS.map((c) => <td key={c.label} className="n">{money(sum(slips, c.get))}</td>)}</tr>
        </tbody>
      </table>

      <h2 className="mb-1 mt-4 text-[11px] font-bold uppercase tracking-widest">Per payday</h2>
      <table className="rpt w-full border-collapse text-[10px]">
        <thead><tr><th>Period</th><th>Pay date</th><th className="n">Employees</th>{COLS.map((c) => <th key={c.label} className="n">{c.label}</th>)}</tr></thead>
        <tbody>
          {runs.map((r) => {
            const list = slips.filter((s) => s.payroll_run_id === r.id);
            return (
              <tr key={r.id}>
                <td className="whitespace-nowrap">{runTitle(r)}</td><td className="whitespace-nowrap">{formatDate(r.pay_date)}</td>
                <td className="n">{list.length}</td>
                {COLS.map((c) => <td key={c.label} className="n">{money(sum(list, c.get))}</td>)}
              </tr>
            );
          })}
          {!runs.length && <tr><td colSpan={COLS.length + 3} className="text-slate-500">No approved payrolls in {year}.</td></tr>}
        </tbody>
      </table>
    </ReportShell>
  );
}
