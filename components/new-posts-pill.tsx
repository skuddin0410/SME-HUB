"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { newPostsSince } from "@/app/(hub)/feed-new-actions";

/**
 * "↑ 3 new posts", like Twitter (the design's new-posts pill). Checks quietly while the feed is on screen; the posts
 * only move when the member taps it, so nothing jumps while they read. Tapping shows the newest posts at the top.
 */
const EVERY = 30_000;

export function NewPostsPill({ since, kind, scope, latestHref }: { since: string; kind?: string; scope?: string; latestHref: string }) {
  const router = useRouter();
  const path = usePathname();
  const search = useSearchParams();
  const [count, setCount] = useState(0);
  const busy = useRef(false);

  // a fresh feed (after a tap, a filter change or a refresh) starts at zero again
  useEffect(() => setCount(0), [since, kind, scope]);

  const check = useCallback(async () => {
    if (busy.current || document.hidden) return;
    busy.current = true;
    try {
      const r = await newPostsSince(since, { kind, scope });
      setCount(r.count);
    } catch {
      /* offline: try again later */
    } finally {
      busy.current = false;
    }
  }, [since, kind, scope]);

  useEffect(() => {
    const t = window.setInterval(() => void check(), EVERY);
    const onVisible = () => {
      if (!document.hidden) void check();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [check]);

  if (!count) return null;
  const label = count > 20 ? "20+ new posts" : `${count} new post${count === 1 ? "" : "s"}`;
  const show = () => {
    setCount(0);
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: smooth ? "smooth" : "auto" });
    const here = `${path}${search.toString() ? `?${search.toString()}` : ""}`;
    // "Most useful" switches to Latest, so the new posts are the ones at the top
    if (here !== latestHref) router.push(latestHref);
    else router.refresh();
  };
  return (
    <div className="newpillwrap" aria-live="polite">
      <button type="button" className="newpill" onClick={show}>
        <span aria-hidden="true">↑</span> {label}
      </button>
    </div>
  );
}
