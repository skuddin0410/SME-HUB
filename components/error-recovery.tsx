"use client";

import { useEffect, useState } from "react";
import { mayReload, recoveryFor, RELOAD_KEY } from "@/lib/recover";

type Err = Error & { digest?: string };

/** Sends the error to the server log (no personal data: the message, the page and the version only). */
export function reportClientError(error: Err, where: string) {
  try {
    const body = JSON.stringify({
      where,
      name: error?.name?.slice(0, 80),
      message: String(error?.message ?? "").slice(0, 500),
      digest: error?.digest?.slice(0, 40),
      path: location.pathname.slice(0, 200),
      build: process.env.NEXT_PUBLIC_BUILD_ID ?? "",
    });
    if (!navigator.sendBeacon?.("/api/client-error", new Blob([body], { type: "application/json" }))) {
      void fetch("/api/client-error", { method: "POST", body, headers: { "content-type": "application/json" }, keepalive: true }).catch(() => {});
    }
  } catch {
    /* reporting must never cause a second error */
  }
}

/**
 * Decides, once, what an error page does: an error from an old version (a deploy happened while the tab was open)
 * is fixed by loading the new version, so the member sees a short "Loading" and then the page.
 * Anything else is shown as it is. Returns true while it is recovering.
 */
export function useRecovery(error: Err, _reset: () => void, where: string): boolean {
  const [kind] = useState(() => recoveryFor(error));
  const [recovering, setRecovering] = useState(kind !== null);

  useEffect(() => {
    console.error(error);
    reportClientError(error, where);
    if (!kind) return;
    const path = location.pathname + location.search;
    let last: string | null = null;
    try {
      last = sessionStorage.getItem(RELOAD_KEY);
    } catch {
      /* private browsing */
    }
    if (!mayReload(path, Date.now(), last)) {
      setRecovering(false); // it already failed once just now: show the message instead of looping
      return;
    }
    try {
      sessionStorage.setItem(RELOAD_KEY, `${path}|${Date.now()}`);
    } catch {
      /* fine */
    }
    window.location.reload();
  }, [error, kind, where]);

  return recovering;
}
