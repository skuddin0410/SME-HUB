"use client";

import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";
import { askConfirm } from "@/components/cms/confirm";
import { BTN_DANGER, BTN_OUTLINE, BTN_PRIMARY, INPUT } from "@/components/cms/ui";

/** The name a person would use for a field: its label's first line, else its aria-label, else its name. */
function fieldName(el: Element): string {
  const input = el as HTMLInputElement;
  const lab = input.labels?.[0]?.innerText?.split("\n")[0]?.trim();
  const name = lab || input.getAttribute("aria-label") || input.name || "";
  return name.replace(/\s*\(optional\)\s*$/i, "").replace(/[_-]+/g, " ").trim();
}

/**
 * CMS Phase 4b (Dec 9, SK): the one Save bar every CMS edit page uses. Put it as the last thing inside the form.
 * It sits at the bottom of the screen, names what changed ("Unsaved changes · Website"), offers Discard, and asks
 * before the page is left with unsaved changes.
 */
export function SaveBar({ label = "Save", pending: busy, extra, also = [] }: { label?: string; pending?: boolean; extra?: React.ReactNode; /** changes the form can't see itself (a picture, a list) */ also?: string[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [typed, setChanged] = useState<string[]>([]);
  const changed = [...typed, ...also.filter((a) => !typed.includes(a))];
  const { pending: formPending } = useFormStatus();
  const pending = busy ?? formPending;
  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    const mark = (e: Event) => {
      const t = e.target as Element | null;
      if (!t || !("name" in t) || !(t as HTMLInputElement).name || (t as HTMLInputElement).type === "hidden") return;
      const n = fieldName(t);
      if (n) setChanged((c) => (c.includes(n) ? c : [...c, n]));
    };
    form.addEventListener("input", mark);
    form.addEventListener("change", mark);
    return () => {
      form.removeEventListener("input", mark);
      form.removeEventListener("change", mark);
    };
  }, []);
  // a save that has finished leaves nothing unsaved (an error shows in the page's own message)
  const was = useRef(false);
  useEffect(() => {
    if (was.current && !pending) setChanged([]);
    was.current = !!pending;
  }, [pending]);
  const dirty = changed.length > 0;
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      if (pending) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, pending]);
  const names = changed.length > 3 ? `${changed.slice(0, 3).join(", ")} and ${changed.length - 3} more` : changed.join(", ");
  return (
    <div ref={ref} className="sticky bottom-3 z-20 mt-2 flex flex-wrap items-center gap-2 rounded-2xl border border-zinc-200 bg-white/95 px-4 py-3 shadow-[0_-4px_18px_rgba(0,0,0,0.06)] backdrop-blur">
      {dirty ? (
        <span className="flex min-w-0 items-center gap-2 text-[0.875rem]">
          <span aria-hidden className="h-2 w-2 flex-none rounded-full bg-amber-500" />
          <b>Unsaved changes</b>
          <span className="truncate text-zinc-500">· {names}</span>
        </span>
      ) : (
        <span className="text-[0.875rem] text-zinc-500">No unsaved changes</span>
      )}
      <span className="flex-1" />
      {extra}
      <button
        type="button"
        className={`${BTN_OUTLINE} !text-zinc-800`}
        disabled={!dirty || pending}
        onClick={async () => {
          if (await askConfirm("Discard your changes? The page goes back to its last saved version.", { ok: "Discard" })) {
            setChanged([]);
            window.location.reload();
          }
        }}
      >
        Discard
      </button>
      <button type="submit" className={`${BTN_PRIMARY} !text-white`} disabled={pending}>
        {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
        {label}
      </button>
    </div>
  );
}

/**
 * CMS Phase 4b: a delete that can't be undone asks for the thing's name to be typed first. The button unlocks when
 * the name matches (capitals and extra spaces don't matter).
 */
export function TypedDelete({ action, name, what, button }: { action: () => void; name: string; what: string; button: string }) {
  const [v, setV] = useState("");
  const ok = v.trim().replace(/\s+/g, " ").toLowerCase() === name.trim().replace(/\s+/g, " ").toLowerCase();
  return (
    <form action={action} className="grid gap-2">
      <label className="grid gap-1 text-[0.8125rem] font-semibold text-zinc-700">
        To confirm, type the {what}
        <input value={v} onChange={(e) => setV(e.target.value)} placeholder={name} autoComplete="off" spellCheck={false}
          className={`${INPUT} font-normal ${v && !ok ? "!border-rose-400" : ""}`} />
      </label>
      <span className="flex flex-wrap items-center gap-2">
        <DeleteGo ok={ok} label={button} />
        {!ok && <span className="text-[0.8125rem] text-zinc-500">Unlocks when the {what} matches</span>}
      </span>
    </form>
  );
}

function DeleteGo({ ok, label }: { ok: boolean; label: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={!ok || pending} className={`${BTN_DANGER} !text-rose-700 disabled:opacity-45`}>
      {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
      {label}
    </button>
  );
}
