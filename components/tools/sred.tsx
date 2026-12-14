"use client";
import Link from "next/link";
import { useState } from "react";
import MPD from "@/lib/zip/mapdata.json";
import { Ic } from "@/components/zip/ic";
import { SR_REGIONS, srCalc, srP, srTopRate, tlM, tlN } from "@/lib/tools/data";
import "@/styles/sred.css";

/**
 * Update 95: SR&ED Refund Calculator. Step 1 is a full-width panel: a grouped list of provinces on the left and an
 * interactive map of Canada on the right (same Natural Earth shapes as the Members map). Tapping either one picks the
 * province. Then the spending form and the estimate, with a link to book a free call with an SMB Circle Advisor.
 */
type Pt = [number, number];
const D = MPD as unknown as { W: number; H: number; can: Record<string, string>; usa: string; lakes: string; lab: Record<string, Pt> };
const SMALL: Record<string, 1> = { NB: 1, NS: 1, PE: 1 };

const Row = ({ l, v, b }: { l: string; v: string; b?: boolean }) => <div className={`tlr${b ? " b" : ""}`}><span>{l}</span><span>{v}</span></div>;

function F({ id, label, v, set, pre, suf, help }: { id: string; label: string; v: string; set: (v: string) => void; pre?: string; suf?: string; help?: string }) {
  return (
    <label className="tlf" htmlFor={id}>
      <span>{label}</span>
      <span className="tlin">{pre && <i>{pre}</i>}<input id={id} inputMode="decimal" value={v} onChange={(e) => set(e.target.value)} />{suf && <i>{suf}</i>}</span>
      {help && <small>{help}</small>}
    </label>
  );
}

function SrLocation({ prov, pick }: { prov: string; pick: (c: string) => void }) {
  const p = srP(prov), at = D.lab[prov];
  return (
    <section className="card srloc">
      <div className="srleft">
        <h2 className="srh">Where does your R&amp;D happen?</h2>
        <p className="small muted srsub">Choose from the list or tap the map. Credits depend on where the work is done, not where you’re registered.</p>
        <div className="srlist" role="radiogroup" aria-label="Province or territory">
          {SR_REGIONS.map(([g, cs]) => (
            <div className="srgrp" key={g}>
              <p className="srgh">{g}</p>
              {cs.map((c) => {
                const x = srP(c), on = c === prov;
                return (
                  <label key={c} className={`srrow${on ? " on" : ""}`}>
                    <input type="radio" name="srprov" value={c} checked={on} onChange={() => pick(c)} />
                    <span className="srnm">{x[1]}</span>
                    <span className={`srrt${x[2] ? "" : " no"}`}>{x[5]}</span>
                  </label>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <div className="srright">
        <div className="srmapbox">
          <svg viewBox={`0 0 ${D.W} ${D.H}`} role="img" aria-label={`Map of Canada with ${p[1]} highlighted`}>
            <rect className="srsea" width={D.W} height={D.H} />
            <path className="srusa" d={D.usa} />
            {Object.keys(D.can).map((c) => (
              <path key={c} className={`srpv${c === prov ? " on" : ""}${srP(c)[2] ? "" : " nocr"}`} d={D.can[c]} onClick={() => pick(c)}><title>{srP(c)[1]}</title></path>
            ))}
            <path className="srlake" d={D.lakes} />
            {Object.keys(D.lab).filter((c) => c !== prov && !SMALL[c]).map((c) => <text key={c} className="srpl" x={D.lab[c][0]} y={D.lab[c][1]}>{c}</text>)}
            {at && (
              <g className="srpin" transform={`translate(${at[0]} ${at[1]})`}>
                <circle r={13} className="srpulse" /><circle r={6.5} /><text y={-14}>{prov}</text>
              </g>
            )}
          </svg>
        </div>
        <div className="srinfo">
          <span className="srflag"><Ic n="pin" s={14} />Selected</span>
          <b>{p[1]}</b>
          <span className="small">{p[2] ? `${p[2]} · ${p[3]} · ${p[4]}` : "No provincial R&D credit. The federal credit still applies."}</span>
          <span className="srcomb"><em>{srTopRate(prov)}%</em> top combined rate for a CCPC</span>
        </div>
      </div>
    </section>
  );
}

const FAQ: [string, string][] = [
  ["What counts as SR&ED?", "Work that tries to solve a technical problem where the answer wasn’t known at the start, done in a systematic way: building a new product, process or software feature that needed real experimenting. Routine work, cosmetic changes and market research don’t count."],
  ["Which costs count?", "Wages of the people doing the work (for the time they spent on it), 80% of arm’s-length contractors in Canada, and materials used up. Under the method used here, 55% of those wages is added for overhead instead of claiming rent and admin costs."],
  ["When do I claim?", "With your corporate tax return, and no later than 18 months after your tax year ends. Keep records as you go: notes, test results and time sheets."],
  ["Why is this a range?", "The CRA reviews claims, and some costs often turn out not to qualify. The lower figure allows for that. An SMB Circle Advisor or a SR&ED specialist can give you a firmer number."],
];

export function SredTool() {
  const [prov, setProv] = useState("ON");
  const [f, setF] = useState({ wages: "250000", share: "80", contr: "60000", mat: "15000", grants: "0", prior: "" });
  const [ccpc, setCcpc] = useState(true);
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const p = srP(prov);
  const c = srCalc({ prov, wages: tlN(f.wages), share: tlN(f.share), contr: tlN(f.contr), mat: tlN(f.mat), grants: tlN(f.grants), ccpc, prior: f.prior.trim() === "" ? null : tlN(f.prior) });
  const rows = [...SR_REGIONS.flatMap(([, cs]) => cs)].map(srP).sort((a, b) => a[1].localeCompare(b[1]));
  return (
    <>
      <SrLocation prov={prov} pick={setProv} />
      <div className="tlcalc">
        <form className="card tlin2" onSubmit={(e) => e.preventDefault()}>
          <fieldset className="tlfs">
            <legend>Yearly R&amp;D spending</legend>
            <p className="small muted" style={{ margin: 0 }}>Rough numbers are fine. Take off any grants first, such as IRAP.</p>
            <F id="ts-w" label="Wages of the people doing the R&D" v={f.wages} set={set("wages")} pre="$" help="Developers, engineers, technicians. Salaries before deductions." />
            <F id="ts-s" label="Share of their time spent on R&D" v={f.share} set={set("share")} suf="%" help="A fair guess is fine, for example 70%." />
            <F id="ts-c" label="Contractors doing R&D in Canada" v={f.contr} set={set("contr")} pre="$" help="Arm’s-length contractors. 80% of this counts." />
            <F id="ts-m" label="Materials used up in testing" v={f.mat} set={set("mat")} pre="$" help="Materials consumed or transformed by the work." />
            <F id="ts-g" label="Grants for this work (to take off)" v={f.grants} set={set("grants")} pre="$" help="For example IRAP. Government help lowers what you can claim." />
          </fieldset>
          {prov === "AB" && <F id="ts-p" label="Average yearly R&D spending in your last 2 years" v={f.prior} set={set("prior")} pre="$" help="Alberta pays 20% on spending above this, 8% up to it. Leave blank if it’s about the same as this year." />}
          <label className="srchk">
            <input type="checkbox" checked={ccpc} onChange={(e) => setCcpc(e.target.checked)} />
            <span><b>My company is a Canadian-controlled private corporation (CCPC)</b><small>Most Canadian-owned small businesses are. Untick if you’re public or foreign-controlled.</small></span>
          </label>
        </form>
        <section className="tlres" aria-live="polite" aria-label="Result">
          {c.spend <= 0 || c.T <= 0 ? (
            <div className="card tlbig soft"><p className="tlk">Your estimated SR&amp;ED return</p><p className="tlv">$0</p><p className="tls">Add your yearly R&amp;D spending to see an estimate.</p></div>
          ) : (
            <>
              <div className="card tlbig srbig">
                <p className="tlk">Your estimated SR&amp;ED return each year</p>
                <p className="tlv">{tlM(c.low, 0)} – {tlM(c.high, 0)}</p>
                <p className="tls">About <b>{Math.round(c.rate * 100)}%</b> of the {tlM(c.spend, 0)} you spend on R&amp;D{p[2] ? `, federal plus ${p[1]}` : ", federal only"}. The lower figure allows for some costs not qualifying.</p>
              </div>
              <div className="card tlbreak">
                <Row l={c.fedLbl} v={tlM(c.fed, 0)} />
                {c.pr.map(([l, v]) => <Row key={l} l={l} v={tlM(v, 0)} />)}
                {!p[2] && <Row l={`${p[1]} has no provincial R&D credit`} v="—" />}
                <Row l="Total credits" v={tlM(c.T, 0)} b />
              </div>
              <div className="tl2">
                <div className="card srsplit"><span className="srdot cash" /><p className="tlk">Paid to you as a refund</p><p className="srn">{tlM(c.cash, 0)}</p><p className="small muted">Comes back even if you owe no tax.</p></div>
                <div className="card srsplit"><span className="srdot cut" /><p className="tlk">Lowers tax you owe</p><p className="srn">{tlM(c.cut, 0)}</p><p className="small muted">Used against tax now, or carried to other years.</p></div>
              </div>
              <details className="card srhow">
                <summary>How we worked this out</summary>
                <div className="tlbreak flat">
                  <Row l="R&D share of wages" v={tlM(c.wE, 0)} />
                  <Row l="Overhead allowance (55% of those wages)" v={tlM(c.proxy, 0)} />
                  <Row l="Contractors (80% counts)" v={tlM(c.cE, 0)} />
                  <Row l="Materials" v={tlM(c.mat, 0)} />
                  {c.grants > 0 && <Row l="Less grants" v={`−${tlM(c.grants, 0)}`} />}
                  <Row l="Costs that qualify" v={tlM(c.Q, 0)} b />
                  {c.P > 0 && <Row l="Less provincial credits (they lower the federal base)" v={`−${tlM(c.P, 0)}`} />}
                  <Row l="Federal credit is worked out on" v={tlM(c.F, 0)} b />
                </div>
                <p className="small muted">Uses the simpler “proxy” method for overhead, which most small businesses choose. Quebec’s credit leaves out the overhead allowance and takes off the first $50,000 before the 30% rate. Ontario’s 3.5% credit only helps if you owe Ontario tax.</p>
              </details>
            </>
          )}
          <div className="card srcta">
            <span className="tlico"><Ic n="users" s={20} /></span>
            <div className="stack" style={{ gap: 6 }}>
              <b>Get a firmer number from an SMB Circle Advisor</b>
              <p className="small" style={{ margin: 0 }}>Book a free call with a finance advisor. Bring these numbers and ask what would qualify, what records to keep and when to file.</p>
              <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
                <Link className="btn sm" href="/smb-advisor?field=Finance"><Ic n="cal" s={14} />Book a free call</Link>
                <Link className="btn sm ghost" href="/grants/sred"><Ic n="coin" s={14} />SR&amp;ED in Grant Finder</Link>
              </div>
            </div>
          </div>
        </section>
      </div>
      <section className="card tltable">
        <h2>R&amp;D credits by province and territory</h2>
        <p className="small muted" style={{ margin: "0 0 8px" }}>Added on top of the federal credit: 35% refundable for CCPCs on up to $6 million a year, 15% above that and for other corporations.</p>
        <div className="tlscroll">
          <table>
            <thead><tr><th scope="col">Province or territory</th><th scope="col">Credit</th><th scope="col" className="num">Rate</th><th scope="col">Paid as</th></tr></thead>
            <tbody>{rows.map((x) => <tr key={x[0]} className={x[0] === prov ? "on" : undefined}><td>{x[1]}</td><td>{x[2] || <span className="muted">No provincial R&amp;D credit</span>}</td><td className="num">{x[3]}</td><td>{x[4]}</td></tr>)}</tbody>
          </table>
        </div>
        <p className="small muted">Rates reviewed December 2026. Sources: Canada Revenue Agency (federal and provincial programs), Revenu Québec (CRIC), Alberta (Innovation Employment Grant). The federal $6 million limit applies to tax years starting on or after December 16, 2024.</p>
      </section>
      <section className="card srfaq">
        <h2>Common questions</h2>
        {FAQ.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
      </section>
    </>
  );
}

/** Shortcut card on the SR&ED program page in Grant Finder. */
export function SredShortcut() {
  return (
    <Link className="card srgf" href="/tools/sred">
      <span className="tlico"><Ic n="flask" s={20} /></span>
      <span className="stack" style={{ gap: 2, flex: 1 }}><b>Estimate your SR&amp;ED refund</b><span className="small muted">Federal plus your province, at 2026 rates. Takes about a minute.</span></span>
      <Ic n="right" s={18} />
    </Link>
  );
}
