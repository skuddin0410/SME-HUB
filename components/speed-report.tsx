"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { useReportWebVitals } from "next/web-vitals";

/**
 * Speed phase 0: how fast the Hub feels, from the member's own browser. Sends the standard page timings
 * (TTFB, FCP, LCP, INP, CLS) and NAV: from a click on a Hub link to the new page being on screen.
 * Only the page's address is sent, and the server turns it into the kind of page (lib/speed.ts) before saving.
 * Sent in small batches with sendBeacon when the page is hidden, so it never slows a click. Draws nothing.
 */
type Row = { m: string; v: number; p: string; mob: boolean };
const queue: Row[] = [];

function mobile() {
  return typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches;
}

function flush() {
  if (!queue.length) return;
  const body = JSON.stringify(queue.splice(0, 20));
  try {
    if (!navigator.sendBeacon?.("/api/vitals", new Blob([body], { type: "application/json" }))) {
      void fetch("/api/vitals", { method: "POST", body, keepalive: true, headers: { "content-type": "application/json" } }).catch(() => null);
    }
  } catch {
    // best-effort
  }
}

function add(m: string, v: number, p: string) {
  queue.push({ m, v, p, mob: mobile() });
  // LCP, CLS and INP are often reported as the page is being hidden or left: send them at once
  if (queue.length >= 20 || document.visibilityState === "hidden") flush();
}

export function SpeedReport() {
  const pathname = usePathname();
  const click = useRef<{ at: number; to: string } | null>(null);

  useReportWebVitals((metric) => {
    if (["TTFB", "FCP", "LCP", "INP", "CLS"].includes(metric.name)) add(metric.name, metric.value, window.location.pathname);
  });

  // a click on a Hub link starts the NAV clock
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
      click.current = { at: performance.now(), to: url.pathname };
    };
    const onHide = () => {
      if (document.visibilityState === "hidden") flush();
    };
    document.addEventListener("click", onClick, true);
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", flush);
    const timer = window.setInterval(flush, 30_000);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", flush);
      window.clearInterval(timer);
    };
  }, []);

  // the new page is on screen: stop the clock after the next paint
  useEffect(() => {
    const c = click.current;
    if (!c || c.to !== pathname) return;
    click.current = null;
    requestAnimationFrame(() => setTimeout(() => {
      const ms = performance.now() - c.at;
      if (ms < 20_000) add("NAV", ms, pathname);
    }, 0));
  }, [pathname]);

  return null;
}
