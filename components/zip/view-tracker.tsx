"use client";

import { useEffect } from "react";
import { recordPostViews } from "@/app/(hub)/actions";

/**
 * Dec 4 (SK): counts post views. A post (an element with data-view="<post id>", set only for signed-in members on
 * other people's posts) counts once it has been at least half on screen for a second. Views are sent in small
 * batches; each post is sent once per page visit, and the database counts a member once per post per day.
 */
export function ViewTracker() {
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const sent = new Set<string>();
    const queue = new Set<string>();
    const timers = new Map<string, number>();
    let flushT: number | null = null;
    const flush = () => {
      flushT = null;
      if (!queue.size) return;
      const ids = [...queue].slice(0, 50);
      ids.forEach((i) => queue.delete(i));
      recordPostViews(ids).catch(() => {});
      if (queue.size) flushT = window.setTimeout(flush, 1500);
    };
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const id = (e.target as HTMLElement).dataset.view;
          if (!id || sent.has(id)) continue;
          if (e.isIntersecting && e.intersectionRatio >= 0.5) {
            if (!timers.has(id)) timers.set(id, window.setTimeout(() => {
              timers.delete(id);
              sent.add(id);
              queue.add(id);
              flushT ??= window.setTimeout(flush, 3000);
            }, 1000));
          } else {
            const t = timers.get(id);
            if (t) { clearTimeout(t); timers.delete(id); }
          }
        }
      },
      { threshold: [0, 0.5] },
    );
    const watch = () => document.querySelectorAll<HTMLElement>("[data-view]").forEach((el) => {
      if (!el.dataset.viewWatched) { el.dataset.viewWatched = "1"; io.observe(el); }
    });
    watch();
    const mo = new MutationObserver(watch);
    mo.observe(document.body, { childList: true, subtree: true });
    const leave = () => { if (document.visibilityState === "hidden") flush(); };
    document.addEventListener("visibilitychange", leave);
    return () => {
      flush();
      io.disconnect();
      mo.disconnect();
      timers.forEach((t) => clearTimeout(t));
      document.removeEventListener("visibilitychange", leave);
    };
  }, []);
  return null;
}
