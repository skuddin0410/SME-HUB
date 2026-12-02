"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Globe, Loader2, Minus, RotateCcw, Sparkles } from "lucide-react";
import type { SiteFields } from "@/lib/site-facts";

/**
 * Dec 3 (SK): the website assistant beside CMS → Add a business. Typing a website and leaving the box (or Fill) reads
 * the site on the server (readWebsite) and fills only the empty fields; each filled field is highlighted until edited.
 */
type Read = (website: string) => Promise<{ ok: true; fields: SiteFields; usedAi: boolean; site: string } | { ok: false; error: string }>;
type Apply = (fields: SiteFields) => string[];
type State =
  | { at: "idle" }
  | { at: "working"; site: string; step: number }
  | { at: "done"; site: string; fields: SiteFields; filled: string[]; usedAi: boolean }
  | { at: "error"; site: string; error: string };

const STEPS = ["Opening the website", "Finding social links and contact details", "Choosing a category and writing a description"];
const LABELS: Record<string, string> = {
  instagram: "Instagram", facebook: "Facebook", linkedin: "LinkedIn", bizEmail: "Business email", phone: "Phone", street: "Street address",
  city: "City", province: "Province", postal: "Postal code", bookingUrl: "Booking link", logoUrl: "Logo", coverUrl: "Cover image",
  name: "Business name", description: "Short description", about: "About", category: "Category", sub: "Subcategory", kind: "Business type",
  serviceArea: "Area served",
};
// what the panel always reports on, found or not
const LOOKED_FOR = ["instagram", "facebook", "linkedin", "bizEmail", "phone", "street", "logoUrl", "coverUrl", "category", "description"];
const looksLikeSite = (v: string) => /^(https?:\/\/)?[^\s/]+\.[a-z]{2,}(\/\S*)?$/i.test(v.trim());

export function useSiteAssistant(readWebsite: Read, apply: Apply) {
  const [state, setState] = useState<State>({ at: "idle" });
  const last = useRef("");
  const run = useRef(0);
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const read = (value: string, force = false) => {
    const site = value.trim();
    if (!site || !looksLikeSite(site) || state.at === "working" || (!force && site === last.current)) return;
    last.current = site;
    const id = ++run.current;
    timers.current.forEach(clearTimeout);
    setState({ at: "working", site, step: 0 });
    // the steps move on while the server works (reading pages first, then the AI)
    timers.current = [1400, 4200].map((ms, i) => window.setTimeout(() => setState((s) => (s.at === "working" && run.current === id ? { ...s, step: i + 1 } : s)), ms));
    readWebsite(site)
      .then((r) => {
        if (run.current !== id) return;
        timers.current.forEach(clearTimeout);
        if (!r.ok) return setState({ at: "error", site, error: r.error });
        setState({ at: "done", site: r.site, fields: r.fields, filled: apply(r.fields), usedAi: r.usedAi });
      })
      .catch(() => {
        if (run.current !== id) return;
        timers.current.forEach(clearTimeout);
        setState({ at: "error", site, error: "The website couldn’t be read. Check your connection and try again." });
      });
  };
  return { state, read, busy: state.at === "working" };
}

export function SiteAssistant({ a }: { a: ReturnType<typeof useSiteAssistant> }) {
  const s = a.state;
  return (
    <aside className="flex flex-col gap-3 rounded-2xl border border-violet-200 bg-gradient-to-b from-violet-50/70 to-white p-4 lg:sticky lg:top-4" aria-live="polite">
      <p className="flex items-center gap-2 text-[0.875rem] font-semibold text-zinc-900">
        <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-violet-600 text-white"><Sparkles className="h-4 w-4" /></span>
        Website assistant
      </p>

      {s.at === "idle" && (
        <p className="text-[0.8125rem] leading-relaxed text-zinc-600">
          Type the business&apos;s website and I&apos;ll read it and fill in what I find: social links, email and phone, address, logo, cover
          image, category and a short description. I only fill empty fields, and you check everything before adding.
        </p>
      )}

      {s.at === "working" && (
        <>
          <p className="flex items-center gap-1.5 text-[0.8125rem] text-zinc-600"><Globe className="h-3.5 w-3.5" /> Reading <b className="truncate">{s.site}</b></p>
          <ol className="flex flex-col gap-2">
            {STEPS.map((label, i) => (
              <li key={label} className={`flex items-start gap-2 text-[0.8125rem] ${i > s.step ? "text-zinc-400" : "text-zinc-800"}`}>
                {i < s.step ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /> : i === s.step ? <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-violet-600 motion-reduce:animate-none" /> : <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-zinc-300 mx-1" />}
                {label}{i === s.step ? "…" : ""}
              </li>
            ))}
          </ol>
        </>
      )}

      {s.at === "error" && (
        <>
          <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[0.8125rem] text-rose-800" role="alert">{s.error}</p>
          <button type="button" className="inline-flex h-8 items-center gap-1.5 self-start rounded-lg border border-zinc-300 bg-white px-3 text-[0.8125rem] font-semibold text-zinc-800 hover:bg-zinc-50" onClick={() => a.read(s.site, true)}>
            <RotateCcw className="h-3.5 w-3.5" /> Try again
          </button>
        </>
      )}

      {s.at === "done" && (
        <>
          <p className="text-[0.8125rem] text-zinc-700">
            {s.filled.length > 0
              ? <>Filled <b>{s.filled.length} {s.filled.length === 1 ? "field" : "fields"}</b> from <b>{s.site}</b>. They&apos;re highlighted: check them before adding.</>
              : <>Read <b>{s.site}</b>. {Object.keys(s.fields).length ? "The fields it found were already filled in." : "It didn’t state anything I could fill in."}</>}
          </p>
          {(s.fields.logoUrl || s.fields.coverUrl) && (
            <div className="flex items-center gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {s.fields.logoUrl && <img src={s.fields.logoUrl} alt="Logo found" referrerPolicy="no-referrer" className="h-12 w-12 rounded-lg border border-zinc-200 bg-white object-contain" />}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {s.fields.coverUrl && <img src={s.fields.coverUrl} alt="Cover image found" referrerPolicy="no-referrer" className="h-12 min-w-0 flex-1 rounded-lg border border-zinc-200 object-cover" />}
            </div>
          )}
          <ul className="flex flex-col gap-1.5">
            {[...new Set([...LOOKED_FOR, ...Object.keys(s.fields)])].filter((k) => LABELS[k]).map((k) => {
              const found = !!s.fields[k as keyof SiteFields];
              const filled = s.filled.includes(k);
              return (
                <li key={k} className={`flex items-center gap-2 text-[0.8125rem] ${found ? "text-zinc-800" : "text-zinc-400"}`}>
                  {found ? <Check className="h-4 w-4 shrink-0 text-emerald-600" /> : <Minus className="h-4 w-4 shrink-0" />}
                  <span className="grow">{LABELS[k]}</span>
                  <span className="text-[0.75rem] text-zinc-500">{!found ? "not found" : filled ? "filled" : "kept yours"}</span>
                </li>
              );
            })}
          </ul>
          {!s.fields.category && <p className="text-[0.75rem] text-zinc-500">I couldn&apos;t choose a category this time; please pick one yourself.</p>}
          <button type="button" className="inline-flex h-8 items-center gap-1.5 self-start rounded-lg border border-zinc-300 bg-white px-3 text-[0.8125rem] font-semibold text-zinc-800 hover:bg-zinc-50" onClick={() => a.read(s.site, true)}>
            <RotateCcw className="h-3.5 w-3.5" /> Read again
          </button>
        </>
      )}
    </aside>
  );
}
