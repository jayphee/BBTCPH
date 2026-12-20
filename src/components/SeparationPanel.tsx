import Link from "next/link";
import { formatDate, money, todayPH } from "@/lib/format";
import type { Employee, Separation } from "@/lib/types";
import StatusBadge from "@/components/StatusBadge";
import SeparationDialog from "@/components/SeparationDialog";
import ConfirmAction from "@/components/ConfirmAction";
import { cancelSeparation, rehireEmployee, requestSeparation, reviewSeparation, uploadSeparationLetter } from "@/app/(app)/employees/separation-actions";

export type SeparationLetter = { id: string; kind: "terminated" | "resigned"; status: string; effective_date: string; file_name: string | null };

/** Link to the attached letter, or a small form to attach one. */
function Letter({ sepId, employeeId, kind, fileName }: { sepId: string; employeeId: string; kind: "terminated" | "resigned"; fileName: string | null }) {
  const what = kind === "resigned" ? "resignation letter" : "notice letter";
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
      {fileName && <a className="link font-medium" href={`/files/separation-letter/${sepId}`} target="_blank" rel="noreferrer">View {what} ({fileName})</a>}
      <form action={uploadSeparationLetter.bind(null, sepId, employeeId)} className="flex items-center gap-1">
        <input className="max-w-52 text-xs" type="file" name="letter" required accept="image/jpeg,image/png,image/webp,image/heic,application/pdf" aria-label={`Attach ${what}`} />
        <button className="btn-secondary px-2 py-1 text-xs">{fileName ? "Replace" : `Attach ${what}`}</button>
      </form>
    </div>
  );
}

const KIND = { terminated: "Termination", resigned: "Resignation" } as const;

function nextDay(d: string) {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + 1);
  return t.toISOString().slice(0, 10);
}

/** Profile panel: Terminate / Resign buttons, a request waiting for approval, or the approved separation with its letter. */
export default function SeparationPanel({ e, sep, isSuper, letters = [] }: { e: Employee; sep: Separation | null; isSuper: boolean; letters?: SeparationLetter[] }) {
  const letterOf = (id: string) => letters.find((l) => l.id === id)?.file_name ?? null;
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
            <Letter sepId={sep.id} employeeId={e.id} kind={sep.kind} fileName={letterOf(sep.id)} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Link className="btn" href={`/print/separation/${sep.id}`} target="_blank">Print {sep.kind === "terminated" ? "termination letter" : "resignation acceptance"}</Link>
            {isSuper && sep.kind === "resigned" && !past && (
              <ConfirmAction action={cancelSeparation.bind(null, sep.id, e.id)} buttonTitle="The employee withdraws the resignation while rendering"
                label="Cancel resignation" confirmLabel="Yes, cancel resignation"
                title={`Cancel ${e.first_name} ${e.last_name}'s resignation?`}
                warning={<>
                  <p>Use this when the employee withdraws the resignation before the last day ({formatDate(sep.effective_date)}).</p>
                  <p className="mt-2">The employee stays <b>active</b> with no break in employment, and the profile can be edited again.</p>
                </>} />
            )}
            {isSuper && past && (
              <ConfirmAction action={rehireEmployee.bind(null, sep.id, e.id)} buttonTitle="Hire this person again"
                label="Rehire" confirmLabel="Rehire employee"
                title={`Rehire ${e.first_name} ${e.last_name}?`}
                fields={<div>
                  <label className="label" htmlFor="rehire_date">Rehire date *</label>
                  <input className="input" id="rehire_date" name="rehire_date" type="date" required
                    min={nextDay(sep.effective_date)} defaultValue={todayPH() > sep.effective_date ? todayPH() : nextDay(sep.effective_date)} />
                  <p className="mt-1 text-xs text-slate-500">
                    Paid again from this date. Days after {formatDate(sep.effective_date)} and before the rehire date are not paid.
                  </p>
                </div>}
                warning={<>
                  <p>The employee becomes <b>active</b> again from the rehire date, and the profile can be edited.</p>
                  <p className="mt-2">The {KIND[sep.kind].toLowerCase()} stays on record with its letter.</p>
                </>} />
            )}
            {isSuper && !past && sep.kind === "terminated" && (
              <span className="self-center text-xs opacity-80">Rehire is available after {formatDate(sep.effective_date)}.</span>
            )}
            {isSuper && !past && sep.kind === "resigned" && (
              <span className="self-center text-xs opacity-80">After the last day, use Rehire instead.</span>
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
            <Letter sepId={sep.id} employeeId={e.id} kind={sep.kind} fileName={letterOf(sep.id)} />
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
  const earlier = letters.filter((l) => l.status !== "pending" && l.status !== "approved" && l.file_name);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-start gap-2">{dialog("resigned")}{dialog("terminated")}</div>
      {earlier.map((l) => (
        <p key={l.id} className="text-xs text-slate-500">
          Earlier {KIND[l.kind].toLowerCase()} ({l.status}, {formatDate(l.effective_date)}):{" "}
          <a className="link" href={`/files/separation-letter/${l.id}`} target="_blank" rel="noreferrer">view letter ({l.file_name})</a>
        </p>
      ))}
    </div>
  );
}
