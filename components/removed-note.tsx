"use client";

import { useEffect } from "react";
import { toast } from "@/components/toast";
import { REMOVED_NOTE } from "@/lib/paused";

/**
 * Dec 7 (SK): old links to Jobs, Businesses for sale and Courses land on Home with ?removed=<section>.
 * This shows one short note, then tidies the address so a reload does not show it again.
 */
export function RemovedNote() {
  useEffect(() => {
    const u = new URL(window.location.href);
    const k = u.searchParams.get("removed");
    if (!k) return;
    const text = REMOVED_NOTE[k as keyof typeof REMOVED_NOTE];
    u.searchParams.delete("removed");
    window.history.replaceState(window.history.state, "", u.pathname + (u.search ? u.search : "") + u.hash);
    if (text) setTimeout(() => toast(text), 300);
  }, []);
  return null;
}
