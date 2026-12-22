import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/supabase/server";
import { formatDate, money } from "@/lib/format";
import type { DepartmentShare, PayrollRun, Payslip } from "@/lib/types";
import { round2 } from "@/lib/payroll";
import PrintButton from "./PrintButton";
import Logo from "@/components/Logo";
import { getPaper } from "@/lib/paper";

const COMPANY = process.env.NEXT_PUBLIC_COMPANY_NAME || "BTTC";

type BranchInfo = { name: string; address: string; tin: string };

export default async function PrintPayslips({ params, searchParams }: PageProps<"/print/[id]">) {
  const { id } = await params;
  const { employee, department } = await searchParams;
  const supabase = await requireAdmin();
  const { data: run } = await supabase.from("payroll_runs").select("*").eq("id", id).maybeSingle();
  if (!run) notFound();
  if (run.status === "draft" || run.status === "submitted") {
    return (
      <main className="mx-auto max-w-lg p-8 text-center">
        <h1 className="h1">Not approved yet</h1>
        <p className="mt-2 text-slate-600">Payslips can be printed after the super admin approves this payroll.</p>
      </main>
    );
  }
  const [{ data: settings }, { data: branchData }] = await Promise.all([
    supabase.from("app_settings").select("payment_mode").maybeSingle(),
    supabase.from("branches").select("name, address, tin").eq("id", run.branch_id).maybeSingle(),
  ]);
  const branch = (branchData ?? null) as BranchInfo | null;
  const mode = settings?.payment_mode ?? "Cash";
  const paper = await getPaper(supabase);
  // Two copies per page: each half of the printable height (paper height less 20mm of margins).
  const half = Math.floor((paper.heightMm - 20) / 2) - 1;
  let q = supabase.from("payslips").select("*").eq("payroll_run_id", id);
  if (employee) q = q.eq("employee_id", String(employee));
  const { data } = await q;
  // ?department=GSM: payslips of everyone with pay in that department (a shared employee's payslip is still whole).
  const slips = ((data ?? []) as Payslip[])
    .filter((s) => !department || (s.details.departments?.length
      ? s.details.departments.some((x) => x.department === String(department))
      : (s.employee_snapshot.department || "No department") === String(department)))
    .sort((a, b) => a.employee_snapshot.name.localeCompare(b.employee_snapshot.name));
  // Someone who worked in more than one department gets one payslip per department.
  const pages = slips.flatMap((slip) => (slip.details.departments?.length ?? 0) > 1
    ? slip.details.departments!
        .filter((share) => !department || share.department === String(department))
        .map((share) => ({ slip, share: share as DepartmentShare | undefined }))
    : [{ slip, share: undefined as DepartmentShare | undefined }]);

  return (
    <div className="mx-auto max-w-[216mm] bg-white print:max-w-none">
      <style>{`@page { size: ${paper.css}; margin: 10mm; } @media print { body { background: white; } .slip { height: ${half}mm; } }`}</style>
      <div className="flex items-center justify-between p-4 print:hidden">
        <p className="text-sm text-slate-600">
          {pages.length} payslip{pages.length === 1 ? "" : "s"}. Each prints on one {paper.label} page: employee&apos;s copy on top,
          company&apos;s copy below. Cut along the dashed line.
        </p>
        <PrintButton />
      </div>
      {pages.map(({ slip: s, share }) => (
        <div key={`${s.id}|${share?.department ?? ""}`} className="break-after-page last:break-after-auto">
          <PayslipCard slip={s} share={share} run={run as PayrollRun} mode={mode} branch={branch} copy="EMPLOYEE'S COPY" />
          <PayslipCard slip={s} share={share} run={run as PayrollRun} mode={mode} branch={branch} copy="COMPANY'S COPY" />
        </div>
      ))}
    </div>
  );
}

function Row({ label, value, bold }: { label: string; value: number; bold?: boolean }) {
  return (
    <div className={`flex justify-between ${bold ? "border-t border-slate-400 pt-0.5 font-semibold" : ""}`}>
      <span>{label}</span><span className="tabular-nums">{money(value)}</span>
    </div>
  );
}

function PayslipCard({ slip, share, run, copy, mode, branch }: {
  slip: Payslip; share?: DepartmentShare; run: PayrollRun; copy: string; mode: string; branch: BranchInfo | null;
}) {
  // One department's payslip: that department's share of every line.
  const d = (share ? { ...slip.details, ...share } : slip.details) as Payslip["details"];
  const e = slip.employee_snapshot;
  const t = d.thirteenth;
  // Order on the slip: gross salary, absent/late/undertime, net salary subtotal, then holiday pay, OT and the rest.
  const salary: [string, number][] = t ? [] : [
    d.payBasis === "hourly"
      ? (d.lateFines != null
          ? [`Gross salary (${round2(d.regularHours / 8)} days × ${money(d.rates.daily)})`, round2(d.basicPay - (d.paidNotWorked ?? 0))]
          : [`Gross salary (${d.regularHours} hrs × ${money(d.rates.hourly)})`, round2(d.basicPay - (d.paidNotWorked ?? 0))])
      : ["Gross salary (semi-monthly)", round2(d.basicPay - (d.paidNotWorked ?? 0))],
    [`Not yet employed / separated (${d.notEmployedDays ?? 0} day${d.notEmployedDays === 1 ? "" : "s"})`, -(d.notEmployedDeduction ?? 0)],
    [`Absences (${d.absenceDays} day${d.absenceDays === 1 ? "" : "s"})`, -d.absenceDeduction],
    ...(d.lateFines != null
      ? [
          [`Late (${d.lateCount ?? 0} time${d.lateCount === 1 ? "" : "s"})`, -d.lateFines] as [string, number],
          [`Undertime (${d.undertimeHours ?? 0} hrs × ${money(d.rates.hourly)})`, -(d.undertimeDeduction ?? 0)] as [string, number],
        ]
      : [[`Late/undertime (${d.lateUndertimeMinutes} min)`, -d.lateUndertimeDeduction] as [string, number]]),
  ];
  const netSalary = round2(salary.reduce((sum, [, v]) => sum + v, 0));
  const earnings: [string, number][] = t ? [
    [`13th month pay (₱${money(t.basicTotal)} basic ÷ 12)`, t.amount],
  ] : [
    ["Holiday / paid leave (not worked)", d.paidNotWorked ?? 0],
    ["Holiday/rest day pay", d.holidayRestDayPremium],
    [`Overtime (${d.overtimeHours} hrs)`, d.overtimePay],
    [`Night differential (${d.nightDiffHours} hrs)`, d.nightDiffPay],
    ...d.taxableAllowanceItems.map((i): [string, number] => [i.label, i.amount]),
    ...d.nonTaxableAllowanceItems.map((i): [string, number] => [i.label, i.amount]),
  ];
  const deductions: [string, number][] = t ? d.deductionItems.map((i): [string, number] => [i.label, i.amount]) : [
    ...(d.contributionBase === 0
      ? [[`SSS / PhilHealth / Pag-IBIG / tax: deducted on the ${d.contributionsOn ?? "30th"}`, 0] as [string, number]]
      : [
          [d.contributionBase
            ? `SSS${d.contributionsFor ? ` for ${monthName(d.contributionsFor)}` : ""} (month's basis ₱${money(d.contributionBase)})`
            : "SSS", d.sss.employee] as [string, number],
          ["PhilHealth", d.philhealth.employee] as [string, number],
          ["Pag-IBIG", d.pagibig.employee] as [string, number],
        ]),
    ["Withholding tax", d.withholdingTax],
    ...d.deductionItems.map((i): [string, number] => [i.label, i.amount]),
  ];
  const keep = ([, v]: [string, number], i: number) => v !== 0 || (i === 0 && !t);

  return (
    <section className="break-inside-avoid border-b border-dashed border-slate-400 p-4 text-[11px] leading-tight text-black slip">
      <div className="mb-2 flex items-start justify-between border-b border-black pb-1">
        <div>
          <Logo className="h-9" />
          {COMPANY !== "BTTC" && <div className="text-xs font-bold">{COMPANY}</div>}
          {branch && (
            <div className="mb-0.5 text-[10px] leading-snug text-slate-700">
              {branch.address && <div>{branch.address}</div>}
              {branch.tin && <div>TIN: {branch.tin}</div>}
            </div>
          )}
          <div className="font-semibold">{t ? "13TH MONTH PAY" : slip.final_pay ? "FINAL PAY" : "PAYSLIP"}{share ? ` · ${share.department}` : ""} <span className="ml-2 rounded border border-black px-1 text-[10px]">{copy}</span></div>
        </div>
        <div className="text-right">
          {branch && <div className="text-xs">Branch: <b>{branch.name}</b></div>}
          <div>{t ? `Year ${run.period_start.slice(0, 4)}` : `Period: ${formatDate(run.period_start)} to ${formatDate(run.period_end)}`}</div>
          <div>Pay date: {formatDate(run.pay_date)}</div>
        </div>
      </div>
      <div className="mb-2 grid grid-cols-2 gap-x-4">
        <div><b>{e.name}</b> ({e.employee_no})</div>
        <div>Position: {e.position ?? ""}{(share?.department ?? e.department) ? `, ${share?.department ?? e.department}` : ""}</div>
        <div>
          {e.daily_rate
            ? `Day rate: ${money(e.daily_rate)}`
            : e.pay_basis === "hourly" || d.payBasis === "hourly"
            ? `Hourly rate: ${money(e.hourly_rate ?? d.rates.hourly)}`
            : `Monthly rate: ${money(e.monthly_rate)}${t ? "" : ` · Daily: ${money(d.rates.daily)}`}`}
        </div>
        <div>SSS {e.sss_no ?? "-"} · PhilHealth {e.philhealth_no ?? "-"}<br />Pag-IBIG {e.pagibig_no ?? "-"} · TIN {e.tin ?? "-"}</div>
      </div>
      <div className="grid grid-cols-2 gap-6">
        <div>
          <div className="mb-1 font-semibold uppercase">Earnings</div>
          {!t && <>
            {salary.filter(keep).map(([l, v]) => <Row key={l} label={l} value={v} />)}
            <Row label="Net salary (subtotal)" value={netSalary} bold />
          </>}
          {earnings.filter(([, v]) => v !== 0 || t).map(([l, v]) => <Row key={l} label={l} value={v} />)}
          <Row label="Total earnings" value={d.grossPay} bold />
        </div>
        <div>
          <div className="mb-1 font-semibold uppercase">Deductions</div>
          {deductions.filter(keep).map(([l, v], i) => <Row key={`${l}${i}`} label={l} value={v} />)}
          <Row label="Total deductions" value={d.totalDeductions} bold />
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-2">
        <div>
          <div className="text-sm font-bold">NET PAY: ₱ {money(d.netPay)}</div>
          {share && (
            <div className="text-[9px] text-slate-700">
              {share.department} payslip ({slip.details.departments!.length} departments this cutoff). Contributions, tax and loans are
              split by each department&apos;s share of earnings. All departments: net pay ₱{money(slip.details.netPay)}.
            </div>
          )}
        </div>
        <div className="flex gap-6">
          <span>Mode of payment: <b className="uppercase">{mode}</b></span>
          <span>
            Date received:{" "}
            {(slip.final_pay ? slip.released_at : run.released_at)
              ? <b>{formatDate((slip.final_pay ? slip.released_at : run.released_at)!)}</b>
              : <span className="inline-block w-28 border-b border-black">&nbsp;</span>}
          </span>
        </div>
      </div>
      <div className="mt-8 grid grid-cols-2 gap-10">
        <div className="border-t border-black pt-0.5 text-center">
          Released / authorized by (signature over printed name, date)
        </div>
        <div className="border-t border-black pt-0.5 text-center">
          Received by: {e.name} (signature, date)
          <div className="text-[9px] italic">I acknowledge receipt of the net pay stated above.</div>
        </div>
      </div>
    </section>
  );
}

function monthName(ym: string) {
  return new Date(`${ym}-01T00:00:00Z`).toLocaleDateString("en-PH", { month: "short", year: "numeric", timeZone: "UTC" });
}
