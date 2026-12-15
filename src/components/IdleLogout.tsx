"use client";
import { useEffect, useRef, useState } from "react";
import { signOutIdle } from "@/app/login/actions";

const KEY = "bttc-last-activity";
const WARN_SECONDS = 30;
const EVENTS = ["mousemove", "mousedown", "keydown", "scroll", "touchstart", "wheel"] as const;

/** Signs the user out after `minutes` without activity in any open tab, with a 30-second warning first. */
export default function IdleLogout({ minutes }: { minutes: number }) {
  const [left, setLeft] = useState<number | null>(null);
  const lastWrite = useRef(0);
  const done = useRef(false);

  useEffect(() => {
    const limit = Math.max(1, minutes) * 60_000;
    const touch = () => {
      const now = Date.now();
      if (now - lastWrite.current < 2000) return;
      lastWrite.current = now;
      try { localStorage.setItem(KEY, String(now)); } catch {}
    };
    const last = () => {
      try { return Number(localStorage.getItem(KEY)) || Date.now(); } catch { return lastWrite.current || Date.now(); }
    };
    lastWrite.current = 0;
    touch();
    for (const e of EVENTS) window.addEventListener(e, touch, { passive: true });
    const timer = setInterval(() => {
      const remaining = Math.ceil((limit - (Date.now() - last())) / 1000);
      if (remaining <= 0 && !done.current) {
        done.current = true;
        void signOutIdle();
      }
      setLeft(remaining <= WARN_SECONDS ? Math.max(0, remaining) : null);
    }, 1000);
    return () => {
      clearInterval(timer);
      for (const e of EVENTS) window.removeEventListener(e, touch);
    };
  }, [minutes]);

  if (left === null) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 print:hidden" role="alertdialog" aria-live="assertive">
      <div className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-6 text-center shadow-2xl">
        <h2 className="text-lg font-semibold">Still there?</h2>
        <p className="text-sm text-slate-600">
          You&apos;ll be signed out in <b className="tabular-nums">{left}</b> second{left === 1 ? "" : "s"} because of inactivity.
        </p>
        <button
          className="btn w-full justify-center"
          onClick={() => {
            lastWrite.current = 0;
            try { localStorage.setItem(KEY, String(Date.now())); } catch {}
            setLeft(null);
          }}
        >
          Stay signed in
        </button>
      </div>
    </div>
  );
}
