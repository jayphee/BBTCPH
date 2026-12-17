"use client";
import { useEffect, useRef, useState } from "react";

/**
 * Draw a signature with the mouse, finger or stylus. The drawing is saved as a PNG in a hidden form field.
 * Leaving it untouched keeps the existing signature (if any).
 */
export default function SignaturePad({ name, initial, label = "Signature", height = 160 }: {
  name: string; initial?: string | null; label?: string; height?: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [value, setValue] = useState(initial ?? "");
  const [editing, setEditing] = useState(!initial);

  useEffect(() => {
    const c = canvas.current;
    if (!c || !editing) return;
    const ratio = window.devicePixelRatio || 1;
    c.width = c.offsetWidth * ratio;
    c.height = c.offsetHeight * ratio;
    const ctx = c.getContext("2d")!;
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#0f172a";
  }, [editing]);

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  function down(e: React.PointerEvent<HTMLCanvasElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true;
    last.current = point(e);
    const ctx = e.currentTarget.getContext("2d")!;
    ctx.beginPath();
    ctx.arc(last.current.x, last.current.y, 1, 0, Math.PI * 2);
    ctx.fillStyle = "#0f172a";
    ctx.fill();
  }
  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current || !last.current) return;
    const p = point(e);
    const ctx = e.currentTarget.getContext("2d")!;
    ctx.beginPath();
    ctx.moveTo(last.current.x, last.current.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    last.current = p;
  }
  function up() {
    if (!drawing.current) return;
    drawing.current = false;
    setValue(trimmed(canvas.current!));
  }
  function clear() {
    const c = canvas.current;
    if (c) c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
    setValue("");
  }

  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <span className="label mb-0">{label}</span>
        {editing ? (
          <button type="button" onClick={clear} className="text-xs text-red-700 hover:underline">Clear</button>
        ) : (
          <button type="button" onClick={() => { setEditing(true); setValue(""); }} className="text-xs text-red-700 hover:underline">
            Sign again
          </button>
        )}
      </div>
      {editing ? (
        <canvas
          ref={canvas}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerLeave={up}
          style={{ height, touchAction: "none" }}
          className="block w-full cursor-crosshair rounded-lg border-2 border-dashed border-slate-300 bg-white"
          aria-label={`${label}: draw here`}
        />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={value} alt={label} style={{ height }} className="w-full rounded-lg border border-slate-200 bg-white object-contain" />
      )}
      <p className="mt-1 text-xs text-slate-400">{editing ? "Sign inside the box using the mouse, a finger or a stylus." : "Saved signature."}</p>
      <input type="hidden" name={name} value={value} />
    </div>
  );
}

/** Crops the drawing to the inked area so it prints neatly on a signature line. */
function trimmed(c: HTMLCanvasElement) {
  const ctx = c.getContext("2d")!;
  const { width, height } = c;
  const px = ctx.getImageData(0, 0, width, height).data;
  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (px[(y * width + x) * 4 + 3] > 0) {
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return "";
  const pad = 8;
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad);
  x1 = Math.min(width - 1, x1 + pad); y1 = Math.min(height - 1, y1 + pad);
  const out = document.createElement("canvas");
  const scale = Math.min(1, 600 / (x1 - x0 + 1));
  out.width = Math.round((x1 - x0 + 1) * scale);
  out.height = Math.round((y1 - y0 + 1) * scale);
  out.getContext("2d")!.drawImage(c, x0, y0, x1 - x0 + 1, y1 - y0 + 1, 0, 0, out.width, out.height);
  return out.toDataURL("image/png");
}
