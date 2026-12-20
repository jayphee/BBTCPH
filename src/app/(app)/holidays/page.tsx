import { currentAdmin } from "@/lib/supabase/server";
import { formatDate, todayPH, WEEKDAYS } from "@/lib/format";
import { weekday } from "@/lib/payroll";
import type { Holiday, HolidayRequest } from "@/lib/types";
import HolidayRequestCard, { HOLIDAY_TYPE_LABEL } from "@/components/HolidayRequestCard";
import { HOLIDAY_SOURCE } from "@/lib/holidayImport";
import { bulkHolidays, deleteHoliday, importHolidays, saveHoliday } from "./actions";
import SelectAll from "./SelectAll";

function HolidayFields({ h, year }: { h?: Holiday; year: number }) {
  return (
    <>
      <input type="hidden" name="year" value={year} />
      <div><label className="label">Date</label><input className="input" type="date" name="date" defaultValue={h?.date} required /></div>
      <div><label className="label">Name</label><input className="input" name="name" defaultValue={h?.name} required /></div>
      <div>
        <label className="label">Type</label>
        <select className="input" name="type" defaultValue={h?.type ?? "regular"}>
          {Object.entries(HOLIDAY_TYPE_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>
      <div>
        <label className="label">Observed (holiday pay)</label>
        <select className="input" name="observed" defaultValue={h?.observed === false ? "no" : "yes"}>
          <option value="yes">Yes, holiday pay applies</option>
          <option value="no">No, ordinary working day</option>
        </select>
      </div>
    </>
  );
}

export default async function HolidaysPage({ searchParams }: PageProps<"/holidays">) {
  const { notice, error, year: y } = await searchParams;
  const thisYear = Number(todayPH().slice(0, 4));
  const year = Number(y) > 2000 ? Number(y) : thisYear;
  const { supabase, isSuper } = await currentAdmin();
  const [{ data }, { data: reqData }] = await Promise.all([
    supabase.from("holidays").select("*").gte("date", `${year}-01-01`).lte("date", `${year}-12-31`).order("date"),
    supabase.from("holiday_requests").select("*").eq("status", "pending").order("requested_at"),
  ]);
  const holidays = (data ?? []) as Holiday[];
  const requests = (reqData ?? []) as HolidayRequest[];
  const pendingFor = new Set(requests.map((r) => r.original_date).filter(Boolean));
  const years = Array.from({ length: 5 }, (_, i) => thisYear - 2 + i);
  const back = `/holidays?year=${year}`;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="h1">Holidays</h1>
        <p className="text-sm text-slate-600">
          Holiday pay uses the <b>observed</b> holidays on this list. A holiday marked <b>not observed</b> is treated as an ordinary
          working day in payroll (no holiday pay or premium).
          {!isSuper && " Your additions, edits and removals take effect after a super admin approves them."}
        </p>
      </div>
      {notice && <p className="notice">{String(notice)}</p>}
      {error && <p className="error">{String(error)}</p>}

      {requests.length > 0 && (
        <section className="space-y-2">
          <h2 className="h2">Waiting for approval ({requests.length})</h2>
          {requests.map((r) => <HolidayRequestCard key={r.id} r={r} isSuper={isSuper} back={back} />)}
        </section>
      )}

      <div className="flex flex-wrap items-end gap-3">
        <form className="flex items-end gap-2">
          <div>
            <label className="label" htmlFor="year">Year</label>
            <select className="input" id="year" name="year" defaultValue={year}>
              {years.map((v) => <option key={v} value={v}>{v}</option>)}
            </select>
          </div>
          <button className="btn-secondary">Show</button>
        </form>
        <form action={importHolidays}>
          <input type="hidden" name="year" value={year} />
          <button className="btn" title={`Source: ${HOLIDAY_SOURCE.name}`}>Get {year} Philippine holidays online</button>
        </form>
        <p className="text-xs text-slate-500">
          Adds national holidays not yet on the list (from {HOLIDAY_SOURCE.name}, which follows the official proclamation; it covers this year
          and next). Existing holidays are not changed. Check dates of Eid&apos;l Fitr and Eid&apos;l Adha once proclaimed.
        </p>
      </div>

      <form action={saveHoliday.bind(null, null)} className="card grid gap-3 sm:grid-cols-5">
        <HolidayFields year={year} />
        <div className="flex items-end"><button className="btn">{isSuper ? "Add holiday" : "Request to add"}</button></div>
      </form>

      {/* Bulk actions: the checkboxes in the table belong to this form (form="bulk"). */}
      <form id="bulk" action={bulkHolidays} className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="year" value={year} />
        <SelectAll form="bulk" />
        <span className="mx-1 text-slate-300">|</span>
        <span className="text-sm text-slate-600">Selected:</span>
        <button className="btn-secondary py-1" name="op" value="observed">Mark as observed</button>
        <button className="btn-secondary py-1" name="op" value="not_observed">Mark as not observed</button>
        <button className="btn-danger py-1" name="op" value="delete">Delete</button>
        {!isSuper && <span className="text-xs text-slate-500">Sent to the super admin for approval.</span>}
      </form>

      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th className="w-8" /><th>Date</th><th>Day</th><th>Name</th><th>Type</th><th>Observed</th><th /></tr></thead>
          <tbody>
            {holidays.map((h) => (
              <tr key={h.date} className={`align-top ${h.observed === false ? "text-slate-400" : ""}`}>
                <td><input type="checkbox" form="bulk" name="dates" value={h.date} aria-label={`Select ${h.name}`} disabled={pendingFor.has(h.date)} /></td>
                <td className="whitespace-nowrap">{formatDate(h.date)}</td>
                <td>{WEEKDAYS[weekday(h.date)]}</td>
                <td>{h.name}</td>
                <td>{HOLIDAY_TYPE_LABEL[h.type]}</td>
                <td>
                  {h.observed === false
                    ? <span className="badge bg-slate-100 text-slate-600">No, working day</span>
                    : <span className="badge bg-emerald-50 text-emerald-700">Yes</span>}
                </td>
                <td className="text-right">
                  {pendingFor.has(h.date) ? (
                    <span className="text-xs text-amber-700">Change pending</span>
                  ) : (
                    <details className="relative inline-block text-left">
                      <summary className="link cursor-pointer list-none text-xs">Edit</summary>
                      <div className="absolute right-0 z-10 mt-2 w-72 space-y-2 rounded-lg border border-slate-200 bg-white p-3 text-slate-900 shadow-lg">
                        <form action={saveHoliday.bind(null, h.date)} className="space-y-2">
                          <HolidayFields h={h} year={year} />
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
            {!holidays.length && <tr><td colSpan={7} className="text-slate-500">No holidays for {year} yet. Use &quot;Get {year} Philippine holidays online&quot;.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
