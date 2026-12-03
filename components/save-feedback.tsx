"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Update 83 (feedback round 4, item 8): every Save, Publish, Update and Submit button says what is happening.
 *  - While the form is sending: "Saving…" (or "Publishing…", "Sending…") and the button is disabled.
 *  - When it saved: "Saved ✓" for two seconds (the form's notice, if any, also shows a toast in the corner).
 *  - "Unsaved changes" beside the button once something is typed, and a warning before leaving the page with
 *    unsaved changes (closing the tab, or following a link on the Hub).
 * It reads the form the button sits in, so every form that uses SubmitButton or ZipSubmit gets it.
 * A form opts out of the unsaved-changes warning with data-no-dirty (search boxes, filters).
 */

const PAIRS: [RegExp, string, string][] = [
  [/^save\b/i, "Saving…", "Saved"],
  [/^publish\b/i, "Publishing…", "Published"],
  [/^update\b/i, "Updating…", "Updated"],
  [/^submit\b/i, "Submitting…", "Submitted"],
  [/^send\b/i, "Sending…", "Sent"],
  [/^post\b/i, "Posting…", "Posted"],
  [/^add\b/i, "Adding…", "Added"],
  [/^upload\b/i, "Uploading…", "Uploaded"],
  [/^(create|start)\b/i, "Creating…", "Created"],
];

function textOf(n: React.ReactNode): string {
  if (n == null || typeof n === "boolean") return "";
  if (typeof n === "string" || typeof n === "number") return String(n);
  if (Array.isArray(n)) return n.map(textOf).join("");
  if (typeof n === "object" && "props" in (n as object)) return textOf((n as { props: { children?: React.ReactNode } }).props.children);
  return "";
}

/** The words a button shows while sending and once done, from its own label ("Save details" -> "Saving…", "Saved"). */
export function saveWords(children: React.ReactNode): { busy: string; done: string } | null {
  const t = textOf(children).trim();
  const p = PAIRS.find(([re]) => re.test(t));
  return p ? { busy: p[1], done: p[2] } : null;
}

// forms with unsaved changes, and the one warning that covers them all
const dirty = new Set<HTMLFormElement>();
let guarded = false;
const LEAVE = "You have unsaved changes. Leave this page without saving?";
function guard() {
  if (guarded || typeof window === "undefined") return;
  guarded = true;
  window.addEventListener("beforeunload", (e) => {
    for (const f of dirty) if (!f.isConnected) dirty.delete(f);
    if (dirty.size) { e.preventDefault(); e.returnValue = ""; }
  });
  document.addEventListener("click", (e) => {
    for (const f of dirty) if (!f.isConnected) dirty.delete(f);
    if (!dirty.size || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
    const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
    if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || (url.pathname === location.pathname && url.search === location.search)) return;
    if ([...dirty].some((f) => f.contains(a))) return;
    if (!window.confirm(LEAVE)) { e.preventDefault(); e.stopPropagation(); }
    else dirty.clear();
  }, true);
}

export type SaveState = { phase: "idle" | "busy" | "done"; dirty: boolean };

/**
 * Follows the form a submit button belongs to. `pending` comes from useFormStatus. After sending, the form's
 * notice decides: [data-save="ok"] shows "Saved ✓"; [data-save="error"] keeps the member's typing and the
 * "Unsaved changes" mark.
 */
export function useSaveFeedback(ref: React.RefObject<HTMLButtonElement | null>, pending: boolean): SaveState {
  const [phase, setPhase] = useState<SaveState["phase"]>("idle");
  const [isDirty, setDirty] = useState(false);
  const was = useRef(false);

  useEffect(() => {
    const form = ref.current?.form;
    if (!form || form.hasAttribute("data-no-dirty")) return;
    guard();
    const on = (e: Event) => {
      const t = e.target as HTMLInputElement | null;
      if (!t || t.type === "hidden" || t.type === "search" || t.closest("[data-no-dirty]")) return;
      dirty.add(form);
      setDirty(true);
    };
    const reset = () => { dirty.delete(form); setDirty(false); };
    form.addEventListener("input", on);
    form.addEventListener("change", on);
    form.addEventListener("reset", reset);
    return () => {
      form.removeEventListener("input", on);
      form.removeEventListener("change", on);
      form.removeEventListener("reset", reset);
      dirty.delete(form);
    };
  }, [ref]);

  useEffect(() => {
    if (pending) { was.current = true; setPhase("busy"); return; }
    if (!was.current) return;
    was.current = false;
    // the form's own notice is drawn in the same render; read it a moment later
    const t = setTimeout(() => {
      const form = ref.current?.form;
      const notice = form?.querySelector("[data-save]") ?? null;
      const res = notice?.getAttribute("data-save");
      if (res === "error") { setPhase("idle"); return; }
      if (res === "ok" || (form && !notice && form.isConnected)) {
        if (form) dirty.delete(form);
        setDirty(false);
        setPhase(res === "ok" ? "done" : "idle");
        return;
      }
      setPhase("idle");
    }, 60);
    return () => clearTimeout(t);
  }, [pending, ref]);

  useEffect(() => {
    if (phase !== "done") return;
    const t = setTimeout(() => setPhase("idle"), 2000);
    return () => clearTimeout(t);
  }, [phase]);

  return { phase, dirty: isDirty };
}

export function Check() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
      <path d="M3.5 8.5 6.5 11.5 12.5 4.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export const UnsavedMark = () => <span className="unsaved" aria-live="polite">Unsaved changes</span>;
