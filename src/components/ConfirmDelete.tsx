"use client";
import { useEffect, useState } from "react";

const WAIT_SECONDS = 10;

/**
 * A delete button that opens a warning dialog. The final Delete button only unlocks
 * after a 10-second countdown, to prevent accidental deletions.
 */
export default function ConfirmDelete({
  action,
  label,
  title,
  warning,
  small = false,
}: {
  action: () => Promise<void>;
  label: string;
  title: string;
  warning: React.ReactNode;
  small?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [left, setLeft] = useState(WAIT_SECONDS);

  useEffect(() => {
    if (!open || left <= 0) return;
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [open, left]);

  return (
    <>
      <button
        type="button"
        className={small ? "text-xs font-medium text-red-600 hover:underline" : "btn-danger"}
        onClick={() => { setLeft(WAIT_SECONDS); setOpen(true); }}
      >
        {label}
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-700">
                <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
                  <path d="M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z" />
                </svg>
              </div>
              <div className="space-y-2">
                <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
                <div className="text-sm text-slate-600">{warning}</div>
                <p className="text-sm font-medium text-red-700">This cannot be undone.</p>
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>Cancel</button>
              <form action={action}>
                <button className="btn bg-red-700 disabled:cursor-not-allowed disabled:bg-red-300" disabled={left > 0}>
                  {left > 0 ? `Delete (wait ${left}s)` : "Delete permanently"}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
