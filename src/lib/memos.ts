export const MEMO_KINDS = [
  "General notice", "Reminder", "Notice to explain", "Written warning", "Final warning", "Suspension", "Commendation",
];

export type MemoStatus = "pending" | "rejected" | "approved" | "printed" | "signed";

export const MEMO_STATUS: Record<MemoStatus, { label: string; cls: string }> = {
  pending: { label: "Waiting for approval", cls: "bg-amber-100 text-amber-800" },
  rejected: { label: "Rejected", cls: "bg-red-100 text-red-800" },
  approved: { label: "Approved · to print", cls: "bg-sky-100 text-sky-800" },
  printed: { label: "Printed · waiting for signature", cls: "bg-violet-100 text-violet-800" },
  signed: { label: "Signed", cls: "bg-green-100 text-green-800" },
};

export const MEMO_STEPS: { key: MemoStatus; label: string }[] = [
  { key: "pending", label: "Created" },
  { key: "approved", label: "Approved" },
  { key: "printed", label: "Printed" },
  { key: "signed", label: "Signed by employee" },
];

export const signedDate = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString("en-PH", { timeZone: "Asia/Manila", year: "numeric", month: "short", day: "numeric" }) : "";
