import { currentAdmin } from "@/lib/supabase/server";
import { Suspense } from "react";
import Logo from "@/components/Logo";
import BranchSwitcher from "@/components/BranchSwitcher";
import IdleLogout from "@/components/IdleLogout";
import NavProgress from "@/components/NavProgress";
import Sounds, { SoundToggle } from "@/components/Sounds";
import NavLinks, { type NavItem } from "@/components/NavLinks";
import { signOut } from "../login/actions";

const ICONS = {
  home: "M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10",
  people: "M16 20v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2M9 10a4 4 0 100-8 4 4 0 000 8zM22 20v-2a4 4 0 00-3-3.9M16 2.1a4 4 0 010 7.8",
  clock: "M12 22a10 10 0 100-20 10 10 0 000 20zM12 6v6l4 2",
  calendar: "M3 5h18v16H3zM16 3v4M8 3v4M3 10h18",
  coins: "M12 3c4.4 0 8 1.3 8 3s-3.6 3-8 3-8-1.3-8-3 3.6-3 8-3zM4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6",
  payroll: "M4 4h16v16H4zM8 9h8M8 13h8M8 17h5",
  check: "M9 12l2 2 4-4M12 22a10 10 0 100-20 10 10 0 000 20z",
  flag: "M4 22V4M4 4h13l-2 4 2 4H4",
  report: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  wallet: "M3 7h15a3 3 0 013 3v8a3 3 0 01-3 3H5a2 2 0 01-2-2V7zM3 7l12-4v4M16 14h2",
  memo: "M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9l-6-6zM14 3v6h6M8 13h8M8 17h5",
  gear: "M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z",
};

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const { supabase, email, isSuper, branch, branches } = await currentAdmin();
  const [{ count: reqs }, { count: runs }, { count: hreqs }, { data: idle }, { count: mreqs }, { count: sreqs }] = await Promise.all([
    supabase.from("employee_requests").select("*", { count: "exact", head: true }).eq("status", "pending"),
    supabase.from("payroll_runs").select("*", { count: "exact", head: true }).eq("status", "submitted"),
    supabase.from("holiday_requests").select("*", { count: "exact", head: true }).eq("status", "pending"),
    supabase.from("app_settings").select("idle_logout_minutes").maybeSingle(),
    supabase.from("memos").select("*", { count: "exact", head: true }).eq("status", "pending"),
    supabase.from("separations").select("*", { count: "exact", head: true }).eq("status", "pending"),
  ]);
  const nav: NavItem[] = [
    { href: "/", label: "Dashboard", icon: ICONS.home },
    { href: "/attendance", label: "Attendance", icon: ICONS.clock },
    { href: "/employees", label: "Employees", icon: ICONS.people },
    { href: "/payroll", label: "Payroll", icon: ICONS.payroll },
    { href: "/approvals", label: "Approvals", icon: ICONS.check, badge: (reqs ?? 0) + (runs ?? 0) + (hreqs ?? 0) + (mreqs ?? 0) + (sreqs ?? 0) },
    { href: "/memos", label: "Memos", icon: ICONS.memo },
    { href: "/reports", label: "Reports", icon: ICONS.report },
    { href: "/leave", label: "Leave", icon: ICONS.calendar },
    { href: "/deductions", label: "Loans & deductions", icon: ICONS.coins },
    { href: "/savings", label: "Savings", icon: ICONS.wallet },
    { href: "/holidays", label: "Holidays", icon: ICONS.flag },
    { href: "/settings", label: "Settings", icon: ICONS.gear },
  ];
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <Suspense><Sounds /></Suspense>
      <Suspense><NavProgress /></Suspense>
      <IdleLogout minutes={Number(idle?.idle_logout_minutes ?? 5)} />
      <aside className="flex flex-col border-b border-slate-200 bg-white md:sticky md:top-0 md:h-screen md:w-60 md:border-b-0 md:border-r print:hidden">
        <div className="px-5 pb-3 pt-5">
          <Logo className="h-14" />
          <div className="mt-1 text-xs font-medium uppercase tracking-widest text-slate-400">Payroll</div>
          <BranchSwitcher branches={branches} current={branch} isSuper={isSuper} />
        </div>
        <nav className="flex flex-1 flex-wrap gap-1 px-3 pb-3 md:flex-col md:flex-nowrap md:overflow-y-auto">
          <NavLinks items={nav} />
        </nav>
        <div className="border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
          <div className="truncate font-medium text-slate-700">{email}</div>
          <div>{isSuper ? "Super admin" : "Admin"}</div>
          <SoundToggle />
          <form action={signOut}><button className="mt-1 text-red-700 hover:underline">Sign out</button></form>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-4 md:p-8">
        <div className="mx-auto max-w-[1920px]">
          {isSuper && branch && (
            <div className="mb-3 flex justify-end print:hidden">
              <span className="badge bg-red-50 text-red-800">Viewing {branch.name} branch</span>
            </div>
          )}
          {children}
        </div>
      </main>
    </div>
  );
}
