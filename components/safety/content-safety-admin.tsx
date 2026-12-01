"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { decideReview, runNow, saveRules, testText, undoStrike } from "@/app/(hub)/content-safety-actions";
import { whyText } from "@/lib/content-safety/decide";

/** Update 76: the team's Content safety page: overview, items the AI wasn't sure about, the strike log, members, rules. */
export type CsRow = {
  id: number; user_id: string; surface: string; source: string; excerpt: string; hit: string; image_path: string | null; strike_no: number;
  outcome: string; counted: boolean; created_at: string; emailed_at: string | null; seen_at: string | null; reversed_at: string | null; reverse_note: string | null;
  name: string; avatar: string | null; status: string; img: string | null;
};
export type CsReview = { id: number; user_id: string; surface: string; ref_table: string; ref_id: string; excerpt: string; hit: string; image_path: string | null; created_at: string; name: string; avatar: string | null; img: string | null };
export type CsMember = { id: string; name: string; avatar: string | null; status: string; active: number; total: number; last: string };

const TABS: [string, string][] = [["overview", "Overview"], ["review", "Needs a decision"], ["log", "Strike log"], ["members", "Members"], ["rules", "Rules"]];
const WHERE: Record<string, string> = { post: "Post", comment: "Comment", message: "Message", story: "Story", blog: "Blog", review: "Review" };
const HOW: Record<string, string> = { words: "Word rules", insult: "Insult at someone", ai_text: "AI: text", ai_image: "AI: picture", image_words: "Words on a picture", team: "Team" };
const when = (iso: string) => new Date(iso).toLocaleString("en-CA", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

function Pill({ r }: { r: Pick<CsRow, "outcome" | "reversed_at" | "strike_no"> }) {
  if (r.reversed_at) return <span className="cspill undone">Undone</span>;
  if (r.outcome === "suspended") return <span className="cspill susp">Suspended</span>;
  if (r.outcome === "final") return <span className="cspill final">Final warning</span>;
  if (r.outcome === "warning") return <span className="cspill warn">Warning {r.strike_no}</span>;
  return <span className="cspill">Stopped (repeat)</span>;
}
function Av({ name, src }: { name: string; src: string | null }) {
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} alt="" width={28} height={28} style={{ borderRadius: "50%", objectFit: "cover" }} /> : <span aria-hidden="true" style={{ width: 28, height: 28, borderRadius: "50%", background: "#E3E1DA", display: "inline-grid", placeItems: "center", fontSize: 12, fontWeight: 700 }}>{name.charAt(0)}</span>;
}
function Pic({ src }: { src: string | null }) {
  const [show, setShow] = useState(false);
  if (!src) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img className={`csimg${show ? " show" : ""}`} src={src} alt={show ? "The removed picture" : "Blurred picture: click to view"} onClick={() => setShow((s) => !s)} />;
}

export function ContentSafetyAdmin({ tab, stats, aws, rules, rows, reviews, members, strikes }: {
  tab: string; stats: Record<string, number | boolean>; aws: boolean; rules: Record<string, unknown>; rows: CsRow[]; reviews: CsReview[]; members: CsMember[]; strikes: number;
}) {
  const [msg, setMsg] = useState<{ ok?: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const act = (fn: () => Promise<{ ok?: boolean; error?: string; note?: string }>, okText: string) =>
    start(async () => { const r = await fn(); setMsg(r.error ? { text: r.error } : { ok: true, text: r.note ? `${okText} ${r.note}` : okText }); });
  const undo = (id: number) => {
    const note = window.prompt("Why are you undoing this strike? (the member isn't shown this)", "") ?? null;
    if (note === null) return;
    act(() => undoStrike(id, note), "Strike undone.");
  };

  return (
    <div className="stack" style={{ gap: 14 }}>
      <nav className="cstabs" aria-label="Content safety">
        {TABS.map(([k, l]) => (
          <Link key={k} className="chip" aria-current={tab === k ? "page" : undefined} aria-pressed={tab === k} href={`?tab=${k}`}>
            {l}{k === "review" && Number(stats.to_review) > 0 ? ` (${stats.to_review})` : ""}
          </Link>
        ))}
      </nav>
      {msg && <p role="status" className={`small ${msg.ok ? "csok" : "csbad"}`}>{msg.text}</p>}

      {tab === "overview" && (
        <>
          <div className="csgrid">
            {([["blocked", "Stopped by word rules"], ["ai_text", "Removed by AI (text)"], ["ai_image", "Removed by AI (pictures)"], ["warnings", "Warnings given"], ["suspended", "Accounts suspended"], ["reversed", "Strikes undone"], ["to_review", "Waiting for the team"], ["checked", "Items checked by AI"]] as [string, string][]).map(([k, l]) => (
              <div key={k} className="csstat"><b>{Number(stats[k] ?? 0).toLocaleString("en-CA")}</b><span>{l} · 30 days</span></div>
            ))}
          </div>
          <div className="card">
            <h2>How it works</h2>
            <ol className="small" style={{ paddingLeft: 18, lineHeight: 1.6 }}>
              <li><b>Word rules</b> check every post, comment, message, story, blog and review before it saves, from the website and the app. A hit is never shown: the member sees a warning window and gets an email.</li>
              <li><b>The AI check</b> (AWS) reads new posts, comments, messages and stories, text and pictures, within seconds. Clear harm is removed with a strike; anything it isn&rsquo;t sure about comes to <Link href="?tab=review">Needs a decision</Link> and stays up meanwhile.</li>
              <li><b>Strikes:</b> warning 1, final warning, then the account is suspended and hidden from the Hub, whatever the member&rsquo;s plan or role. Two strikes within {Number(rules.grace_secs ?? 120) / 60} minutes count as one (a double click isn&rsquo;t two).</li>
              <li><b>Mistakes:</b> undo any strike in the <Link href="?tab=log">Strike log</Link>. A suspended member gets their account back when they drop under {strikes} strikes.</li>
            </ol>
          </div>
          <div className="card">
            <h2>Setup</h2>
            <p className="small">{stats.connected ? <span className="csok">✓ The database can wake the AI check and the emails.</span> : <span className="csbad">✗ The AI check isn&rsquo;t connected yet: the cron_targets row for /api/cron/content-check is missing.</span>}</p>
            <p className="small">{aws ? <span className="csok">✓ AWS keys are set: AI checks text and pictures.</span> : <span className="csbad">✗ AWS keys aren&rsquo;t set yet (MOD_AWS_ACCESS_KEY_ID and MOD_AWS_SECRET_ACCESS_KEY in Amplify). Word rules, warnings and emails work without them.</span>}</p>
            <p className="small">{Number(stats.waiting) > 0 ? `${stats.waiting} items waiting for the check.` : "Nothing waiting."}{Number(stats.failing) > 0 ? <span className="csbad"> {String(stats.failing)} couldn&rsquo;t be checked after 5 tries.</span> : null}</p>
            <button type="button" className="btn sm ghost" disabled={pending} onClick={() => act(runNow, "Checked.")}>{pending ? "Running…" : "Run the check now"}</button>
          </div>
        </>
      )}

      {tab === "review" && (
        <div className="card">
          <h2>The AI wasn&rsquo;t sure</h2>
          <p className="small muted">These are still visible. Keep them, or remove them: the member then gets a strike and an email.</p>
          {!reviews.length ? <p className="small">Nothing to decide.</p> : (
            <div style={{ overflowX: "auto" }}>
              <table className="modtbl">
                <thead><tr><th>Member</th><th>Where</th><th>What</th><th>Why</th><th>When</th><th /></tr></thead>
                <tbody>
                  {reviews.map((r) => (
                    <tr key={r.id}>
                      <td><span className="row" style={{ gap: 8 }}><Av name={r.name} src={r.avatar} /><Link href={`/members/${r.user_id}`}>{r.name}</Link></span></td>
                      <td>{WHERE[r.surface] ?? r.surface}</td>
                      <td><div className="csq">{r.excerpt ? `“${r.excerpt}”` : null}</div><Pic src={r.img} /></td>
                      <td className="small">{r.hit}</td>
                      <td className="small">{when(r.created_at)}</td>
                      <td>
                        <span className="row" style={{ gap: 6 }}>
                          <button type="button" className="btn sm ghost" disabled={pending} onClick={() => act(() => decideReview(r.id, "keep"), "Kept.")}>Keep</button>
                          <button type="button" className="btn sm" disabled={pending} onClick={() => act(() => decideReview(r.id, "remove"), "Removed. The member gets a strike and an email.")}>Remove</button>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === "log" && (
        <div className="card">
          <h2>Strike log</h2>
          <p className="small muted">Everything stopped or removed, newest first (last 300). Pictures are blurred: click to view.</p>
          {!rows.length ? <p className="small">Nothing yet.</p> : (
            <div style={{ overflowX: "auto" }}>
              <table className="modtbl">
                <thead><tr><th>Member</th><th>Where</th><th>What they wrote</th><th>Rule</th><th>Result</th><th>When</th><th /></tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td><span className="row" style={{ gap: 8 }}><Av name={r.name} src={r.avatar} /><span className="stack" style={{ gap: 0 }}><Link href={`/members/${r.user_id}`}>{r.name}</Link>{r.status === "suspended" && <span className="small csbad">Suspended</span>}</span></span></td>
                      <td>{WHERE[r.surface] ?? r.surface}</td>
                      <td><div className="csq">{r.source === "ai_image" ? null : `“${r.excerpt.slice(0, 200)}${r.excerpt.length > 200 ? "…" : ""}”`}</div><Pic src={r.img} /></td>
                      <td className="small"><b>{HOW[r.source] ?? r.source}</b><br />{whyText(r.source, r.hit)}{r.hit && r.source !== "insult" ? ` (“${r.hit}”)` : ""}</td>
                      <td><Pill r={r} />{r.reverse_note && <div className="small muted">{r.reverse_note}</div>}<div className="small muted">{r.emailed_at ? "Emailed" : r.outcome === "blocked" ? "" : "Email pending"}{r.seen_at ? " · Seen" : ""}</div></td>
                      <td className="small">{when(r.created_at)}</td>
                      <td>{!r.reversed_at && r.counted && <button type="button" className="btn sm ghost" disabled={pending} onClick={() => undo(r.id)}>Undo strike</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === "members" && (
        <div className="card">
          <h2>Members with strikes</h2>
          {!members.length ? <p className="small">Nobody yet.</p> : (
            <div style={{ overflowX: "auto" }}>
              <table className="modtbl">
                <thead><tr><th>Member</th><th>Active strikes</th><th>All stops</th><th>Account</th><th>Last</th></tr></thead>
                <tbody>
                  {members.map((m) => (
                    <tr key={m.id}>
                      <td><span className="row" style={{ gap: 8 }}><Av name={m.name} src={m.avatar} /><Link href={`/members/${m.id}`}>{m.name}</Link></span></td>
                      <td><span className="cswdots">{Array.from({ length: strikes }, (_, i) => <i key={i} className={i < m.active ? "on" : ""} />)}<span className="small">{m.active} of {strikes}</span></span></td>
                      <td>{m.total}</td>
                      <td>{m.status === "suspended" ? <span className="cspill susp">Suspended</span> : <span className="cspill undone">Active</span>}</td>
                      <td className="small">{when(m.last)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="small muted">To give a suspended member their account back, undo one of their strikes in the Strike log.</p>
        </div>
      )}

      {tab === "rules" && <RulesForm rules={rules} pending={pending} onSave={(json) => act(() => saveRules(json), "Saved. The new rules apply to the next post.")} />}
    </div>
  );
}

const lines = (v: unknown) => (Array.isArray(v) ? (v as string[]).join("\n") : "");
const split = (s: string) => s.split(/[\n,]/).map((x) => x.trim()).filter(Boolean);

function RulesForm({ rules, pending, onSave }: { rules: Record<string, unknown>; pending: boolean; onSave: (json: string) => void }) {
  const [v, setV] = useState(() => ({
    strike_terms: lines(rules.strike_terms), review_terms: lines(rules.review_terms), insult_terms: lines(rules.insult_terms), allow_terms: lines(rules.allow_terms),
    image_strike_labels: lines(rules.image_strike_labels), image_review_labels: lines(rules.image_review_labels),
    strikes: String(rules.strikes ?? 3), grace_secs: String(rules.grace_secs ?? 120), text_ai: rules.text_ai !== false, image_ai: rules.image_ai !== false,
    ai_text_strike: String(Math.round(Number(rules.ai_text_strike ?? 0.85) * 100)), ai_text_review: String(Math.round(Number(rules.ai_text_review ?? 0.6) * 100)),
    ai_image_strike: String(rules.ai_image_strike ?? 85), ai_image_review: String(rules.ai_image_review ?? 60),
    surfaces: { post: true, comment: true, message: true, story: true, blog: true, review: true, ...((rules.surfaces as Record<string, boolean>) ?? {}) },
  }));
  const [test, setTest] = useState("");
  const [res, setRes] = useState<string>("");
  const set = (k: string, x: unknown) => setV((s) => ({ ...s, [k]: x }));
  const save = () => onSave(JSON.stringify({
    ...v, strike_terms: split(v.strike_terms), review_terms: split(v.review_terms), insult_terms: split(v.insult_terms), allow_terms: split(v.allow_terms),
    image_strike_labels: split(v.image_strike_labels), image_review_labels: split(v.image_review_labels),
    strikes: Number(v.strikes), grace_secs: Number(v.grace_secs), ai_text_strike: Number(v.ai_text_strike) / 100, ai_text_review: Number(v.ai_text_review) / 100,
    ai_image_strike: Number(v.ai_image_strike), ai_image_review: Number(v.ai_image_review),
  }));
  const area = (k: "strike_terms" | "review_terms" | "insult_terms" | "allow_terms" | "image_strike_labels" | "image_review_labels", label: string, note: string) => (
    <div className="stack" style={{ gap: 4 }}>
      <label className="small" style={{ fontWeight: 700 }} htmlFor={`cs-${k}`}>{label}</label>
      <p className="small muted">{note}</p>
      <textarea id={`cs-${k}`} className="field csterms" value={v[k]} onChange={(e) => set(k, e.target.value)} />
    </div>
  );
  return (
    <div className="setgrid">
      <div className="card">
        <h2>Try a sentence</h2>
        <p className="small muted">See what the word rules do with it. Nothing is posted.</p>
        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
          <label className="sr" htmlFor="cs-test">Sentence to try</label>
          <input id="cs-test" className="field" style={{ flex: "1 1 220px" }} value={test} onChange={(e) => setTest(e.target.value)} placeholder="Type something to check" />
          <button type="button" className="btn sm ghost" onClick={async () => { const r = await testText(test); setRes("error" in r ? r.error : r.level === "strike" ? `Removed with a strike (“${r.hit}”)` : r.level === "review" ? `Held for the team (“${r.hit}”)` : "Allowed"); }}>Check</button>
        </div>
        {res && <p className="small" role="status"><b>{res}</b></p>}
      </div>
      <div className="card">
        <h2>Strikes</h2>
        <label className="small" style={{ fontWeight: 700 }} htmlFor="cs-strikes">The strike that suspends an account</label>
        <select id="cs-strikes" className="field" value={v.strikes} onChange={(e) => set("strikes", e.target.value)}>
          <option value="2">2nd (one warning first)</option><option value="3">3rd (two warnings first)</option><option value="4">4th (three warnings first)</option>
        </select>
        <label className="small" style={{ fontWeight: 700, marginTop: 8 }} htmlFor="cs-grace">Count at most one strike within</label>
        <select id="cs-grace" className="field" value={v.grace_secs} onChange={(e) => set("grace_secs", e.target.value)}>
          <option value="0">No limit</option><option value="60">1 minute</option><option value="120">2 minutes</option><option value="600">10 minutes</option>
        </select>
        <p className="small muted">Where the checks run</p>
        {Object.entries({ post: "Posts", comment: "Comments", message: "Private messages", story: "Stories", blog: "Blogs", review: "Business reviews" }).map(([k, l]) => (
          <button key={k} type="button" className="sw" role="switch" aria-checked={v.surfaces[k as keyof typeof v.surfaces]} onClick={() => set("surfaces", { ...v.surfaces, [k]: !v.surfaces[k as keyof typeof v.surfaces] })}><i aria-hidden="true" /><span>{l}</span></button>
        ))}
      </div>
      <div className="card">
        <h2>AI check (AWS)</h2>
        <button type="button" className="sw" role="switch" aria-checked={v.text_ai} onClick={() => set("text_ai", !v.text_ai)}><i aria-hidden="true" /><span>Check text for rudeness, harassment and sexual content</span></button>
        <button type="button" className="sw" role="switch" aria-checked={v.image_ai} onClick={() => set("image_ai", !v.image_ai)}><i aria-hidden="true" /><span>Check pictures for nudity and offensive content</span></button>
        {([["ai_text_strike", "Text: remove when the AI is at least (%) sure"], ["ai_text_review", "Text: ask the team from (%)"], ["ai_image_strike", "Pictures: remove when at least (%) sure"], ["ai_image_review", "Pictures: ask the team from (%)"]] as [keyof typeof v, string][]).map(([k, l]) => (
          <div key={k} className="row" style={{ gap: 8, alignItems: "center" }}>
            <label className="small grow" htmlFor={`cs-${k}`}>{l}</label>
            <input id={`cs-${k}`} className="field" style={{ width: 80 }} type="number" min={30} max={100} value={String(v[k])} onChange={(e) => set(k, e.target.value)} />
          </div>
        ))}
      </div>
      <div className="card" style={{ gridColumn: "1/-1" }}>
        <h2>Word lists</h2>
        <p className="small muted">One per line. Whole words only, so “class” never matches “ass”. End a word with * to catch longer forms (fuck* also catches fucking). Disguises like f*ck, f u c k, fuuuck and $hit are caught automatically.</p>
        <div className="setgrid">
          {area("strike_terms", "Removed with a strike", "Swearing, sexual words, slurs and threats.")}
          {area("review_terms", "Held for the team (no strike)", "Words with innocent uses too, like “sex” in “sex education”.")}
          {area("insult_terms", "Insults aimed at someone", "Count only after “you”, “ur” or an @mention: “you are an idiot”, “@sara is a clown”.")}
          {area("allow_terms", "Never count", "Names and places that contain a listed word, like “Essex” or “Dick’s Sporting Goods”.")}
          {area("image_strike_labels", "Picture labels removed with a strike", "AWS Rekognition label names.")}
          {area("image_review_labels", "Picture labels for the team", "Swimwear, weapons and similar: often fine for a business.")}
        </div>
      </div>
      <div className="card" role="region" aria-label="Save rules" style={{ gridColumn: "1/-1", flexDirection: "row", alignItems: "center", gap: 12, position: "sticky", bottom: 12 }}>
        <span className="grow small">Changes apply to the next post as soon as you save.</span>
        <button type="button" className="btn" disabled={pending} onClick={save}>{pending ? "Saving…" : "Save rules"}</button>
      </div>
    </div>
  );
}
