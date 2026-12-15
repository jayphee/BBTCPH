/** Small note shown under a field that the current user cannot change. */
export default function LockNote({ text = "Only a super admin can change this." }: { text?: string }) {
  return (
    <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
      <svg viewBox="0 0 20 20" className="h-3 w-3 shrink-0" fill="currentColor" aria-hidden>
        <path fillRule="evenodd" d="M10 2a4 4 0 0 0-4 4v2H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V9a1 1 0 0 0-1-1h-1V6a4 4 0 0 0-4-4Zm2 6V6a2 2 0 1 0-4 0v2h4Z" clipRule="evenodd" />
      </svg>
      {text}
    </p>
  );
}
