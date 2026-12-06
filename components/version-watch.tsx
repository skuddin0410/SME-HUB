"use client";

import { useEffect, useState } from "react";

/**
 * Open tabs move to a new build on their own, without a hard refresh and without losing anything typed.
 * - Coming back to the tab after a new build: it reloads, unless something is being typed.
 * - Clicking a link after a new build: that page opens with a full load (so it's the new version).
 * - Typing when a new build is out: a small "SMB Circle was updated" bar, to refresh when ready.
 */
const MINE = process.env.NEXT_PUBLIC_BUILD_ID ?? "";
const CHECK_EVERY = 5 * 60_000;
const MIN_GAP = 60_000;
const DONE_KEY = "smehub.reloadedFor";

/** Something is being written: a filled text box, or the cursor in one. */
function busy(): boolean {
  const a = document.activeElement as HTMLElement | null;
  if (a && (a.isContentEditable || (a.tagName === "TEXTAREA") || (a.tagName === "INPUT" && /^(text|email|tel|url|number|password|)$/i.test((a as HTMLInputElement).type) && !(a as HTMLInputElement).readOnly))) return true;
  // a filled box on screen (search boxes don't count); on the safe side, a pre-filled form counts too
  const boxes = document.querySelectorAll<HTMLTextAreaElement | HTMLInputElement>("textarea:not([readonly]), input[type=text]:not([readonly]):not([name=q]):not([role=combobox]), input:not([type]):not([readonly]):not([name=q]):not([role=combobox])");
  for (const b of boxes) if (b.value.trim() && b.offsetParent !== null) return true;
  return !!document.querySelector('[contenteditable="true"]:not(:empty)');
}

export function VersionWatch() {
  const [stale, setStale] = useState<string | null>(null);
  const [bar, setBar] = useState(false);

  // the page is running: from now on this component looks after updates (lib/boot-guard.ts only covers the start),
  // and a page that opened fine clears the guard's retry count after a while
  useEffect(() => {
    (window as unknown as { __smehubBooted?: boolean }).__smehubBooted = true;
    const t = window.setTimeout(() => { try { sessionStorage.removeItem("smehub.boot"); } catch { /* fine */ } }, 20_000);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!MINE) return;
    let last = 0;
    let latest: string | null = null;
    let wasHidden = false;

    const reload = (v: string) => {
      // never loop: one automatic reload per new build
      try {
        if (sessionStorage.getItem(DONE_KEY) === v) return setBar(true);
        sessionStorage.setItem(DONE_KEY, v);
      } catch {
        /* private browsing: fine */
      }
      window.location.reload();
    };
    const check = async (force = false) => {
      if (!force && Date.now() - last < MIN_GAP) return latest;
      last = Date.now();
      try {
        const r = await fetch("/api/version", { cache: "no-store" });
        const { v } = (await r.json()) as { v?: string };
        if (v && v !== MINE) {
          latest = v;
          setStale(v);
        }
      } catch {
        /* offline: try again later */
      }
      return latest;
    };
    const onVisible = async () => {
      if (document.hidden) {
        wasHidden = true;
        return;
      }
      const v = await check(wasHidden);
      if (v && wasHidden) {
        if (busy()) setBar(true);
        else reload(v);
      }
      wasHidden = false;
    };
    // a link clicked after a new build opens with a full load
    const onClick = (e: MouseEvent) => {
      if (!latest || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || (url.pathname === location.pathname && url.search === location.search && url.hash)) return;
      e.preventDefault();
      e.stopPropagation();
      try {
        sessionStorage.setItem(DONE_KEY, latest);
      } catch {
        /* fine */
      }
      window.location.assign(url.href);
    };
    // a page piece from the old build is gone: load the new build once
    const onChunk = (e: PromiseRejectionEvent | ErrorEvent) => {
      const msg = String(("reason" in e ? (e.reason as Error | undefined)?.message : e.message) ?? "");
      if (/ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module|Loading CSS chunk/i.test(msg)) void check(true).then((v) => reload(v ?? "chunk"));
    };

    // An open tab from before a deploy calls a server action the new version doesn't have: the server answers
    // 404 "Server action not found." Whichever button made the call, move to the new version (or, while the
    // member is typing, show the "SMB Circle was updated" bar) instead of the click silently doing nothing.
    const realFetch = window.fetch;
    const watched: typeof window.fetch = async (input, init) => {
      const res = await realFetch(input, init);
      try {
        const h = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
        if (res.status === 404 && h.has("next-action") && (res.headers.get("content-type") ?? "").startsWith("text/plain")) {
          void check(true).then((v) => {
            const next = v ?? "action";
            if (busy()) {
              setStale(next);
              setBar(true);
            } else reload(next);
          });
        }
      } catch {
        /* never get in the way of the request */
      }
      return res;
    };
    window.fetch = watched;

    const timer = window.setInterval(() => {
      if (!document.hidden) void check();
    }, CHECK_EVERY);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    window.addEventListener("online", onVisible);
    document.addEventListener("click", onClick, true);
    window.addEventListener("unhandledrejection", onChunk);
    window.addEventListener("error", onChunk);
    void check(true);
    return () => {
      if (window.fetch === watched) window.fetch = realFetch;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      window.removeEventListener("online", onVisible);
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("unhandledrejection", onChunk);
      window.removeEventListener("error", onChunk);
    };
  }, []);

  if (!stale || !bar) return null;
  return (
    <div role="status" aria-live="polite" className="fixed bottom-5 left-1/2 z-[60] flex -translate-x-1/2 items-center gap-3 rounded-full bg-[#111827] py-2 pl-4 pr-2 text-sm text-white shadow-lg">
      <span>SMB Circle was updated</span>
      <button type="button" className="rounded-full bg-white px-3 py-1 text-sm font-semibold text-[#111827] hover:bg-gray-100" onClick={() => window.location.reload()}>
        Refresh
      </button>
      <button type="button" aria-label="Not now" className="px-1 text-white/70 hover:text-white" onClick={() => setBar(false)}>
        ×
      </button>
    </div>
  );
}
