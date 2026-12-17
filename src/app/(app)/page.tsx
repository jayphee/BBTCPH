import Link from "next/link";
import { currentAdmin } from "@/lib/supabase/server";
import { formatDate, money, runTitle, todayPH, WEEKDAYS } from "@/lib/format";
import { employeeName, payPeriod, round2, weekday } from "@/lib/payroll";
import type { AttendanceRow, Deduction, Employee, EmployeeLog, Holiday, PayrollRun, Payslip } from "@/lib/types";
import StatusBadge from "@/components/StatusBadge";
import { syncOvertime } from "@/lib/overtime";

export default async function Dashboard() {
  const { supabase, isSuper, email, branch } = await currentAdmin();
  const today = todayPH();
  const [y, m, d] = today.split("-").map(Number);
  const current = payPeriod(y, m, d <= 15 ? 1 : 2);
  const monthStart = `${today.slice(0, 7)}-01`;

  const [emps, att, runs, reqs, deds, hols, logs, hreqs, ups, memoQ] = await Promise.all([
    supabase.from("employees").select("*").eq("status", "active"),
    supabase.from("attendance").select("*").eq("date", today),
    supabase.from("payroll_runs").select("*").order("period_start", { ascending: false }).limit(12),
    supabase.from("employee_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
    supabase.from("deductions").select("*").eq("active", true),
    supabase.from("holidays").select("*").gte("date", today).order("date").limit(4),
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
  const uploadedToday = Boolean(lastUpload && uploadDay(lastUpload.uploaded_at) === today);
  const lastUploadText = lastUpload
    ? `${new Date(lastUpload.uploaded_at).toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" })} by ${lastUpload.uploaded_by}`
    : "never";
  const memoCount = (st: string) => (memoQ.data ?? []).filter((m) => m.status === st).length;
  const employees = (emps.data ?? []) as Employee[];
  const attendance = (att.data ?? []) as AttendanceRow[];
  const allRuns = (runs.data ?? []) as PayrollRun[];
  const loans = (deds.data ?? []) as Deduction[];
  const empName = new Map(employees.map((e) => [e.id, employeeName(e)]));

  // Today's attendance.
  const working = employees.filter((e) => weekday(today) !== e.rest_day);
  const byStatus = (s: string) => attendance.filter((a) => a.status === s).length;
  const notLogged = working.filter((e) => !attendance.some((a) => a.employee_id === e.id)).length;
  const attOf = new Map(attendance.map((a) => [a.employee_id, a]));
  const byName = (a: Employee, b: Employee) => employeeName(a).localeCompare(employeeName(b));
  const sorted = [...employees].sort(byName);
  const who = {
    present: sorted.filter((e) => attOf.get(e.id)?.status === "present"),
    leave: sorted.filter((e) => ["paid_leave", "unpaid_leave"].includes(attOf.get(e.id)?.status ?? "")),
    absent: sorted.filter((e) => attOf.get(e.id)?.status === "absent"),
    notLogged: sorted.filter((e) => !attOf.has(e.id) && weekday(today) !== e.rest_day),
    off: sorted.filter((e) => attOf.get(e.id)?.status === "off" || (!attOf.has(e.id) && weekday(today) === e.rest_day)),
  };
  const hhmm = (t: string | null | undefined) => {
    if (!t) return "";
    const [h, m] = t.split(":").map(Number);
    return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
  };

  // This month's payroll.
  const monthRuns = allRuns.filter((r) => r.period_start.startsWith(monthStart.slice(0, 7)) && r.kind !== "thirteenth_month");
  const { data: slipData } = monthRuns.length
    ? await supabase.from("payslips").select("details, payroll_run_id").in("payroll_run_id", monthRuns.map((r) => r.id))
    : { data: [] };
  const slips = (slipData ?? []) as Pick<Payslip, "details" | "payroll_run_id">[];
  const total = (f: (s: Payslip["details"]) => number) => round2(slips.reduce((t, s) => t + f(s.details), 0));
  const employerShare = total((x) => x.sss.employer + x.sss.ec + x.philhealth.employer + x.pagibig.employer);

  const currentRun = allRuns.find((r) => r.period_start === current.start && r.kind !== "thirteenth_month");
  const submitted = allRuns.filter((r) => r.status === "submitted");
  const approvedNotReleased = allRuns.filter((r) => r.status === "finalized");
  const pendingReqs = (reqs.count ?? 0) + (hreqs.count ?? 0);

  const birthdays = employees
    .filter((e) => e.birth_date && e.birth_date.slice(5, 7) === today.slice(5, 7))
    .sort((a, b) => a.birth_date!.slice(8).localeCompare(b.birth_date!.slice(8)));

  const todo: { text: string; href: string; cta: string }[] = [];
  if (!uploadedToday) todo.push({ text: `Today's fingerprint attendance not uploaded yet (last upload: ${lastUploadText})`, href: "/attendance/upload", cta: "Upload" });
  if (pendingOt) todo.push({ text: isSuper ? `${pendingOt} overtime entr${pendingOt === 1 ? "y" : "ies"} waiting for your approval` : `${pendingOt} overtime entr${pendingOt === 1 ? "y" : "ies"} waiting for the super admin`, href: "/payroll#overtime", cta: isSuper ? "Review" : "View" });
  if (isSuper && memoCount("pending")) todo.push({ text: `${memoCount("pending")} memo(s) waiting for your approval`, href: "/memos?status=pending", cta: "Review" });
  if (memoCount("approved")) todo.push({ text: `${memoCount("approved")} approved memo(s) waiting to be printed`, href: "/memos?status=approved", cta: "Print" });
  if (memoCount("printed")) todo.push({ text: `${memoCount("printed")} printed memo(s) waiting for the employee's signature`, href: "/memos?status=printed", cta: "Open" });
  if (notLogged > 0) todo.push({ text: `${notLogged} of ${working.length} working today have no time in yet`, href: `/attendance?date=${today}`, cta: "Log attendance" });
  if (!currentRun) todo.push({ text: `Payroll for ${formatDate(current.start)} to ${formatDate(current.end)} not started`, href: "/payroll", cta: "Generate payroll" });
  if (isSuper && submitted.length) todo.push({ text: `${submitted.length} payroll${submitted.length > 1 ? "s" : ""} waiting for your approval`, href: "/approvals", cta: "Review" });
  if (isSuper && pendingReqs) todo.push({ text: `${pendingReqs} employee/holiday change${pendingReqs > 1 ? "s" : ""} waiting for your approval`, href: "/approvals", cta: "Review" });
  if (!isSuper && (submitted.length || pendingReqs)) todo.push({ text: `${submitted.length + pendingReqs} item(s) waiting for super admin approval`, href: "/approvals", cta: "View" });
  for (const r of approvedNotReleased) todo.push({ text: `${runTitle(r)} is approved: print payslips and release salaries`, href: `/payroll/${r.id}`, cta: "Open" });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h1">Good {hourGreeting()}{email ? `, ${email.split("@")[0]}` : ""}</h1>
        <p className="text-sm text-slate-600">{WEEKDAYS[weekday(today)]}, {formatDate(today)}</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Active employees" value={String(employees.length)} href="/employees" />
        <Stat label="Present today" value={`${byStatus("present")} / ${working.length}`}
          sub={`${byStatus("absent")} absent · ${byStatus("paid_leave")} on leave · ${notLogged} not logged`} href={`/attendance?date=${today}`} />
        <Stat label="Payroll this month (net)" value={`₱ ${money(total((x) => x.netPay))}`}
          sub={`Gross ₱ ${money(total((x) => x.grossPay))} · ${monthRuns.length} payday${monthRuns.length === 1 ? "" : "s"}`} href="/payroll" />
        <Stat label="Employer contributions this month" value={`₱ ${money(employerShare)}`} sub="SSS (incl. EC), PhilHealth, Pag-IBIG" href="/payroll" />
      </div>


      <section className="card">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="h2">Who&apos;s in today{branch ? ` · ${branch.name}` : ""}</h2>
          <div className="flex items-center gap-3 text-sm">
            <span className={uploadedToday ? "text-green-700" : "text-amber-700"}>
              {uploadedToday ? "✓ Fingerprint uploaded " : "Fingerprint upload pending · last "}{lastUploadText}
            </span>
            <Link className="link" href={`/attendance?date=${today}`}>Update attendance</Link>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {([
            ["Present", who.present, "bg-green-500", (e: Employee) => {
              const a = attOf.get(e.id);
              return a?.time_in ? `in ${hhmm(a.time_in)}${a.time_out ? ` · out ${hhmm(a.time_out)}` : ""}` : "";
            }],
            ["On leave", who.leave, "bg-sky-500", (e: Employee) => {
              const a = attOf.get(e.id);
              return [a?.status === "unpaid_leave" ? "unpaid" : "paid", a?.leave_type].filter(Boolean).join(" · ");
            }],
            ["Absent", who.absent, "bg-red-600", () => ""],
            ["Not logged yet", who.notLogged, "bg-amber-400", () => ""],
          ] as [string, Employee[], string, (e: Employee) => string][]).map(([title, list, dot, note]) => (
            <div key={title}>
              <div className="mb-2 flex items-center gap-2 text-sm font-semibold">
                <span className={`h-2.5 w-2.5 rounded-full ${dot}`} />{title}
                <span className="ml-auto rounded-full bg-slate-100 px-2 text-xs font-medium text-slate-600">{list.length}</span>
              </div>
              <ul className="space-y-1 text-sm">
                {list.map((e) => (
                  <li key={e.id} className="flex items-baseline justify-between gap-2">
                    <Link className="truncate hover:text-red-700 hover:underline" href={`/employees/${e.id}`}>{employeeName(e)}</Link>
                    <span className="shrink-0 text-xs text-slate-500">{note(e)}</span>
                  </li>
                ))}
                {!list.length && <li className="text-xs text-slate-400">No one</li>}
              </ul>
            </div>
          ))}
        </div>
        {who.off.length > 0 && (
          <p className="mt-3 border-t border-slate-100 pt-2 text-xs text-slate-500">
            Rest day / off: {who.off.map((e) => employeeName(e)).join("; ")}
          </p>
        )}
      </section>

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
