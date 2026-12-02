"use client";
import { useEffect } from "react";

/** Update 40: tells the server someone looked at this business page (once per browser tab session). */
export function BusinessSeen({ id }: { id: string }) {
  useEffect(() => {
    const k = `seen:${id}`;
    try {
      if (sessionStorage.getItem(k)) return;
      sessionStorage.setItem(k, "1");
    } catch { /* still count it */ }
    // Update 80: a plain request, not a server action, so a quick click on a link is never undone
    fetch("/api/biz-view", { method: "POST", body: JSON.stringify({ id }), keepalive: true }).catch(() => {});
  }, [id]);
  return null;
}
