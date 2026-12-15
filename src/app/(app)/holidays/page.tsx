import { currentAdmin } from "@/lib/supabase/server";
import { formatDate, WEEKDAYS } from "@/lib/format";
import { weekday } from "@/lib/payroll";
import type { Holiday, HolidayRequest } from "@/lib/types";
import HolidayRequestCard, { HOLIDAY_TYPE_LABEL } from "@/components/HolidayRequestCard";
import { deleteHoliday, saveHoliday } from "./actions";

function HolidayFields({ h }: { h?: Holiday }) {
  return (
    <>
      <div><label className="label">Date</label><input className="input" type="date" name="date" defaultValue={h?.date} required /></div>
      <div><label className="label">Name</label><input className="input" name="name" defaultValue={h?.name} required /></div>
      <div>
        <label className="label">Type</label>
        <select className="input" name="type" defaultValue={h?.type ?? "regular"}>
          {Object.entries(HOLIDAY_TYPE_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>
    </>
  );
}

export default async function HolidaysPage({ searchParams }: PageProps<"/holidays">) {
  const { notice, error } = await searchParams;
  const { supabase, isSuper } = await currentAdmin();
  const [{ data }, { data: reqData }] = await Promise.all([
    supabase.from("holidays").select("*").order("date"),
    supabase.from("holiday_requests").select("*").eq("status", "pending").order("requested_at"),
  ]);
  const requests = (reqData ?? []) as HolidayRequest[];
  const pendingFor = new Set(requests.map((r) => r.original_date).filter(Boolean));

  return (
    <div className="space-y-4">
      <div>
        <h1 className="h1">Holidays</h1>
        <p className="text-sm text-slate-600">
          Holiday pay uses this list. Add Eid&apos;l Fitr, Eid&apos;l Adha and any local holidays once they are proclaimed.
          {!isSuper && " Your additions, edits and removals take effect after a super admin approves them."}
        </p>
      </div>
      {notice && <p className="notice">{String(notice)}</p>}
      {error && <p className="error">{String(error)}</p>}

      {requests.length > 0 && (
        <section className="space-y-2">
          <h2 className="h2">Waiting for approval ({requests.length})</h2>
          {requests.map((r) => <HolidayRequestCard key={r.id} r={r} isSuper={isSuper} back="/holidays" />)}
        </section>
      )}

      <form action={saveHoliday.bind(null, null)} className="card grid gap-3 sm:grid-cols-4">
        <HolidayFields />
        <div className="flex items-end"><button className="btn">{isSuper ? "Add holiday" : "Request to add"}</button></div>
      </form>

      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Date</th><th>Day</th><th>Name</th><th>Type</th><th /></tr></thead>
          <tbody>
            {((data ?? []) as Holiday[]).map((h) => (
              <tr key={h.date} className="align-top">
                <td className="whitespace-nowrap">{formatDate(h.date)}</td>
                <td>{WEEKDAYS[weekday(h.date)]}</td>
                <td>{h.name}</td>
                <td>{HOLIDAY_TYPE_LABEL[h.type]}</td>
                <td className="text-right">
                  {pendingFor.has(h.date) ? (
                    <span className="text-xs text-amber-700">Change pending</span>
                  ) : (
                    <details className="relative inline-block text-left">
                      <summary className="link cursor-pointer list-none text-xs">Edit</summary>
                      <div className="absolute right-0 z-10 mt-2 w-72 space-y-2 rounded-lg border border-slate-200 bg-white p-3 shadow-lg">
                        <form action={saveHoliday.bind(null, h.date)} className="space-y-2">
                          <HolidayFields h={h} />
                          <button className="btn w-full">{isSuper ? "Save changes" : "Request change"}</button>
                        </form>
                        <form action={deleteHoliday.bind(null, h.date)}>
                          <button className="w-full text-xs text-red-600 hover:underline">
                            {isSuper ? "Remove this holiday" : "Request removal"}
                          </button>
                        </form>
                      </div>
                    </details>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
