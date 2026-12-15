import { requireAdmin } from "@/lib/supabase/server";
import { formatDate, WEEKDAYS } from "@/lib/format";
import { weekday } from "@/lib/payroll";
import type { Holiday } from "@/lib/types";
import { addHoliday, deleteHoliday } from "./actions";

const TYPE_LABEL = { regular: "Regular holiday", special: "Special non-working day", double: "Double holiday" };

export default async function HolidaysPage() {
  const supabase = await requireAdmin();
  const { data } = await supabase.from("holidays").select("*").order("date");
  return (
    <div className="space-y-4">
      <h1 className="h1">Holidays</h1>
      <p className="text-sm text-slate-600">
        Holiday pay uses this list. Add Eid&apos;l Fitr, Eid&apos;l Adha and any local holidays once they are proclaimed.
      </p>
      <form action={addHoliday} className="card grid gap-3 sm:grid-cols-4">
        <div><label className="label">Date</label><input className="input" type="date" name="date" required /></div>
        <div><label className="label">Name</label><input className="input" name="name" required /></div>
        <div>
          <label className="label">Type</label>
          <select className="input" name="type">
            {Object.entries(TYPE_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
        <div className="flex items-end"><button className="btn">Add holiday</button></div>
      </form>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Date</th><th>Day</th><th>Name</th><th>Type</th><th /></tr></thead>
          <tbody>
            {((data ?? []) as Holiday[]).map((h) => (
              <tr key={h.date}>
                <td>{formatDate(h.date)}</td>
                <td>{WEEKDAYS[weekday(h.date)]}</td>
                <td>{h.name}</td>
                <td>{TYPE_LABEL[h.type]}</td>
                <td><form action={deleteHoliday.bind(null, h.date)}><button className="text-xs text-red-600 hover:underline">Remove</button></form></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
