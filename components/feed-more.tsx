"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { countNewerPosts } from "@/app/(hub)/post-actions";

/**
 * Update 62 (review item 13): older posts are added BELOW as the member scrolls. The page grows in place
 * (no new page, no jump to the top). The button stays as a fallback for keyboards and slow phones.
 */
export function FeedMore({ next }: { next: string }) {
  const router = useRouter();
  const box = useRef<HTMLDivElement | null>(null);
  const [pending, start] = useTransition();
  const asked = useRef(false);
  const more = () => {
    if (asked.current) return;
    asked.current = true;
    start(() => router.replace(next, { scroll: false }));
  };
  useEffect(() => {
    asked.current = false;
    const el = box.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) more(); }, { rootMargin: "800px 0px" });
    io.observe(el);
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [next]);
  return (
    <div ref={box} className="flex justify-center" aria-live="polite">
      <button type="button" className="btn ghost" onClick={more} disabled={pending}>{pending ? "Loading more posts…" : "Show more posts"}</button>
    </div>
  );
}

/**
 * Update 62: replaces the 90-second full refresh (it rebuilt the feed and made it jump). New posts now wait behind
 * a "N new posts" button at the top; nothing moves until the member presses it.
 */
export function NewPostsButton({ newest, everySeconds = 90 }: { newest: string | null; everySeconds?: number }) {
  const router = useRouter();
  const [n, setN] = useState(0);
  useEffect(() => {
    setN(0);
    if (!newest) return;
    const id = setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      const c = await countNewerPosts(newest).catch(() => 0);
      setN(c);
    }, everySeconds * 1000);
    return () => clearInterval(id);
  }, [newest, everySeconds]);
  if (!n) return null;
  return (
    <div className="newposts">
      <button
        type="button"
        className="btn sm"
        onClick={() => { setN(0); window.scrollTo({ top: 0, behavior: "smooth" }); router.refresh(); }}
      >
        ↑ {n > 9 ? "9+" : n} new post{n === 1 ? "" : "s"}
      </button>
    </div>
  );
}
