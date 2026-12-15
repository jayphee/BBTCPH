import Link from "next/link";
import { requireAdmin } from "@/lib/supabase/server";
import { signOut } from "../login/actions";

const NAV = [
  { href: "/", label: "Dashboard" },
  { href: "/employees", label: "Employees" },
  { href: "/attendance", label: "Attendance" },
  { href: "/leave", label: "Leave" },
  { href: "/deductions", label: "Loans & deductions" },
  { href: "/payroll", label: "Payroll" },
  { href: "/holidays", label: "Holidays" },
];

export default async function AppLayout({ children }: LayoutProps<"/">) {
  await requireAdmin();
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="border-b border-slate-200 bg-white md:w-56 md:border-b-0 md:border-r print:hidden">
        <div className="px-4 py-4 text-lg font-semibold text-emerald-800">BTTC Payroll</div>
        <nav className="flex flex-wrap gap-1 px-2 pb-2 md:flex-col">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="rounded px-3 py-2 text-sm text-slate-700 hover:bg-slate-100">
              {n.label}
            </Link>
          ))}
          <form action={signOut}>
            <button className="w-full rounded px-3 py-2 text-left text-sm text-slate-500 hover:bg-slate-100">Sign out</button>
          </form>
        </nav>
      </aside>
      <main className="flex-1 p-4 md:p-6">{children}</main>
    </div>
  );
}
