import type { Branch } from "@/lib/supabase/server";
import { switchBranch } from "@/app/(app)/branch-actions";
import BranchButton from "./BranchButton";

/** Super admins pick the branch to view; admins see the branch they are assigned to. */
export default function BranchSwitcher({ branches, current, isSuper }: { branches: Branch[]; current: Branch | null; isSuper: boolean }) {
  if (!isSuper) {
    return (
      <div className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800">
        <span className="text-red-600/70">Branch</span>
        <div className="text-sm font-semibold">{current?.name ?? "Not assigned"}</div>
      </div>
    );
  }
  return (
    <div className="mt-3">
      <div className="mb-1 text-[10px] font-medium uppercase tracking-widest text-slate-400">Branch</div>
      <div className="flex rounded-lg bg-slate-100 p-1">
        {branches.map((b) => (
          <form key={b.id} action={switchBranch.bind(null, b.id)} className="flex-1">
            <BranchButton name={b.name} active={b.id === current?.id} />
          </form>
        ))}
      </div>
    </div>
  );
}
