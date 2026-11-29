"use client";

import { useEffect } from "react";
import { toast } from "@/components/toast";
import { isStaleAction, STALE_TEXT } from "@/lib/stale-action";

/** Update 62: any action that fails because the site was updated shows one plain message instead of a code. */
export function StaleActionWatch() {
  useEffect(() => {
    let shown = 0;
    const on = (ev: PromiseRejectionEvent) => {
      if (!isStaleAction(ev.reason)) return;
      ev.preventDefault();
      if (Date.now() - shown < 10_000) return;
      shown = Date.now();
      toast(`${STALE_TEXT} Please refresh the page.`);
    };
    window.addEventListener("unhandledrejection", on);
    return () => window.removeEventListener("unhandledrejection", on);
  }, []);
  return null;
}
