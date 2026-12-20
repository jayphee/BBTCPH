import { notFound } from "next/navigation";
import { currentAdmin } from "@/lib/supabase/server";
import { getPaper } from "@/lib/paper";
import { formatDate, money, todayPH } from "@/lib/format";
import type { Employee, Separation } from "@/lib/types";
import DocHeader, { type BranchInfo } from "@/components/DocHeader";
import PrintButton from "@/app/print/[id]/PrintButton";

/* eslint-disable @next/next/no-img-element */
function Signature({ img, name, position, caption, date }: { img: string | null; name: string | null; position: string | null; caption: string; date?: string | null }) {
  return (
    <div className="w-64">
      <div className="text-[12px]">{caption}</div>
      <div className="flex h-16 items-end justify-center">{img && <img src={img} alt="" className="max-h-16 max-w-full object-contain" />}</div>
      <div className="border-t border-black pt-1 text-center text-[13px] font-semibold uppercase">{name ?? "\u00a0"}</div>
      <div className="text-center text-[12px]">{position ?? ""}</div>
      {date && <div className="text-center text-[11px] text-slate-600">{date}</div>}
    </div>
  );
}

/** Termination letter (or resignation acceptance), signed by the approving super admin and the admin printing it. */
export default async function SeparationLetter({ params }: PageProps<"/print/separation/[id]">) {
  const { id } = await params;
  const { supabase, profile, email } = await currentAdmin();
  const paper = await getPaper(supabase);
  const { data } = await supabase.from("separations").select("*, employees(*)").eq("id", id).maybeSingle();
  if (!data) notFound();
  const s = data as Separation & { employees: Employee };
  const e = s.employees;
  if (s.status !== "approved") {
    return (
      <main className="mx-auto max-w-lg p-8 text-center">
        <h1 className="h1">Not approved yet</h1>
        <p className="mt-2 text-slate-600">The letter can be printed after a super admin approves it.</p>
      </main>
    );
  }
  const { data: branch } = await supabase.from("branches").select("name, address, tin").eq("id", e.branch_id).maybeSingle();
  const name = `${e.first_name} ${e.middle_name ? `${e.middle_name[0]}. ` : ""}${e.last_name}`;
  const term = s.kind === "terminated";
  const savings = Number(s.savings_at_approval ?? 0);

  return (
    <div className="mx-auto max-w-[216mm] bg-white text-black print:max-w-none">
      <style>{`@page { size: ${paper.css}; margin: 14mm; } @media print { body { background: white; } }`}</style>
      <div className="flex items-center justify-between p-4 print:hidden">
        <p className="text-sm text-slate-600">{term ? "Termination letter" : "Resignation acceptance"} for {name}. Prints on {paper.label}.</p>
        <PrintButton />
      </div>
      <div className="p-10 text-[13px] leading-relaxed print:p-0">
        <DocHeader branch={branch as BranchInfo} title={term ? "NOTICE OF TERMINATION" : "ACCEPTANCE OF RESIGNATION"} />
        <p className="mt-2">{formatDate(todayPH())}</p>
        <div className="mt-4">
          <div className="font-semibold uppercase">{name}</div>
          <div>{e.position ?? ""}{e.department ? `, ${e.department}` : ""}</div>
          <div>Employee No. {e.employee_no}</div>
          {e.address && <div>{e.address}</div>}
        </div>
        <p className="mt-6">Dear {e.gender === "Female" ? "Ms." : e.gender === "Male" ? "Mr." : ""} {e.last_name},</p>
        {term ? (<>
          <p className="mt-3">
            This is to formally inform you that your employment with the company as <b>{e.position ?? "employee"}</b> is
            terminated effective <b>{formatDate(s.effective_date)}</b>.
          </p>
          <p className="mt-3">The reason for this decision is as follows:</p>
          <p className="mt-2 whitespace-pre-wrap rounded border border-slate-300 p-3">{s.reason}</p>
        </>) : (<>
          <p className="mt-3">
            We acknowledge receipt of your resignation dated <b>{formatDate(s.notice_date)}</b> and accept it. Your last day of
            work as <b>{e.position ?? "employee"}</b> is <b>{formatDate(s.effective_date)}</b>.
          </p>
          <p className="mt-3">Reason stated: <span className="whitespace-pre-wrap">{s.reason}</span></p>
        </>)}
        <p className="mt-3">
          You will be paid your salary up to and including {formatDate(s.effective_date)} on the regular payday for that period.
          {savings > 0 && <> Your savings of <b>₱{money(savings)}</b> will be released in full with your final pay.</>}
          {" "}Please return all company property in your possession and coordinate with the office for your clearance.
        </p>
        <p className="mt-3">{term ? "We thank you for your service to the company." : "We thank you for your service and wish you success in your future endeavors."}</p>

        <div className="mt-6 flex flex-wrap justify-between gap-8 break-inside-avoid">
          <Signature caption="Approved by:" img={s.approver_signature} name={s.approver_name ?? s.reviewed_by} position={s.approver_position}
            date={s.reviewed_at ? `Approved ${formatDate(s.reviewed_at.slice(0, 10))}` : null} />
          <Signature caption="Prepared and issued by:" img={profile.signature} name={profile.name ?? email} position={profile.position}
            date={`Printed ${formatDate(todayPH())}`} />
        </div>
        <div className="mt-6 w-72 break-inside-avoid">
          <div className="text-[12px]">Received by:</div>
          <div className="h-10" />
          <div className="border-t border-black pt-1 text-center text-[13px] font-semibold uppercase">{name}</div>
          <div className="text-center text-[12px]">Signature over printed name / Date</div>
        </div>
      </div>
    </div>
  );
}
