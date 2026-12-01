"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import type { PrefetchKind } from "next/dist/client/components/router-reducer/router-reducer-types";
import { prefetchable } from "@/lib/prefetch-intent";

/**
 * Speed phase 3: load a Hub page while the member is about to open it, like X and LinkedIn. A pointer resting on
 * a link for a moment, keyboard focus, or a finger touching it starts loading the whole page, so the click shows it
 * straight away. Pages that change something when they open are never loaded early (lib/prefetch-intent.ts).
 * Each page is loaded at most once a minute; nothing is loaded when the member asked their browser to save data.
 * Draws nothing.
 */
const FULL = "full" as unknown as PrefetchKind;
const ONCE_PER = 55_000;

export function PrefetchIntent() {
  const router = useRouter();

  useEffect(() => {
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (conn?.saveData) return;
    const done = new Map<string, number>();
    let timer: number | undefined;

    const linkOf = (t: EventTarget | null) => {
      const a = (t as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download") || a.closest("[data-no-pending], [data-no-prefetch]")) return null;
      return prefetchable(a.href, location.href);
    };
    const load = (path: string | null) => {
      if (!path) return;
      const last = done.get(path) ?? 0;
      if (Date.now() - last < ONCE_PER) return;
      done.set(path, Date.now());
      if (done.size > 200) done.clear();
      try {
        router.prefetch(path, { kind: FULL });
      } catch {
        // best-effort: the click still works as before
      }
    };

    // a pointer that rests on a link for a moment (not one passing over it)
    const onOver = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const path = linkOf(e.target);
      window.clearTimeout(timer);
      if (path) timer = window.setTimeout(() => load(path), 70);
    };
    const onOut = () => window.clearTimeout(timer);
    const onTouch = (e: TouchEvent) => load(linkOf(e.target));
    const onFocus = (e: FocusEvent) => load(linkOf(e.target));

    document.addEventListener("pointerover", onOver, { passive: true });
    document.addEventListener("pointerout", onOut, { passive: true });
    document.addEventListener("touchstart", onTouch, { passive: true });
    document.addEventListener("focusin", onFocus);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("pointerover", onOver);
      document.removeEventListener("pointerout", onOut);
      document.removeEventListener("touchstart", onTouch);
      document.removeEventListener("focusin", onFocus);
    };
  }, [router]);

  return null;
}
