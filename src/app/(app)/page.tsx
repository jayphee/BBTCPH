import Link from "next/link";
import { currentAdmin } from "@/lib/supabase/server";
import { formatDate, money, runTitle, todayPH, WEEKDAYS } from "@/lib/format";
import { employeeName, payPeriod, round2, weekday } from "@/lib/payroll";
import type { Deduction, Employee, EmployeeLog, Holiday, PayrollRun, Payslip } from "@/lib/types";
import StatusBadge from "@/components/StatusBadge";
import { syncOvertime } from "@/lib/overtime";

export default async function Dashboard() {
  const { supabase, isSuper, email } = await currentAdmin();
  const today = todayPH();
  const [y, m, d] = today.split("-").map(Number);
  // The most recent cutoff that has ended: Dec 1-15 from the 16th on, otherwise last month's 16th-end.
  const current = payPeriod(y, m, d <= 15 ? 1 : 2);
  const lastCutoff = d >= 16 ? payPeriod(y, m, 1) : payPeriod(m === 1 ? y - 1 : y, m === 1 ? 12 : m - 1, 2);
  const monthStart = `${today.slice(0, 7)}-01`;

  const [emps, , runs, reqs, deds, hols, logs, hreqs, ups, memoQ] = await Promise.all([
    supabase.from("employees").select("*").eq("status", "active"),
    Promise.resolve(null),
    supabase.from("payroll_runs").select("*").order("period_start", { ascending: false }).limit(12),
    supabase.from("employee_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
    supabase.from("deductions").select("*").eq("active", true),
    supabase.from("holidays").select("*").eq("observed", true).gte("date", today).order("date").limit(4),
    supabase.from("employee_logs").select("*").order("changed_at", { ascending: false }).limit(6),
    supabase.from("holiday_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
    supabase.from("attendance_uploads").select("uploaded_at, uploaded_by, added").order("uploaded_at", { ascending: false }).limit(1),
    supabase.from("memos").select("status").in("status", ["pending", "approved", "printed"]),
  ]);
  const otSince = new Date(Date.parse(today) - 62 * 86400000).toISOString().slice(0, 10);
  await syncOvertime(supabase, otSince, today);
  const { count: pendingOt } = await supabase.from("overtime_requests").select("id", { count: "exact", head: true }).eq("status", "pending");
  const lastUpload = (ups.data ?? [])[0] as { uploaded_at: string; uploaded_by: string; added: number } | undefined;
  const uploadDay = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
  const { data: coverUp } = await supabase.from("attendance_uploads").select("id").gte("period_end", lastCutoff.end).limit(1);
  const tail = new Date(Date.parse(`${lastCutoff.end}T00:00:00Z`) - 3 * 86_400_000).toISOString().slice(0, 10);
  const { count: tailRows } = await supabase.from("attendance").select("employee_id", { count: "exact", head: true })
    .gte("date", tail).lte("date", lastCutoff.end);
  // Missing if no upload reaches the end of the cutoff and nothing was entered for its last days.
  const lastCutoffMissing = !(coverUp ?? []).length && !tailRows;
  const lastUploadText = lastUpload
    ? `${new Date(lastUpload.uploaded_at).toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" })} by ${lastUpload.uploaded_by}`
    : "never";
  const memoCount = (st: string) => (memoQ.data ?? []).filter((m) => m.status === st).length;
  const employees = (emps.data ?? []) as Employee[];
  const allRuns = (runs.data ?? []) as PayrollRun[];
  const loans = (deds.data ?? []) as Deduction[];
  const empName = new Map(employees.map((e) => [e.id, employeeName(e)]));

  // This month's payroll.
  const monthRuns = allRuns.filter((r) => r.period_start.startsWith(monthStart.slice(0, 7)) && r.kind !== "thirteenth_month");
  const { data: slipData } = monthRuns.length
    ? await supabase.from("payslips").select("details, payroll_run_id").in("payroll_run_id", monthRuns.map((r) => r.id))
    : { data: [] };
  const slips = (slipData ?? []) as Pick<Payslip, "details" | "payroll_run_id">[];
  const total = (f: (s: Payslip["details"]) => number) => round2(slips.reduce((t, s) => t + f(s.details), 0));
  const employerShare = total((x) => x.sss.employer + x.sss.ec + x.philhealth.employer + x.pagibig.employer);

  const currentRun = allRuns.find((r) => r.period_start === current.start && r.kind !== "thirteenth_month");
  const lastCutoffRun = allRuns.find((r) => r.period_start === lastCutoff.start && r.kind !== "thirteenth_month");
  const submitted = allRuns.filter((r) => r.status === "submitted");
  const approvedNotReleased = allRuns.filter((r) => r.status === "finalized");
  const pendingReqs = (reqs.count ?? 0) + (hreqs.count ?? 0);

  const birthdays = employees
    .filter((e) => e.birth_date && e.birth_date.slice(5, 7) === today.slice(5, 7))
    .sort((a, b) => a.birth_date!.slice(8).localeCompare(b.birth_date!.slice(8)));

  const todo: { text: string; href: string; cta: string }[] = [];
  if (lastCutoffMissing) todo.push({ text: `Attendance for ${formatDate(lastCutoff.start)} to ${formatDate(lastCutoff.end)} not uploaded yet (last upload: ${lastUploadText})`, href: "/attendance/upload", cta: "Upload" });
  if (pendingOt) todo.push({ text: isSuper ? `${pendingOt} overtime entr${pendingOt === 1 ? "y" : "ies"} waiting for your approval` : `${pendingOt} overtime entr${pendingOt === 1 ? "y" : "ies"} waiting for the super admin`, href: "/payroll#overtime", cta: isSuper ? "Review" : "View" });
  if (isSuper && memoCount("pending")) todo.push({ text: `${memoCount("pending")} memo(s) waiting for your approval`, href: "/memos?status=pending", cta: "Review" });
  if (memoCount("approved")) todo.push({ text: `${memoCount("approved")} approved memo(s) waiting to be printed`, href: "/memos?status=approved", cta: "Print" });
  if (memoCount("printed")) todo.push({ text: `${memoCount("printed")} printed memo(s) waiting for the employee's signature`, href: "/memos?status=printed", cta: "Open" });
  if (!lastCutoffRun) todo.push({ text: `Payroll for ${formatDate(lastCutoff.start)} to ${formatDate(lastCutoff.end)} not generated yet`, href: "/payroll", cta: "Generate payroll" });
  if (isSuper && submitted.length) todo.push({ text: `${submitted.length} payroll${submitted.length > 1 ? "s" : ""} waiting for your approval`, href: "/approvals", cta: "Review" });
  if (isSuper && pendingReqs) todo.push({ text: `${pendingReqs} employee/holiday change${pendingReqs > 1 ? "s" : ""} waiting for your approval`, href: "/approvals", cta: "Review" });
  if (!isSuper && (submitted.length || pendingReqs)) todo.push({ text: `${submitted.length + pendingReqs} item(s) waiting for super admin approval`, href: "/approvals", cta: "View" });
  // Held final pays (approved payroll) that still have to be handed out.
  const { data: heldFinal } = await supabase.from("payslips").select("payroll_run_id, release_by, employee_snapshot, payroll_runs!inner(status)")
    .eq("final_pay", true).is("released_at", null).in("payroll_runs.status", ["finalized", "paid"]).order("release_by");
  for (const f of (heldFinal ?? []) as unknown as { payroll_run_id: string; release_by: string | null; employee_snapshot: { name: string } }[]) {
    const late = f.release_by && f.release_by < today;
    todo.push({ text: `Final pay of ${f.employee_snapshot.name} on hold: release by ${formatDate(f.release_by)}${late ? " (OVERDUE)" : ""}`, href: `/payroll/${f.payroll_run_id}`, cta: "Release" });
  }
  for (const r of approvedNotReleased) todo.push({ text: `${runTitle(r)} is approved: print payslips and release salaries`, href: `/payroll/${r.id}`, cta: "Open" });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h1">Good {hourGreeting()}{email ? `, ${email.split("@")[0]}` : ""}</h1>
        <p className="text-sm text-slate-600">{WEEKDAYS[weekday(today)]}, {formatDate(today)}</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Active employees" value={String(employees.length)} href="/employees" />
        <Stat label="Last attendance upload" value={lastUpload ? formatDate(uploadDay(lastUpload.uploaded_at)) : "Never"}
          sub={lastUpload ? lastUploadText : "Upload the device file after each cutoff"} href="/attendance/upload" />
        <Stat label="Payroll this month (net)" value={`₱ ${money(total((x) => x.netPay))}`}
          sub={`Gross ₱ ${money(total((x) => x.grossPay))} · ${monthRuns.length} payday${monthRuns.length === 1 ? "" : "s"}`} href="/payroll" />
        <Stat label="Employer contributions this month" value={`₱ ${money(employerShare)}`} sub="SSS (incl. EC), PhilHealth, Pag-IBIG" href="/payroll" />
      </div>



      <div className="grid gap-6 lg:grid-cols-3">
        <section className="card lg:col-span-2">
          <h2 className="h2 mb-3">To do</h2>
          <ul className="divide-y divide-slate-100">
            {todo.map((t, i) => (
              <li key={i} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full bg-red-600" />{t.text}</span>
                <Link className="btn-secondary shrink-0" href={t.href}>{t.cta}</Link>
              </li>
            ))}
            {!todo.length && <li className="py-2 text-sm text-slate-500">All caught up.</li>}
          </ul>
        </section>

        <section className="card">
          <h2 className="h2 mb-3">Current pay period</h2>
          <div className="text-sm text-slate-600">{formatDate(current.start)} to {formatDate(current.end)}</div>
          <div className="text-sm text-slate-600">Payday {formatDate(current.payDate)}</div>
          <div className="mt-2">
            {currentRun
              ? <Link href={`/payroll/${currentRun.id}`} className="inline-flex items-center gap-2"><StatusBadge status={currentRun.status} /><span className="link text-sm">Open payroll</span></Link>
              : <Link href="/payroll" className="btn mt-1">Generate payroll</Link>}
          </div>
          <div className="mt-4 border-t border-slate-100 pt-3 text-sm">
            <div className="text-xs uppercase tracking-wide text-slate-500">Loans outstanding</div>
            <div className="text-lg font-semibold">₱ {money(loans.reduce((t, l) => t + Number(l.balance ?? 0), 0))}</div>
            <div className="text-xs text-slate-500">{loans.length} active · ₱ {money(loans.reduce((t, l) => t + Number(l.amount_per_payday), 0))} deducted per payday</div>
          </div>
        </section>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="card lg:col-span-2 overflow-x-auto">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="h2">Recent payroll</h2>
            <Link className="link text-sm" href="/payroll">All payroll</Link>
          </div>
          <table className="table">
            <thead><tr><th>Period</th><th>Pay date</th><th>Status</th></tr></thead>
            <tbody>
              {allRuns.slice(0, 6).map((r) => (
                <tr key={r.id}>
                  <td><Link className="link" href={`/payroll/${r.id}`}>{runTitle(r)}</Link></td>
                  <td>{formatDate(r.pay_date)}</td>
                  <td><StatusBadge status={r.status} /></td>
                </tr>
              ))}
              {!allRuns.length && <tr><td colSpan={3} className="text-slate-500">No payroll yet.</td></tr>}
            </tbody>
          </table>
        </section>

        <section className="card space-y-4">
          <div>
            <h2 className="h2 mb-2">Upcoming holidays</h2>
            <ul className="space-y-1 text-sm">
              {((hols.data ?? []) as Holiday[]).map((h) => (
                <li key={h.date} className="flex justify-between gap-2">
                  <span>{h.name}</span>
                  <span className="text-slate-500">{formatDate(h.date)}</span>
                </li>
              ))}
              {!hols.data?.length && <li className="text-slate-500">None listed. <Link className="link" href="/holidays">Add holidays</Link></li>}
            </ul>
          </div>
          <div>
            <h2 className="h2 mb-2">Birthdays this month</h2>
            <ul className="space-y-1 text-sm">
              {birthdays.map((e) => (
                <li key={e.id} className="flex justify-between gap-2">
                  <Link className="link" href={`/employees/${e.id}`}>{employeeName(e)}</Link>
                  <span className="text-slate-500">{formatDate(`${today.slice(0, 4)}${e.birth_date!.slice(4)}`)}</span>
                </li>
              ))}
              {!birthdays.length && <li className="text-slate-500">None this month.</li>}
            </ul>
          </div>
        </section>
      </div>

      <section className="card">
        <h2 className="h2 mb-2">Recent employee changes</h2>
        <ul className="divide-y divide-slate-100 text-sm">
          {((logs.data ?? []) as EmployeeLog[]).map((l) => (
            <li key={l.id} className="flex flex-wrap justify-between gap-2 py-2">
              <span>
                <Link className="link" href={`/employees/${l.employee_id}`}>{empName.get(l.employee_id) ?? "Employee"}</Link>{" "}
                {l.action === "created" ? "added" : `updated (${Object.keys(l.changes).length} field${Object.keys(l.changes).length === 1 ? "" : "s"})`} by {l.changed_by ?? "unknown"}
                {l.approved_by && `, approved by ${l.approved_by}`}
              </span>
              <span className="text-xs text-slate-500">{new Date(l.changed_at).toLocaleString("en-PH", { timeZone: "Asia/Manila" })}</span>
            </li>
          ))}
          {!logs.data?.length && <li className="py-2 text-slate-500">No changes yet.</li>}
        </ul>
      </section>
    </div>
  );
}

function hourGreeting() {
  const h = Number(new Date().toLocaleString("en-US", { timeZone: "Asia/Manila", hour: "numeric", hour12: false }));
  return h < 12 ? "morning" : h < 18 ? "afternoon" : "evening";
}

function Stat({ label, value, sub, href }: { label: string; value: string; sub?: string; href: string }) {
  return (
    <Link href={href} className="card block transition hover:border-red-300 hover:shadow">
      <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 text-2xl font-bold text-slate-900">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-slate-500">{sub}</div>}
    </Link>
  );
}
