"use client";
import { useFormStatus } from "react-dom";

/** Branch button that covers the screen with a "Switching…" message while the switch loads. */
export default function BranchButton({ name, active }: { name: string; active: boolean }) {
  const { pending } = useFormStatus();
  return (
    <>
      <button
        className={`w-full rounded-md px-2 py-1.5 text-sm font-medium transition ${
          active ? "bg-red-700 text-white shadow-sm" : "text-slate-600 hover:bg-white"
        }`}
        aria-pressed={active}
        disabled={pending}
      >
        {name}
      </button>
      {pending && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-white/70 backdrop-blur-sm" role="status" aria-live="polite">
          <div className="flex flex-col items-center gap-4 rounded-2xl bg-white px-10 py-8 shadow-2xl ring-1 ring-slate-200">
            <span className="spinner h-10 w-10 border-4" />
            <div className="text-center">
              <div className="text-lg font-semibold text-slate-900">Switching to {name}</div>
              <div className="text-sm text-slate-500">Loading {name} branch data…</div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
