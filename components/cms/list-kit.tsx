"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { Loader2, MoreHorizontal } from "lucide-react";
import { confirmThenSubmit } from "@/components/cms/confirm";

/**
 * CMS Phase 4a (Dec 9, SK): the one list pattern. Every row's buttons live in a "⋯" menu; Delete is last, red and asks
 * first. Items are passed in from the server page (links and small forms), so the menu adds no logic of its own.
 */
export function RowMenu({ label, children }: { label: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top?: number; bottom?: number; right: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    // the menu floats over the page, so a table's rounded card can't cut it off; near the bottom it opens upward
    const r = btn.current!.getBoundingClientRect();
    const right = window.innerWidth - r.right;
    setPos(window.innerHeight - r.bottom < 300 ? { bottom: window.innerHeight - r.top + 4, right } : { top: r.bottom + 4, right });
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); btn.current?.focus(); } };
    const shut = () => setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", key);
    window.addEventListener("scroll", shut, true);
    window.addEventListener("resize", shut);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", key);
      window.removeEventListener("scroll", shut, true);
      window.removeEventListener("resize", shut);
    };
  }, [open]);
  useEffect(() => {
    if (open && pos) box.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
  }, [open, pos]);
  return (
    <div ref={box} className="relative inline-block text-left">
      <button
        ref={btn}
        type="button"
        aria-label={`Actions for ${label}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
        className={`grid h-8 w-8 place-items-center rounded-lg text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 ${open ? "bg-zinc-100" : ""}`}
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>
      {open && pos && (
        <div
          id={id}
          style={{ position: "fixed", top: pos.top, bottom: pos.bottom, right: pos.right }}
          role="menu"
          onKeyDown={(e) => {
            const items = [...(box.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])];
            const i = items.indexOf(document.activeElement as HTMLElement);
            if (e.key === "ArrowDown") { e.preventDefault(); items[(i + 1) % items.length]?.focus(); }
            if (e.key === "ArrowUp") { e.preventDefault(); items[(i - 1 + items.length) % items.length]?.focus(); }
          }}
          className="z-50 w-56 rounded-xl border border-zinc-200 bg-white p-1.5 text-[0.875rem] shadow-xl"
        >
          {children}
        </div>
      )}
    </div>
  );
}

const ITEM = "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left hover:bg-zinc-100 focus:bg-zinc-100 focus:outline-none";

/** A link in a row menu. */
export function MenuLink({ href, children, external }: { href: string; children: React.ReactNode; external?: boolean }) {
  return (
    <a role="menuitem" href={href} className={`${ITEM} text-zinc-800`} {...(external ? { target: "_blank", rel: "noreferrer" } : {})}>
      {children}
    </a>
  );
}

/** A button in a row menu that runs a server action; `danger` makes it the red Delete at the bottom. */
export function MenuAction({ action, children, confirm, danger }: { action: () => void; children: React.ReactNode; confirm?: string; danger?: boolean }) {
  return (
    <form action={action} className={danger ? "mt-1 border-t border-zinc-100 pt-1" : ""}>
      <MenuSubmit confirm={confirm} danger={danger}>{children}</MenuSubmit>
    </form>
  );
}

function MenuSubmit({ children, confirm, danger }: { children: React.ReactNode; confirm?: string; danger?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button
      role="menuitem"
      type="submit"
      disabled={pending}
      onClick={(e) => { if (confirm) confirmThenSubmit(e, confirm); }}
      className={`${ITEM} ${danger ? "font-semibold text-rose-700 hover:!bg-rose-50 focus:!bg-rose-50" : "text-zinc-800"}`}
    >
      {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
      {children}
    </button>
  );
}

const BAR_BTN = "inline-flex h-8 items-center gap-1.5 rounded-md border border-zinc-600 bg-zinc-800 px-3 text-[0.8125rem] font-semibold text-white hover:bg-zinc-700 disabled:opacity-40";
const BAR_IDLE = "inline-flex h-8 items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-3 text-[0.8125rem] font-semibold text-zinc-400";
const BAR_RED = "inline-flex h-8 items-center gap-1.5 rounded-md border border-rose-600 bg-rose-600 px-3 text-[0.8125rem] font-semibold text-white hover:bg-rose-700 disabled:opacity-40";

export type BulkAct = { act: string; label: string; ask?: (n: number) => string; danger?: boolean };

/** The dark bar that appears once rows are ticked. Rows join through form="…" (see RowCheck). */
export function BulkBar({ formId, action, acts, hint }: { formId: string; action: (f: FormData) => void; acts: BulkAct[]; hint: string }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    const count = () => setN(boxes(formId).filter((x) => x.checked).length);
    count();
    document.addEventListener("change", count);
    return () => document.removeEventListener("change", count);
  }, [formId]);
  return (
    <form id={formId} action={action} className={`flex flex-wrap items-center gap-2 rounded-2xl p-2.5 pl-4 transition-colors ${n ? "bg-zinc-900 text-white" : "border border-zinc-200 bg-white text-zinc-500"}`}>
      <span className="text-[0.875rem] font-semibold" aria-live="polite">{n ? `${n} selected` : hint}</span>
      <span className="flex-1" />
      {acts.map((a) => (
        <BulkButton key={a.act} a={a} n={n} />
      ))}
    </form>
  );
}

function BulkButton({ a, n }: { a: BulkAct; n: number }) {
  const { pending, data } = useFormStatus();
  const mine = pending && data?.get("act") === a.act;
  return (
    <button type="submit" name="act" value={a.act} disabled={!n || pending} className={!n ? BAR_IDLE : a.danger ? BAR_RED : BAR_BTN} onClick={(e) => { if (a.ask) confirmThenSubmit(e, a.ask(n)); }}>
      {mine && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
      {a.label}
    </button>
  );
}

const boxes = (formId: string) => [...document.querySelectorAll<HTMLInputElement>(`input[type=checkbox][name=ids][form="${formId}"]`)];

/** One row's tick box. */
export function RowCheck({ formId, id, label }: { formId: string; id: string; label: string }) {
  return <input type="checkbox" name="ids" value={id} form={formId} aria-label={`Select ${label}`} className="h-4 w-4 accent-[#0079C4]" />;
}

/** "Select all on this page" in the table head. */
export function AllCheck({ formId }: { formId: string }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const sync = () => {
      const b = boxes(formId);
      const on = b.filter((x) => x.checked).length;
      if (ref.current) {
        ref.current.checked = b.length > 0 && on === b.length;
        ref.current.indeterminate = on > 0 && on < b.length;
      }
    };
    document.addEventListener("change", sync);
    return () => document.removeEventListener("change", sync);
  }, [formId]);
  return (
    <input ref={ref} type="checkbox" aria-label="Select all on this page" className="h-4 w-4 accent-[#0079C4]"
      onChange={(e) => { for (const b of boxes(formId)) b.checked = e.target.checked; document.dispatchEvent(new Event("change")); }} />
  );
}
