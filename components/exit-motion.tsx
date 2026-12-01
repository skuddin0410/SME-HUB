"use client";

import { useEffect } from "react";

/**
 * Motion plan, phase 3: windows and toasts leave smoothly instead of vanishing.
 * Every pop-up window (.overlay), photo viewer (.pzover) and the Hub toast already fades in (CSS). When one is closed,
 * React removes it at once; this puts a still copy of it in a separate layer for 160 ms while it fades and settles,
 * then removes the copy. The copy can't be clicked, focused or read by screen readers, and nothing in the page's own
 * tree is touched, so every window keeps working exactly as before. Off for people who ask for less motion.
 */
const SEL = ".overlay, .pzover, .toast[data-hub-toast]";
const MS = 170;

export function ExitMotion() {
  useEffect(() => {
    if (typeof MutationObserver === "undefined") return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    let layer: HTMLDivElement | null = null;
    const ghost = (el: Element) => {
      if (still.matches) return;
      if (!layer || !layer.isConnected) {
        layer = document.createElement("div");
        layer.className = "zip zghost";
        layer.setAttribute("aria-hidden", "true");
        layer.inert = true;
        document.body.appendChild(layer);
      }
      const copy = el.cloneNode(true) as HTMLElement;
      copy.removeAttribute("id");
      copy.querySelectorAll("[id]").forEach((n) => n.removeAttribute("id"));
      layer.appendChild(copy);
      window.setTimeout(() => copy.remove(), MS);
    };
    const mo = new MutationObserver((records) => {
      for (const r of records) {
        // our own copies leaving the layer are not windows closing
        if ((r.target as Element).closest?.(".zghost")) continue;
        for (const node of r.removedNodes) {
          if (node.nodeType !== 1 || (node as Element).isConnected) continue; // moved, not removed
          const el = node as Element;
          if (el.matches(SEL)) ghost(el);
          else if (el.childElementCount) {
            const inner = el.querySelector(SEL);
            if (inner) ghost(inner);
          }
        }
      }
    });
    mo.observe(document.body, { childList: true, subtree: true });
    return () => {
      mo.disconnect();
      layer?.remove();
    };
  }, []);
  return null;
}
