import Link from "next/link";
import { notFound } from "next/navigation";
import { currentAdmin } from "@/lib/supabase/server";
import { formatDate, memoNo } from "@/lib/format";
import { employeeName } from "@/lib/payroll";
import { MEMO_STATUS, MEMO_STEPS, signedDate } from "@/lib/memos";
import type { Employee, Memo } from "@/lib/types";
import ConfirmDelete from "@/components/ConfirmDelete";
import { deleteMemo, markSignedByEmployee, reviewMemo } from "../actions";

const ORDER = { pending: 0, rejected: 0, approved: 1, printed: 2, signed: 3 } as const;
const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-PH", { timeZone: "Asia/Manila" }) : "");

function Sig({ src, name, position, date, label }: { src: string | null; name: string | null; position?: string | null; date: string | null; label: string }) {
  return (
    <div className="text-sm">
      <div className="text-xs text-slate-500">{label}</div>
      <div className="flex h-20 items-end">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {src ? <img src={src} alt={`${label} signature`} className="max-h-20 max-w-[240px] object-contain" /> : <span className="text-xs text-slate-400">Not signed yet</span>}
      </div>
      <div className="border-t border-slate-300 pt-1 font-semibold">{name ?? "—"}</div>
      {position && <div className="text-slate-500">{position}</div>}
      {date && <div className="text-xs text-slate-500">Signed {signedDate(date)}</div>}
    </div>
  );
}

export default async function MemoPage({ params, searchParams }: PageProps<"/memos/[id]">) {
  const { id } = await params;
  const { notice, error } = await searchParams;
  const { supabase, isSuper } = await currentAdmin();
  const { data } = await supabase.from("memos").select("*, employees(*)").eq("id", id).maybeSingle();
  if (!data) notFound();
  const m = data as Memo & { employees: Employee };
  const { data: media } = await supabase.from("employee_media").select("signature").eq("employee_id", m.employee_id).maybeSingle();
  const step = ORDER[m.status];
  const printable = ["approved", "printed", "signed"].includes(m.status);
  const stepTime = [m.created_at, m.approved_at, m.printed_at, m.acknowledged_at];

  return (
    <div className="space-y-4">
      <Link href="/memos" className="link text-sm">← All memos</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="h1">{m.subject}</h1>
          <p className="text-sm text-slate-600">
            Memo {memoNo(m.memo_no, m.memo_date)} · {m.kind} · {formatDate(m.memo_date)} · to{" "}
            <Link className="link" href={`/employees/${m.employee_id}`}>{employeeName(m.employees)}</Link>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {printable && <Link className="btn" href={`/print/memo/${id}`} target="_blank">Print memo</Link>}
          {isSuper && (
            <ConfirmDelete action={deleteMemo.bind(null, id)} label="Delete memo" title="Delete this memo?"
              warning={<>This permanently removes the memo from the employee&apos;s record.</>} />
          )}
        </div>
      </div>
      {notice && <p className="notice">{String(notice)}</p>}
      {error && <p className="error">{String(error)}</p>}

      {/* Progress */}
      <section className="card">
        {m.status === "rejected" ? (
          <p className="text-sm"><span className={`badge ${MEMO_STATUS.rejected.cls}`}>Rejected</span> {m.review_note && <>· {m.review_note}</>}</p>
        ) : (
          <ol className="grid gap-3 sm:grid-cols-4">
            {MEMO_STEPS.map((s, i) => {
              const done = i <= step;
              const next = i === step + 1;
              return (
                <li key={s.key} className={`rounded-lg border p-3 text-sm ${done ? "border-green-200 bg-green-50" : next ? "border-amber-300 bg-amber-50" : "border-slate-200"}`}>
                  <div className="flex items-center gap-2 font-semibold">
                    <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs text-white ${done ? "bg-green-600" : next ? "bg-amber-500" : "bg-slate-300"}`}>{done ? "✓" : i + 1}</span>
                    {s.label}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    {done ? fmt(stepTime[i]) : next ? (i === 1 ? "Waiting for super admin approval" : i === 2 ? "Waiting to be printed" : "Waiting for the employee's signature") : ""}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        {isSuper && m.status === "pending" && (
          <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
            <form action={reviewMemo.bind(null, id, true, `/memos/${id}`)}><button className="btn" data-sound="approve">Approve memo</button></form>
            <form action={reviewMemo.bind(null, id, false, `/memos/${id}`)} className="flex gap-2">
              <input className="input w-60" name="note" placeholder="Reason (optional)" />
              <button className="btn-secondary">Reject</button>
            </form>
          </div>
        )}
        {(m.status === "approved" || m.status === "printed") && (
          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4 text-sm">
            {m.status === "approved" && <span>Print the memo and give it to the employee. It moves to &quot;Printed&quot; when you press Print.</span>}
            {m.status === "printed" && <span>Once {m.employees.first_name} has signed the paper copy:</span>}
            {media?.signature ? (
              <form action={markSignedByEmployee.bind(null, id)}>
                <button className="btn-secondary">Mark as signed by employee</button>
              </form>
            ) : (
              <span className="text-amber-700">
                Add {m.employees.first_name}&apos;s signature on their <Link className="link" href={`/employees/${m.employee_id}?edit=1`}>profile</Link> to record it here.
              </span>
            )}
          </div>
        )}
      </section>

      <section className="card space-y-4">
        <p className="whitespace-pre-wrap text-sm leading-relaxed">{m.body}</p>
        <div className="grid gap-6 border-t border-slate-100 pt-4 sm:grid-cols-3">
          <Sig label="Issued by" src={m.issuer_signature} name={m.issued_by_name} position={m.issued_by_position} date={m.issuer_signed_at ?? m.created_at} />
          <Sig label="Approved by" src={m.approver_signature} name={m.approved_by_name} position={m.approved_by_position} date={m.approved_at} />
          <Sig label="Received by employee" src={m.employee_signature} name={employeeName(m.employees)} date={m.acknowledged_at} />
        </div>
        <p className="text-xs text-slate-400">
          Recorded by {m.created_by}{m.printed_by && ` · printed by ${m.printed_by}`}{m.signed_marked_by && ` · signature recorded by ${m.signed_marked_by}`}
        </p>
      </section>
    </div>
  );
}
