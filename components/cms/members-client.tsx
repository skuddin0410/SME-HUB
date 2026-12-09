"use client";

import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";
import { confirmThenSubmit } from "@/components/cms/confirm";
import { BTN_OUTLINE, BTN_PRIMARY, INPUT, SELECT } from "@/components/cms/ui";
import { SUSPEND_REASONS } from "@/lib/cms-members";

const BAR_BTN = "inline-flex h-8 items-center gap-1.5 rounded-md border border-zinc-600 bg-zinc-800 px-3 text-[0.8125rem] font-semibold text-white hover:bg-zinc-700 disabled:opacity-40";
const BAR_RED = "inline-flex h-8 items-center gap-1.5 rounded-md border border-rose-600 bg-rose-600 px-3 text-[0.8125rem] font-semibold text-white hover:bg-rose-700 disabled:opacity-40";

/** Ticks a row: the box belongs to the bulk form through form="…", so the table can stay outside it. */
export function RowBox({ formId, id, label }: { formId: string; id: string; label: string }) {
  return <input type="checkbox" name="ids" value={id} form={formId} aria-label={`Select ${label}`} className="h-4 w-4 accent-[#0079C4]" />;
}

/** The "select all" box in the table head. */
export function AllBox({ formId }: { formId: string }) {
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
    <input
      ref={ref}
      type="checkbox"
      aria-label="Select all on this page"
      className="h-4 w-4 accent-[#0079C4]"
      onChange={(e) => {
        for (const b of boxes(formId)) b.checked = e.target.checked;
        document.dispatchEvent(new Event("change"));
      }}
    />
  );
}

const boxes = (formId: string) => [...document.querySelectorAll<HTMLInputElement>(`input[type=checkbox][name=ids][form="${formId}"]`)];

/**
 * CMS Phase 2 (Dec 9, SK): tick members, then Suspend, Change plan, Mark as demo, Export CSV or Delete in one go.
 * The bar turns dark once something is ticked. Suspend opens a window for the reason and the note the member sees.
 */
export function MemberBulkBar({ formId, bulk, suspend, exportTo, demoView, plans, admin = true }: { formId: string; bulk: (f: FormData) => void; suspend: (f: FormData) => void; exportTo: string; demoView: boolean; plans: Record<string, string> ; /** CMS Phase 6a: Moderators only get Suspend */ admin?: boolean}) {
  const [n, setN] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const count = () => setN(boxes(formId).filter((x) => x.checked).length);
    count();
    document.addEventListener("change", count);
    return () => document.removeEventListener("change", count);
  }, [formId]);
  const who = (k: number) => `${k} ${k === 1 ? "member" : "members"}`;
  return (
    <form id={formId} action={bulk} className={`flex flex-wrap items-center gap-2 rounded-2xl p-2.5 pl-4 transition-colors ${n ? "bg-zinc-900 text-white" : "border border-zinc-200 bg-white text-zinc-500"}`}>
      <span className="text-[0.875rem] font-semibold" aria-live="polite">
        {n ? `${n} selected` : "Tick members to act on many at once"}
      </span>
      <span className="flex-1" />
      <button type="button" className={BAR_BTN} disabled={!n} onClick={() => dialog.current?.showModal()}>
        Suspend…
      </button>
      {admin && <><span className="flex items-center gap-1">
        <label htmlFor={`${formId}-plan`} className="sr-only">New plan</label>
        <select id={`${formId}-plan`} name="plan" defaultValue="" disabled={!n} className="h-8 rounded-md border border-zinc-600 bg-zinc-800 px-2 text-[0.8125rem] text-white disabled:opacity-40">
          <option value="">Change plan…</option>
          {Object.entries(plans).map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </select>
        <Act name="plan" className={BAR_BTN} n={n} ask={(k) => `Change the plan for ${who(k)}? Their features change straight away.`} label="Set plan" />
      </span>
      {demoView ? (
        <Act name="undemo" className={BAR_BTN} n={n} ask={(k) => `Mark ${who(k)} as real members? They count again and show on the site.`} label="Mark as real" />
      ) : (
        <Act name="demo" className={BAR_BTN} n={n} ask={(k) => `Mark ${who(k)} as demo? They leave the member counts, and hide from the site when demo accounts are switched off.`} label="Mark as demo" />
      )}
      <button type="submit" formAction={exportTo} formMethod="post" className={BAR_BTN} disabled={!n}>
        Export CSV
      </button>
      <Act name="delete" className={BAR_RED} n={n} ask={(k) => `Delete ${who(k)} for good? Their profiles, posts and messages are removed. This cannot be undone.`} label="Delete…" />
      </>}

      <dialog ref={dialog} aria-labelledby={`${formId}-st`} className="w-[28rem] max-w-[calc(100vw-2rem)] rounded-2xl border border-zinc-200 p-0 text-zinc-900 shadow-2xl backdrop:bg-zinc-950/40">
        <SuspendFields titleId={`${formId}-st`} title={`Suspend ${who(n)}?`} onCancel={() => dialog.current?.close()} action={suspend} />
      </dialog>
    </form>
  );
}

function Act({ name, className, n, ask, label }: { name: string; className: string; n: number; ask: (n: number) => string; label: string }) {
  const { pending, data } = useFormStatus();
  const mine = pending && data?.get("act") === name;
  return (
    <button type="submit" name="act" value={name} disabled={!n || pending} className={className} onClick={(e) => confirmThenSubmit(e, ask(n))}>
      {mine && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
      {label}
    </button>
  );
}

/** Reason, note and email box; used by the bulk bar and by the Suspend button on a member's page. */
export function SuspendFields({ titleId, title, onCancel, action }: { titleId: string; title: string; onCancel: () => void; action: (f: FormData) => void }) {
  return (
    <div className="grid gap-3 p-5">
      <h2 id={titleId} className="font-jakarta text-[1.0625rem] font-bold">{title}</h2>
      <p className="-mt-2 text-[0.8438rem] text-zinc-600">They can’t post, comment or message until you reactivate them.</p>
      <label className="grid gap-1 text-[0.8125rem] font-semibold">
        Reason
        <select name="reason" defaultValue={SUSPEND_REASONS[0]} className={SELECT}>
          {SUSPEND_REASONS.map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
      </label>
      <label className="grid gap-1 text-[0.8125rem] font-semibold">
        Note the member sees (optional)
        <textarea name="note" maxLength={600} rows={3} className={`${INPUT} h-auto py-2 font-normal`} placeholder="For example: Your account looks like a test sign-up. Reply to this email if that’s wrong." />
        <span className="text-[0.75rem] font-normal text-zinc-500">Shown on their “account suspended” bar on the site.</span>
      </label>
      <label className="flex items-center gap-2 text-[0.8438rem]">
        <input type="checkbox" name="email" defaultChecked className="h-4 w-4 accent-[#0079C4]" /> Also email them the reason
      </label>
      <div className="flex justify-end gap-2 pt-1">
        <button type="button" className={BTN_OUTLINE} onClick={onCancel}>Cancel</button>
        <SuspendGo action={action} />
      </div>
    </div>
  );
}

function SuspendGo({ action }: { action: (f: FormData) => void }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" formAction={action} disabled={pending} className={`${BTN_PRIMARY} !bg-rose-600 hover:!bg-rose-700`}>
      {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
      Suspend
    </button>
  );
}

/** The Suspend button on one member's page: the same window, for one id. */
export function SuspendOne({ id, name, action }: { id: string; name: string; action: (f: FormData) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" className={`${BTN_OUTLINE} !border-rose-200 !text-rose-700 hover:!bg-rose-50`} onClick={() => dialog.current?.showModal()}>
        Suspend…
      </button>
      <dialog ref={dialog} aria-labelledby="suspend-one-t" className="w-[28rem] max-w-[calc(100vw-2rem)] rounded-2xl border border-zinc-200 p-0 text-zinc-900 shadow-2xl backdrop:bg-zinc-950/40">
        <form action={action}>
          <input type="hidden" name="ids" value={id} />
          <SuspendFields titleId="suspend-one-t" title={`Suspend ${name || "this member"}?`} onCancel={() => dialog.current?.close()} action={action} />
        </form>
      </dialog>
    </>
  );
}
