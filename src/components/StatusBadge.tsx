const STYLES: Record<string, [string, string]> = {
  draft: ["Draft", "bg-amber-100 text-amber-800"],
  submitted: ["Waiting for approval", "bg-sky-100 text-sky-800"],
  finalized: ["Approved", "bg-green-100 text-green-800"],
  paid: ["Released", "bg-slate-200 text-slate-700"],
  pending: ["Pending approval", "bg-sky-100 text-sky-800"],
  approved: ["Approved", "bg-green-100 text-green-800"],
  rejected: ["Rejected", "bg-red-100 text-red-800"],
};

export default function StatusBadge({ status }: { status: string }) {
  const [label, cls] = STYLES[status] ?? [status, "bg-slate-100 text-slate-700"];
  return <span className={`badge ${cls}`}>{label}</span>;
}
