"use client";
/** Update 49: the Mobile app settings page body. The app checks every value again (src/lib/mobile-settings.ts). */
import { useState, useTransition } from "react";
import { saveHubSettings } from "@/app/(hub)/team-actions";
import { PAUSED } from "@/lib/paused";

/** The four tabs the team can reorder. Post always sits in the middle; Messages and Me are in the app's top bar. */
const TABS = [["home", "Home"], ["network", "My Network"], ["maple", "Maple (AI)"], ["notifications", "Notifications"]] as const;
const OLD: Record<string, string> = { discover: "network" };
const TYPES = [
  ["events", "Events"], ["courses", "Courses"], ["groups", "Groups"], ["directory", "Business directory"],
  ["articles", "Magazine articles"], ["videos", "Podcast and videos"],
] as const;
type Section = { type: string; title: string; title_fr?: string; limit: number; ids?: string[]; filter?: string };
type Page = { id: string; title: string; title_fr?: string; sections: Section[] };
type Link = { label: string; label_fr?: string; url: string };
type V = { tabs: string[]; more: Link[]; pages: Page[]; storeEnabled: boolean };

const PHONE: Record<string, [string, string]> = { home: ["⌂", "Home"], network: ["⚇", "Network"], post: ["⊕", "Post"], maple: ["✦", "Maple"], notifications: ["🔔", "Alerts"] };

export function MobileSettingsBody({ initial, choices, storeProducts }: {
  initial: Record<string, unknown>;
  choices: Record<"events" | "courses" | "groups", [string, string][]>;
  storeProducts: { id: string; kind: string; apple_id: string | null; google_id: string | null; active: boolean }[];
}) {
  const [v, setV] = useState<V>(() => ({
    tabs: Array.isArray(initial.tabs) ? [...new Set((initial.tabs as string[]).map((t) => OLD[t] ?? t))].filter((t) => TABS.some(([k]) => k === t)) : TABS.map(([k]) => k),
    more: Array.isArray(initial.more) ? (initial.more as Link[]) : [],
    pages: Array.isArray(initial.pages) ? (initial.pages as Page[]) : [],
    storeEnabled: initial.storeEnabled === true,
  }));
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ ok?: boolean; error?: string }>({});
  const [pending, start] = useTransition();
  const [dark, setDark] = useState(false);
  const edit = (fn: (d: V) => void) => { setV((cur) => { const d = structuredClone(cur); fn(d); return d; }); setDirty(true); setMsg({}); };
  const tabs = [...v.tabs, ...TABS.map(([k]) => k).filter((k) => !v.tabs.includes(k))];
  const move = (i: number, by: number) => edit((d) => { const t = [...tabs]; const [x] = t.splice(i, 1); t.splice(i + by, 0, x); d.tabs = t; });
  const bar = [tabs[0], tabs[1], "post", tabs[2], tabs[3]];
  const save = () => start(async () => { const r = await saveHubSettings("mobile", JSON.stringify({ ...v, tabs: bar })); setMsg(r); if (r.ok) setDirty(false); });
  const activeStore = storeProducts.filter((p) => p.active && (p.apple_id || p.google_id));

  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 300px", gap: 20, alignItems: "start" }}>
      <div style={{ display: "grid", gap: 16 }}>
        <section className="card">
          <h2>Tabs</h2>
          <p className="small muted">Five tabs, laid out like the LinkedIn app. Change the order of these four; Post always stays in the middle. Messages and the member&rsquo;s own menu (profile, saved, settings and the links below) sit in the top bar.</p>
          <ol style={{ display: "grid", gap: 6 }}>
            {tabs.map((k, i) => (
              <li key={k} style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <span className="grow">{TABS.find(([x]) => x === k)?.[1]}{i === 1 ? <span className="muted small"> · then Post</span> : null}</span>
                <button type="button" className="btn sm ghost" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${k} up`}>↑</button>
                <button type="button" className="btn sm ghost" disabled={i === tabs.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${k} down`}>↓</button>
              </li>
            ))}
          </ol>
        </section>

        <section className="card">
          <h2>Links in the Me menu</h2>
          <p className="small muted">A website page (starting with /) opens inside the app when the app has that screen; anything else opens in the browser. Up to 12.</p>
          {v.more.map((m, i) => (
            <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 1fr 2fr auto", gap: 8 }}>
              <input className="field" aria-label="Label" placeholder="Label" value={m.label} maxLength={40} onChange={(e) => edit((d) => { d.more[i].label = e.target.value; })} />
              <input className="field" aria-label="Label in French" placeholder="Label in French" value={m.label_fr ?? ""} maxLength={40} onChange={(e) => edit((d) => { d.more[i].label_fr = e.target.value; })} />
              <input className="field" aria-label="Link" placeholder="https://… or /events" value={m.url} maxLength={300} onChange={(e) => edit((d) => { d.more[i].url = e.target.value.trim(); })} />
              <button type="button" className="btn sm ghost" onClick={() => edit((d) => { d.more.splice(i, 1); })}>Remove</button>
            </div>
          ))}
          {v.more.length < 12 ? <button type="button" className="btn sm ghost" onClick={() => edit((d) => { d.more.push({ label: "", url: "" }); })}>Add a link</button> : null}
        </section>

        <section className="card">
          <h2>Pages</h2>
          <p className="small muted">A page appears in the Me menu and is built from sections. Leave &ldquo;Pick items&rdquo; empty to show the latest.</p>
          {v.pages.map((p, pi) => (
            <div key={pi} className="card" style={{ display: "grid", gap: 8 }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr auto", gap: 8 }}>
                <input className="field" aria-label="Page title" placeholder="Page title" value={p.title} maxLength={60}
                  onChange={(e) => edit((d) => { d.pages[pi].title = e.target.value; d.pages[pi].id = e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40); })} />
                <input className="field" aria-label="Page title in French" placeholder="Title in French" value={p.title_fr ?? ""} maxLength={60} onChange={(e) => edit((d) => { d.pages[pi].title_fr = e.target.value; })} />
                <button type="button" className="btn sm ghost" onClick={() => edit((d) => { d.pages.splice(pi, 1); })}>Remove page</button>
              </div>
              {p.sections.map((s, si) => {
                const list = (choices as Record<string, [string, string][]>)[s.type];
                return (
                  <div key={si} style={{ display: "grid", gridTemplateColumns: "1.2fr 1.4fr 80px 2fr auto", gap: 8, alignItems: "start" }}>
                    <select className="field" aria-label="Section type" value={s.type} onChange={(e) => edit((d) => { d.pages[pi].sections[si] = { ...s, type: e.target.value, ids: undefined }; })}>
                      {TYPES.filter(([k]) => !(k === "courses" && PAUSED.courses)).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                    </select>
                    <input className="field" aria-label="Section title" placeholder="Section title" value={s.title} maxLength={60} onChange={(e) => edit((d) => { d.pages[pi].sections[si].title = e.target.value; })} />
                    <input className="field" aria-label="How many" type="number" min={1} max={20} value={s.limit} onChange={(e) => edit((d) => { d.pages[pi].sections[si].limit = Math.min(20, Math.max(1, Number(e.target.value) || 6)); })} />
                    {list ? (
                      <select className="field" multiple aria-label="Pick items" value={s.ids ?? []} size={4}
                        onChange={(e) => edit((d) => { d.pages[pi].sections[si].ids = [...e.target.selectedOptions].map((o) => o.value).slice(0, 20); })}>
                        {list.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                      </select>
                    ) : (
                      <input className="field" aria-label="Filter" placeholder={s.type === "directory" ? "Service or category, e.g. catering" : "Leave empty for the latest"}
                        value={s.filter ?? ""} maxLength={80} onChange={(e) => edit((d) => { d.pages[pi].sections[si].filter = e.target.value; })} />
                    )}
                    <button type="button" className="btn sm ghost" onClick={() => edit((d) => { d.pages[pi].sections.splice(si, 1); })}>Remove</button>
                  </div>
                );
              })}
              {p.sections.length < 10 ? <button type="button" className="btn sm ghost" onClick={() => edit((d) => { d.pages[pi].sections.push({ type: "events", title: "Upcoming events", limit: 5 }); })}>Add a section</button> : null}
            </div>
          ))}
          {v.pages.length < 8 ? <button type="button" className="btn sm ghost" onClick={() => edit((d) => { d.pages.push({ id: "", title: "", sections: [] }); })}>Add a page</button> : null}
        </section>

        <section className="card">
          <h2>In-app purchases</h2>
          <p className="small muted">
            Shows the Plans screen in the app, priced by Apple and Google. {activeStore.length ? `${activeStore.length} store product(s) linked.` : "No store products are linked yet, so the screen stays hidden even if this is on."}
          </p>
          <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input type="checkbox" checked={v.storeEnabled} onChange={(e) => edit((d) => { d.storeEnabled = e.target.checked; })} /> Sell plans in the app
          </label>
        </section>
      </div>

      <aside className="card" style={{ position: "sticky", top: 80 }} aria-label="Preview">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <strong>Preview</strong>
          <button type="button" className="btn sm ghost" onClick={() => setDark(!dark)}>{dark ? "Light" : "Dark"}</button>
        </div>
        <div style={{ borderRadius: 24, border: "6px solid #18181B", background: dark ? "#101319" : "#F4F2EE", color: dark ? "#F1F2F5" : "#18181B", height: 440, display: "flex", flexDirection: "column", overflow: "hidden" }}>
          <div style={{ padding: 12, flex: 1, display: "grid", gap: 8, alignContent: "start" }}>
            <strong>Me</strong>
            {v.pages.filter((p) => p.title).map((p) => <div key={p.id} style={{ background: dark ? "#191D26" : "#fff", borderRadius: 12, padding: 10, fontSize: 13 }}>{p.title}</div>)}
            {v.more.filter((m) => m.label).map((m, i) => <div key={i} style={{ background: dark ? "#191D26" : "#fff", borderRadius: 12, padding: 10, fontSize: 13 }}>{m.label} ↗</div>)}
          </div>
          <div style={{ display: "flex", justifyContent: "space-around", padding: "8px 4px", background: dark ? "#191D26" : "#fff", borderTop: `1px solid ${dark ? "#2C3240" : "#E5E5E8"}`, fontSize: 10 }}>
            {bar.map((k, i) => <span key={k} style={{ textAlign: "center", fontWeight: i === 0 ? 700 : undefined }}>{PHONE[k][0]}<br />{PHONE[k][1]}</span>)}
          </div>
        </div>
      </aside>

      <div className="card" role="region" aria-label="Save settings" style={{ gridColumn: "1 / -1", position: "sticky", bottom: 12, flexDirection: "row", alignItems: "center", gap: 12 }}>
        <span className="grow small" role="status">{msg.error ? msg.error : msg.ok ? "Saved. The app picks this up the next time it opens." : dirty ? "You have changes that are not saved yet." : "No changes."}</span>
        <button type="button" className="btn" disabled={pending || !dirty} onClick={save}>{pending ? "Saving…" : "Save changes"}</button>
      </div>
    </div>
  );
}
