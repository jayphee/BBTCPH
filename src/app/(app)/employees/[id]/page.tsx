import Link from "next/link";
import { employeeDepartments } from "@/lib/departments";
import { notFound } from "next/navigation";
import { currentAdmin } from "@/lib/supabase/server";
import { formatDate, memoNo, money, runTitle, todayPH } from "@/lib/format";
import { employeeName, hoursFromTimes, round2 } from "@/lib/payroll";
import { FIELD_LABELS, showValue } from "@/lib/fields";
import { LEAVE_TYPES, type LeaveType } from "@/lib/leave";
import type { AttendanceRow, Deduction, Employee, EmployeeLog, EmployeeRequest, LeaveCredit, Memo, PayrollRun, Payslip, Separation } from "@/lib/types";
import SeparationPanel, { type SeparationLetter } from "@/components/SeparationPanel";
import StatusBadge from "@/components/StatusBadge";
import EmployeeForm from "../EmployeeForm";
import ConfirmDelete from "@/components/ConfirmDelete";
import { MEMO_STATUS } from "@/lib/memos";
import { deleteEmployee } from "../actions";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
type SlipWithRun = Payslip & { payroll_runs: Pick<PayrollRun, "period_start" | "period_end" | "kind" | "status" | "pay_date"> };

export default async function EmployeeProfile({ params, searchParams }: PageProps<"/employees/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const year = Number(sp.year) || Number(todayPH().slice(0, 4));
  const { supabase, isSuper, branches } = await currentAdmin();
  const { data } = await supabase.from("employees").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const e = data as Employee;
  const { data: wage } = await supabase.from("app_settings").select("minimum_wage").maybeSingle();
  const minimumWage = Number(wage?.minimum_wage ?? 480);

  const [slipsRes, attRes, dedRes, credRes, logRes, reqRes, mediaRes, memoRes, sepRes, letterRes] = await Promise.all([
    supabase.from("payslips").select("*, payroll_runs(period_start, period_end, kind, status, pay_date)").eq("employee_id", id),
    supabase.from("attendance").select("*").eq("employee_id", id).gte("date", `${year}-01-01`).lte("date", `${year}-12-31`),
    supabase.from("deductions").select("*").eq("employee_id", id).order("start_date", { ascending: false }),
    supabase.from("leave_credits").select("*").eq("employee_id", id).eq("year", year),
    supabase.from("employee_logs").select("*").eq("employee_id", id).order("changed_at", { ascending: false }).limit(50),
    supabase.from("employee_requests").select("*").eq("employee_id", id).eq("status", "pending"),
    supabase.from("employee_media").select("photo, signature").eq("employee_id", id).maybeSingle(),
    supabase.from("memos").select("id, memo_no, memo_date, kind, subject, issued_by_name, acknowledged_at, created_by, status")
      .eq("employee_id", id).order("memo_date", { ascending: false }).order("memo_no", { ascending: false }),
    supabase.from("separations").select("*").eq("employee_id", id).in("status", ["pending", "approved"]).maybeSingle(),
    supabase.from("separations").select("id, kind, status, effective_date, separation_letters(file_name)").eq("employee_id", id).order("requested_at"),
  ]);
  const sep = sepRes.data as Separation | null;
  // Letter files of every resignation/termination of this employee (including cancelled ones).
  type LetterRow = { id: string; kind: Separation["kind"]; status: string; effective_date: string; separation_letters: { file_name: string } | { file_name: string }[] | null };
  const letters: SeparationLetter[] = ((letterRes.data ?? []) as LetterRow[]).map((r) => {
    const l = Array.isArray(r.separation_letters) ? r.separation_letters[0] : r.separation_letters;
    return { id: r.id, kind: r.kind, status: r.status, effective_date: r.effective_date, file_name: l?.file_name ?? null };
  });
  const readOnly = e.status === "terminated" || e.status === "separated";
  const media = mediaRes.data as { photo: string | null; signature: string | null } | null;
  const memos = (memoRes.data ?? []) as Pick<Memo, "id" | "memo_no" | "memo_date" | "kind" | "subject" | "issued_by_name" | "acknowledged_at" | "created_by" | "status">[];
  const slips = ((slipsRes.data ?? []) as SlipWithRun[]).sort((a, b) => b.payroll_runs.period_start.localeCompare(a.payroll_runs.period_start));
  const attendance = (attRes.data ?? []) as AttendanceRow[];
  const deductions = (dedRes.data ?? []) as Deduction[];
  const credits = (credRes.data ?? []) as LeaveCredit[];
  const logs = (logRes.data ?? []) as EmployeeLog[];
  const pending = (reqRes.data ?? []) as EmployeeRequest[];

  // Year-to-date totals from payslips of this year.
  const ytd = slips.filter((s) => s.payroll_runs.period_start.startsWith(String(year)));
  const sum = (f: (s: SlipWithRun) => number) => round2(ytd.reduce((t, s) => t + (f(s) || 0), 0));
  const regular = ytd.filter((s) => s.payroll_runs.kind !== "thirteenth_month");
  const basicYtd = round2(regular.reduce((t, s) => t + (s.details.basicEarned ?? 0), 0));

  // Attendance summary per month.
  const months = MONTHS.map(() => ({ present: 0, absent: 0, late: 0, hours: 0, ot: 0, leave: 0 }));
  for (const a of attendance) {
    const m = months[Number(a.date.slice(5, 7)) - 1];
    if (a.status === "present") {
      m.present += 1;
      const h = a.time_in && a.time_out
        ? hoursFromTimes(a.time_in, a.time_out, { shiftStart: e.shift_start, shiftEnd: e.shift_end, breakMinutes: a.break_minutes ?? e.break_minutes })
        : { hoursWorked: Number(a.hours_worked), overtimeHours: Number(a.overtime_hours), lateMinutes: a.late_minutes };
      m.hours += h.hoursWorked; m.ot += h.overtimeHours; m.late += h.lateMinutes;
    } else if (a.status === "absent" || a.status === "unpaid_leave") m.absent += 1;
    else if (a.status === "paid_leave") m.leave += 1;
  }
  const yearTotal = months.reduce((t, m) => ({
    present: t.present + m.present, absent: t.absent + m.absent, late: t.late + m.late,
    hours: t.hours + m.hours, ot: t.ot + m.ot, leave: t.leave + m.leave,
  }), { present: 0, absent: 0, late: 0, hours: 0, ot: 0, leave: 0 });

  // Leave tally.
  const leaveUsed = new Map<string, number>();
  for (const a of attendance) if (a.status === "paid_leave") leaveUsed.set(a.leave_type ?? "Other", (leaveUsed.get(a.leave_type ?? "Other") ?? 0) + 1);

  // Loan payments taken in each payslip.
  const payments = new Map<string, { run: string; amount: number; status: string }[]>();
  for (const s of slips) for (const d of s.details.deductionItems ?? []) {
    if (!d.deductionId) continue;
    const list = payments.get(d.deductionId) ?? [];
    list.push({ run: runTitle(s.payroll_runs), amount: d.amount, status: s.payroll_runs.status });
    payments.set(d.deductionId, list);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-4">
          {media?.photo
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={media.photo} alt="" className="h-16 w-16 rounded-xl object-cover ring-1 ring-slate-200" />
            : <div className="flex h-16 w-16 items-center justify-center rounded-xl bg-red-50 text-xl font-bold text-red-700">{e.first_name[0]}{e.last_name[0]}</div>}
        <div>
          <h1 className="h1">{employeeName(e)}</h1>
          <p className="text-sm text-slate-600">
            {e.employee_no} · {e.position ?? "No position"}{employeeDepartments(e).length ? `, ${employeeDepartments(e).join(" + ")}` : ""} ·{" "}
            {`${money(e.daily_rate)}/day`}{Number(e.daily_rate) <= minimumWage && " (minimum wage earner, no tax)"} · hired {formatDate(e.hire_date) || "—"}{e.rehire_date && `, rehired ${formatDate(e.rehire_date)}`} ·{" "}
            <Link className="link" href={`/savings/${e.id}`}>Savings ₱{money(e.savings ?? 0)}</Link>
            {e.status === "inactive" && <span className="badge ml-2 bg-slate-200 text-slate-700">Inactive</span>}
            {e.status === "terminated" && <span className="badge ml-2 bg-red-100 text-red-800">Terminated</span>}
            {e.status === "separated" && <span className="badge ml-2 bg-slate-200 text-slate-700">Separated</span>}
          </p>
        </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
        <Link className="btn-secondary" href={`/print/employee/${id}`} target="_blank">Print 201 file</Link>
        <Link className="btn-secondary" href={`/memos?employee=${id}#new`}>Issue memo</Link>
        {isSuper && (
          <ConfirmDelete
            action={deleteEmployee.bind(null, id)}
            label="Delete employee"
            title={`Delete ${employeeName(e)}?`}
            warning={<>This permanently deletes the employee and <b>all</b> their records: {slips.length} payslip(s), attendance, leave credits, loans and change history. If they just left the company, use Terminate or Resign instead.</>}
          />
        )}
        <form className="flex items-center gap-2">
          <label className="text-sm text-slate-600" htmlFor="year">Year</label>
          <input className="input w-24" id="year" type="number" name="year" defaultValue={year} />
          <button className="btn-secondary">Show</button>
        </form>
        </div>
      </div>
      {sp.notice && <p className="notice">{String(sp.notice)}</p>}
      {sp.error && <p className="error">{String(sp.error)}</p>}
      <SeparationPanel e={e} sep={sep} isSuper={isSuper} letters={letters} />
      {pending.length > 0 && (
        <p className="rounded bg-sky-50 p-2 text-sm text-sky-800">
          {pending.length} change{pending.length > 1 ? "s" : ""} to this employee waiting for super admin approval.{" "}
          <Link className="link" href="/approvals">View</Link>
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label={`Net pay ${year}`} value={money(sum((s) => s.details.netPay))} sub={`${ytd.length} payslips`} />
        <Stat label={`Gross pay ${year}`} value={money(sum((s) => s.details.grossPay))} />
        <Stat label="Contributions paid (employee)" value={money(sum((s) => s.details.sss.employee + s.details.philhealth.employee + s.details.pagibig.employee))}
          sub={`SSS ${money(sum((s) => s.details.sss.employee))} · PH ${money(sum((s) => s.details.philhealth.employee))} · Pag-IBIG ${money(sum((s) => s.details.pagibig.employee))}`} />
        <Stat label="13th month so far" value={money(basicYtd / 12)} sub={`basic earned ${money(basicYtd)} ÷ 12`} />
      </div>

      <section className="card overflow-x-auto">
        <h2 className="h2 mb-2">Attendance summary, {year}</h2>
        <table className="table whitespace-nowrap">
          <thead><tr><th>Month</th><th className="num">Days worked</th><th className="num">Hours</th><th className="num">Overtime</th><th className="num">Late</th><th className="num">Absences</th><th className="num">Leave days</th></tr></thead>
          <tbody>
            {months.map((m, i) => (m.present || m.absent || m.leave) ? (
              <tr key={i}>
                <td>{MONTHS[i]}</td><td className="num">{m.present}</td><td className="num">{round2(m.hours)}</td>
                <td className="num">{round2(m.ot)} hrs</td><td className="num">{m.late} min</td>
                <td className={`num ${m.absent ? "font-medium text-red-700" : ""}`}>{m.absent}</td><td className="num">{m.leave}</td>
              </tr>
            ) : null)}
            {!attendance.length && <tr><td colSpan={7} className="text-slate-500">No attendance recorded this year.</td></tr>}
          </tbody>
          {attendance.length > 0 && (
            <tfoot className="font-semibold"><tr>
              <td className="px-2 py-2">Total</td><td className="num px-2">{yearTotal.present}</td><td className="num px-2">{round2(yearTotal.hours)}</td>
              <td className="num px-2">{round2(yearTotal.ot)} hrs</td><td className="num px-2">{yearTotal.late} min</td>
              <td className="num px-2">{yearTotal.absent}</td><td className="num px-2">{yearTotal.leave}</td>
            </tr></tfoot>
          )}
        </table>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card">
          <h2 className="h2 mb-2">Leave credits, {year}</h2>
          <table className="table">
            <thead><tr><th>Type</th><th className="num">Given</th><th className="num">Used</th><th className="num">Left</th></tr></thead>
            <tbody>
              {(Object.keys(LEAVE_TYPES) as LeaveType[]).map((t) => {
                const given = Number(credits.find((c) => c.leave_type === t)?.days ?? 0);
                const used = leaveUsed.get(t) ?? 0;
                if (!given && !used) return null;
                return (
                  <tr key={t}>
                    <td>{LEAVE_TYPES[t]}</td><td className="num">{given}</td><td className="num">{used}</td>
                    <td className={`num font-medium ${given - used < 0 ? "text-red-700" : ""}`}>{given - used}</td>
                  </tr>
                );
              })}
              {!credits.length && !leaveUsed.size && <tr><td colSpan={4} className="text-slate-500">No leave credits. <Link className="link" href="/leave">Set them on the Leave page.</Link></td></tr>}
            </tbody>
          </table>
        </section>

        <section className="card">
          <h2 className="h2 mb-2">Loans and deductions</h2>
          {deductions.map((d) => {
            const paid = payments.get(d.id) ?? [];
            return (
              <details key={d.id} className="border-b border-slate-100 py-2 last:border-0">
                <summary className="flex cursor-pointer flex-wrap justify-between gap-2 text-sm">
                  <span className="font-medium">{d.type}{d.description ? `: ${d.description}` : ""}</span>
                  <span className="text-slate-600">
                    {d.total_amount !== null ? `${money(d.balance)} left of ${money(d.total_amount)}` : "No end"} · {money(d.amount_per_payday)}/payday ·{" "}
                    {d.active ? <span className="text-red-700">Active</span> : "Done"}
                  </span>
                </summary>
                <table className="table mt-1">
                  <tbody>
                    {paid.map((p, i) => (
                      <tr key={i}><td>{p.run}</td><td className="text-xs text-slate-500">{p.status === "draft" || p.status === "submitted" ? "not yet approved" : ""}</td><td className="num">{money(p.amount)}</td></tr>
                    ))}
                    {!paid.length && <tr><td className="text-slate-500">No payments yet. Started {formatDate(d.start_date)}.</td></tr>}
                  </tbody>
                </table>
              </details>
            );
          })}
          {!deductions.length && <p className="text-sm text-slate-500">No loans or recurring deductions.</p>}
        </section>
      </div>

      <section className="card overflow-x-auto">
        <h2 className="h2 mb-2">Payslip records ({slips.length})</h2>
        <table className="table whitespace-nowrap">
          <thead><tr><th>Payroll</th><th>Status</th><th className="num">Gross</th><th className="num">Deductions</th><th className="num">Net pay</th><th /></tr></thead>
          <tbody>
            {slips.map((s) => (
              <tr key={s.id}>
                <td><Link className="link" href={`/payroll/${s.payroll_run_id}`}>{runTitle(s.payroll_runs)}</Link></td>
                <td><StatusBadge status={s.payroll_runs.status} /></td>
                <td className="num">{money(s.gross_pay)}</td><td className="num">{money(s.total_deductions)}</td>
                <td className="num font-medium">{money(s.net_pay)}</td>
                <td>{(s.payroll_runs.status === "finalized" || s.payroll_runs.status === "paid") &&
                  <Link className="link" href={`/print/${s.payroll_run_id}?employee=${id}`} target="_blank">Print</Link>}</td>
              </tr>
            ))}
            {!slips.length && <tr><td colSpan={6} className="text-slate-500">No payslips yet.</td></tr>}
          </tbody>
        </table>
      </section>

      <section className="card overflow-x-auto">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="h2">Memos ({memos.length})</h2>
          <Link className="link text-sm" href={`/memos?employee=${id}#new`}>Issue memo</Link>
        </div>
        <table className="table">
          <thead><tr><th>No.</th><th>Date</th><th>Type</th><th>Subject</th><th>Issued by</th><th>Progress</th><th /></tr></thead>
          <tbody>
            {memos.map((m) => (
              <tr key={m.id}>
                <td>{memoNo(m.memo_no, m.memo_date)}</td>
                <td className="whitespace-nowrap">{formatDate(m.memo_date)}</td>
                <td>{m.kind}</td>
                <td><Link className="link" href={`/memos/${m.id}`}>{m.subject}</Link></td>
                <td>{m.issued_by_name}</td>
                <td><span className={`badge whitespace-nowrap ${MEMO_STATUS[m.status].cls}`}>{MEMO_STATUS[m.status].label}</span></td>
                <td>{["approved", "printed", "signed"].includes(m.status) && <Link className="link" href={`/print/memo/${m.id}`} target="_blank">Print</Link>}</td>
              </tr>
            ))}
            {!memos.length && <tr><td colSpan={7} className="text-slate-500">No memos issued.</td></tr>}
          </tbody>
        </table>
      </section>

      <section className="card">
        <h2 className="h2 mb-2">Change log</h2>
        <ul className="space-y-2 text-sm">
          {logs.map((l) => (
            <li key={l.id} className="border-b border-slate-100 pb-2 last:border-0">
              <div className="text-xs text-slate-500">
                {new Date(l.changed_at).toLocaleString("en-PH", { timeZone: "Asia/Manila" })} · {l.action === "created" ? "Created" : "Edited"} by {l.changed_by ?? "unknown"}
                {l.approved_by && `, approved by ${l.approved_by}`}
              </div>
              {Object.entries(l.changes).filter(([k]) => FIELD_LABELS[k]).map(([k, [from, to]]) => (
                <div key={k}><span className="text-slate-500">{FIELD_LABELS[k]}:</span> {showValue(from)} → <b>{showValue(to)}</b></div>
              ))}
            </li>
          ))}
          {!logs.length && <li className="text-slate-500">No changes recorded yet.</li>}
        </ul>
      </section>

      {readOnly ? (
        <section className="card">
          <h2 className="h2">Employee details</h2>
          <p className="mt-1 text-sm text-slate-600">This employee is {e.status}. The profile is read only.</p>
          <div className="mt-4"><EmployeeForm employee={e} isSuper={isSuper} branches={branches} media={media} minimumWage={minimumWage} readOnly /></div>
        </section>
      ) : <details className="card" open={Boolean(sp.edit)}>
        <summary className="h2 cursor-pointer">Edit employee details{!isSuper && " (needs super admin approval)"}</summary>
        <div className="mt-4"><EmployeeForm employee={e} isSuper={isSuper} branches={branches} media={media} minimumWage={minimumWage} /></div>
      </details>}
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="card">
      <div className="text-xs uppercase tracking-wide text-slate-500">{label}</div>
      <div className="text-xl font-semibold">₱ {value}</div>
      {sub && <div className="text-xs text-slate-500">{sub}</div>}
    </div>
  );
}
