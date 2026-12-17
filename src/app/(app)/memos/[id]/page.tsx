import Link from "next/link";
import { notFound } from "next/navigation";
import { currentAdmin } from "@/lib/supabase/server";
import { formatDate, memoNo } from "@/lib/format";
import { employeeName } from "@/lib/payroll";
import type { Employee, Memo } from "@/lib/types";
import SignaturePad from "@/components/SignaturePad";
import ConfirmDelete from "@/components/ConfirmDelete";
import { acknowledgeMemo, deleteMemo } from "../actions";

export default async function MemoPage({ params, searchParams }: PageProps<"/memos/[id]">) {
  const { id } = await params;
  const { notice, error } = await searchParams;
  const { supabase, isSuper } = await currentAdmin();
  const { data } = await supabase.from("memos").select("*, employees(*)").eq("id", id).maybeSingle();
  if (!data) notFound();
  const m = data as Memo & { employees: Employee };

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
          <Link className="btn" href={`/print/memo/${id}`} target="_blank">Print memo</Link>
          {isSuper && (
            <ConfirmDelete action={deleteMemo.bind(null, id)} label="Delete memo" title="Delete this memo?"
              warning={<>This permanently removes the memo from the employee&apos;s record.</>} />
          )}
        </div>
      </div>
      {notice && <p className="notice">{String(notice)}</p>}
      {error && <p className="error">{String(error)}</p>}

      <section className="card space-y-3">
        <p className="whitespace-pre-wrap text-sm leading-relaxed">{m.body}</p>
        <div className="border-t border-slate-100 pt-3 text-sm">
          {m.issuer_signature && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={m.issuer_signature} alt="Issuer signature" className="h-14" />
          )}
          <div className="font-semibold">{m.issued_by_name}</div>
          {m.issued_by_position && <div className="text-slate-500">{m.issued_by_position}</div>}
          <div className="mt-1 text-xs text-slate-400">Recorded by {m.created_by}</div>
        </div>
      </section>

      <section className="card space-y-3">
        <h2 className="h2">Employee acknowledgement</h2>
        {m.acknowledged_at ? (
          <div className="text-sm">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {m.employee_signature && <img src={m.employee_signature} alt="Employee signature" className="h-16" />}
            <div className="font-semibold">{employeeName(m.employees)}</div>
            <div className="text-slate-500">Signed {new Date(m.acknowledged_at).toLocaleString("en-PH", { timeZone: "Asia/Manila" })}</div>
          </div>
        ) : (
          <form action={acknowledgeMemo.bind(null, id)} className="max-w-xl space-y-3">
            <p className="text-sm text-slate-600">
              Hand the device to {employeeName(m.employees)} to sign, or print the memo and have them sign on paper.
            </p>
            <SignaturePad name="employee_signature" label={`Signature of ${employeeName(m.employees)}`} height={150} />
            <button className="btn">Save employee signature</button>
          </form>
        )}
      </section>
    </div>
  );
}
