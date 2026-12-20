"use client";

/** Ticks or unticks every holiday checkbox that belongs to the bulk form. */
export default function SelectAll({ form }: { form: string }) {
  const set = (on: boolean) =>
    document.querySelectorAll<HTMLInputElement>(`input[type=checkbox][form="${form}"][name="dates"]`).forEach((c) => { c.checked = on; });
  return (
    <div className="flex gap-2">
      <button type="button" className="btn-secondary py-1" onClick={() => set(true)}>Select all</button>
      <button type="button" className="btn-secondary py-1" onClick={() => set(false)}>Unselect all</button>
    </div>
  );
}
