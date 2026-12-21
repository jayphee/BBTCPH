import { currentAdmin } from "@/lib/supabase/server";
import { formatDate } from "@/lib/format";
import { uploadFingerprint } from "./actions";
import MissingPunchList from "@/components/MissingPunchList";
import { missingPunches } from "@/lib/missingPunches";

type Upload = {
  id: string; file_name: string | null; period_start: string | null; period_end: string | null; employees: number;
  added: number; skipped: number; notes: { kind: string; date: string; name: string; text: string }[];
  uploaded_by: string; uploaded_at: string;
};
const when = (iso: string) => new Date(iso).toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" });

export default async function UploadPage({ searchParams }: PageProps<"/attendance/upload">) {
  const { error, upload } = await searchParams;
  const { supabase, branch } = await currentAdmin();
  const { data } = await supabase.from("attendance_uploads").select("*").order("uploaded_at", { ascending: false }).limit(60);
  const uploads = (data ?? []) as Upload[];
  const result = upload ? uploads.find((u) => u.id === upload) : null;
  // Days from this file that still need a fix, read fresh so the list shrinks as they're fixed.
  const stillMissing = result?.period_start && result.period_end
    ? await missingPunches(supabase, result.period_start, result.period_end)
    : [];

  return (
    <div className="space-y-6">
      <div>
        <a href="/attendance" className="link text-sm">← Attendance</a>
        <h1 className="h1 mt-1">Upload attendance{branch && <span className="text-slate-400"> · {branch.name}</span>}</h1>
        <p className="text-sm text-slate-600">
          Upload the <b>Employee Attendance Record</b> (.xls) from the attendance device at the end of every day.
          The device&apos;s User ID must match the employee no. in the employee profile.
        </p>
      </div>

      {error && <p className="error whitespace-pre-wrap">{String(error)}</p>}
      {result && (
        <section className="card space-y-2 border-green-200 bg-green-50/60">
          <h2 className="h2">Upload complete</h2>
          <p className="text-sm">
            <b>{result.added}</b> day{result.added === 1 ? "" : "s"} of attendance added for {result.employees} employee{result.employees === 1 ? "" : "s"}
            {result.period_start && <> ({formatDate(result.period_start)} to {formatDate(result.period_end)})</>}.
            {result.skipped > 0 && <> <b>{result.skipped}</b> already recorded and kept unchanged.</>}
          </p>
          <Notes notes={result.notes} />
        </section>
      )}
      {result && <MissingPunchList items={stillMissing} />}

      <form action={uploadFingerprint} className="card flex flex-wrap items-end gap-3">
        <div className="min-w-64 flex-1">
          <label className="label" htmlFor="file">Attendance file (.xls)</label>
          <input className="input" id="file" name="file" type="file" accept=".xls,application/vnd.ms-excel" required />
        </div>
        <button className="btn">Upload</button>
        <ul className="w-full list-disc pl-5 text-xs text-slate-500">
          <li>Time in = first punch of the day, time out = last punch. Taps within 5 minutes count once.</li>
          <li>Uploading the same file again is safe: days that already have attendance are never overwritten.</li>
          <li>If a User ID has no matching employee, nothing is uploaded until that employee is created.</li>
        </ul>
      </form>

      <section className="card overflow-x-auto">
        <h2 className="h2 mb-2">Upload history</h2>
        <table className="table">
          <thead><tr><th>Uploaded</th><th>By</th><th>File</th><th>Covers</th><th className="num">Added</th><th className="num">Kept</th><th>Needs checking</th></tr></thead>
          <tbody>
            {uploads.map((u) => (
              <tr key={u.id} className="align-top">
                <td className="whitespace-nowrap">{when(u.uploaded_at)}</td>
                <td>{u.uploaded_by}</td>
                <td className="max-w-48 truncate">{u.file_name}</td>
                <td className="whitespace-nowrap">{u.period_start ? `${formatDate(u.period_start)} – ${formatDate(u.period_end)}` : "—"}</td>
                <td className="num">{u.added}</td>
                <td className="num">{u.skipped}</td>
                <td>
                  {u.notes.some((n) => n.kind === "check")
                    ? <details><summary className="link cursor-pointer text-xs">{u.notes.filter((n) => n.kind === "check").length} day(s)</summary><Notes notes={u.notes.filter((n) => n.kind === "check")} /></details>
                    : <span className="text-xs text-slate-400">None</span>}
                </td>
              </tr>
            ))}
            {!uploads.length && <tr><td colSpan={7} className="text-slate-500">No uploads yet.</td></tr>}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function Notes({ notes }: { notes: Upload["notes"] }) {
  const check = notes.filter((n) => n.kind === "check");
  const absent = notes.filter((n) => n.kind === "absent");
  if (!check.length && !absent.length) return null;
  return (
    <div className="space-y-2 text-sm">
      {check.length > 0 && (
        <div>
          <div className="font-medium text-amber-800">Check these days (missing time in or out):</div>
          <ul className="mt-1 space-y-0.5">
            {check.map((n, i) => <li key={i}>{formatDate(n.date)} · {n.name} · {n.text}</li>)}
          </ul>
        </div>
      )}
      {absent.length > 0 && (
        <details>
          <summary className="cursor-pointer font-medium text-slate-700">
            Marked absent: {absent.length} working day(s) with no time in or out
          </summary>
          <ul className="mt-1 space-y-0.5">
            {absent.map((n, i) => <li key={i}>{formatDate(n.date)} · {n.name}</li>)}
          </ul>
        </details>
      )}
    </div>
  );
}
