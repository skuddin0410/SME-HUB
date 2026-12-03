"use client";

import { AlertTriangle, HelpCircle } from "lucide-react";
import { useEffect, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";

/**
 * Dec 3 (SK): the CMS asks "are you sure?" in its own window instead of the browser's alert box.
 * askConfirm("Delete this post? This cannot be undone.") resolves true on the main button, false on Cancel, Esc or a
 * click outside. The first sentence becomes the title and the rest the explanation; the main button takes the first
 * word of the question ("Delete", "Hide", "Undo"…), red when the action removes something.
 */
type Ask = { message: string; ok?: string; danger?: boolean };

const VERBS = ["Delete", "Remove", "Hide", "Show", "Undo", "Create", "Publish", "Unpublish", "Archive", "Restore", "Approve", "Reject", "Ban", "Suspend", "Unsuspend", "Send", "Reset", "Revoke", "Pin", "Unpin", "Merge", "Cancel", "Turn", "Make", "Close", "Reopen", "Feature", "Clear"];
const DANGER = /\b(delete|remove|ban|suspend|revoke|reject|undo|for good|cannot be undone|can't be undone|can’t be undone)\b/i;

let root: Root | null = null;
export function askConfirm(message: string, opts: { ok?: string; danger?: boolean } = {}): Promise<boolean> {
  if (typeof document === "undefined") return Promise.resolve(false);
  if (!root) {
    const el = document.createElement("div");
    el.id = "cms-confirm";
    document.body.appendChild(el);
    root = createRoot(el);
  }
  return new Promise((resolve) => {
    const done = (v: boolean) => { root?.render(null); resolve(v); };
    root!.render(<ConfirmModal ask={{ message, ...opts }} onDone={done} />);
  });
}

function split(message: string) {
  const m = message.trim().match(/^(.+?[?.!])\s+([\s\S]+)$/);
  return m ? { title: m[1], body: m[2] } : { title: message.trim(), body: "" };
}

function ConfirmModal({ ask, onDone }: { ask: Ask; onDone: (v: boolean) => void }) {
  const { title, body } = split(ask.message);
  const first = title.split(/\s+/)[0]?.replace(/[^A-Za-z]/g, "") ?? "";
  const ok = ask.ok ?? (VERBS.includes(first) && first !== "Cancel" ? first : "Yes, continue");
  const danger = ask.danger ?? DANGER.test(ask.message);
  const okRef = useRef<HTMLButtonElement>(null);
  const back = useRef<Element | null>(null);
  useEffect(() => {
    back.current = document.activeElement;
    okRef.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); onDone(false); } };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      (back.current as HTMLElement | null)?.focus?.();
    };
  }, [onDone]);
  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-zinc-950/40 p-4 backdrop-blur-[2px] animate-in fade-in"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onDone(false); }}
    >
      <div role="alertdialog" aria-modal="true" aria-labelledby="cmsc-t" aria-describedby={body ? "cmsc-b" : undefined}
        className="w-full max-w-[26rem] rounded-2xl border border-zinc-200 bg-white p-6 shadow-[0_24px_60px_-16px_rgba(16,24,40,.35)]">
        <div className="flex gap-4">
          <span className={`flex h-10 w-10 flex-none items-center justify-center rounded-full ${danger ? "bg-rose-50 text-rose-600" : "bg-zinc-100 text-zinc-700"}`}>
            {danger ? <AlertTriangle className="h-5 w-5" /> : <HelpCircle className="h-5 w-5" />}
          </span>
          <div className="min-w-0 pt-1">
            <h2 id="cmsc-t" className="text-[1.0313rem] font-semibold leading-snug text-zinc-950">{title}</h2>
            {body && <p id="cmsc-b" className="mt-1.5 text-[0.875rem] leading-relaxed text-zinc-600">{body}</p>}
          </div>
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={() => onDone(false)}
            className="inline-flex h-9 items-center rounded-lg border border-zinc-200 bg-white px-4 text-[0.875rem] font-semibold text-zinc-700 hover:bg-zinc-50">
            Cancel
          </button>
          <button ref={okRef} type="button" onClick={() => onDone(true)}
            className={`inline-flex h-9 items-center rounded-lg px-4 text-[0.875rem] font-semibold text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${danger ? "bg-rose-600 hover:bg-rose-700 focus-visible:ring-rose-300" : "bg-zinc-900 hover:bg-zinc-800 focus-visible:ring-zinc-300"}`}>
            {ok}
          </button>
        </div>
      </div>
    </div>
  );
}

/** For a submit button: stops the click, asks, and submits the same form with the same button when confirmed. */
export function confirmThenSubmit(e: React.MouseEvent<HTMLButtonElement>, message: string) {
  e.preventDefault();
  const btn = e.currentTarget;
  void askConfirm(message).then((yes) => {
    if (yes && btn.form) btn.form.requestSubmit(btn);
  });
}
