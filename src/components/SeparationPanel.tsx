import Link from "next/link";
import { formatDate, money, todayPH } from "@/lib/format";
import type { Employee, Separation } from "@/lib/types";
import StatusBadge from "@/components/StatusBadge";
import SeparationDialog from "@/components/SeparationDialog";
import ConfirmAction from "@/components/ConfirmAction";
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
              <ConfirmAction action={cancelSeparation.bind(null, sep.id, e.id)} buttonTitle="Undo and make the employee active again"
                label={`Cancel ${KIND[sep.kind].toLowerCase()}`} confirmLabel={`Yes, cancel ${KIND[sep.kind].toLowerCase()}`}
                title={`Cancel ${e.first_name} ${e.last_name}'s ${KIND[sep.kind].toLowerCase()}?`}
                warning={<>
                  <p>The employee becomes <b>active</b> again, the profile can be edited, and they are included in payroll after {formatDate(sep.effective_date)}.</p>
                  <p className="mt-2">The approved {KIND[sep.kind].toLowerCase()} and its letter will no longer apply. To end employment later, you will need a new request.</p>
                </>} />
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
  const dialog = (kind: "terminated" | "resigned") => (
    <SeparationDialog kind={kind} action={requestSeparation.bind(null, e.id, kind)} name={`${e.first_name} ${e.last_name}`}
      savings={money(e.savings)} isSuper={isSuper} hireDate={e.hire_date} today={todayPH()} />
  );
  return <div className="flex flex-wrap items-start gap-2">{dialog("resigned")}{dialog("terminated")}</div>;
}
