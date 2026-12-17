import { getPaper } from "@/lib/paper";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/supabase/server";
import { formatDate, memoNo } from "@/lib/format";
import type { Employee, Memo } from "@/lib/types";
import DocHeader, { type BranchInfo } from "@/components/DocHeader";
import MemoPrintButton from "./MemoPrintButton";
import { signedDate } from "@/lib/memos";

/** Printable memorandum with signature blocks. */
export default async function PrintMemo({ params }: PageProps<"/print/memo/[id]">) {
  const { id } = await params;
  const supabase = await requireAdmin();
  const paper = await getPaper(supabase);
  const { data } = await supabase.from("memos").select("*, employees(*)").eq("id", id).maybeSingle();
  if (!data) notFound();
  const m = data as Memo & { employees: Employee };
  const e = m.employees;
  const { data: branch } = await supabase.from("branches").select("name, address, tin").eq("id", e.branch_id).maybeSingle();
  if (m.status === "pending" || m.status === "rejected") {
    return (
      <main className="mx-auto max-w-lg p-8 text-center">
        <h1 className="h1">Not approved yet</h1>
        <p className="mt-2 text-slate-600">A memo can be printed after a super admin approves it.</p>
      </main>
    );
  }

  return (
    <div className="mx-auto max-w-[216mm] bg-white text-black print:max-w-none">
      <style>{`@page { size: ${paper.css}; margin: 15mm; } @media print { body { background: white; } }`}</style>
      <div className="flex items-center justify-between p-4 print:hidden">
        <p className="text-sm text-slate-600">Memo {memoNo(m.memo_no, m.memo_date)}. Prints on {paper.label}.</p>
        <MemoPrintButton id={id} />
      </div>
      <div className="p-8 print:p-0">
        <DocHeader branch={branch as BranchInfo} title="MEMORANDUM" />
        <table className="mb-4 text-[13px]">
          <tbody>
            {[
              ["Memo no.", memoNo(m.memo_no, m.memo_date)],
              ["Date", formatDate(m.memo_date)],
              ["To", `${e.first_name} ${e.middle_name ? `${e.middle_name[0]}. ` : ""}${e.last_name}${e.position ? `, ${e.position}` : ""}`],
              ["From", `${m.issued_by_name}${m.issued_by_position ? `, ${m.issued_by_position}` : ""}`],
              ["Type", m.kind],
              ["Subject", m.subject],
            ].map(([k, v]) => (
              <tr key={k}>
                <td className="w-28 py-0.5 pr-3 align-top font-bold uppercase">{k}:</td>
                <td className={`py-0.5 ${k === "Subject" ? "font-bold" : ""}`}>{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <hr className="mb-4 border-black" />
        <div className="min-h-[90mm] whitespace-pre-wrap text-[13px] leading-relaxed">{m.body}</div>

        <div className="mt-8 grid grid-cols-3 gap-8 text-[12px]">
          {([
            ["Issued by:", m.issuer_signature, m.issued_by_name, m.issued_by_position, m.issuer_signed_at ?? m.created_at],
            ["Approved by:", m.approver_signature, m.approved_by_name, m.approved_by_position, m.approved_at],
            ["Received and acknowledged by:", m.employee_signature, `${e.first_name} ${e.last_name}`, e.position, m.acknowledged_at],
          ] as [string, string | null, string | null, string | null, string | null][]).map(([label, sig, name, pos, date]) => (
            <div key={label}>
              <div className="mb-1 text-[11px] text-slate-600">{label}</div>
              <div className="flex h-20 items-end justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {sig && <img src={sig} alt="" className="max-h-20 max-w-full object-contain" />}
              </div>
              <div className="border-t border-black pt-1 font-semibold">{name ?? ""}&nbsp;</div>
              <div className="min-h-[1rem]">{pos ?? ""}</div>
              <div>Date signed: {date ? signedDate(date) : "______________"}</div>
            </div>
          ))}
        </div>
        <div className="mt-10 text-[10px] text-slate-500">cc: 201 file</div>
      </div>
    </div>
  );
}
