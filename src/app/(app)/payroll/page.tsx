import Link from "next/link";
import { currentAdmin } from "@/lib/supabase/server";
import { employeeName, payPeriod } from "@/lib/payroll";
import { syncOvertime, type OvertimeRequest } from "@/lib/overtime";
import { missingPunches } from "@/lib/missingPunches";
import MissingPunchList from "@/components/MissingPunchList";
import LockNote from "@/components/LockNote";
import { formatDate, runTitle, todayPH } from "@/lib/format";
import type { PayrollRun } from "@/lib/types";
import { approveAllOvertime, createRun, rejectAllOvertime, reopenOvertime, reviewOvertime } from "./actions";
import ConfirmAction from "@/components/ConfirmAction";
import StatusBadge from "@/components/StatusBadge";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export default async function PayrollPage({ searchParams }: PageProps<"/payroll">) {
  const { error, notice, otwarn, missing, year: wy, month: wm, cutoff: wc } = await searchParams;
  const { supabase, isSuper } = await currentAdmin();
  const today = todayPH();
  const since = new Date(Date.parse(`${today}T00:00:00Z`) - 62 * 86_400_000).toISOString().slice(0, 10);
  // Look ahead too, so overtime in an uploaded file that runs past today is listed right away.
  const ahead = new Date(Date.parse(`${today}T00:00:00Z`) + 45 * 86_400_000).toISOString().slice(0, 10);
  await syncOvertime(supabase, since, ahead);
  const missingPeriod = missing && Number(wy) && Number(wm) ? payPeriod(Number(wy), Number(wm), Number(wc) === 2 ? 2 : 1) : null;
  const missingList = missingPeriod ? await missingPunches(supabase, missingPeriod.start, missingPeriod.end) : [];
  const [{ data }, { data: settings }, { data: otData }, { data: empData }] = await Promise.all([
    supabase.from("payroll_runs").select("*").order("period_start", { ascending: false }),
    supabase.from("app_settings").select("thirteenth_month_month, thirteenth_month_cutoff, ot_rate_per_hour").maybeSingle(),
    supabase.from("overtime_requests").select("*").gte("date", since).order("date", { ascending: false }),
    supabase.from("employees").select("id, last_name, first_name, middle_name"),
  ]);
  const otRate = Number(settings?.ot_rate_per_hour ?? 75);
  const ots = (otData ?? []) as OvertimeRequest[];
  const pendingOt = ots.filter((o) => o.status === "pending");
  const reviewedOt = ots.filter((o) => o.status !== "pending").slice(0, 15);
  const nameOf = new Map((empData ?? []).map((e) => [e.id, employeeName(e)]));
  const t12 = (t: string | null) => (t ? t.slice(0, 5) : "—");
  const s13 = { month: Number(settings?.thirteenth_month_month ?? 12), cutoff: Number(settings?.thirteenth_month_cutoff ?? 1) };
  const [y, m, d] = todayPH().split("-").map(Number);

  return (
    <div className="space-y-4">
      <h1 className="h1">Payroll</h1>
      {error && <p className="error">{String(error)}</p>}
      {notice && <p className="notice">{String(notice)}</p>}
      {missingList.length > 0 && <MissingPunchList items={missingList} />}
      {otwarn && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <b>{String(otwarn)} overtime entr{otwarn === "1" ? "y is" : "ies are"} still waiting for approval in this pay period.</b>{" "}
          Unapproved overtime is not paid. {isSuper ? "Review it below first," : "Ask the super admin to review it first,"} or generate anyway
          (you can recompute the draft after approving).
          <form action={createRun} className="mt-2 flex gap-2">
            <input type="hidden" name="year" value={String(wy)} /><input type="hidden" name="month" value={String(wm)} />
            <input type="hidden" name="cutoff" value={String(wc)} /><input type="hidden" name="ignore_ot" value="1" />
            <button className="btn-secondary">Generate anyway</button>
            <a className="btn" href="#overtime">Review overtime</a>
          </form>
        </div>
      )}
      <form action={createRun} className="card flex flex-wrap items-end gap-3">
        <div><label className="label">Month</label>
          <select className="input" name="month" defaultValue={Number(wm) || m}>{MONTHS.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}</select>
        </div>
        <div><label className="label">Year</label><input className="input w-24" type="number" name="year" defaultValue={y} /></div>
        <div><label className="label">Payday</label>
          <select className="input" name="cutoff" defaultValue={d <= 15 ? 1 : 2}>
            <option value={1}>15th (1st to 15th)</option>
            <option value={2}>30th (16th to end of month)</option>
          </select>
        </div>
        <button className="btn">Generate payroll</button>
      </form>
      <p className="notice">
        13th month pay is added automatically to the {s13.cutoff === 1 ? "15th" : "30th"} payday of {MONTHS[s13.month - 1]}{" "}
        for employees marked eligible. It is prorated: basic pay earned this year ÷ 12. Change the payday in{" "}
        <Link className="link" href="/settings">Settings</Link>.
      </p>
      <section id="overtime" className="card space-y-3 overflow-x-auto">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="h2">Overtime approval ({pendingOt.length} pending)</h2>
            <p className="text-sm text-slate-600">
              Found from time out past the shift end, in 15-minute blocks. Only approved overtime is paid: hours × ₱{otRate.toFixed(2)}/hour
              (change in <Link className="link" href="/settings">Settings</Link>) or the total OT pay the super admin sets for an entry.
            </p>
          </div>
          {isSuper && pendingOt.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {pendingOt.length > 1 && (
                <form action={approveAllOvertime}><button className="btn-secondary" data-sound="approve">Approve all at standard rate</button></form>
              )}
              <ConfirmAction
                action={rejectAllOvertime}
                label="Reject all"
                className="btn-secondary text-red-700"
                title={`Reject all ${pendingOt.length} pending overtime ${pendingOt.length === 1 ? "entry" : "entries"}?`}
                warning={<>None of this overtime will be paid. You can still send any entry back to pending later with <b>Undo</b> in the reviewed list.</>}
                confirmLabel="Reject all"
              />
            </div>
          )}
        </div>
        {!isSuper && <LockNote text="Only a super admin can approve overtime. You can see what's waiting." />}
        <table className="table">
          <thead><tr><th>Date</th><th>Employee</th><th>Time in</th><th>Time out</th><th className="num">OT hours</th><th>OT pay</th><th className="num"></th><th /></tr></thead>
          <tbody>
            {pendingOt.map((o) => (
              <tr key={o.id}>
                <td className="whitespace-nowrap">{formatDate(o.date)}</td>
                <td>{nameOf.get(o.employee_id) ?? "—"}</td>
                <td>{t12(o.time_in)}</td><td>{t12(o.time_out)}</td>
                <td className="num font-medium">{Number(o.hours)}</td>
                <td colSpan={3}>
                  {isSuper ? (
                    <form action={reviewOvertime.bind(null, o.id, true)} className="flex flex-wrap items-center gap-2">
                      <span className="text-slate-400">Total ₱</span>
                      <input className="input w-28 py-1" name="amount" type="number" step="0.01" min="0" placeholder={(Number(o.hours) * otRate).toFixed(2)} aria-label="Total OT pay" />
                      <span className="text-xs text-slate-500">Leave blank for ₱{(Number(o.hours) * otRate).toFixed(2)} ({Number(o.hours)} hrs × ₱{otRate.toFixed(2)})</span>
                      <button className="btn py-1" data-sound="approve">Approve</button>
                      <button className="btn-secondary py-1" formAction={reviewOvertime.bind(null, o.id, false)}>Reject</button>
                    </form>
                  ) : <span className="badge bg-amber-100 text-amber-800">Waiting for super admin</span>}
                </td>
              </tr>
            ))}
            {!pendingOt.length && <tr><td colSpan={8} className="text-slate-500">No overtime waiting for approval.</td></tr>}
          </tbody>
        </table>
        {reviewedOt.length > 0 && (
          <details>
            <summary className="link cursor-pointer text-sm">Recently reviewed ({reviewedOt.length})</summary>
            <table className="table mt-2">
              <tbody>
                {reviewedOt.map((o) => {
                  const custom = o.amount != null || o.rate_per_hour != null;
                  const total = o.amount != null ? Number(o.amount) : Number(o.hours) * (o.rate_per_hour == null ? otRate : Number(o.rate_per_hour));
                  return (
                    <tr key={o.id}>
                      <td className="whitespace-nowrap">{formatDate(o.date)}</td>
                      <td>{nameOf.get(o.employee_id) ?? "—"}</td>
                      <td className="num">{Number(o.hours)} hrs</td>
                      <td>{o.status === "approved" ? `₱${total.toFixed(2)} OT pay${custom ? " (set by super admin)" : ""}` : ""}</td>
                      <td><span className={`badge ${o.status === "approved" ? "bg-green-100 text-green-800" : "bg-red-100 text-red-800"}`}>{o.status === "approved" ? "Approved" : "Rejected"}</span></td>
                      <td className="text-xs text-slate-500">{o.reviewed_by}</td>
                      <td>{isSuper && <form action={reopenOvertime.bind(null, o.id)}><button className="link text-xs">Undo</button></form>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </details>
        )}
      </section>

      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Period</th><th>Pay date</th><th>Status</th></tr></thead>
          <tbody>
            {((data ?? []) as PayrollRun[]).map((r) => (
              <tr key={r.id}>
                <td><Link className="link" href={`/payroll/${r.id}`}>{runTitle(r)}</Link></td>
                <td>{formatDate(r.pay_date)}</td>
                <td><StatusBadge status={r.status} /></td>
              </tr>
            ))}
            {!data?.length && <tr><td colSpan={3} className="text-slate-500">No payroll runs yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
