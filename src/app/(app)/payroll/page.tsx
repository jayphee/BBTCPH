import Link from "next/link";
import { requireAdmin } from "@/lib/supabase/server";
import { formatDate, runTitle, todayPH } from "@/lib/format";
import type { PayrollRun } from "@/lib/types";
import { createRun, createThirteenthRun } from "./actions";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const STATUS_CLASS = { draft: "bg-amber-100 text-amber-800", finalized: "bg-sky-100 text-sky-800", paid: "bg-emerald-100 text-emerald-800" };

export default async function PayrollPage({ searchParams }: PageProps<"/payroll">) {
  const { error } = await searchParams;
  const supabase = await requireAdmin();
  const { data } = await supabase.from("payroll_runs").select("*").order("period_start", { ascending: false });
  const [y, m, d] = todayPH().split("-").map(Number);

  return (
    <div className="space-y-4">
      <h1 className="h1">Payroll</h1>
      {error && <p className="rounded bg-red-50 p-2 text-sm text-red-700">{String(error)}</p>}
      <form action={createRun} className="card flex flex-wrap items-end gap-3">
        <div><label className="label">Month</label>
          <select className="input" name="month" defaultValue={m}>{MONTHS.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}</select>
        </div>
        <div><label className="label">Year</label><input className="input w-24" type="number" name="year" defaultValue={y} /></div>
        <div><label className="label">Payday</label>
          <select className="input" name="cutoff" defaultValue={d <= 15 ? 1 : 2}>
            <option value={1}>15th (1st to 15th)</option>
            <option value={2}>30th (16th to end of month)</option>
          </select>
        </div>
        <button className="btn">Generate payroll</button>
      </form>
      <form action={createThirteenthRun} className="card flex flex-wrap items-end gap-3">
        <div><label className="label">13th month pay for year</label><input className="input w-24" type="number" name="year" defaultValue={y} /></div>
        <div><label className="label">Pay date (by Dec 24)</label><input className="input" type="date" name="pay_date" defaultValue={`${y}-12-24`} /></div>
        <button className="btn">Generate 13th month pay</button>
        <p className="w-full text-xs text-slate-500">
          Uses the basic pay earned in this year&apos;s payrolls. For months paid before this system, add each
          employee&apos;s earlier basic salary inside the 13th month run.
        </p>
      </form>
      <div className="card overflow-x-auto p-0">
        <table className="table">
          <thead><tr><th>Period</th><th>Pay date</th><th>Status</th></tr></thead>
          <tbody>
            {((data ?? []) as PayrollRun[]).map((r) => (
              <tr key={r.id}>
                <td><Link className="text-emerald-700 hover:underline" href={`/payroll/${r.id}`}>{runTitle(r)}</Link></td>
                <td>{formatDate(r.pay_date)}</td>
                <td><span className={`badge capitalize ${STATUS_CLASS[r.status]}`}>{r.status}</span></td>
              </tr>
            ))}
            {!data?.length && <tr><td colSpan={3} className="text-slate-500">No payroll runs yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
