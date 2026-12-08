"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { Ic } from "@/components/zip/ic";
import { GfTag } from "@/components/grants/bits";
import { SaveBtn } from "@/components/grants/client";
import { useMaple } from "@/components/maple/provider";
import { toast } from "@/components/toast";
import { addGrantDeadline, hideGrant, setGrantAlerts, setGrantProfile, startGrantChecklist } from "@/app/(hub)/grant-actions";
import { INDUSTRIES, TEAM_SIZES } from "@/lib/profile-extra";
import { GFT, PROV_NAMES, rankMatches, type FitMe, type Grant, type GrantFit } from "@/lib/grants";

/**
 * Update 83 (product feedback round 4): Grant Finder becomes a funding action system. Each match says how strong it
 * is and why, what the member already meets, what is missing, how soon it closes and how much work it takes, with
 * the next steps beside it: Compare, Create checklist, Add deadline, Ask Maple, and "Not relevant".
 */
export function GfMatches({ all, me, hidden: hid0, alerts: al0, based }: { all: Grant[]; me: FitMe; hidden: string[]; alerts: { new_matches: boolean; closing_soon: boolean }; based: string }) {
  const [hidden, setHidden] = useState(hid0);
  const [cmp, setCmp] = useState<string[]>([]);
  const [showCmp, setShowCmp] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const M = useMemo(() => rankMatches(all, me, hidden), [all, me, hidden]);
  const soon = M.filter((x) => x.f.urgency.level === "soon");
  const L = showAll ? M : M.slice(0, 6);
  const hide = (id: string) => {
    setHidden((h) => [...h, id]);
    setCmp((c) => c.filter((x) => x !== id));
    hideGrant(id, true).then((r) => toast(r.error ?? "Hidden from your matches", r.error ? "error" : "ok"));
  };
  const unhideAll = () => {
    const ids = hidden;
    setHidden([]);
    Promise.all(ids.map((id) => hideGrant(id, false))).then(() => toast("Hidden programs are back in your matches", "ok"));
  };
  const pick = (id: string, on: boolean) => {
    if (on && cmp.length >= 3) { toast("You can compare up to 3 programs at a time"); return; }
    setCmp((c) => (on ? [...c, id] : c.filter((x) => x !== id)));
  };
  const C = cmp.map((id) => M.find((x) => x.p.id === id)).filter(Boolean) as { p: Grant; f: GrantFit }[];
  return (
    <section className="card gfmatch" aria-labelledby="gfmh">
      <div className="gfmh">
        <div><h2 id="gfmh"><Ic n="spark" s={18} />Your matches</h2><p className="small muted">Based on your profile: {based} · <Link href="/profilesettings">Edit</Link></p></div>
        <span className="gfcount">{M.length} programs</span>
      </div>
      {soon.length > 0 && (
        <p className="gfsoon" role="note"><Ic n="cal2" s={15} /><span><b>{soon.length === 1 ? "1 match closes" : `${soon.length} matches close`} within 2 weeks:</b> {soon.slice(0, 3).map((x) => x.p.name).join(", ")}{soon.length > 3 ? "…" : ""}</span></p>
      )}
      {(!me.industry || !me.team) && <Sharper me={me} />}
      <ol className="gfmx">
        {L.map(({ p, f }) => <MatchRow key={p.id} p={p} f={f} picked={cmp.includes(p.id)} pick={(on) => pick(p.id, on)} hide={() => hide(p.id)} />)}
      </ol>
      {M.length > 6 && <button type="button" className="btn ghost sm" onClick={() => setShowAll((v) => !v)}>{showAll ? "Show fewer" : `Show all ${M.length} matches`}</button>}
      {hidden.length > 0 && <p className="small muted" style={{ marginTop: 10 }}>{hidden.length} marked “Not relevant”. <button type="button" className="linkbtn" onClick={unhideAll}>Show them again</button></p>}
      {cmp.length > 0 && (
        <div className="gfcmpbar" role="region" aria-label="Compare programs">
          <span>{cmp.length} of 3 selected to compare</span>
          <button type="button" className="btn sm" disabled={cmp.length < 2} onClick={() => setShowCmp(true)}>Compare</button>
          <button type="button" className="btn ghost sm" onClick={() => setCmp([])}>Clear</button>
        </div>
      )}
      <Alerts init={al0} />
      {showCmp && C.length > 1 && <CompareModal rows={C} close={() => setShowCmp(false)} />}
    </section>
  );
}

const LEVEL_CLS = { Strong: "strong", Moderate: "moderate", Possible: "possible" } as const;

function MatchRow({ p, f, picked, pick, hide }: { p: Grant; f: GrantFit; picked: boolean; pick: (on: boolean) => void; hide: () => void }) {
  const router = useRouter();
  const m = useMaple();
  const [busy, start] = useTransition();
  const checklist = () => start(async () => {
    const r = await startGrantChecklist(p.id);
    if (r.error) { toast(r.error, "error"); return; }
    router.push(`/grants/${p.id}#ready`);
  });
  const deadline = () => start(async () => {
    const r = await addGrantDeadline(p.id);
    toast(r.error ?? "Added to My deadlines. We’ll remind you before it closes.", r.error ? "error" : "ok");
  });
  const ask = () => {
    const q = `Am I a good fit for ${p.name} (${p.by_org})? What would I need to apply?`;
    if (m) m.askFrom(q); else router.push(`/ask`);
  };
  return (
    <li className="gfmrow">
      <div className="gfmtop">
        <span className={`gflvl ${LEVEL_CLS[f.level]}`}>{f.level} match</span>
        <GfTag p={p} />
        <span className="gfwho">{PROV_NAMES[p.prov]}</span>
        <label className="gfcmpck"><input type="checkbox" checked={picked} onChange={(e) => pick(e.target.checked)} /> Compare</label>
      </div>
      <h3><Link href={`/grants/${p.id}`}>{p.name}</Link></h3>
      <p className="gfwhy">{f.reason}</p>
      <dl className="gfmeta">
        <div><dt>Amount</dt><dd>{p.amount}</dd></div>
        <div><dt>Deadline</dt><dd><span className={`gfurg ${f.urgency.level}`}>{f.urgency.label}</span></dd></div>
        <div><dt>Effort</dt><dd><span className={`gfeff ${f.effort.toLowerCase()}`}>{f.effort}</span></dd></div>
      </dl>
      {f.eligible.length > 0 && (
        <div className="gfelig">
          <ul className="gfok">{f.eligible.map((t) => <li key={t}><Ic n="check" s={13} />{t}</li>)}</ul>
        </div>
      )}
      <div className="gfacts">
        <button type="button" className="btn sm" disabled={busy} onClick={checklist}><Ic n="check" s={13} />Create checklist</button>
        <button type="button" className="btn ghost sm" disabled={busy} onClick={deadline}><Ic n="cal2" s={13} />Add deadline</button>
        <button type="button" className="btn ghost sm" onClick={ask}><Ic n="spark" s={13} />Ask Maple</button>
        <SaveBtn id={p.id} />
        <button type="button" className="linkbtn gfnr" onClick={hide}>Not relevant</button>
      </div>
    </li>
  );
}

function CompareModal({ rows, close }: { rows: { p: Grant; f: GrantFit }[]; close: () => void }) {
  const R: [string, (x: { p: Grant; f: GrantFit }) => React.ReactNode][] = [
    ["Match", (x) => <><b>{x.f.level}</b><br /><small>{x.f.reason}</small></>],
    ["Type", (x) => GFT[x.p.type][0]],
    ["Amount", (x) => x.p.amount],
    ["For", (x) => x.p.use_for],
    ["Deadline", (x) => x.f.urgency.label],
    ["Effort", (x) => x.f.effort],
    ["Who can apply", (x) => x.p.who.slice(0, 3).join("; ")],
    ["Still needed", (x) => (x.f.missing.length ? x.f.missing.join(", ") : "Nothing from your profile")],
  ];
  return (
    <div className="overlay" onClick={close}>
      <div className="modal gfcmp" role="dialog" aria-modal="true" aria-labelledby="gfcmpt" onClick={(e) => e.stopPropagation()}>
        <h2 id="gfcmpt" style={{ fontSize: 20 }}>Compare programs</h2>
        <div className="gfcmpw">
          <table className="gftab">
            <thead><tr><th />{rows.map((x) => <th key={x.p.id}><Link href={`/grants/${x.p.id}`}>{x.p.name}</Link></th>)}</tr></thead>
            <tbody>{R.map(([l, f]) => <tr key={l}><th>{l}</th>{rows.map((x) => <td key={x.p.id}>{f(x)}</td>)}</tr>)}</tbody>
          </table>
        </div>
        <div className="row" style={{ gap: 10, marginTop: 12 }}><button type="button" className="btn" onClick={close}>Done</button></div>
      </div>
    </div>
  );
}

function Alerts({ init }: { init: { new_matches: boolean; closing_soon: boolean } }) {
  const [a, setA] = useState(init);
  const set = (k: keyof typeof a, v: boolean) => {
    const n = { ...a, [k]: v };
    setA(n);
    setGrantAlerts(n.new_matches, n.closing_soon).then((r) => toast(r.error ?? "Alerts updated", r.error ? "error" : "ok"));
  };
  return (
    <fieldset className="gfalerts">
      <legend>Funding alerts</legend>
      <label><input type="checkbox" checked={a.new_matches} onChange={(e) => set("new_matches", e.target.checked)} /> Tell me about new matching programs</label>
      <label><input type="checkbox" checked={a.closing_soon} onChange={(e) => set("closing_soon", e.target.checked)} /> Remind me when a saved program closes soon</label>
    </fieldset>
  );
}

/** One bar instead of the same request on every card. */
function Sharper({ me }: { me: FitMe }) {
  const router = useRouter();
  const [ind, setInd] = useState(me.industry);
  const [team, setTeam] = useState(me.team);
  const [busy, start] = useTransition();
  const save = () => start(async () => {
    const r = await setGrantProfile(ind, team);
    if (r.error) { toast(r.error, "error"); return; }
    toast("Saved. Your matches are updated.", "ok");
    router.refresh();
  });
  return (
    <div className="gfsharp" role="group" aria-label="Get sharper matches">
      <b><Ic n="spark" s={15} />Get sharper matches in 20 seconds</b>
      <label>Industry
        <select className="field" value={ind} onChange={(e) => setInd(e.target.value)}>
          <option value="">Choose…</option>
          {INDUSTRIES.map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
      </label>
      <label>Team size
        <select className="field" value={team} onChange={(e) => setTeam(e.target.value)}>
          <option value="">Choose…</option>
          {TEAM_SIZES.map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
      </label>
      <button type="button" className="btn sm" disabled={busy || (!ind && !team)} onClick={save}>Save</button>
    </div>
  );
}
