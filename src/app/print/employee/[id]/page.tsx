import { notFound } from "next/navigation";
import { employeeDepartments } from "@/lib/departments";
import { currentAdmin } from "@/lib/supabase/server";
import { formatDate, money, todayPH, WEEKDAYS } from "@/lib/format";
import { employeeName } from "@/lib/payroll";
import type { Employee } from "@/lib/types";
import DocHeader, { type BranchInfo } from "@/components/DocHeader";
import PrintButton from "@/app/print/[id]/PrintButton";
import { signedDate } from "@/lib/memos";
import { getPaper } from "@/lib/paper";

function Field({ label, value, span = 1 }: { label: string; value: React.ReactNode; span?: 1 | 2 | 3 | 4 }) {
  const cls = { 1: "", 2: "col-span-2", 3: "col-span-3", 4: "col-span-4" }[span];
  return (
    <div className={`border-b border-r border-slate-300 px-2 py-1 last:border-r-0 ${cls}`}>
      <div className="text-[9px] uppercase tracking-wider text-slate-500">{label}</div>
      <div className="line-clamp-2 min-h-[1.1rem] break-words text-[12px] font-medium">{value || "—"}</div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-2 break-inside-avoid">
      <h2 className="mb-1 bg-red-700 px-2 py-0.5 text-[11px] font-bold uppercase tracking-widest text-white">{title}</h2>
      <div className="grid grid-cols-4 border-x border-t border-slate-300">{children}</div>
    </section>
  );
}

const t12 = (t: string | null) => {
  if (!t) return "";
  const [h, m] = t.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

/** Printable 201 file (employee personnel record). */
export default async function Print201({ params }: PageProps<"/print/employee/[id]">) {
  const { id } = await params;
  const { supabase, profile, email } = await currentAdmin();
  const { data } = await supabase.from("employees").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  const e = data as Employee;
  const [{ data: media }, { data: branch }] = await Promise.all([
    supabase.from("employee_media").select("photo, signature, signature_date").eq("employee_id", id).maybeSingle(),
    supabase.from("branches").select("name, address, tin").eq("id", e.branch_id).maybeSingle(),
  ]);
  const paper = await getPaper(supabase);

  return (
    <div className="mx-auto max-w-[216mm] bg-white text-black print:max-w-none">
      <style>{`@page { size: ${paper.css}; margin: 10mm; } @media print { body { background: white; } .one-page { height: ${Math.floor(paper.heightMm - 22)}mm; } }`}</style>
      <div className="flex items-center justify-between p-4 print:hidden">
        <p className="text-sm text-slate-600">
          201 file of {employeeName(e)}. Prints on one {paper.label} page, verified by you{profile.name ? ` (${profile.name})` : ""} with today&apos;s date.
          {!profile.signature && <> Add your name and signature in <a className="link" href="/settings">Settings</a> to sign it.</>}
        </p>
        <PrintButton />
      </div>

      {/* Fixed to one page (paper height less margins): long text is clipped, signatures stay at the bottom. */}
      <div className="one-page flex flex-col p-6 print:overflow-hidden print:p-0">
        <div className="min-h-0 flex-1 overflow-hidden">
        <DocHeader branch={branch as BranchInfo} title="EMPLOYEE 201 FILE" />

        <div className="mb-2 flex items-start gap-4 p-0.5">
          <div className="min-w-0 flex-1">
            <div className="text-[10px] uppercase tracking-wider text-slate-500">Employee name</div>
            <div className="line-clamp-2 break-words text-lg font-bold leading-tight">{e.last_name.toUpperCase()}, {e.first_name} {e.middle_name ?? ""}</div>
            <div className="mb-1.5 text-[12px]">Employee no. <b>{e.employee_no}</b> · Status: <b className="capitalize">{e.status}</b></div>
            <Section title="Personal information">
              <Field label="Birth date" value={formatDate(e.birth_date)} />
              <Field label="Gender" value={e.gender} />
              <Field label="Civil status" value={e.civil_status} />
              <Field label="Phone" value={e.phone} />
              <Field label="Address" value={e.address} span={4} />
            </Section>
          </div>
          {/* 2 x 2 inch photo box */}
          <div className="relative mr-px mb-px flex h-[2in] w-[2in] shrink-0 items-center justify-center overflow-hidden">
            {media?.photo
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={media.photo} alt="2x2 photo" className="h-full w-full object-cover" />
              : <span className="text-center text-[10px] text-slate-400">Attach 2x2<br />photo here</span>}
            {/* Border drawn inside the box, on top of the photo, so it can't be clipped at the page edge. */}
            <div className="pointer-events-none absolute inset-0 border-2 border-black" />
          </div>
        </div>

        <Section title="Employment">
          <Field label="Position" value={e.position} />
          <Field label="Department" value={employeeDepartments(e).join(" + ") || null} />
          <Field label="Date hired" value={formatDate(e.hire_date)} />
          <Field label="Date separated" value={formatDate(e.separation_date)} />
          <Field label="Email" value={e.email} span={4} />
          <Field label="Day rate" value={`₱${money(e.daily_rate)} per day`} />
          <Field label="Schedule" value={`${t12(e.shift_start)} to ${t12(e.shift_end)} · rest day ${WEEKDAYS[e.rest_day]}`} span={3} />
        </Section>

        <Section title="Government numbers">
          <Field label="SSS no." value={e.sss_no} />
          <Field label="PhilHealth no." value={e.philhealth_no} />
          <Field label="Pag-IBIG no." value={e.pagibig_no} />
          <Field label="TIN" value={e.tin} />
        </Section>

        <Section title="In case of emergency">
          <Field label="Contact person" value={e.emergency_contact_name} span={2} />
          <Field label="Contact number" value={e.emergency_contact_phone} span={2} />
        </Section>

        {e.notes && (
          <Section title="Remarks">
            <div className="col-span-4 line-clamp-4 whitespace-pre-wrap break-words border-b border-slate-300 px-2 py-1 text-[12px]">{e.notes}</div>
          </Section>
        )}

        </div>
        <p className="mt-3 text-[10px] italic text-slate-600">
          I certify that the information above is true and correct, and I will inform the company of any changes.
        </p>
        <div className="mt-2 grid grid-cols-2 gap-10 text-center text-[11px]">
          <div>
            <div className="flex h-16 items-end justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {media?.signature && <img src={media.signature} alt="Employee signature" className="max-h-16 max-w-full object-contain" />}
            </div>
            <div className="border-t border-black pt-1 font-semibold">{e.first_name} {e.last_name}</div>
            <div>Employee signature over printed name</div>
            <div>Date signed: {media?.signature_date ? signedDate(media.signature_date) : "______________"}</div>
          </div>
          <div>
            {/* Whoever prints signs as HR / Manager, with their saved name and signature (Settings). */}
            <div className="flex h-16 items-end justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {profile.signature && <img src={profile.signature} alt="HR / Manager signature" className="max-h-16 max-w-full object-contain" />}
            </div>
            <div className="border-t border-black pt-1 font-semibold">{profile.name ?? email ?? "\u00a0"}</div>
            <div>Verified by{profile.position ? ` · ${profile.position}` : ""}</div>
            <div>Date: {signedDate(new Date().toISOString())}</div>
          </div>
        </div>
        <div className="mt-2 text-right text-[9px] text-slate-400">Printed {formatDate(todayPH())}</div>
      </div>
    </div>
  );
}
