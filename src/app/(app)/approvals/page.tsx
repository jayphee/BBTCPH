import Link from "next/link";
import { currentAdmin } from "@/lib/supabase/server";
import { formatDate, money, runTitle, WEEKDAYS } from "@/lib/format";
import { employeeName } from "@/lib/payroll";
import { FIELD_LABELS, showValue } from "@/lib/fields";
import type { Employee, EmployeeRequest, HolidayRequest, Memo, PayrollRun, Separation } from "@/lib/types";
import { reviewSeparation } from "../employees/separation-actions";
import { reviewMemo } from "../memos/actions";
import HolidayRequestCard from "@/components/HolidayRequestCard";
import StatusBadge from "@/components/StatusBadge";
import { reviewRequest } from "../employees/actions";

export default async function ApprovalsPage({ searchParams }: PageProps<"/approvals">) {
  const { notice, error } = await searchParams;
  const { supabase, isSuper } = await currentAdmin();
  const [{ data: reqData }, { data: runData }, { data: recent }, { data: holData }, { data: memoData }, { data: sepData }] = await Promise.all([
    supabase.from("employee_requests").select("*").eq("status", "pending").order("requested_at"),
    supabase.from("payroll_runs").select("*").eq("status", "submitted").order("period_start"),
    supabase.from("employee_requests").select("*").neq("status", "pending").order("reviewed_at", { ascending: false }).limit(10),
    supabase.from("holiday_requests").select("*").eq("status", "pending").order("requested_at"),
    supabase.from("memos").select("id, memo_no, memo_date, kind, subject, issued_by_name, created_at, employees(last_name, first_name)")
      .eq("status", "pending").order("created_at"),
    supabase.from("separations").select("*, employees(last_name, first_name, position, savings)").eq("status", "pending").order("requested_at"),
  ]);
  const seps = (sepData ?? []) as (Separation & { employees: { last_name: string; first_name: string; position: string | null; savings: number } })[];
  const pendingMemos = (memoData ?? []) as unknown as (Pick<Memo, "id" | "memo_no" | "memo_date" | "kind" | "subject" | "issued_by_name" | "created_at"> & { employees: { last_name: string; first_name: string } })[];
  const holidayRequests = (holData ?? []) as HolidayRequest[];
  const requests = (reqData ?? []) as EmployeeRequest[];
  const ids = [...new Set([...requests, ...((recent ?? []) as EmployeeRequest[])].map((r) => r.employee_id).filter(Boolean))] as string[];
  const { data: empData } = ids.length ? await supabase.from("employees").select("*").in("id", ids) : { data: [] };
  const byId = new Map(((empData ?? []) as Employee[]).map((e) => [e.id, e]));
  const runs = (runData ?? []) as PayrollRun[];
  const nameOf = (r: EmployeeRequest) => {
    const e = r.employee_id ? byId.get(r.employee_id) : null;
    return e ? employeeName(e) : `${r.data.last_name ?? ""}, ${r.data.first_name ?? ""}`;
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h1">Approvals</h1>
        <p className="text-sm text-slate-600">
          {isSuper
            ? "Review changes that admins submitted. Nothing takes effect until you approve it."
            : "Changes you submit wait here until the super admin approves them."}
        </p>
      </div>
      {notice && <p className="notice">{String(notice)}</p>}
      {error && <p className="error">{String(error)}</p>}

      <section className="space-y-3">
        <h2 className="h2">Payroll waiting for approval ({runs.length})</h2>
        {runs.map((r) => (
          <div key={r.id} className="card flex flex-wrap items-center justify-between gap-2">
            <div>
              <Link className="link font-medium" href={`/payroll/${r.id}`}>{runTitle(r)}</Link>
              <div className="text-xs text-slate-500">Pay date {formatDate(r.pay_date)} · submitted by {r.submitted_by ?? "admin"}</div>
            </div>
            <Link className="btn" href={`/payroll/${r.id}`}>{isSuper ? "Review and approve" : "View"}</Link>
          </div>
        ))}
        {!runs.length && <p className="text-sm text-slate-500">Nothing waiting.</p>}
      </section>

      <section className="space-y-3">
        <h2 className="h2">Employee changes waiting for approval ({requests.length})</h2>
        {requests.map((r) => {
          const current = r.employee_id ? byId.get(r.employee_id) : null;
          return (
            <div key={r.id} className="card space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-medium">{r.kind === "create" ? "New employee: " : "Update: "}{nameOf(r)}</span>
                  <div className="text-xs text-slate-500">Requested by {r.requested_by} on {new Date(r.requested_at).toLocaleString("en-PH", { timeZone: "Asia/Manila" })}</div>
                </div>
                <StatusBadge status={r.status} />
              </div>
              <table className="table">
                <thead><tr><th>Field</th>{r.kind === "update" && <th>Current</th>}<th>{r.kind === "update" ? "New" : "Value"}</th></tr></thead>
                <tbody>
                  {Object.entries(r.data)
                    .filter(([k, v]) => FIELD_LABELS[k] && (r.kind === "update" || (v !== null && v !== "" && v !== false)))
                    .map(([k, v]) => (
                      <tr key={k}>
                        <td className="text-slate-500">{FIELD_LABELS[k]}</td>
                        {r.kind === "update" && <td>{k === "rest_day" ? WEEKDAYS[Number(current?.rest_day)] : showValue(current?.[k as keyof Employee])}</td>}
                        <td className="font-medium">{typeof v === "string" && v.startsWith("data:image")
                          // eslint-disable-next-line @next/next/no-img-element
                          ? <img src={v} alt={FIELD_LABELS[k]} className="h-20 rounded border border-slate-200 bg-white object-contain" />
                          : k === "rest_day" ? WEEKDAYS[Number(v)] : k.endsWith("_rate") && v ? money(v as number) : showValue(v)}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
              {isSuper && (
                <div className="flex flex-wrap gap-2">
                  <form action={reviewRequest.bind(null, r.id, true)}><button className="btn" data-sound="approve">Approve</button></form>
                  <form action={reviewRequest.bind(null, r.id, false)} className="flex gap-2">
                    <input className="input w-60" name="note" placeholder="Reason (optional)" />
                    <button className="btn-secondary">Reject</button>
                  </form>
                </div>
              )}
            </div>
          );
        })}
        {!requests.length && <p className="text-sm text-slate-500">Nothing waiting.</p>}
      </section>

      <section className="space-y-3">
        <h2 className="h2">Terminations and resignations waiting for approval ({seps.length})</h2>
        {seps.map((s) => (
          <div key={s.id} className="card flex flex-wrap items-start justify-between gap-3">
            <div className="text-sm">
              <Link className="link font-medium" href={`/employees/${s.employee_id}`}>{s.employees.last_name}, {s.employees.first_name}</Link>
              <span className={`badge ml-2 ${s.kind === "terminated" ? "bg-red-100 text-red-800" : "bg-slate-200 text-slate-700"}`}>{s.kind === "terminated" ? "Termination" : "Resignation"}</span>
              <div className="mt-1">{s.kind === "terminated" ? "Effective" : "Last day"}: <b>{formatDate(s.effective_date)}</b> · Reason: {s.reason}</div>
              <div className="text-xs text-slate-500">Requested by {s.requested_by_name ?? s.requested_by} · savings to release ₱{money(s.employees.savings)}</div>
            </div>
            {isSuper ? (
              <div className="flex gap-2">
                <form action={reviewSeparation.bind(null, s.id, true, "/approvals")}><button className="btn" data-sound="approve">Approve</button></form>
                <form action={reviewSeparation.bind(null, s.id, false, "/approvals")}><button className="btn-secondary">Reject</button></form>
              </div>
            ) : <span className="badge bg-amber-100 text-amber-800">Waiting</span>}
          </div>
        ))}
        {!seps.length && <p className="text-sm text-slate-500">Nothing waiting.</p>}
      </section>

      <section className="space-y-3">
        <h2 className="h2">Memos waiting for approval ({pendingMemos.length})</h2>
        {pendingMemos.map((m) => (
          <div key={m.id} className="card flex flex-wrap items-center justify-between gap-3">
            <div>
              <Link className="link font-medium" href={`/memos/${m.id}`}>{m.subject}</Link>
              <div className="text-xs text-slate-500">
                {m.kind} · to {m.employees.last_name}, {m.employees.first_name} · issued by {m.issued_by_name} · {formatDate(m.memo_date)}
              </div>
            </div>
            {isSuper ? (
              <div className="flex flex-wrap gap-2">
                <Link className="btn-secondary" href={`/memos/${m.id}`}>Read</Link>
                <form action={reviewMemo.bind(null, m.id, true, "/approvals")}><button className="btn" data-sound="approve">Approve</button></form>
              </div>
            ) : <span className="badge bg-amber-100 text-amber-800">Waiting</span>}
          </div>
        ))}
        {!pendingMemos.length && <p className="text-sm text-slate-500">Nothing waiting.</p>}
      </section>

      <section className="space-y-3">
        <h2 className="h2">Holiday changes waiting for approval ({holidayRequests.length})</h2>
        {holidayRequests.map((r) => <HolidayRequestCard key={r.id} r={r} isSuper={isSuper} back="/approvals" />)}
        {!holidayRequests.length && <p className="text-sm text-slate-500">Nothing waiting.</p>}
      </section>

      <section className="space-y-2">
        <h2 className="h2">Recently reviewed</h2>
        <div className="card overflow-x-auto p-0">
          <table className="table">
            <thead><tr><th>Employee</th><th>Change</th><th>Requested by</th><th>Result</th><th>Reviewed by</th><th>Note</th></tr></thead>
            <tbody>
              {((recent ?? []) as EmployeeRequest[]).map((r) => (
                <tr key={r.id}>
                  <td>{nameOf(r)}</td><td>{r.kind === "create" ? "New employee" : "Update"}</td><td>{r.requested_by}</td>
                  <td><StatusBadge status={r.status} /></td><td>{r.reviewed_by}</td><td>{r.review_note}</td>
                </tr>
              ))}
              {!recent?.length && <tr><td colSpan={6} className="text-slate-500">None yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
