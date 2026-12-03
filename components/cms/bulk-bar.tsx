"use client";

import { confirmThenSubmit } from "@/components/cms/confirm";
import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";
import { BTN_OUTLINE, BTN_PRIMARY } from "@/components/cms/ui";

/**
 * CMS Business listings: tick businesses (the checkboxes on each card belong to this form through form="…"), then
 * publish them or move them back to draft in one go. "Select all on this page" ticks every card shown. The buttons
 * stay off until something is ticked and ask before changing anything.
 */
export function BulkBar({ formId }: { formId: string }) {
  const [n, setN] = useState(0);
  const [total, setTotal] = useState(0);
  const all = useRef<HTMLInputElement>(null);
  const boxes = () => [...document.querySelectorAll<HTMLInputElement>(`input[type=checkbox][name=ids][form="${formId}"]`)];

  useEffect(() => {
    const count = () => {
      const b = boxes();
      const on = b.filter((x) => x.checked).length;
      setN(on);
      setTotal(b.length);
      if (all.current) {
        all.current.checked = b.length > 0 && on === b.length;
        all.current.indeterminate = on > 0 && on < b.length;
      }
    };
    count();
    document.addEventListener("change", count);
    return () => document.removeEventListener("change", count);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formId]);

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-zinc-200 bg-white p-3">
      <label className="flex items-center gap-2 text-[0.875rem] font-medium text-zinc-700">
        <input
          ref={all}
          type="checkbox"
          className="h-4 w-4"
          disabled={!total}
          onChange={(e) => {
            for (const b of boxes()) b.checked = e.target.checked;
            document.dispatchEvent(new Event("change"));
          }}
        />
        Select all on this page
      </label>
      <span className="text-[0.8438rem] text-zinc-500" aria-live="polite">{n ? `${n} selected` : "None selected"}</span>
      <span className="ml-auto flex flex-wrap gap-2">
        <Act n={n} to="published" className={BTN_PRIMARY} label="Publish selected" ask={(k) => `Publish ${k} ${k === 1 ? "business" : "businesses"}? They will show in the business directory for everyone.`} />
        <Act n={n} to="draft" className={BTN_OUTLINE} label="Move selected to draft" ask={(k) => `Move ${k} ${k === 1 ? "business" : "businesses"} back to draft? They will be hidden from the directory until published again.`} />
      </span>
    </div>
  );
}

function Act({ n, to, className, label, ask }: { n: number; to: string; className: string; label: string; ask: (n: number) => string }) {
  const { pending, data } = useFormStatus();
  const mine = pending && data?.get("to") === to;
  return (
    <button
      type="submit"
      name="to"
      value={to}
      disabled={!n || pending}
      className={className}
      onClick={(e) => {
        confirmThenSubmit(e, ask(n));
      }}
    >
      {mine && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
      {label}
    </button>
  );
}
