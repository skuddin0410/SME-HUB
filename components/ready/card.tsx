"use client";

import Link from "next/link";
import { Ic } from "@/components/zip/ic";
import { READY_ROWS, readyCount, type ReadyItems } from "@/lib/ready-shared";
import { useReady } from "./provider";

/** The five steps, as the card and the Spotlight page list them. */
export function ReadyRows() {
  const r = useReady();
  if (!r) return null;
  const { me } = r;
  return (
    <ol className="gslist">
      {READY_ROWS.map(([key, title, text, label]) => {
        const ok = me.items[key];
        return (
          <li key={key} className={ok ? "done" : ""}>
            <span className="gsck" aria-hidden="true">{ok ? "✓" : ""}</span>
            <span className="stack grow" style={{ gap: 1, minWidth: 0 }}>
              <strong>{title}</strong>
              <span className="muted small">{text}</span>
            </span>
            {ok ? (
              <span className="sr">Done</span>
            ) : key === "photo" ? (
              <label className="btn sm ghost pcup">{label}<input type="file" accept="image/*" className="sr" id="pcphoto" onChange={(e) => r.upload(e.target.files?.[0])} /></label>
            ) : key === "biz" ? (
              <button type="button" className="btn sm" onClick={r.openAi}><Ic n="spark" s={14} />{label}</button>
            ) : (
              <button type="button" className="btn sm ghost" onClick={() => r.openEdit(key)}>{label}</button>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** What each step asks for on the card: its icon, a short label, minutes it takes, and why it matters. */
const STEP: Record<string, { label: string; mins: number; icon: string; why: string }> = {
  photo: { label: "Photo", mins: 1, icon: "camera", why: "Members trust a face." },
  headline: { label: "Headline", mins: 1, icon: "user", why: "It tells people what you do." },
  city: { label: "City", mins: 1, icon: "pin", why: "Owners near you can find you." },
  helps: { label: "Can help with", mins: 1, icon: "tag", why: "Pick up to 5." },
  biz: { label: "Business page", mins: 3, icon: "store", why: "Owners searching here can find you." },
};
const UNLOCKS: [string, string, string][] = [
  ["search", "Member search", "Shows up when you’re ready"],
  ["list", "Business Directory", "Listed with your business page"],
  ["users", "People to meet", "Daily picks, once you’re ready"],
];

function Ring({ done, total }: { done: number; total: number }) {
  const r = 26, c = 2 * Math.PI * r, off = c * (1 - done / total);
  return (
    <svg className="gsring" viewBox="0 0 64 64" role="img" aria-label={`${done} of ${total} steps done`}>
      <circle cx="32" cy="32" r={r} className="t" />
      <circle cx="32" cy="32" r={r} className="p" strokeDasharray={c.toFixed(1)} strokeDashoffset={off.toFixed(1)} />
      <text x="32" y="37" textAnchor="middle">{done}/{total}</text>
    </svg>
  );
}

/**
 * "Your profile is N of 5 ready" (redesign, 8 Dec, SK): same look as "Your first week": a progress ring, a journey line of
 * the five steps, one "Next up" step, the AI shortcut, and what the profile unlocks. Shows until all five are done, at the top
 * of Home and of the member's own profile. Hands over to "Your first week" once the profile is ready.
 */
export function ReadyCard({ where, miss }: { where: "home" | "profile"; miss: [string, string] }) {
  const r = useReady();
  if (!r || r.me.count === 5) return null;
  const { me } = r;
  const n = me.count;
  const left = 5 - n;
  const next = READY_ROWS.find(([k]) => !me.items[k])!;
  const [nk, nTitle, nText, nCta] = next;
  const nMeta = STEP[nk];
  const mins = READY_ROWS.filter(([k]) => !me.items[k]).reduce((t, [k]) => t + STEP[k].mins, 0);
  const head = n === 0 ? "Let’s get your profile ready." : left === 1 ? "Almost there. One step left." : `${n === 1 ? "Good start" : "Nice work"}. ${left} steps to a ready profile.`;
  const act = (k: string) => (k === "biz" ? r.openAi() : r.openEdit(k as "headline" | "city" | "helps"));
  return (
    <div className="zip" style={{ display: "contents" }}>
      <section className={`card gs5${where === "profile" ? " pcprof" : ""}`} id="pccard" aria-labelledby="profile-ready-title">
        <div className="gs5top">
          <div className="stack grow" style={{ gap: 4, minWidth: 0 }}>
            <p className="eyebrow">Your profile</p>
            <h2 id="profile-ready-title">{head}</h2>
            <p className="gs5sub">{n === 0 ? `5 short steps · about ${mins} minutes` : `${left} step${left === 1 ? "" : "s"} left · about ${mins} minute${mins === 1 ? "" : "s"}`}</p>
          </div>
          <Ring done={n} total={5} />
        </div>

        <div className="pcmiss">
          <span className="pcmi" aria-hidden="true"><Ic n="eye" s={16} /></span>
          <span><strong>{miss[0]}</strong> {miss[1]}</span>
        </div>

        <ol className="gs5path" style={{ gridTemplateColumns: "repeat(5,1fr)" }}>
          {READY_ROWS.map(([k, title], i) => {
            const done = me.items[k];
            const now = k === nk;
            const label = STEP[k].label;
            return (
              <li key={k} className={done ? "done" : now ? "now" : ""}>
                {done ? (
                  <span className="gs5step" aria-label={`Step ${i + 1}: ${title}, done`}><span className="gs5n" aria-hidden="true"><Ic n="check" s={14} /></span><span className="gs5t">{label}</span></span>
                ) : k === "photo" ? (
                  <label className="gs5step" aria-label={`Step ${i + 1}: ${title}${now ? ", next" : ""}`}><span className="gs5n" aria-hidden="true">{i + 1}</span><span className="gs5t">{label}</span><input type="file" accept="image/*" className="sr" onChange={(e) => r.upload(e.target.files?.[0])} /></label>
                ) : (
                  <button type="button" className="gs5step" onClick={() => act(k)} aria-label={`Step ${i + 1}: ${title}${now ? ", next" : ""}`} aria-current={now ? "step" : undefined}><span className="gs5n" aria-hidden="true">{i + 1}</span><span className="gs5t">{label}</span></button>
                )}
              </li>
            );
          })}
        </ol>

        <div className="gs5next">
          <span className="gs5ic"><Ic n={nMeta.icon} s={22} /></span>
          <div className="stack grow" style={{ gap: 3, minWidth: 0 }}>
            <span className="gs5tag">Next up · step {READY_ROWS.findIndex(([k]) => k === nk) + 1} of 5 · {nMeta.mins} min</span>
            <strong>{nTitle}</strong>
            <span className="gs5d">{nText} {nMeta.why}</span>
          </div>
          {nk === "photo" ? (
            <label className="btn gs5go">{nCta} →<input type="file" accept="image/*" className="sr" id="pcphoto" onChange={(e) => r.upload(e.target.files?.[0])} /></label>
          ) : (
            <button type="button" className="btn gs5go" onClick={() => act(nk)}>{nCta} →</button>
          )}
        </div>

        {!me.items.biz && (
          <div className="gs5ai">
            <span className="gs5aic"><Ic n="spark" s={20} /></span>
            <div className="stack grow" style={{ gap: 2, minWidth: 0 }}>
              <strong>Fastest way: let AI set it up from your website</strong>
              <span className="small">Paste your website or Google listing. You check everything before it’s saved. About 30 seconds.</span>
            </div>
            <button type="button" className="btn sm ghost" onClick={r.openAi}>Set it up for me</button>
          </div>
        )}

        <div className="gs5val" aria-label="What a ready profile unlocks">
          {UNLOCKS.map(([ic, t, d]) => (
            <div key={t} className="gs5stat locked"><span className="n"><Ic n={ic} s={18} /></span><span className="stack" style={{ gap: 0, minWidth: 0 }}><strong>{t}</strong><span className="small">{d}</span></span></div>
          ))}
        </div>
      </section>
    </div>
  );
}

/** The profile box in the right rail: "Profile ready N of 5" with the next step. */
export function ReadyStrength({ items }: { items: ReadyItems }) {
  const r = useReady();
  const n = readyCount(items);
  const nx = READY_ROWS.find(([k]) => !items[k]);
  return (
    <div className="strength">
      <div className="row"><strong className="grow" style={{ fontWeight: 500, fontSize: 13 }}>Profile ready</strong><b style={{ color: "var(--link)", fontFamily: "var(--display)" }}>{n} of 5</b></div>
      <div className="bar" role="img" aria-label={`${n} of 5 ready`}><i style={{ width: `${n * 20}%` }} /></div>
      {nx ? (
        <div className="row">
          <span className="muted small grow">Next: {nx[1].toLowerCase()}</span>
          <button type="button" className="linkbtn" style={{ color: "var(--link)", fontWeight: 600, whiteSpace: "nowrap" }} onClick={() => r?.next()}>Finish →</button>
        </div>
      ) : (
        <span className="muted small">Ready. You show up in search, the Directory and suggestions.</span>
      )}
    </div>
  );
}

/** The two soft-limit banners: the Business Directory ("Your business isn't in the Directory yet") and Members ("Other members can't find you yet"). */
export function ReadyBanner({ kind }: { kind: "biz" | "people" }) {
  const r = useReady();
  if (!r) return null;
  const { me } = r;
  if (kind === "biz" && !me.items.biz) {
    return (
      <div className="card pcban">
        <Ic n="store" s={18} />
        <div className="stack grow" style={{ gap: 2 }}>
          <strong>Your business isn’t in the Directory yet</strong>
          <span className="muted small">Owners searching here can’t find you. AI can set up your business page from your website in about 30 seconds.</span>
        </div>
        <button type="button" className="btn sm" onClick={r.openAi}><Ic n="spark" s={14} />Set it up</button>
      </div>
    );
  }
  if (kind === "people" && me.count < 5) {
    return (
      <div className="card pcban">
        <Ic n="eyeoff" s={18} />
        <div className="stack grow" style={{ gap: 2 }}>
          <strong>Other members can’t find you yet</strong>
          <span className="muted small">You show up in member search and daily “People to meet” once your profile is ready. You’re {me.count} of 5.</span>
        </div>
        <Link className="btn sm ghost" href="/feed">Finish my profile</Link>
      </div>
    );
  }
  return null;
}

/** On the member's own profile once it is ready: the way into the Member Spotlight. */
export function SpotlightBanner() {
  return (
    <div className="zip" style={{ display: "contents" }}>
      <div className="card pcban pcspotban">
        <Ic n="crown" s={18} />
        <div className="stack grow" style={{ gap: 2 }}>
          <strong>You can apply for the Member Spotlight</strong>
          <span className="muted small">Your profile is ready. Get featured in CanadianSME Small Business Magazine.</span>
        </div>
        <Link className="btn sm" href="/spotlight">Apply</Link>
      </div>
    </div>
  );
}
