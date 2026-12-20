"use client";
import { useState } from "react";

/** A button that opens a centered warning dialog; the action runs only after the user confirms. */
export default function ConfirmAction({ action, label, title, warning, confirmLabel, className = "btn-secondary", buttonTitle, fields }: {
  action: (form: FormData) => Promise<void>;
  /** Extra inputs shown in the dialog and sent with the confirmation. */
  fields?: React.ReactNode;
  label: string;
  title: string;
  warning: React.ReactNode;
  confirmLabel: string;
  className?: string;
  buttonTitle?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} title={buttonTitle} onClick={() => setOpen(true)}>{label}</button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true"
          onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
          <div className="w-full max-w-md rounded-xl bg-white p-6 text-left text-slate-900 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700">
                <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
                  <path d="M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z" />
                </svg>
              </div>
              <div className="space-y-2">
                <h2 className="text-lg font-semibold">{title}</h2>
                <div className="text-sm text-slate-600">{warning}</div>
              </div>
            </div>
            <form action={action}>
              {fields && <div className="mt-4">{fields}</div>}
              <div className="mt-6 flex justify-end gap-2">
                <button type="button" className="btn-secondary" autoFocus onClick={() => setOpen(false)}>Go back</button>
                <button className="btn">{confirmLabel}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
