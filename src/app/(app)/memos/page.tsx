import Link from "next/link";
import { currentAdmin } from "@/lib/supabase/server";
import { formatDate, memoNo, todayPH } from "@/lib/format";
import { employeeName } from "@/lib/payroll";
import { MEMO_KINDS } from "@/lib/memos";
import type { Employee, Memo } from "@/lib/types";
import SignaturePad from "@/components/SignaturePad";
import { createMemo } from "./actions";

type Row = Pick<Memo, "id" | "memo_no" | "memo_date" | "kind" | "subject" | "issued_by_name" | "acknowledged_at" | "created_by" | "employee_id">;

export default async function MemosPage({ searchParams }: PageProps<"/memos">) {
  const { employee, notice, error, q, kind } = await searchParams;
  const { supabase, branch } = await currentAdmin();
  const [{ data: empData }, { data: memoData }] = await Promise.all([
    supabase.from("employees").select("id, employee_no, last_name, first_name, middle_name, status").order("last_name"),
    supabase.from("memos").select("id, memo_no, memo_date, kind, subject, issued_by_name, acknowledged_at, created_by, employee_id")
      .order("memo_date", { ascending: false }).order("memo_no", { ascending: false }),
  ]);
  const employees = (empData ?? []) as Employee[];
  const nameOf = new Map(employees.map((e) => [e.id, employeeName(e)]));
  const search = String(q ?? "").toLowerCase();
  const memos = ((memoData ?? []) as Row[]).filter((m) =>
    (!kind || m.kind === kind) &&
    (!search || `${nameOf.get(m.employee_id)} ${m.subject} ${m.issued_by_name}`.toLowerCase().includes(search)));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="h1">Memo issuance{branch && <span className="text-slate-400"> · {branch.name}</span>}</h1>
        <p className="text-sm text-slate-600">Issue memos to employees, sign them, print them, and keep a record of every memo.</p>
      </div>
      {notice && <p className="notice">{String(notice)}</p>}
      {error && <p className="error">{String(error)}</p>}

      <form id="new" action={createMemo} className="card grid gap-4 sm:grid-cols-6">
        <h2 className="h2 sm:col-span-6">New memo</h2>
        <div className="sm:col-span-3">
          <label className="label" htmlFor="employee_id">To (employee) *</label>
          <select className="input" id="employee_id" name="employee_id" required defaultValue={String(employee ?? "")}>
            <option value="" disabled>Choose an employee…</option>
            {employees.filter((e) => e.status === "active" || e.id === employee).map((e) => (
              <option key={e.id} value={e.id}>{employeeName(e)} ({e.employee_no})</option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-1">
          <label className="label" htmlFor="memo_date">Date *</label>
          <input className="input" id="memo_date" name="memo_date" type="date" defaultValue={todayPH()} required />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="kind">Type</label>
          <select className="input" id="kind" name="kind" defaultValue="General notice">
            {MEMO_KINDS.map((k) => <option key={k}>{k}</option>)}
          </select>
        </div>
        <div className="sm:col-span-6">
          <label className="label" htmlFor="subject">Subject *</label>
          <input className="input" id="subject" name="subject" required placeholder="e.g. Tardiness for the month of December" />
        </div>
        <div className="sm:col-span-6">
          <label className="label" htmlFor="body">Message *</label>
          <textarea className="input" id="body" name="body" rows={8} required
            placeholder="Write the memo here. Line breaks are kept when printed." />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="issued_by_name">Issued by (name) *</label>
          <input className="input" id="issued_by_name" name="issued_by_name" required />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="issued_by_position">Position</label>
          <input className="input" id="issued_by_position" name="issued_by_position" placeholder="e.g. Branch Manager" />
        </div>
        <div className="sm:col-span-6 sm:max-w-xl">
          <SignaturePad name="issuer_signature" label="Signature of the person issuing (optional)" height={140} />
        </div>
        <div className="sm:col-span-6"><button className="btn">Issue memo</button></div>
      </form>

      <section className="card space-y-3 overflow-x-auto">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="h2">All memos ({memos.length})</h2>
          <form className="flex flex-wrap gap-2">
            <input className="input w-56" name="q" defaultValue={String(q ?? "")} placeholder="Search name or subject" />
            <select className="input" name="kind" defaultValue={String(kind ?? "")}>
              <option value="">All types</option>
              {MEMO_KINDS.map((k) => <option key={k}>{k}</option>)}
            </select>
            <button className="btn-secondary">Filter</button>
          </form>
        </div>
        <table className="table">
          <thead><tr><th>No.</th><th>Date</th><th>Employee</th><th>Type</th><th>Subject</th><th>Issued by</th><th>Employee signed</th><th /></tr></thead>
          <tbody>
            {memos.map((m) => (
              <tr key={m.id}>
                <td className="whitespace-nowrap">{memoNo(m.memo_no, m.memo_date)}</td>
                <td className="whitespace-nowrap">{formatDate(m.memo_date)}</td>
                <td><Link className="link" href={`/employees/${m.employee_id}`}>{nameOf.get(m.employee_id) ?? "—"}</Link></td>
                <td>{m.kind}</td>
                <td><Link className="link" href={`/memos/${m.id}`}>{m.subject}</Link></td>
                <td>{m.issued_by_name}<div className="text-xs text-slate-400">by {m.created_by}</div></td>
                <td>{m.acknowledged_at
                  ? <span className="badge bg-green-100 text-green-800">Signed {formatDate(m.acknowledged_at.slice(0, 10))}</span>
                  : <span className="badge bg-amber-100 text-amber-800">Not yet</span>}</td>
                <td><Link className="link" href={`/print/memo/${m.id}`} target="_blank">Print</Link></td>
              </tr>
            ))}
            {!memos.length && <tr><td colSpan={8} className="text-slate-500">No memos yet.</td></tr>}
          </tbody>
        </table>
      </section>
    </div>
  );
}
