"use client";

/** Fills empty time in / time out boxes with each employee's scheduled shift. */
export default function FillSchedule() {
  function fill() {
    document.querySelectorAll<HTMLInputElement>("input[data-default]").forEach((input) => {
      const row = input.closest("tr");
      const status = row?.querySelector<HTMLSelectElement>("select[name$='.status']");
      if (status && status.value !== "present") return;
      if (!input.value) input.value = input.dataset.default ?? "";
    });
  }
  return (
    <button type="button" className="btn-secondary" onClick={fill}>
      Fill scheduled times for everyone present
    </button>
  );
}
