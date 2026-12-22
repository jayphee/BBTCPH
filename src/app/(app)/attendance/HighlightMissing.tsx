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
        const status = row.querySelector<HTMLSelectElement>("select[name$='.status']")?.value ?? "";
        const tin = row.querySelector<HTMLInputElement>("input[name$='.time_in']");
        const tout = row.querySelector<HTMLInputElement>("input[name$='.time_out']");
        const hasIn = !!tin?.value, hasOut = !!tout?.value;
        // Someone in more than one department must have the day's department chosen.
        const dept = row.querySelector<HTMLSelectElement>("select[name$='.department']");
        const noDept = status === "present" && !!dept && !dept.value && (hasIn || hasOut);
        const missing = (status === "present" && hasIn !== hasOut) || noDept;
        const odd = status !== "present" && status !== "off" && (hasIn || hasOut);
        dept?.classList.toggle("input-missing", noDept);
        row.classList.toggle("row-missing", missing);
        row.classList.toggle("row-check", odd);
        const punch = status === "present" && hasIn !== hasOut;
        tin?.classList.toggle("input-missing", punch && !hasIn);
        tout?.classList.toggle("input-missing", punch && !hasOut);
        const tag = row.querySelector<HTMLElement>("[data-tag]");
        if (tag) {
          tag.textContent = punch ? (hasIn ? "Missing time out" : "Missing time in") : noDept ? "Choose department"
            : odd ? "Times will be cleared on save" : "";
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
