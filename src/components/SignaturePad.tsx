"use client";
import { useEffect, useRef, useState } from "react";

/**
 * Draw a signature with the mouse, finger or stylus. The drawing is saved as a PNG in a hidden form field.
 * A photo or scan of a signature on paper can be uploaded instead: the paper background is removed so only the ink is kept.
 * Leaving it untouched keeps the existing signature (if any).
 */
export default function SignaturePad({ name, initial, label = "Signature", height = 160, readOnly }: {
  name: string; initial?: string | null; label?: string; height?: number; readOnly?: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [value, setValue] = useState(initial ?? "");
  const [editing, setEditing] = useState(!initial);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  async function upload(f: File | undefined) {
    if (!f) return;
    setError("");
    setBusy(true);
    try {
      const out = await extractSignature(f);
      if (!out) setError("No signature found in that picture. Use a clear photo of dark ink on light paper.");
      else { setValue(out); setEditing(false); }
    } catch {
      setError("That file could not be read as a picture. Use a JPG or PNG photo.");
    } finally {
      setBusy(false);
      if (file.current) file.current.value = "";
    }
  }

  // Match the drawing surface to the box's real size (it may have been hidden or resized since it appeared).
  function fit(c: HTMLCanvasElement) {
    const ratio = window.devicePixelRatio || 1;
    const w = Math.round(c.clientWidth * ratio);
    const h = Math.round(c.clientHeight * ratio);
    if (w && h && (c.width !== w || c.height !== h) && !value) {
      c.width = w;
      c.height = h;
    }
    const ctx = c.getContext("2d")!;
    ctx.lineWidth = 2.4 * (c.width / Math.max(1, c.clientWidth));
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = ctx.fillStyle = "#0f172a";
    return ctx;
  }

  useEffect(() => {
    if (editing && canvas.current) fit(canvas.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = e.currentTarget;
    const r = c.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * c.width) / r.width, y: ((e.clientY - r.top) * c.height) / r.height };
  };

  function down(e: React.PointerEvent<HTMLCanvasElement>) {
    const ctx = fit(e.currentTarget);
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true;
    last.current = point(e);
    ctx.beginPath();
    ctx.arc(last.current.x, last.current.y, ctx.lineWidth / 2, 0, Math.PI * 2);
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

  if (readOnly) {
    return (
      <div>
        <span className="label">{label}</span>
        {initial
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={initial} alt={label} style={{ height }} className="w-full rounded-lg border border-slate-200 bg-white object-contain" />
          : <div style={{ height }} className="flex items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-400">No signature</div>}
      </div>
    );
  }

  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-3">
        <span className="label mb-0">{label}</span>
        <span className="flex-1" />
        <button type="button" onClick={() => file.current?.click()} disabled={busy} className="text-xs text-red-700 hover:underline disabled:opacity-50">
          {busy ? "Reading picture..." : "Upload picture"}
        </button>
        <input ref={file} type="file" accept="image/*" className="hidden" aria-label={`${label}: upload picture`}
          onChange={(e) => upload(e.target.files?.[0])} />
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
      {error && <p className="mt-1 text-xs text-red-700">{error}</p>}
      <p className="mt-1 text-xs text-slate-400">
        {editing
          ? "Sign inside the box using the mouse, a finger or a stylus, or upload a photo of a signature on white paper."
          : value === initial ? "Saved signature." : "New signature (background removed). Save the form to keep it."}
      </p>
      <input type="hidden" name={name} value={value} />
    </div>
  );
}

/** Crops the drawing to the inked area so it prints neatly on a signature line. */
function trimmed(c: HTMLCanvasElement, minAlpha = 0) {
  const ctx = c.getContext("2d")!;
  const { width, height } = c;
  const px = ctx.getImageData(0, 0, width, height).data;
  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (px[(y * width + x) * 4 + 3] > minAlpha) {
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return "";
  const pad = 24;
  // Keep a clear margin around the ink so nothing touches the edge when printed.
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  const scale = Math.min(1, 700 / (w + pad * 2));
  const out = document.createElement("canvas");
  out.width = Math.round((w + pad * 2) * scale);
  out.height = Math.round((h + pad * 2) * scale);
  out.getContext("2d")!.drawImage(c, x0, y0, w, h, pad * scale, pad * scale, w * scale, h * scale);
  return out.toDataURL("image/png");
}

/**
 * Removes the paper from a photo or scan of a signature. The paper brightness is estimated
 * area by area (so shadows and uneven light are handled), anything close to it becomes
 * transparent, and darker ink is kept with soft edges. The result is cropped to the ink.
 */
async function extractSignature(f: File): Promise<string> {
  const url = URL.createObjectURL(f);
  try {
    const img = await new Promise<HTMLImageElement>((ok, fail) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = fail;
      i.src = url;
    });
    const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const W = Math.max(1, Math.round(img.naturalWidth * scale));
    const H = Math.max(1, Math.round(img.naturalHeight * scale));
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const ctx = c.getContext("2d", { willReadFrequently: true })!;
    ctx.fillStyle = "#fff"; // transparent PNGs: treat see-through areas as paper
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(img, 0, 0, W, H);
    const data = ctx.getImageData(0, 0, W, H);
    const px = data.data;
    const lum = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) lum[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2];

    // Paper brightness per cell: a bright percentile, so ink strokes in the cell don't pull it down.
    const cell = Math.max(16, Math.round(Math.max(W, H) / 24));
    const gw = Math.ceil(W / cell), gh = Math.ceil(H / cell);
    const grid = new Float32Array(gw * gh);
    for (let gy = 0; gy < gh; gy++) {
      for (let gx = 0; gx < gw; gx++) {
        const vals: number[] = [];
        for (let y = gy * cell; y < Math.min(H, (gy + 1) * cell); y += 2)
          for (let x = gx * cell; x < Math.min(W, (gx + 1) * cell); x += 2) vals.push(lum[y * W + x]);
        vals.sort((a, b) => a - b);
        grid[gy * gw + gx] = vals[Math.floor(vals.length * 0.9)] ?? 255;
      }
    }
    const paperAt = (x: number, y: number) => {
      const fx = Math.min(gw - 1, Math.max(0, x / cell - 0.5)), fy = Math.min(gh - 1, Math.max(0, y / cell - 0.5));
      const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(gw - 1, x0 + 1), y1 = Math.min(gh - 1, y0 + 1);
      const tx = fx - x0, ty = fy - y0;
      const top = grid[y0 * gw + x0] * (1 - tx) + grid[y0 * gw + x1] * tx;
      const bot = grid[y1 * gw + x0] * (1 - tx) + grid[y1 * gw + x1] * tx;
      return top * (1 - ty) + bot * ty;
    };

    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const paper = Math.max(40, paperAt(x, y));
        const dark = (paper - lum[i]) / paper; // 0 = same as paper, 1 = black
        const a = Math.min(1, Math.max(0, (dark - 0.18) / 0.3));
        const o = i * 4;
        if (a <= 0) { px[o + 3] = 0; continue; }
        // Keep the ink's own colour (blue or black pen) but deepen it so it prints clearly.
        const k = Math.min(1, lum[i] / paper) * 0.6;
        px[o] = Math.round(px[o] * k);
        px[o + 1] = Math.round(px[o + 1] * k);
        px[o + 2] = Math.round(px[o + 2] * k);
        px[o + 3] = Math.round(a * 255);
      }
    }
    ctx.putImageData(data, 0, 0);
    return trimmed(c, 60);
  } finally {
    URL.revokeObjectURL(url);
  }
}
