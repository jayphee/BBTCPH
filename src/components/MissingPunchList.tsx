import { formatDate } from "@/lib/format";
import { missingLabel, type MissingPunch } from "@/lib/missingPunches";

/** Days with a forgotten punch: payroll can't be generated or approved until they're fixed on the Attendance page. */
export default function MissingPunchList({ items }: { items: MissingPunch[] }) {
  if (!items.length) return null;
  return (
    <div id="missing" className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900">
      <b>Payroll can&apos;t be generated or approved yet: {items.length} day{items.length === 1 ? " needs" : "s need"} fixing (missing time in or out, or department to choose).</b>{" "}
      Fix {items.length === 1 ? "it" : "them"} on the Attendance page first, then try again.
      <ul className="mt-2 space-y-1">
        {items.map((m) => (
          <li key={`${m.employee_id}|${m.date}|${m.missing}`} className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{formatDate(m.date)}</span>
            <span>{m.name}</span>
            <span className="badge bg-red-100 text-red-800">{missingLabel(m)}</span>
            <a className="link" href={`/attendance?date=${m.date}#day`}>Fix in Attendance</a>
          </li>
        ))}
      </ul>
    </div>
  );
}
