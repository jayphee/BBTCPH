"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export interface NavItem {
  href: string;
  label: string;
  icon: string; // SVG path data (24x24, stroke)
  badge?: number;
}

export default function NavLinks({ items }: { items: NavItem[] }) {
  const path = usePathname();
  return (
    <>
      {items.map((n) => {
        const active = n.href === "/" ? path === "/" : path.startsWith(n.href);
        return (
          <Link
            key={n.href}
            href={n.href}
            className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
              active ? "bg-red-700 text-white shadow-sm" : "text-slate-700 hover:bg-red-50 hover:text-red-800"
            }`}
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
              <path d={n.icon} />
            </svg>
            <span className="flex-1">{n.label}</span>
            {!!n.badge && (
              <span className={`rounded-full px-2 text-xs font-semibold ${active ? "bg-white text-red-700" : "bg-red-600 text-white"}`}>{n.badge}</span>
            )}
          </Link>
        );
      })}
    </>
  );
}
