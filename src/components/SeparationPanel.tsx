import Link from "next/link";
import { formatDate, money, todayPH } from "@/lib/format";
import type { Employee, Separation } from "@/lib/types";
import StatusBadge from "@/components/StatusBadge";
import { cancelSeparation, requestSeparation, reviewSeparation } from "@/app/(app)/employees/separation-actions";

const KIND = { terminated: "Termination", resigned: "Resignation" } as const;

/** Profile panel: Terminate / Resign buttons, a request waiting for approval, or the approved separation with its letter. */
export default function SeparationPanel({ e, sep, isSuper }: { e: Employee; sep: Separation | null; isSuper: boolean }) {
  const back = `/employees/${e.id}`;
  if (sep?.status === "approved") {
    const past = sep.effective_date < todayPH();
    return (
      <div className={`rounded-xl border p-4 text-sm ${sep.kind === "terminated" ? "border-red-200 bg-red-50 text-red-900" : "border-slate-300 bg-slate-50 text-slate-800"}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="font-semibold">
              {sep.kind === "terminated" ? "Terminated" : "Resigned (separated)"} · {sep.kind === "terminated" ? "effective" : "last day"} {formatDate(sep.effective_date)}
              {!past && " (still paid until then)"}
            </div>
            <div className="mt-1">Reason: {sep.reason}</div>
            <div className="mt-1 text-xs opacity-80">
              Requested by {sep.requested_by_name ?? sep.requested_by} · approved by {sep.approver_name ?? sep.reviewed_by} on {formatDate(sep.reviewed_at?.slice(0, 10))}.
              {" "}Savings of ₱{money(sep.savings_at_approval ?? e.savings)} {Number(e.savings) > 0 ? "will be paid on the final payslip" : "paid out"}. The profile is read only.
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link className="btn" href={`/print/separation/${sep.id}`} target="_blank">Print {sep.kind === "terminated" ? "termination letter" : "resignation acceptance"}</Link>
            {isSuper && (
              <form action={cancelSeparation.bind(null, sep.id, e.id)}>
                <button className="btn-secondary" title="Undo and make the employee active again">Cancel {KIND[sep.kind].toLowerCase()}</button>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }
  if (sep?.status === "pending") {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="font-semibold">{KIND[sep.kind]} waiting for super admin approval <StatusBadge status="pending" /></div>
            <div className="mt-1">{sep.kind === "terminated" ? "Effective" : "Last day"}: {formatDate(sep.effective_date)} · Reason: {sep.reason}</div>
            <div className="text-xs opacity-80">Requested by {sep.requested_by_name ?? sep.requested_by} on {formatDate(sep.requested_at.slice(0, 10))}</div>
          </div>
          {isSuper && (
            <div className="flex gap-2">
              <form action={reviewSeparation.bind(null, sep.id, true, back)}><button className="btn" data-sound="approve">Approve</button></form>
              <form action={reviewSeparation.bind(null, sep.id, false, back)}><button className="btn-secondary">Reject</button></form>
            </div>
          )}
        </div>
      </div>
    );
  }
  const form = (kind: "terminated" | "resigned") => (
    <details className="group">
      <summary className={`${kind === "terminated" ? "btn-danger" : "btn-secondary"} cursor-pointer list-none`}>{kind === "terminated" ? "Terminate" : "Resign"}</summary>
      <form action={requestSeparation.bind(null, e.id, kind)} className="card mt-2 grid w-[min(36rem,90vw)] gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2 font-semibold">{kind === "terminated" ? "Terminate" : "Record resignation of"} {e.first_name} {e.last_name}</div>
        <div>
          <label className="label">{kind === "terminated" ? "Date of notice" : "Date resignation was filed"}</label>
          <input className="input" type="date" name="notice_date" defaultValue={todayPH()} required />
        </div>
        <div>
          <label className="label">{kind === "terminated" ? "Effective date *" : "Last day of work *"}</label>
          <input className="input" type="date" name="effective_date" required min={e.hire_date ?? undefined} />
        </div>
        <div className="sm:col-span-2">
          <label className="label">Reason *</label>
          <textarea className="input min-h-20" name="reason" maxLength={1000} required placeholder={kind === "terminated" ? "e.g. Repeated tardiness after written warnings" : "e.g. Personal reasons / moving to another province"} />
        </div>
        <p className="sm:col-span-2 text-xs text-slate-500">
          Paid up to and including this date; their whole savings (₱{money(e.savings)}) is added to the final payslip. After approval the profile becomes read only.
          {!isSuper && " The super admin approves it first."}
        </p>
        <button className={kind === "terminated" ? "btn-danger sm:col-span-2 justify-center" : "btn sm:col-span-2 justify-center"}>
          {isSuper ? (kind === "terminated" ? "Terminate employee" : "Record resignation") : "Send for approval"}
        </button>
      </form>
    </details>
  );
  return <div className="flex flex-wrap items-start gap-2">{form("resigned")}{form("terminated")}</div>;
}
