"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { BTN_OUTLINE, INPUT } from "@/components/cms/ui";

/**
 * CMS Phase 5b (Dec 9, SK): a short list edited in place (outcomes, who a course suits, what a marker checks).
 * Sent with the form as JSON in a hidden field named `name`.
 */
export function ListEditor({ name, label, items, onChange, max = 12, placeholder, error }: {
  name: string; label: string; items: string[]; onChange: (v: string[]) => void; max?: number; placeholder: string; error?: string;
}) {
  const [draft, setDraft] = useState("");
  const add = () => { const v = draft.replace(/\s+/g, " ").trim(); if (v && items.length < max) onChange([...items, v]); setDraft(""); };
  return (
    <fieldset className="grid gap-1.5">
      <legend className="mb-1 text-[0.8125rem] font-semibold text-zinc-700">{label}</legend>
      <input type="hidden" name={name} value={JSON.stringify(items)} />
      {items.length > 0 && (
        <ul className="grid gap-1">
          {items.map((it, i) => (
            <li key={`${i}-${it}`} className="flex items-center gap-2 rounded-lg border border-zinc-200 px-2.5 py-1">
              <input aria-label={`${label}, item ${i + 1}`} value={it} maxLength={300} onChange={(e) => onChange(items.map((x, j) => (j === i ? e.target.value : x)))}
                className="h-7 min-w-0 flex-1 bg-transparent text-[0.875rem] focus:outline-none" />
              <button type="button" aria-label={`Move item ${i + 1} up`} disabled={i === 0} onClick={() => { const n = [...items]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; onChange(n); }} className="px-1 text-zinc-500 disabled:opacity-30">↑</button>
              <button type="button" aria-label={`Remove item ${i + 1}`} onClick={() => onChange(items.filter((_, j) => j !== i))} className="px-1 text-zinc-500 hover:text-rose-700"><X className="h-4 w-4" /></button>
            </li>
          ))}
        </ul>
      )}
      {items.length < max && (
        <div className="flex gap-2">
          <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={placeholder} maxLength={300} aria-label={`Add to ${label}`}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} className={`${INPUT} min-w-0 flex-1`} />
          <button type="button" className={BTN_OUTLINE} disabled={!draft.trim()} onClick={add}>Add</button>
        </div>
      )}
      {error && <p className="text-[0.8125rem] text-rose-700">{error}</p>}
    </fieldset>
  );
}
