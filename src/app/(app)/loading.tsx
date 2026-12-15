/** Shown while a page in the app loads. */
export default function Loading() {
  return (
    <div className="space-y-4" role="status" aria-live="polite">
      <div className="flex items-center gap-3 text-slate-500">
        <span className="spinner h-5 w-5 border-2" />
        <span className="text-sm">Loading…</span>
      </div>
      <div className="h-8 w-56 animate-pulse rounded-lg bg-slate-200" />
      <div className="grid gap-4 sm:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <div key={i} className="h-24 animate-pulse rounded-xl bg-slate-100" />)}
      </div>
      <div className="h-64 animate-pulse rounded-xl bg-slate-100" />
    </div>
  );
}
