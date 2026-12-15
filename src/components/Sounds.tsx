"use client";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/**
 * Soft interface sounds made with the Web Audio API (no audio files):
 * a quiet tick on click, a two-note chime when something saves, and a short rising chord on approvals.
 * Volume is kept low, and people can switch sounds off (stored in this browser).
 */
const KEY = "bttc-sound";
let ctx: AudioContext | null = null;

function enabled() {
  try { return localStorage.getItem(KEY) !== "off"; } catch { return true; }
}

function audio() {
  if (typeof window === "undefined") return null;
  ctx ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function tone(freq: number, start: number, length: number, volume: number) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + start;
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = "sine";
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(volume, t + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
  osc.connect(gain).connect(a.destination);
  osc.start(t);
  osc.stop(t + length + 0.02);
}

export function playSound(kind: "click" | "success" | "approve") {
  if (!enabled()) return;
  (window as unknown as { __bttcSounds?: string[] }).__bttcSounds?.push(kind);
  if (kind === "click") tone(1200, 0, 0.05, 0.025);
  if (kind === "success") { tone(660, 0, 0.18, 0.04); tone(880, 0.09, 0.25, 0.04); }
  if (kind === "approve") { tone(523, 0, 0.2, 0.035); tone(659, 0.08, 0.22, 0.035); tone(784, 0.16, 0.35, 0.04); }
}

const APPROVE_TEXT = /approv|release|mark(ed)? .*paid/i;

/** Listens for clicks and finished form submissions anywhere in the app. */
export default function Sounds() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const pending = useRef<{ at: number; approve: boolean } | null>(null);

  function finish() {
    const p = pending.current;
    pending.current = null;
    if (!p) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("error")) return;
    const notice = params.get("notice") ?? "";
    playSound(p.approve || /^approved/i.test(notice) ? "approve" : "success");
  }

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const el = (e.target as HTMLElement).closest("button, a, summary, [role=button], input[type=checkbox], input[type=radio]");
      if (el && !(el as HTMLButtonElement).disabled) playSound("click");
    };
    const onSubmit = (e: SubmitEvent) => {
      const b = e.submitter as HTMLElement | null;
      const text = `${b?.dataset.sound ?? ""} ${b?.textContent ?? ""}`;
      pending.current = { at: Date.now(), approve: APPROVE_TEXT.test(text) };
    };
    const onReset = () => {
      if (pending.current && Date.now() - pending.current.at < 30_000) setTimeout(finish, 50);
    };
    document.addEventListener("click", onClick, true);
    document.addEventListener("submit", onSubmit, true);
    document.addEventListener("reset", onReset, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("submit", onSubmit, true);
      document.removeEventListener("reset", onReset, true);
    };
  }, []);

  // A server action that redirects lands here with a new URL.
  useEffect(() => {
    if (pending.current) finish();
  }, [pathname, search]);

  return null;
}

function subscribe(cb: () => void) {
  window.addEventListener(KEY, cb);
  window.addEventListener("storage", cb);
  return () => { window.removeEventListener(KEY, cb); window.removeEventListener("storage", cb); };
}

/** Small switch to turn the sounds on or off. */
export function SoundToggle() {
  const on = useSyncExternalStore(subscribe, enabled, () => true);
  return (
    <button
      type="button"
      className="mt-1 block text-slate-500 hover:text-slate-800"
      onClick={() => {
        const next = !on;
        try { localStorage.setItem(KEY, next ? "on" : "off"); } catch {}
        window.dispatchEvent(new Event(KEY));
        if (next) playSound("success");
      }}
    >
      {on ? "🔈 Sounds on" : "🔇 Sounds off"}
    </button>
  );
}
