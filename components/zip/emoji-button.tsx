"use client";

import { useEffect, useRef, useState } from "react";

/** Update 78: a small emoji picker for comments and replies. Inserts the emoji where the cursor is. */
export const EMOJIS = ["😀", "😂", "😊", "😍", "🤩", "😎", "🤔", "😅", "🙏", "👏", "🙌", "👍", "👌", "💪", "🤝", "👋", "🎉", "🥳", "🔥", "✨", "💯", "❤️", "💡", "🚀", "📈", "💼", "🏆", "✅", "🇨🇦", "🍁", "☕", "👀"];

export function insertAt(el: HTMLTextAreaElement | null, value: string, text: string): { next: string; caret: number } {
  const a = el?.selectionStart ?? value.length;
  const b = el?.selectionEnd ?? value.length;
  return { next: value.slice(0, a) + text + value.slice(b), caret: a + text.length };
}

export function EmojiButton({ onPick, disabled }: { onPick: (e: string) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", off);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", off); document.removeEventListener("keydown", esc); };
  }, [open]);
  return (
    <span className="emjwrap" ref={box}>
      <button type="button" className="emjbtn" aria-label="Add an emoji" aria-expanded={open} aria-haspopup="true" disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={() => setOpen((o) => !o)}>
        <span aria-hidden="true">🙂</span>
      </button>
      {open && (
        <span className="emjpop" role="group" aria-label="Emoji">
          {EMOJIS.map((x) => (
            <button key={x} type="button" aria-label={`Add ${x}`} onMouseDown={(e) => e.preventDefault()} onClick={() => { onPick(x); setOpen(false); }}>{x}</button>
          ))}
        </span>
      )}
    </span>
  );
}
