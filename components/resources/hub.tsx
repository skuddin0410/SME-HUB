"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { PROVINCE_MENU, RESOURCES_MENU } from "@/lib/site";

/**
 * Update 66 (review item 17): one Resources hub: business guides, Grant Finder, business tools, province and territory
 * guides and audience resources, with search, filters and when each was last reviewed. Dates are reviewed by the team.
 */
type Item = { label: string; href: string; kind: "tools" | "guides" | "province" | "audience"; text: string };
const REVIEWED = "Reviewed November 2026";
const ITEMS: Item[] = [
  { label: "Grant Finder", href: "/grants", kind: "tools", text: "Grants, loans and programs that match your business, with deadlines." },
  { label: "Business tools", href: "/tools", kind: "tools", text: "Calculators and templates for pricing, HST, payroll and cash flow." },
  { label: "My deadlines", href: "/deadlines", kind: "tools", text: "CRA and provincial dates, with reminders before each one." },
  { label: "Business guides", href: "/guides", kind: "guides", text: "Step-by-step guides to starting, registering and growing a business." },
  // { label: "Courses", href: "/courses", kind: "guides", text: "Short courses from Canadian experts, many free." }, // Dec 3 (SK): paused for a few months (lib/paused.ts); bring back with the section.
  ...PROVINCE_MENU.map((p) => ({ label: p.label, href: p.href, kind: "province" as const, text: `Registering, taxes, funding and support in ${p.label}.` })),
  ...RESOURCES_MENU.map((r) => ({ label: r.label, href: r.href, kind: "audience" as const, text: "Funding, programs, step-by-step guides and community." })),
];
const KINDS: [Item["kind"] | "", string][] = [["", "Everything"], ["tools", "Tools and funding"], ["guides", "Guides and courses"], ["province", "Province and territory"], ["audience", "Resources for…"]];

export function ResourcesHub() {
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<Item["kind"] | "">("");
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return ITEMS.filter((i) => (!kind || i.kind === kind) && (!t || `${i.label} ${i.text}`.toLowerCase().includes(t)));
  }, [q, kind]);
  return (
    <section className="rhub" aria-labelledby="rhub-h">
      <div className="pgihead"><p className="pgkick2">Resources</p><h1 id="rhub-h">Everything to run and grow your business</h1><p>Guides, funding, tools and support for every province and territory. {REVIEWED}.</p></div>
      <div className="rhubtools">
        <label className="sr" htmlFor="rhub-q">Search resources</label>
        <input id="rhub-q" className="field" type="search" placeholder="Search, for example HST, Ontario or grants" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="chips" role="radiogroup" aria-label="Filter resources">
          {KINDS.map(([k, l]) => <button key={l} type="button" className="chip" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}>{l}</button>)}
        </div>
      </div>
      <div className="rhubgrid">
        {shown.map((i) => (
          <Link key={i.href} href={i.href} className="rhubcard">
            <span className="rhubkind">{KINDS.find(([k]) => k === i.kind)?.[1]}</span>
            <b>{i.label}</b>
            <span className="small muted">{i.text}</span>
            <span className="rhubrev">{REVIEWED}</span>
          </Link>
        ))}
        {shown.length === 0 && <p className="muted">Nothing matches “{q}”. <button type="button" className="linkbtn" onClick={() => { setQ(""); setKind(""); }}>Show everything</button></p>}
      </div>
    </section>
  );
}
