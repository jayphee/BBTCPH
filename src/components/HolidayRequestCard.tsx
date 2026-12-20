import { formatDate } from "@/lib/format";
import type { HolidayRequest } from "@/lib/types";
import { reviewHoliday } from "@/app/(app)/holidays/actions";

export const HOLIDAY_TYPE_LABEL: Record<string, string> = {
  regular: "Regular holiday", special: "Special non-working day", double: "Double holiday",
};

const ACTION_LABEL = { add: "Add holiday", edit: "Edit holiday", remove: "Remove holiday" };

/** A pending holiday change, with approve/reject buttons for super admins. */
export default function HolidayRequestCard({ r, isSuper, back }: { r: HolidayRequest; isSuper: boolean; back: string }) {
  const d = r.data;
  return (
    <div className="card space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="font-medium">{ACTION_LABEL[r.action]}</span>
          <div className="text-xs text-slate-500">
            Requested by {r.requested_by} on {new Date(r.requested_at).toLocaleString("en-PH", { timeZone: "Asia/Manila" })}
          </div>
        </div>
        <span className="badge bg-amber-100 text-amber-800">Waiting for approval</span>
      </div>
      <p className="text-sm">
        {r.action === "edit" && r.original_date && <span className="text-slate-500">{formatDate(r.original_date)} → </span>}
        {r.action === "remove"
          ? <span className="line-through">{d.date ? formatDate(d.date) : formatDate(r.original_date!)} {d.name}</span>
          : <b>{formatDate(d.date!)} · {d.name} · {HOLIDAY_TYPE_LABEL[d.type ?? "regular"]} · {d.observed === false ? "not observed (working day)" : "observed"}</b>}
      </p>
      {isSuper && (
        <div className="flex flex-wrap gap-2">
          <form action={reviewHoliday.bind(null, r.id, true, back)}><button className="btn" data-sound="approve">Approve</button></form>
          <form action={reviewHoliday.bind(null, r.id, false, back)} className="flex gap-2">
            <input className="input w-60" name="note" placeholder="Reason (optional)" />
            <button className="btn-secondary">Reject</button>
          </form>
        </div>
      )}
    </div>
  );
}
