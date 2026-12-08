"use client";

import { useRef } from "react";
import { Ic } from "@/components/zip/ic";

/** The scrolling row of the "Talk to an SMB Circle Advisor" slider, with previous and next arrows. */
export function AdvisorTrack({ head, children }: { head: React.ReactNode; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const go = (dir: number) => {
    const el = ref.current;
    if (!el) return;
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollBy({ left: dir * Math.max(240, el.clientWidth * 0.8), behavior: reduce ? "auto" : "smooth" });
  };
  return (
    <>
      <div className="row" style={{ alignItems: "flex-start" }}>
        {head}
        <button type="button" className="arrow" aria-label="Previous advisors" onClick={() => go(-1)}><Ic n="left" s={16} /></button>
        <button type="button" className="arrow" aria-label="Next advisors" onClick={() => go(1)}><Ic n="right" s={16} /></button>
      </div>
      <div className="advtrack" ref={ref} tabIndex={0} aria-label="SMB Circle Advisors, scroll sideways">{children}</div>
    </>
  );
}
