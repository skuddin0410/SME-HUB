"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "@/styles/bizpics.css";
import { Ic } from "@/components/zip/ic";

/**
 * Business logo and cover photo: preview and adjust before upload (drag to move, slider or +/- to zoom, arrow keys).
 * - Logo: a rounded square. Zoom out until the whole logo fits; the empty space stays transparent. 512 x 512 PNG.
 * - Cover: the wide strip the business page header shows, with the same fade on the left and the logo and name drawn
 *   over it, so the owner sees what visitors will see. 2000 x 440 JPEG.
 * Drawing it again in the browser also drops the photo's location data.
 */
export type BizImageKind = "logo" | "cover";
const SPEC = {
  logo: { outW: 512, outH: 512, type: "image/png" as const },
  cover: { outW: 2000, outH: 440, type: "image/jpeg" as const },
};
export const COVER_RATIO = SPEC.cover.outW / SPEC.cover.outH;

export function BizImageCrop({ file, kind, name, logo, onCancel, onDone }: {
  file: File;
  kind: BizImageKind;
  /** for the cover preview: the business name and logo shown over the fade */
  name?: string;
  logo?: string | null;
  onCancel: () => void;
  onDone: (blob: Blob) => void;
}) {
  const spec = SPEC[kind];
  const [img, setImg] = useState<{ src: string; w: number; h: number } | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [vw, setVw] = useState(640);
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  useEffect(() => {
    let alive = true; // a load that finishes after this effect is cleaned up (or the file changed) is ignored
    const src = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => { if (alive) { setErr(""); setImg({ src, w: im.naturalWidth, h: im.naturalHeight }); } };
    im.onerror = () => { if (alive) setErr("We couldn’t open that picture. Please try a JPG, PNG or WebP."); };
    im.src = src;
    setVw(window.innerWidth);
    const k = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    document.addEventListener("keydown", k);
    return () => { alive = false; document.removeEventListener("keydown", k); URL.revokeObjectURL(src); };
  }, [file, onCancel]);

  // the frame on screen, in the output's proportions
  const W = kind === "logo" ? 280 : Math.max(260, Math.min(640, vw - 64));
  const H = Math.round((W * spec.outH) / spec.outW);
  // zoom 1 = the picture covers the frame; a logo may zoom out until it fits whole
  const cover = img ? Math.max(W / img.w, H / img.h) : 1;
  const fit = img ? Math.min(W / img.w, H / img.h) : 1;
  const zMin = kind === "logo" ? Math.min(1, fit / cover) : 1;
  const [z, setZ] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  useEffect(() => { if (kind === "logo" && img) setZ(Math.min(1, fit / cover)); }, [img, kind, fit, cover]); // logos start whole
  const dw = img ? img.w * cover * z : W;
  const dh = img ? img.h * cover * z : H;
  // a picture larger than the frame can't leave a gap; a smaller one (a zoomed-out logo) stays inside the frame
  const clamp = (p: { x: number; y: number }) => {
    const lx = Math.abs(dw - W) / 2;
    const ly = Math.abs(dh - H) / 2;
    return { x: Math.max(-lx, Math.min(lx, p.x)), y: Math.max(-ly, Math.min(ly, p.y)) };
  };
  const at = clamp(pos);
  const left = W / 2 + at.x - dw / 2;
  const top = H / 2 + at.y - dh / 2;

  const bake = () => {
    if (!img) return;
    setBusy(true);
    const im = new Image();
    im.onload = () => {
      const c = document.createElement("canvas");
      c.width = spec.outW;
      c.height = spec.outH;
      const g = c.getContext("2d");
      if (!g) { setBusy(false); return setErr("Your browser couldn’t prepare this picture."); }
      const k = spec.outW / W;
      if (spec.type === "image/jpeg") { g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); }
      g.imageSmoothingQuality = "high";
      g.drawImage(im, left * k, top * k, dw * k, dh * k);
      c.toBlob((b) => { setBusy(false); if (b) onDone(b); else setErr("Your browser couldn’t prepare this picture."); }, spec.type, 0.88);
    };
    im.onerror = () => { setBusy(false); setErr("We couldn’t open that picture."); };
    im.src = img.src;
  };

  const step = (v: number) => setZ((x) => Math.max(zMin, Math.min(3, +(x + v).toFixed(2))));
  const root = typeof document !== "undefined" ? (document.querySelector(".zip") as HTMLElement | null) ?? document.body : null;
  if (!root) return null;
  const title = kind === "logo" ? "Adjust your logo" : "Adjust your cover photo";
  return createPortal(
    <div className="overlay" onClick={onCancel}>
      <div className="modal avcrop bzcrop" role="dialog" aria-modal="true" aria-labelledby="bzct" onClick={(e) => e.stopPropagation()} style={{ width: W + 40, maxWidth: "calc(100vw - 24px)" }}>
        <div className="avctop">
          <h2 id="bzct">{title}</h2>
          <button type="button" className="iconbtn" aria-label="Close" onClick={onCancel}><Ic n="x" s={18} /></button>
        </div>
        <p className="small muted" style={{ margin: 0 }}>
          {kind === "logo" ? "Drag to move it. Use the slider to zoom; zoom out to fit the whole logo." : "This is how the top of your business page will look. Drag to move the photo and use the slider to zoom. The left side fades so your name stays easy to read."}
        </p>
        <div
          className={`avstage bzstage bzstage-${kind}`}
          style={{ width: W, height: H }}
          role="img"
          aria-label="Picture preview. Drag to move it, or use the arrow keys. Plus and minus zoom."
          tabIndex={0}
          onKeyDown={(e) => {
            const d = e.shiftKey ? 20 : 6;
            const m: Record<string, [number, number]> = { ArrowLeft: [d, 0], ArrowRight: [-d, 0], ArrowUp: [0, d], ArrowDown: [0, -d] };
            if (m[e.key]) { e.preventDefault(); setPos((p) => clamp({ x: p.x + m[e.key][0], y: p.y + m[e.key][1] })); }
            if (e.key === "+" || e.key === "=") step(0.1);
            if (e.key === "-") step(-0.1);
          }}
          onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY, ox: at.x, oy: at.y }; e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerMove={(e) => { const g = drag.current; if (g) setPos(clamp({ x: g.ox + e.clientX - g.x, y: g.oy + e.clientY - g.y })); }}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
        >
          {img && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={img.src} alt="" draggable={false} style={{ width: dw, height: dh, left, top }} />
          )}
          {kind === "cover" ? (
            <span className="bzcfade" aria-hidden="true">
              <span className="bzcmock">
                <span className="bzcmlogo">
                  {logo ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={logo} alt="" /> : (name || "B").charAt(0).toUpperCase()}
                </span>
                <span className="bzcmname">{name || "Your business name"}</span>
              </span>
            </span>
          ) : (
            <span className="avmask bzlmask" aria-hidden="true" />
          )}
        </div>
        <div className="hdsl avsl">
          <label htmlFor="bzz">Zoom</label>
          <input id="bzz" type="range" min={zMin} max={3} step={0.01} value={Math.max(zMin, z)} onChange={(e) => setZ(+e.target.value)} />
        </div>
        {err && <p className="hderr" role="alert">{err}</p>}
        <div className="avfoot">
          <button type="button" className="btn ghost" onClick={() => { setZ(kind === "logo" ? zMin : 1); setPos({ x: 0, y: 0 }); }}>Reset</button>
          <span className="grow" />
          <button type="button" className="btn ghost" onClick={onCancel}>Cancel</button>
          <button type="button" className="btn dark" onClick={bake} disabled={!img || busy}>{busy ? "Saving…" : kind === "logo" ? "Use this logo" : "Use this cover"}</button>
        </div>
      </div>
    </div>,
    root,
  );
}

/** Opens a picture already on the page (the current logo or cover) in the cropper, as a File. */
export async function fileFromUrl(url: string, name: string): Promise<File> {
  const res = await fetch(url, { mode: "cors", cache: "no-store" });
  if (!res.ok) throw new Error("load");
  const blob = await res.blob();
  return new File([blob], name, { type: blob.type || "image/jpeg" });
}
