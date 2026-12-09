"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { cmsFindAccounts, cmsFindBusinesses, type Pick } from "@/app/cms/cleanup-actions";
import { businessIssues } from "@/lib/cms-cleanup";
import { categoryCheck, cityCheck } from "@/lib/cms-cities";
import { BTN_OUTLINE, BTN_PRIMARY, INPUT } from "@/components/cms/ui";

/** CMS Phase 6d (Dec 9, SK): find the other business page or account to merge with, then open the comparison. */
export function MergePicker({ kind, from, placeholder }: { kind: "business" | "member"; from: string; placeholder: string }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Pick[]>([]);
  const [, start] = useTransition();
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setFound([]); return; }
    const t = setTimeout(() => start(async () => setFound(kind === "business" ? await cmsFindBusinesses(term, from) : await cmsFindAccounts(term, from))), 250);
    return () => clearTimeout(t);
  }, [q, kind, from]);
  const base = kind === "business" ? "/cms/businesses/merge" : "/cms/members/merge";
  return (
    <div className="grid gap-2">
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} aria-label={placeholder} className={INPUT} />
      {found.length > 0 && (
        <ul className="divide-y divide-zinc-100 rounded-lg border border-zinc-200 bg-white">
          {found.map((p) => (
            <li key={p.id} className="flex items-center gap-2 px-3 py-2 text-[0.875rem]">
              <span className="min-w-0 flex-1"><b className="block truncate">{p.name}</b>{p.sub && <span className="block truncate text-[0.8125rem] text-zinc-500">{p.sub}</span>}</span>
              <button type="button" onClick={() => router.push(`${base}?a=${from}&b=${p.id}`)} className={`${BTN_OUTLINE} h-8 px-2.5`}>Compare</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The typed confirmation: the button only works once MERGE is typed. */
export function MergeConfirm({ action, button }: { action: (form: FormData) => void; button: string }) {
  const [v, setV] = useState("");
  const ok = v.trim().toUpperCase() === "MERGE";
  return (
    <form action={action} className="grid gap-2">
      <label className="grid gap-1 text-[0.8125rem] font-semibold text-zinc-700">To confirm, type MERGE
        <input name="confirm" value={v} onChange={(e) => setV(e.target.value)} autoComplete="off" placeholder="MERGE" className={`${INPUT} font-normal`} />
      </label>
      <button type="submit" disabled={!ok} className={`${BTN_PRIMARY} w-fit`}>{button}</button>
    </form>
  );
}

/** Field checks as you type, inside the CMS business Details form (city, province, website). */
export function FieldChecks() {
  const [issues, setIssues] = useState<string[]>([]);
  useEffect(() => {
    const el = document.getElementById("cms-field-checks");
    const form = el?.closest("form");
    if (!form) return;
    const read = () => {
      const val = (n: string) => (form.elements.namedItem(n) as HTMLInputElement | HTMLSelectElement | null)?.value ?? "";
      if (!form.elements.namedItem("city") && !form.elements.namedItem("website")) return;
      const w = val("website").trim();
      const cc = cityCheck(val("city"));
      const cat = categoryCheck(val("category"));
      setIssues([
        ...businessIssues({ city: val("city"), province: val("province"), website: w && !/^https?:\/\//i.test(w) ? `https://${w}` : w }),
        ...(cc ? [cc.fix ? `${cc.issue} (did you mean ${cc.fix}?)` : cc.issue] : []),
        ...(cat ? [cat] : []),
      ]);
    };
    read();
    form.addEventListener("input", read);
    form.addEventListener("change", read);
    return () => { form.removeEventListener("input", read); form.removeEventListener("change", read); };
  }, []);
  return (
    <div id="cms-field-checks" aria-live="polite">
      {issues.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[0.875rem] text-amber-900">
          <b>Needs fixing:</b> {issues.join(" · ")}. Members find pages by city and province, and the website is the main link on the page.
        </div>
      )}
    </div>
  );
}
