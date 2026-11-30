"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { newPostsSince } from "@/app/(hub)/feed-new-actions";
import { useFeedLive } from "@/components/live";

/**
 * New posts appear in the feed by themselves (this replaced the "↑ 3 new posts" button).
 * - The moment any member publishes, the database pings every open feed (migration 0098). The ping carries nothing;
 *   this page asks the server what is new for THIS member, with the same rules as the feed itself.
 * - A quiet check every 30 seconds covers a dropped connection, and a check runs when the tab is looked at again.
 * - If the member has scrolled down, the post they are reading stays exactly where it is on screen: the new posts
 *   are added above it without the page jumping. At the top of the feed they simply slide in.
 */
const EVERY = 30_000;
const TOP = 160; // closer to the top than this: no need to hold the reading position

type Anchor = { id: string; top: number } | null;

export function FeedAutoUpdate({ since, kind, scope }: { since: string; kind?: string; scope?: string }) {
  const router = useRouter();
  const [, start] = useTransition();
  const busy = useRef(false);
  const anchor = useRef<Anchor>(null);
  const debounce = useRef<number | null>(null);

  // the post nearest the top of the screen, and where it is, so it can be kept there after new posts arrive
  const remember = () => {
    if (window.scrollY < TOP) {
      anchor.current = null;
      return;
    }
    const head = 90; // below the sticky top bar
    const cards = document.querySelectorAll<HTMLElement>("article.post[id^='post-']");
    // the first post whose top is on screen (its own height can't shift it); else the one the screen is inside
    let inside: Anchor = null;
    for (const el of cards) {
      const r = el.getBoundingClientRect();
      if (r.top >= head) {
        anchor.current = { id: el.id, top: r.top };
        return;
      }
      if (r.bottom > head) inside = { id: el.id, top: r.top };
    }
    anchor.current = inside;
  };

  const check = useCallback(async () => {
    if (busy.current || document.hidden) return;
    busy.current = true;
    try {
      const r = await newPostsSince(since, { kind, scope });
      if (r.count > 0) {
        remember();
        if (anchor.current) {
          window.dispatchEvent(new CustomEvent("smbhub:list-motion", { detail: false }));
          // in case nothing new reaches the screen after all, the motion comes back on by itself
          window.setTimeout(() => window.dispatchEvent(new CustomEvent("smbhub:list-motion", { detail: true })), 4000);
        }
        start(() => router.refresh());
      }
    } catch {
      /* offline: try again later */
    } finally {
      busy.current = false;
    }
  }, [since, kind, scope, router]);

  // many posts close together (a batch of scheduled posts) make one check; the short random wait keeps it within about a second
  const soon = useCallback(() => {
    if (debounce.current) window.clearTimeout(debounce.current);
    debounce.current = window.setTimeout(() => {
      debounce.current = null;
      void check();
    }, 400 + Math.floor(Math.random() * 1100)); // spread out, so every open feed doesn't ask the server at the same moment
  }, [check]);

  useFeedLive(soon);

  useEffect(() => {
    const t = window.setInterval(() => void check(), EVERY);
    const onVisible = () => {
      if (!document.hidden) void check();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
      if (debounce.current) window.clearTimeout(debounce.current);
    };
  }, [check]);

  // new posts are on the page (the newest time changed): put the post being read back where it was
  useLayoutEffect(() => {
    const a = anchor.current;
    anchor.current = null;
    if (!a) return;
    const el = document.getElementById(a.id);
    if (el) {
      const moved = el.getBoundingClientRect().top - a.top;
      if (Math.abs(moved) > 1) window.scrollBy({ top: moved, behavior: "auto" });
    }
    window.setTimeout(() => window.dispatchEvent(new CustomEvent("smbhub:list-motion", { detail: true })), 400);
  }, [since]);

  return null;
}
