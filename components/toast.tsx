"use client";

import { useEffect, useState } from "react";
import { safetyPlain, showSafety } from "@/lib/safety/client";

/**
 * Motion plan, phase 1: one toast for the whole Hub, in the zip's style (.toast). Any part of the site calls
 * toast("...") (for example when an instant change could not be saved and has been undone).
 */
const EVENT = "hub:toast";
/**
 * Update 83 (feedback round 4): "ok" and "error" toasts sit in the top-right corner with a tick or a warning sign,
 * so a save is never in doubt ("Details saved successfully"). A plain toast stays at the bottom as before.
 */
export type ToastKind = "info" | "ok" | "error";
/** Round 5: a toast can carry one action, such as Undo after "Saved to Bookmarks". */
export type ToastAction = { label: string; run: () => void };
type Msg = { text: string; kind: ToastKind; action?: ToastAction };
export function toast(text: string, kind: ToastKind = "info", action?: ToastAction) {
  // Update 41: a welcome-week or daily limit opens its window instead; other safety messages lose their marker
  if (showSafety(text)) return;
  const plain = safetyPlain(text) ?? text;
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent<Msg>(EVENT, { detail: { text: plain, kind, action } }));
}

export function ToastHost() {
  const [msg, setMsg] = useState<(Msg & { n: number }) | null>(null);
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<Msg | string>).detail;
      const m = typeof d === "string" ? { text: d, kind: "info" as const } : d;
      setMsg((x) => ({ ...m, n: (x?.n ?? 0) + 1 }));
    };
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), msg.kind === "error" || msg.action ? 6000 : 3500);
    return () => clearTimeout(t);
  }, [msg]);
  return (
    <div className="zip" style={{ display: "contents" }}>
      <div aria-live={msg?.kind === "error" ? "assertive" : "polite"} className="sr">{msg?.text}</div>
      {msg && (msg.kind === "info" ? (
        <div key={msg.n} className="toast" data-hub-toast="">{msg.text}</div>
      ) : (
        <div key={msg.n} className={`toast2 ${msg.kind}`} data-hub-toast="">
          <span className="t2i" aria-hidden="true">{msg.kind === "ok" ? "✓" : "!"}</span>
          <span>{msg.text}</span>
          {msg.action && (
            <button type="button" className="t2act" onClick={() => { msg.action?.run(); setMsg(null); }}>{msg.action.label}</button>
          )}
          <button type="button" className="t2x" aria-label="Close" onClick={() => setMsg(null)}>×</button>
        </div>
      ))}
    </div>
  );
}
