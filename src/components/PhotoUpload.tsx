"use client";
import { useState } from "react";

const SIZE = 360; // pixels; plenty for a printed 2x2 inch photo

/** Picks a photo, crops it to a centered square and shrinks it, then stores it in a hidden form field. */
export default function PhotoUpload({ name, initial, readOnly }: { name: string; initial?: string | null; readOnly?: boolean }) {
  const [value, setValue] = useState(initial ?? "");
  const [error, setError] = useState<string | null>(null);

  async function pick(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) return setError("Choose an image file (JPG or PNG).");
    setError(null);
    const img = await createImageBitmap(file);
    const side = Math.min(img.width, img.height);
    const c = document.createElement("canvas");
    c.width = SIZE; c.height = SIZE;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
    setValue(c.toDataURL("image/jpeg", 0.85));
  }

  return (
    <div>
      <span className="label">2x2 photo</span>
      <div className="flex items-center gap-4">
        <div className="flex h-32 w-32 shrink-0 items-center justify-center overflow-hidden rounded-lg border-2 border-dashed border-slate-300 bg-slate-50">
          {value
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={value} alt="Employee photo" className="h-full w-full object-cover" />
            : <span className="px-2 text-center text-xs text-slate-400">No photo</span>}
        </div>
        {!readOnly && <div className="space-y-2 text-sm">
          <label className="btn-secondary cursor-pointer">
            {value ? "Change photo" : "Upload photo"}
            <input type="file" accept="image/*" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
          </label>
          {value && <button type="button" className="block text-xs text-red-700 hover:underline" onClick={() => setValue("")}>Remove photo</button>}
          <p className="text-xs text-slate-400">Cropped to a square automatically.</p>
          {error && <p className="text-xs text-red-700">{error}</p>}
        </div>}
      </div>
      <input type="hidden" name={name} value={value} />
    </div>
  );
}
