"use client";
import { useState } from "react";

/** Resign / Terminate button that opens a centered warning dialog with the reason and dates. */
export default function SeparationDialog({ kind, action, name, savings, isSuper, hireDate, today }: {
  kind: "terminated" | "resigned";
  action: (formData: FormData) => Promise<void>;
  name: string;
  savings: string;
  isSuper: boolean;
  hireDate: string | null;
  today: string;
}) {
  const [open, setOpen] = useState(false);
  const term = kind === "terminated";
  return (
    <>
      <button type="button" className={term ? "btn-danger" : "btn-secondary"} onClick={() => setOpen(true)}>
        {term ? "Terminate" : "Resign"}
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true"
          onClick={(ev) => { if (ev.target === ev.currentTarget) setOpen(false); }}>
          <form action={action} className="w-full max-w-lg space-y-4 rounded-xl bg-white p-6 shadow-xl">
            <div className="flex items-start gap-3">
              <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${term ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-700"}`}>
                <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
                  <path d="M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z" />
                </svg>
              </div>
              <div>
                <h2 className="text-lg font-semibold text-slate-900">{term ? `Terminate ${name}?` : `Record resignation of ${name}?`}</h2>
                <p className="text-sm text-slate-600">
                  They are paid up to and including the {term ? "effective date" : "last day"}, plus their whole savings (₱{savings}) and
                  prorated 13th month on the final payslip. After approval the profile becomes read only.
                  {!isSuper && " The super admin approves it first."}
                </p>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label">{term ? "Date of notice" : "Date resignation was filed"}</label>
                <input className="input" type="date" name="notice_date" defaultValue={today} required />
              </div>
              <div>
                <label className="label">{term ? "Effective date *" : "Last day of work *"}</label>
                <input className="input" type="date" name="effective_date" required min={hireDate ?? undefined} autoFocus />
              </div>
              <div className="sm:col-span-2">
                <label className="label">Reason *</label>
                <textarea className="input min-h-24" name="reason" maxLength={1000} required
                  placeholder={term ? "e.g. Repeated tardiness after written warnings" : "e.g. Personal reasons / moving to another province"} />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>Cancel</button>
              <button className={term ? "btn bg-red-700" : "btn"}>
                {isSuper ? (term ? "Terminate employee" : "Record resignation") : "Send for approval"}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
