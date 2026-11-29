"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Ic } from "@/components/zip/ic";

/**
 * A profile photo that opens full size when clicked or tapped: a dark backdrop with the photo in the middle.
 * Closes with the × button, Esc, or a click outside the photo; focus returns to the photo afterwards.
 */
export function PhotoZoom({ src, name, children }: { src: string; name: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [root, setRoot] = useState<HTMLElement | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const closer = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => {
    setOpen(false);
    opener.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    setRoot((document.querySelector(".zip") as HTMLElement | null) ?? document.body);
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key === "Tab") { e.preventDefault(); closer.current?.focus(); } // the only control in the dialog
    };
    document.addEventListener("keydown", k);
    const was = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", k);
      document.body.style.overflow = was;
    };
  }, [open, close]);
  useEffect(() => { if (open && root) closer.current?.focus(); }, [open, root]);

  return (
    <>
      <button ref={opener} type="button" className="pzbtn" onClick={() => setOpen(true)} aria-label={`View ${name}'s profile photo`}>
        {children}
      </button>
      {open && root && createPortal(
        <div className="pzover" onClick={close}>
          <div role="dialog" aria-modal="true" aria-label={`${name}'s profile photo`} className="pzbox" onClick={(e) => e.stopPropagation()}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt={`${name}'s profile photo`} className="pzimg" />
            <p className="pzname">{name}</p>
          </div>
          <button ref={closer} type="button" className="pzclose" onClick={close} aria-label="Close photo"><Ic n="x" s={20} /></button>
        </div>,
        root,
      )}
    </>
  );
}
