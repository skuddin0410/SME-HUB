"use client";

import { loadTurnstile } from "@/components/safety/human-check";

/**
 * A fresh Cloudflare Turnstile token for one post, comment, quote, story or review (30 Nov 2026), so a script
 * can't post for a member by replaying the website's requests. Invisible for almost everyone: Cloudflare only
 * shows its box when it isn't sure, and then this places it in a small panel at the bottom of the screen.
 * Returns "" when Turnstile isn't set up or can't load; the server then decides (it refuses only when the check is on).
 */
let widget: string | null = null;
let panel: HTMLDivElement | null = null;
let waiting: ((t: string) => void) | null = null;

function settle(t: string) {
  const w = waiting;
  waiting = null;
  if (panel) panel.style.display = "none";
  w?.(t);
}

function ensurePanel() {
  if (panel) return panel;
  panel = document.createElement("div");
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Quick check before posting");
  Object.assign(panel.style, {
    position: "fixed", left: "50%", bottom: "24px", transform: "translateX(-50%)", zIndex: "80", display: "none",
    background: "var(--card, #fff)", color: "inherit", border: "1px solid var(--line, #E5E5E8)", borderRadius: "14px",
    boxShadow: "0 10px 30px rgba(0,0,0,.15)", padding: "12px 14px", fontSize: "14px", textAlign: "center",
  } satisfies Partial<CSSStyleDeclaration>);
  const p = document.createElement("p");
  p.textContent = "One quick check, then it’s posted.";
  p.style.margin = "0 0 8px";
  const box = document.createElement("div");
  box.className = "hubts";
  panel.append(p, box);
  document.body.appendChild(panel);
  return panel;
}

export async function humanToken(): Promise<string> {
  const key = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  if (!key || typeof window === "undefined") return "";
  try {
    await loadTurnstile();
  } catch {
    return "";
  }
  const ts = window.turnstile as (typeof window.turnstile & { execute?: (id: string) => void }) | undefined;
  if (!ts?.execute) return "";
  if (waiting) settle(""); // a second click while the first is still waiting
  const el = ensurePanel();
  if (!widget) {
    widget = ts.render(el.querySelector(".hubts") as HTMLElement, {
      sitekey: key,
      action: "post",
      execution: "execute",
      appearance: "interaction-only",
      callback: (t: string) => settle(t),
      "error-callback": () => settle(""),
      "expired-callback": () => undefined,
      "timeout-callback": () => settle(""),
      "before-interactive-callback": () => {
        if (panel) panel.style.display = "block";
      },
      "after-interactive-callback": () => {
        if (panel) panel.style.display = "none";
      },
    });
  } else {
    ts.reset(widget); // tokens work once: get a new one for each post
  }
  return new Promise<string>((ok) => {
    waiting = ok;
    window.setTimeout(() => {
      if (waiting === ok) settle(""); // never leave the button spinning
    }, 60_000);
    try {
      ts.execute!(widget!);
    } catch {
      settle("");
    }
  });
}
