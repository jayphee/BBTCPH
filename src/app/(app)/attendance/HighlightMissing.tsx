"use client";
import { useEffect } from "react";

/**
 * Highlights rows of the day's attendance form that need fixing, and updates as you type:
 * red = Present but missing a time in or time out (blocks payroll); amber = Absent/off but a time is filled in.
 * On load, scrolls to the first red row.
 */
export default function HighlightMissing({ formId }: { formId: string }) {
  useEffect(() => {
    const form = document.getElementById(formId);
    if (!form) return;
    const check = () => {
      let first: HTMLElement | null = null;
      form.querySelectorAll<HTMLTableRowElement>("tr[data-row]").forEach((row) => {
        const status = row.querySelector<HTMLSelectElement>("select")?.value ?? "";
        const tin = row.querySelector<HTMLInputElement>("input[name$='.time_in']");
        const tout = row.querySelector<HTMLInputElement>("input[name$='.time_out']");
        const hasIn = !!tin?.value, hasOut = !!tout?.value;
        const missing = status === "present" && hasIn !== hasOut;
        const odd = status !== "present" && status !== "off" && (hasIn || hasOut);
        row.classList.toggle("row-missing", missing);
        row.classList.toggle("row-check", odd);
        tin?.classList.toggle("input-missing", missing && !hasIn);
        tout?.classList.toggle("input-missing", missing && !hasOut);
        const tag = row.querySelector<HTMLElement>("[data-tag]");
        if (tag) {
          tag.textContent = missing ? (hasIn ? "Missing time out" : "Missing time in") : odd ? "Times will be cleared on save" : "";
          tag.className = missing ? "badge ml-1 bg-red-100 text-red-800" : odd ? "badge ml-1 bg-amber-100 text-amber-800" : "hidden";
        }
        if (missing && !first) first = row;
      });
      return first as HTMLElement | null;
    };
    const first = check();
    if (first && location.hash === "#day") first.scrollIntoView({ block: "center" });
    form.addEventListener("input", check);
    form.addEventListener("change", check);
    const later = () => setTimeout(check, 0); // after "Fill scheduled times" fills the boxes
    form.addEventListener("click", later);
    return () => {
      form.removeEventListener("input", check);
      form.removeEventListener("change", check);
      form.removeEventListener("click", later);
    };
  }, [formId]);
  return null;
}
