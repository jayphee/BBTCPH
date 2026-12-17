import Logo from "@/components/Logo";

const COMPANY = process.env.NEXT_PUBLIC_COMPANY_NAME || "BTTC";

export type BranchInfo = { name: string; address: string; tin: string } | null;

/** Company letterhead for printed documents (201 file, memos). */
export default function DocHeader({ branch, title }: { branch: BranchInfo; title: string }) {
  return (
    <header className="mb-5 border-b-2 border-red-700 pb-3">
      <div className="flex items-end justify-between gap-4">
        <div>
          <Logo className="h-12" />
          {COMPANY !== "BTTC" && <div className="text-sm font-bold">{COMPANY}</div>}
          {branch?.address && <div className="text-xs text-slate-700">{branch.address}</div>}
          {branch?.tin && <div className="text-xs text-slate-700">TIN: {branch.tin}</div>}
        </div>
        <div className="text-right text-xs">
          {branch && <div>Branch: <b>{branch.name}</b></div>}
        </div>
      </div>
      <h1 className="mt-4 text-center text-lg font-bold tracking-[0.2em]">{title}</h1>
    </header>
  );
}
