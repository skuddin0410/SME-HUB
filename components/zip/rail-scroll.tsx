"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Update 63 (review item 8): the left column scrolls on its own on wide screens. A slim scrollbar is always shown, and
 * a soft fade with "Scroll for more" sits at the bottom until the end is reached. On phones the cards become a row
 * you swipe sideways instead of a scroll inside a scroll (CSS: .lrail).
 */
export function RailScroll({ children, label }: { children: ReactNode; label: string }) {
  const box = useRef<HTMLElement | null>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const check = () => setMore(el.scrollHeight - el.clientHeight - el.scrollTop > 24 && getComputedStyle(el).overflowY === "auto");
    check();
    el.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check);
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(check) : null;
    ro?.observe(el);
    return () => { el.removeEventListener("scroll", check); window.removeEventListener("resize", check); ro?.disconnect(); };
  }, []);
  return (
    <aside ref={box} className={`rail lrail${more ? " hasmore" : ""}`} aria-label={label}>
      {children}
      {more && (
        <div className="lrcue">
          <button type="button" className="lrmore" onClick={() => box.current?.scrollBy({ top: Math.round(box.current.clientHeight * 0.7), behavior: "smooth" })}>
            Scroll for more <span aria-hidden="true">↓</span>
          </button>
        </div>
      )}
    </aside>
  );
}
