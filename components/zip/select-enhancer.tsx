"use client";

import { useEffect } from "react";
import "@/styles/select-enhancer.css";

/**
 * Dec 3 (SK): every drop-down on the Hub opens a clean, light list of our own instead of the browser's grey one.
 * The real <select> stays exactly where it is (its look, its form value, its onChange and its label all keep working);
 * only the list that opens is ours. Phones and tablets keep their own built-in picker, which suits touch better.
 * A <select> can opt out with data-native.
 */
export function SelectEnhancer() {
  useEffect(() => {
    if (window.matchMedia("(pointer: coarse)").matches) return;
    let open: { sel: HTMLSelectElement; box: HTMLDivElement; active: number; close: () => void } | null = null;

    const usable = (t: EventTarget | null): HTMLSelectElement | null => {
      const sel = t instanceof HTMLSelectElement ? t : null;
      if (!sel || sel.multiple || sel.size > 1 || sel.disabled || sel.hasAttribute("data-native")) return null;
      if (!sel.closest(".zip, .sa")) return null;
      return sel;
    };

    const choose = (sel: HTMLSelectElement, i: number) => {
      if (i < 0 || sel.options[i]?.disabled) return;
      if (sel.selectedIndex !== i) {
        sel.selectedIndex = i;
        sel.dispatchEvent(new Event("input", { bubbles: true }));
        sel.dispatchEvent(new Event("change", { bubbles: true }));
      }
    };

    const show = (sel: HTMLSelectElement) => {
      open?.close();
      const box = document.createElement("div");
      box.className = "hselbox";
      box.setAttribute("role", "listbox");
      const lid = `hsel-${Math.random().toString(36).slice(2, 8)}`;
      box.id = lid;
      const items: HTMLDivElement[] = [];
      let group: HTMLOptGroupElement | null = null;
      Array.from(sel.options).forEach((o, i) => {
        const g = o.parentElement instanceof HTMLOptGroupElement ? o.parentElement : null;
        if (g && g !== group) {
          const h = document.createElement("div");
          h.className = "hselgrp";
          h.textContent = g.label;
          box.appendChild(h);
        }
        group = g;
        if (o.hidden) return;
        const it = document.createElement("div");
        it.className = "hselopt";
        it.id = `${lid}-${i}`;
        it.setAttribute("role", "option");
        it.dataset.i = String(i);
        it.textContent = o.textContent || o.label;
        if (o.disabled) it.setAttribute("aria-disabled", "true");
        if (i === sel.selectedIndex) it.setAttribute("aria-selected", "true");
        box.appendChild(it);
        items.push(it);
      });
      document.body.appendChild(box);

      const place = () => {
        const r = sel.getBoundingClientRect();
        const w = Math.max(r.width, 180);
        box.style.minWidth = `${w}px`;
        box.style.left = `${Math.min(r.left, window.innerWidth - box.offsetWidth - 8)}px`;
        const below = window.innerHeight - r.bottom - 12;
        const h = Math.min(box.scrollHeight, 300);
        if (below < h && r.top > below) {
          box.style.top = `${Math.max(8, r.top - h - 6)}px`;
          box.style.maxHeight = `${Math.min(300, r.top - 14)}px`;
        } else {
          box.style.top = `${r.bottom + 6}px`;
          box.style.maxHeight = `${Math.max(120, Math.min(300, below))}px`;
        }
      };
      place();

      const mark = (i: number) => {
        items.forEach((it) => it.classList.toggle("on", Number(it.dataset.i) === i));
        const el = items.find((it) => Number(it.dataset.i) === i);
        if (el) {
          el.scrollIntoView({ block: "nearest" });
          sel.setAttribute("aria-activedescendant", el.id);
        }
        if (open) open.active = i;
      };

      const onDown = (e: MouseEvent) => {
        if (box.contains(e.target as Node)) return;
        if (e.target === sel) return;
        close();
      };
      const onScroll = (e: Event) => { if (!box.contains(e.target as Node)) close(); };
      const close = () => {
        box.remove();
        sel.removeAttribute("aria-activedescendant");
        sel.setAttribute("aria-expanded", "false");
        document.removeEventListener("mousedown", onDown, true);
        window.removeEventListener("scroll", onScroll, true);
        window.removeEventListener("resize", close);
        if (open?.sel === sel) open = null;
      };
      box.addEventListener("mousedown", (e) => e.preventDefault());
      box.addEventListener("click", (e) => {
        const it = (e.target as HTMLElement).closest<HTMLDivElement>(".hselopt");
        if (!it || it.getAttribute("aria-disabled")) return;
        choose(sel, Number(it.dataset.i));
        close();
        sel.focus();
      });
      box.addEventListener("mousemove", (e) => {
        const it = (e.target as HTMLElement).closest<HTMLDivElement>(".hselopt");
        if (it && !it.getAttribute("aria-disabled")) mark(Number(it.dataset.i));
      });
      document.addEventListener("mousedown", onDown, true);
      window.addEventListener("scroll", onScroll, true);
      window.addEventListener("resize", close);
      sel.setAttribute("aria-expanded", "true");
      sel.setAttribute("aria-controls", lid);
      open = { sel, box, active: sel.selectedIndex, close };
      mark(sel.selectedIndex);
      requestAnimationFrame(() => box.classList.add("in"));
    };

    const onMouseDown = (e: MouseEvent) => {
      const sel = usable(e.target);
      if (!sel || e.button !== 0) return;
      e.preventDefault();
      sel.focus();
      if (open?.sel === sel) open.close();
      else show(sel);
    };

    const step = (sel: HTMLSelectElement, from: number, dir: 1 | -1) => {
      for (let i = from + dir; i >= 0 && i < sel.options.length; i += dir) if (!sel.options[i].disabled && !sel.options[i].hidden) return i;
      return from;
    };
    const onKey = (e: KeyboardEvent) => {
      const sel = usable(e.target);
      if (!sel) return;
      if (open?.sel !== sel) {
        if (e.key === " " || e.key === "Enter" || (e.altKey && e.key === "ArrowDown")) {
          e.preventDefault();
          show(sel);
        }
        return; // arrows on a closed list change the value the usual way
      }
      const o = open;
      if (e.key === "Escape" || e.key === "Tab") { o.close(); if (e.key === "Escape") e.preventDefault(); return; }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const i = step(sel, o.active, e.key === "ArrowDown" ? 1 : -1);
        o.box.querySelectorAll(".hselopt").forEach((it) => it.classList.toggle("on", Number((it as HTMLElement).dataset.i) === i));
        const el = o.box.querySelector<HTMLElement>(`.hselopt[data-i="${i}"]`);
        el?.scrollIntoView({ block: "nearest" });
        if (el) sel.setAttribute("aria-activedescendant", el.id);
        o.active = i;
        return;
      }
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        choose(sel, o.active);
        o.close();
        return;
      }
      if (e.key.length === 1) {
        // type a letter to jump to the next option that starts with it
        const k = e.key.toLowerCase();
        const n = sel.options.length;
        for (let j = 1; j <= n; j++) {
          const i = (o.active + j) % n;
          if (!sel.options[i].disabled && (sel.options[i].textContent || "").trim().toLowerCase().startsWith(k)) {
            e.preventDefault();
            o.box.querySelectorAll(".hselopt").forEach((it) => it.classList.toggle("on", Number((it as HTMLElement).dataset.i) === i));
            o.box.querySelector<HTMLElement>(`.hselopt[data-i="${i}"]`)?.scrollIntoView({ block: "nearest" });
            o.active = i;
            break;
          }
        }
      }
    };
    const onBlur = (e: FocusEvent) => { if (open && e.target === open.sel) open.close(); };

    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKey);
    document.addEventListener("focusout", onBlur);
    return () => {
      open?.close();
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("focusout", onBlur);
    };
  }, []);
  return null;
}
