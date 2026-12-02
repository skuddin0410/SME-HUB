"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { createContext, Suspense, useContext, useEffect, useState } from "react";
import { navKind } from "@/lib/nav-kind";
import { SkFeed, SkForm, SkList, SkMessages, SkPage, SkProfile, SkRail } from "@/components/zip/skeletons";

/**
 * Speed (feels like Twitter): the moment a member clicks a link inside the Hub, the tab lights up and the next page's
 * loading shape is drawn by the browser itself, with no wait for the server. The real page replaces it as soon as it
 * arrives. Modified clicks (new tab), other websites, downloads and links to the same page are left alone.
 */
const Pending = createContext<string | null>(null);
/** The path being opened, or null. The header uses it to light up the tab straight away. */
export const usePendingPath = () => useContext(Pending);

const RAILS = /^\/(feed|search|notifications|scheduled|posts\/|groups$)/;

function Shape({ path }: { path: string }) {
  if (RAILS.test(path)) {
    return (
      <div className="zip"><div className="wrap" style={{ paddingTop: 20, paddingBottom: 40 }}><div className="cols">
        <aside className="rail" aria-hidden="true"><SkRail cards={1} /></aside>
        <section className="mid pgmid" style={{ display: "flex", flexDirection: "column" }}><SkFeed /></section>
        <aside className="rail" aria-hidden="true"><SkRail /></aside>
      </div></div></div>
    );
  }
  if (/^\/members\/[0-9a-f-]{36}/i.test(path)) return <SkProfile />;
  // Motion plan, phase 4: the remaining pages get a shape in their own layout
  if (/^\/messages(\/|$)/.test(path)) return <SkMessages />;
  if (/^\/(businesses|groups)\/(?!new$|mine$|category\/|city\/)[^/]+$/.test(path)) return <SkProfile />;
  if (/^\/(unstuck\/(forum|calls)|thread\/archive|jobs\/mine|leads)(\/|$)/.test(path)) return <SkList />;
  if (/^\/(settings|unstuck\/offer|[a-z]+settings|maplemanager|contentsafety)(\/|$)/.test(path)) return <SkForm />;
  return <SkPage />;
}

/** Clears the pending page once the address (path and query) has really changed. */
function Settle({ onChange }: { onChange: (key: string) => void }) {
  const pathname = usePathname();
  const search = useSearchParams();
  useEffect(() => { onChange(`${pathname}?${search.toString()}`); }, [pathname, search, onChange]);
  return null;
}

export function NavPending({ header, children }: { header: React.ReactNode; children: React.ReactNode }) {
  const [pending, setPending] = useState<string | null>(null);
  // a tab or filter on the same page: only the tapped link reacts (data-going), the page stays (lib/nav-kind.ts)
  const [going] = useState(() => ({ el: null as HTMLAnchorElement | null, clear() { this.el?.removeAttribute("data-going"); this.el = null; } }));
  // Back and Forward keep the browser's own scroll position; every other change of page (a link, a redirect after a
  // form, a reload) starts at the top. A #section is left alone.
  const [back] = useState(() => ({ at: 0, path: "" }));
  const [settled] = useState(() => ({
    fn: (key: string) => {
      setPending(null);
      going.clear();
      const path = key.split("?")[0];
      const moved = back.path !== "" && path !== back.path;
      back.path = path;
      if (moved && !location.hash && Date.now() - back.at > 1000) window.scrollTo(0, 0);
    },
  }));
  useEffect(() => {
    // a reload starts at the top too: the browser is told not to put back the old position when this page is left
    const leave = () => { try { history.scrollRestoration = "manual"; } catch {} };
    window.addEventListener("pagehide", leave);
    const nav = performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined;
    if (nav?.type === "reload" && !location.hash) requestAnimationFrame(() => window.scrollTo(0, 0));
    return () => window.removeEventListener("pagehide", leave);
  }, []);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      // (Next.js links always cancel the browser's own navigation, so a cancelled click is still a page change)
      if (!a || a.target === "_blank" || a.hasAttribute("download") || a.closest("[data-no-pending], .zoom")) return;
      const kind = navKind(a.href, location.href);
      if (!kind) return;
      const url = new URL(a.href, location.href);
      // let Next.js handle the click first; if it did not take it (a plain link), the browser loads the page anyway
      const target = url.pathname + url.search;
      setTimeout(() => {
        if (location.pathname + location.search === target) return;
        if (kind === "page") {
          // Dec 3 (SK): a new page always starts at the top (its loading shape too). The old page is hidden while the
          // next one loads, so Next.js's own scroll to the new page doesn't happen; this does it. A #section is left alone.
          if (!url.hash) window.scrollTo(0, 0);
          return setPending(target);
        }
        going.clear();
        a.setAttribute("data-going", "");
        going.el = a;
        // never leave it dimmed if the change fails or is cancelled
        setTimeout(() => { if (going.el === a) going.clear(); }, 15_000);
      }, 0);
    };
    const reset = () => { setPending(null); going.clear(); back.at = Date.now(); };
    document.addEventListener("click", onClick);
    window.addEventListener("popstate", reset);
    return () => { document.removeEventListener("click", onClick); window.removeEventListener("popstate", reset); };
  }, [going]);

  // never leave the shape up if a page change fails or is cancelled
  useEffect(() => {
    if (!pending) return;
    const t = setTimeout(() => setPending(null), 15_000);
    return () => clearTimeout(t);
  }, [pending]);


  const path = pending?.split("?")[0] ?? null;
  return (
    <Pending.Provider value={path}>
      {header}
      <Suspense fallback={null}><Settle onChange={settled.fn} /></Suspense>
      <div id="main-content" tabIndex={-1} className="outline-none">
        {path && <Shape path={path} />}
        {/* the current page stays in place (only hidden), so nothing reloads or loses what was typed */}
        <div hidden={!!path} style={{ display: path ? "none" : "contents" }}>{children}</div>
      </div>
    </Pending.Provider>
  );
}
