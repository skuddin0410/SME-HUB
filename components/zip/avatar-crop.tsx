"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Ic } from "@/components/zip/ic";

/**
 * Update 78: crop and adjust a profile photo before it's uploaded. The member drags the photo inside the circle and
 * zooms with the slider (or the arrow keys); the result is a 512 x 512 JPEG, drawn in the browser, which also drops the
 * photo's location data.
 */
const OUT = 512;
const BOX = 280;

export function AvatarCrop({ file, onCancel, onDone }: { file: File; onCancel: () => void; onDone: (blob: Blob) => void }) {
  const [img, setImg] = useState<{ src: string; w: number; h: number } | null>(null);
  const [err, setErr] = useState("");
  const [z, setZ] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 }); // offset of the photo's centre from the circle's centre, in box pixels
  const [busy, setBusy] = useState(false);
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  useEffect(() => {
    const src = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => setImg({ src, w: im.naturalWidth, h: im.naturalHeight });
    im.onerror = () => setErr("We couldn’t open that photo. Please try a JPG, PNG or WebP.");
    im.src = src;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    document.addEventListener("keydown", k);
    return () => { document.removeEventListener("keydown", k); URL.revokeObjectURL(src); };
  }, [file, onCancel]);

  // the photo always covers the circle: scale so its short side fills the box, then the zoom
  const base = img ? BOX / Math.min(img.w, img.h) : 1;
  const dw = img ? img.w * base * z : BOX;
  const dh = img ? img.h * base * z : BOX;
  const clamp = (p: { x: number; y: number }) => ({ x: Math.max(-(dw - BOX) / 2, Math.min((dw - BOX) / 2, p.x)), y: Math.max(-(dh - BOX) / 2, Math.min((dh - BOX) / 2, p.y)) });
  const at = clamp(pos);

  const bake = () => {
    if (!img) return;
    setBusy(true);
    const im = new Image();
    im.onload = () => {
      const c = document.createElement("canvas");
      c.width = OUT;
      c.height = OUT;
      const g = c.getContext("2d");
      if (!g) { setBusy(false); return setErr("Your browser couldn’t crop this photo."); }
      const k = OUT / BOX;
      g.fillStyle = "#fff";
      g.fillRect(0, 0, OUT, OUT);
      g.drawImage(im, (BOX / 2 + at.x - dw / 2) * k, (BOX / 2 + at.y - dh / 2) * k, dw * k, dh * k);
      c.toBlob((b) => { setBusy(false); if (b) onDone(b); else setErr("Your browser couldn’t crop this photo."); }, "image/jpeg", 0.9);
    };
    im.onerror = () => { setBusy(false); setErr("We couldn’t open that photo."); };
    im.src = img.src;
  };

  const root = typeof document !== "undefined" ? (document.querySelector(".zip") as HTMLElement | null) ?? document.body : null;
  if (!root) return null;
  return createPortal(
    <div className="overlay" onClick={onCancel}>
      <div className="modal avcrop" role="dialog" aria-modal="true" aria-labelledby="avct" onClick={(e) => e.stopPropagation()}>
        <div className="avctop">
          <h2 id="avct">Crop your photo</h2>
          <button type="button" className="iconbtn" aria-label="Close" onClick={onCancel}><Ic n="x" s={18} /></button>
        </div>
        <p className="small muted" style={{ margin: 0 }}>Drag the photo to move it. Use the slider to zoom.</p>
        <div
          className="avstage"
          style={{ width: BOX, height: BOX }}
          role="img"
          aria-label="Photo preview. Drag to move it, or use the arrow keys."
          tabIndex={0}
          onKeyDown={(e) => {
            const d = e.shiftKey ? 20 : 6;
            const m: Record<string, [number, number]> = { ArrowLeft: [d, 0], ArrowRight: [-d, 0], ArrowUp: [0, d], ArrowDown: [0, -d] };
            if (m[e.key]) { e.preventDefault(); setPos((p) => clamp({ x: p.x + m[e.key][0], y: p.y + m[e.key][1] })); }
            if (e.key === "+" || e.key === "=") setZ((v) => Math.min(3, +(v + 0.1).toFixed(2)));
            if (e.key === "-") setZ((v) => Math.max(1, +(v - 0.1).toFixed(2)));
          }}
          onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY, ox: at.x, oy: at.y }; e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerMove={(e) => { const g = drag.current; if (g) setPos(clamp({ x: g.ox + e.clientX - g.x, y: g.oy + e.clientY - g.y })); }}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
        >
          {img && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={img.src} alt="" draggable={false} style={{ width: dw, height: dh, left: BOX / 2 + at.x - dw / 2, top: BOX / 2 + at.y - dh / 2 }} />
          )}
          <span className="avmask" aria-hidden="true" />
        </div>
        <div className="hdsl avsl">
          <label htmlFor="avz">Zoom</label>
          <input id="avz" type="range" min={1} max={3} step={0.01} value={z} onChange={(e) => setZ(+e.target.value)} />
        </div>
        {err && <p className="hderr" role="alert">{err}</p>}
        <div className="avfoot">
          <button type="button" className="btn ghost" onClick={() => { setZ(1); setPos({ x: 0, y: 0 }); }}>Reset</button>
          <span className="grow" />
          <button type="button" className="btn ghost" onClick={onCancel}>Cancel</button>
          <button type="button" className="btn dark" onClick={bake} disabled={!img || busy}>{busy ? "Saving…" : "Use this photo"}</button>
        </div>
      </div>
    </div>,
    root,
  );
}
