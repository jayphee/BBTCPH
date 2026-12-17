import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/supabase/server";
import { formatDate, memoNo } from "@/lib/format";
import type { Employee, Memo } from "@/lib/types";
import DocHeader, { type BranchInfo } from "@/components/DocHeader";
import PrintButton from "@/app/print/[id]/PrintButton";

/** Printable memorandum with signature blocks. */
export default async function PrintMemo({ params }: PageProps<"/print/memo/[id]">) {
  const { id } = await params;
  const supabase = await requireAdmin();
  const { data } = await supabase.from("memos").select("*, employees(*)").eq("id", id).maybeSingle();
  if (!data) notFound();
  const m = data as Memo & { employees: Employee };
  const e = m.employees;
  const { data: branch } = await supabase.from("branches").select("name, address, tin").eq("id", e.branch_id).maybeSingle();

  return (
    <div className="mx-auto max-w-[210mm] bg-white text-black print:max-w-none">
      <style>{`@page { size: A4; margin: 15mm; } @media print { body { background: white; } }`}</style>
      <div className="flex items-center justify-between p-4 print:hidden">
        <p className="text-sm text-slate-600">Memo {memoNo(m.memo_no, m.memo_date)}. Prints on A4.</p>
        <PrintButton />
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

        <div className="mt-10 grid grid-cols-2 gap-12 text-[12px]">
          <div>
            <div className="mb-1 text-[11px] text-slate-600">Issued by:</div>
            <div className="flex h-16 items-end">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {m.issuer_signature && <img src={m.issuer_signature} alt="Issuer signature" className="max-h-16 max-w-full" />}
            </div>
            <div className="border-t border-black pt-1 font-semibold">{m.issued_by_name}</div>
            <div>{m.issued_by_position ?? ""}</div>
          </div>
          <div>
            <div className="mb-1 text-[11px] text-slate-600">Received and acknowledged by:</div>
            <div className="flex h-16 items-end">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {m.employee_signature && <img src={m.employee_signature} alt="Employee signature" className="max-h-16 max-w-full" />}
            </div>
            <div className="border-t border-black pt-1 font-semibold">{e.first_name} {e.last_name}</div>
            <div>Date: {m.acknowledged_at ? formatDate(m.acknowledged_at.slice(0, 10)) : "______________"}</div>
          </div>
        </div>
        <div className="mt-10 text-[10px] text-slate-500">cc: 201 file</div>
      </div>
    </div>
  );
}
