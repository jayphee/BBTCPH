"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/**
 * Shows that a click registered: a red bar runs along the top of the screen while a page loads or a form saves,
 * and the button that was pressed shows a spinner.
 */
export default function NavProgress() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const [active, setActive] = useState(false);
  const safety = useRef<ReturnType<typeof setTimeout> | null>(null);

  function stop() {
    setActive(false);
    document.querySelectorAll("[data-loading]").forEach((el) => el.removeAttribute("data-loading"));
    if (safety.current) clearTimeout(safety.current);
  }

  useEffect(() => {
    const start = () => {
      setActive(true);
      if (safety.current) clearTimeout(safety.current);
      safety.current = setTimeout(stop, 20_000);
    };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement).closest("a");
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin) return;
      if (url.pathname === location.pathname && url.search === location.search) return;
      start();
    };
    // React prevents the browser's own submit for server-action forms, so don't check defaultPrevented here.
    const onSubmit = (e: SubmitEvent) => {
      (e.submitter as HTMLElement | null)?.setAttribute("data-loading", "");
      start();
    };
    const onReset = () => setTimeout(stop, 50);
    document.addEventListener("click", onClick, true);
    document.addEventListener("submit", onSubmit);
    document.addEventListener("reset", onReset, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("submit", onSubmit);
      document.removeEventListener("reset", onReset, true);
    };
  }, []);

  // A new page (or a saved form that redirects) has arrived.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => stop(), [pathname, search]);

  return (
    <div className={`pointer-events-none fixed inset-x-0 top-0 z-[70] h-1 print:hidden ${active ? "" : "hidden"}`} aria-hidden>
      <div className="nav-progress h-full bg-red-600 shadow-[0_0_8px_rgba(220,38,38,0.7)]" />
    </div>
  );
}
