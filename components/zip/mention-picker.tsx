"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { searchMentions, type MentionHit } from "@/app/(hub)/actions";
import { ZipAv } from "@/components/zip/bits";
import { keepMentions, mentionQuery, type Mention } from "@/lib/mentions";

/**
 * Dec 4: type "@" in a post or comment and a list of members opens at the caret (connections first).
 * ↑ ↓ move, Enter or Tab picks, Esc closes. Picking writes "@Full Name " into the text and remembers who it was,
 * so the post can be sent with the right people (two members can share a name).
 */
const PICKED = new Map<string, Mention>();
/** Remember people already mentioned (when editing a post or comment). */
export function rememberMentions(list: Mention[] | null | undefined) {
  for (const m of list ?? []) PICKED.set(m.id, { id: m.id, name: m.name });
}
/** The people picked whose @name is in this text, for sending with it. */
export function mentionsIn(text: string): Mention[] {
  return keepMentions(text, [...PICKED.values()]);
}

const CACHE = new Map<string, MentionHit[]>();

/** Where the caret is on screen, using a hidden copy of the box with the same text styles. */
function caretBox(el: HTMLTextAreaElement, at: number): { left: number; top: number; bottom: number } {
  const cs = getComputedStyle(el);
  const div = document.createElement("div");
  const props = ["boxSizing", "width", "fontFamily", "fontSize", "fontWeight", "fontStyle", "letterSpacing", "lineHeight", "textTransform", "wordSpacing", "textIndent", "paddingTop", "paddingRight", "paddingBottom", "paddingLeft", "borderTopWidth", "borderRightWidth", "borderBottomWidth", "borderLeftWidth", "tabSize"] as const;
  for (const p of props) div.style[p] = cs[p];
  Object.assign(div.style, { position: "absolute", visibility: "hidden", whiteSpace: "pre-wrap", overflowWrap: "break-word", top: "0", left: "-9999px" });
  div.textContent = el.value.slice(0, at);
  const mark = document.createElement("span");
  mark.textContent = el.value.slice(at) || ".";
  div.appendChild(mark);
  document.body.appendChild(div);
  const r = el.getBoundingClientRect();
  const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.4;
  const left = r.left + mark.offsetLeft - el.scrollLeft;
  const top = r.top + mark.offsetTop - el.scrollTop;
  document.body.removeChild(div);
  return { left, top, bottom: top + lh };
}

export function MentionPicker({ target, value, onChange }: { target: React.RefObject<HTMLTextAreaElement | null>; value: string; onChange: (next: string) => void }) {
  const [q, setQ] = useState<{ start: number; q: string } | null>(null);
  const [hits, setHits] = useState<MentionHit[]>([]);
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState<{ left: number; top: number; up: boolean } | null>(null);
  const live = useRef({ q, hits, active, value });
  live.current = { q, hits, active, value };
  const listId = useRef(`mn-${Math.random().toString(36).slice(2, 8)}`).current;
  /** the @ just used for a pick: the list stays closed for it, so "@Priya Shah " doesn't open it again */
  const done = useRef(-1);
  /** where the caret goes once the new text is on screen */
  const caretAfter = useRef<{ value: string; at: number } | null>(null);
  useLayoutEffect(() => {
    const el = target.current;
    const c = caretAfter.current;
    if (el && c && el.value === c.value) {
      caretAfter.current = null;
      el.focus();
      el.setSelectionRange(c.at, c.at);
    }
  }, [value, target]);

  const close = () => { setQ(null); setHits([]); setPos(null); };

  const pick = (h: MentionHit) => {
    const el = target.current;
    const cur = live.current;
    if (!el || !cur.q) return;
    const caret = el.selectionStart ?? cur.value.length;
    const insert = `@${h.full_name} `;
    const next = cur.value.slice(0, cur.q.start) + insert + cur.value.slice(caret).replace(/^ /, "");
    PICKED.set(h.id, { id: h.id, name: h.full_name });
    done.current = cur.q.start;
    caretAfter.current = { value: next, at: cur.q.start + insert.length };
    onChange(next);
    close();
  };

  // watch the box: typing, clicking and arrow keys move the caret
  useEffect(() => {
    const el = target.current;
    if (!el) return;
    const check = () => {
      if (el.selectionStart !== el.selectionEnd) return close();
      const m = mentionQuery(el.value, el.selectionStart ?? el.value.length);
      if (!m) { done.current = -1; return close(); }
      if (m.start === done.current) return close();
      setQ((old) => (old && old.start === m.start && old.q === m.q ? old : m));
      const c = caretBox(el, m.start);
      const up = c.bottom + 280 > window.innerHeight && c.top > 300;
      setPos({ left: Math.max(8, Math.min(c.left - 8, window.innerWidth - 328)), top: up ? c.top - 6 : c.bottom + 6, up });
    };
    const keys = (e: KeyboardEvent) => {
      const cur = live.current;
      if (!cur.q || e.isComposing) return;
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); return; }
      if (!cur.hits.length) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault(); e.stopPropagation();
        setActive((i) => (i + (e.key === "ArrowDown" ? 1 : cur.hits.length - 1)) % cur.hits.length);
      } else if (e.key === "Enter" || e.key === "Tab") {
        // before the comment box's "Enter sends"
        e.preventDefault(); e.stopPropagation();
        pick(cur.hits[cur.active] ?? cur.hits[0]);
      }
    };
    const up = (e: KeyboardEvent) => { if (!["ArrowDown", "ArrowUp", "Enter", "Tab", "Escape"].includes(e.key)) check(); };
    const blur = () => setTimeout(close, 150);
    el.addEventListener("input", check);
    el.addEventListener("click", check);
    el.addEventListener("keyup", up);
    el.addEventListener("keydown", keys);
    el.addEventListener("blur", blur);
    return () => {
      el.removeEventListener("input", check);
      el.removeEventListener("click", check);
      el.removeEventListener("keyup", up);
      el.removeEventListener("keydown", keys);
      el.removeEventListener("blur", blur);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  // the names: after a short pause, remembered per query
  useEffect(() => {
    if (!q) return;
    const key = q.q.trim().toLowerCase();
    setActive(0);
    const hit = CACHE.get(key);
    if (hit) { setHits(hit); setBusy(false); return; }
    setHits([]); // never pick from the last search's names while this one loads
    setBusy(true);
    let stop = false;
    const t = setTimeout(() => {
      searchMentions(key)
        .then((r) => { CACHE.set(key, r); if (!stop) setHits(r); })
        .catch(() => { if (!stop) setHits([]); })
        .finally(() => { if (!stop) setBusy(false); });
    }, key ? 140 : 0);
    return () => { stop = true; clearTimeout(t); };
  }, [q]);

  useEffect(() => {
    const el = target.current;
    if (!el) return;
    el.setAttribute("aria-autocomplete", "list");
    if (q && pos) { el.setAttribute("aria-controls", listId); el.setAttribute("aria-expanded", "true"); }
    else { el.removeAttribute("aria-controls"); el.setAttribute("aria-expanded", "false"); }
  }, [q, pos, target, listId]);

  if (!q || !pos || typeof document === "undefined") return null;
  const host = document.body;
  return createPortal(
    // inside a .zip wrapper so the Hub's avatar and text styles apply on every page
    <div className="zip" style={{ display: "contents" }}>
    <div
      className={`mnpick${pos.up ? " up" : ""}`}
      style={{ left: pos.left, top: pos.top }}
      onMouseDown={(e) => e.preventDefault()} // keep the caret in the box
    >
      <div className="mnhead">{q.q.trim() ? "Mention a member" : "Type a name to mention someone"}</div>
      <ul id={listId} role="listbox" aria-label="Members to mention">
        {hits.map((h, i) => (
          <li key={h.id} role="option" aria-selected={i === active} className={i === active ? "on" : undefined} onMouseMove={() => setActive(i)} onClick={() => pick(h)}>
            <ZipAv name={h.full_name} src={h.avatar_url} size="s" />
            <span className="mnt">
              <b>{h.full_name}</b>
              {h.headline && <small>{h.headline}</small>}
            </span>
            {h.connected && <span className="mnc">Connection</span>}
          </li>
        ))}
      </ul>
      {!hits.length && !busy && q.q.trim().length >= 1 && <div className="mnempty">No members match “{q.q.trim()}”</div>}
      {busy && !hits.length && <div className="mnempty">Searching…</div>}
    </div>
    </div>,
    host,
  );
}
