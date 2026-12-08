"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Ic } from "@/components/zip/ic";
import { ZipAv } from "@/components/zip/bits";
import { STEP_META, WEEK_COPY, type WeekRole } from "@/lib/first-week";

export type WeekStep = { key: string; title: string; text: string; cta: string; href: string; done: boolean; soon?: boolean };
export type WeekPick = { id: string; name: string; avatar: string | null };

const KEY = "smbhub.firstweek.hidden";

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
 * "Your first week" (redesign, 6 Dec): a welcome by name and by kind of member, a progress ring, a journey line,
 * one "Next up" step and what is waiting for them. Steps tick themselves from real activity.
 */
export function FirstWeek({ steps: all, connections = 0, name = "", role = "owner", matches = null, picks = [] }: {
  steps: WeekStep[]; connections?: number; name?: string; role?: WeekRole; matches?: number | null; picks?: WeekPick[];
}) {
  // Update 64 (review item 12): steps that aren't ready yet are hidden from new members instead of "Coming soon"
  const steps = all.filter((s) => !s.soon);
  const copy = WEEK_COPY[role] ?? WEEK_COPY.owner;
  const [hidden, setHidden] = useState(true);
  const [wide, setWide] = useState(false);
  useEffect(() => {
    try {
      setHidden(localStorage.getItem(KEY) === "1");
    } catch {
      setHidden(false);
    }
  }, []);
  const done = steps.filter((s) => s.done).length;
  const hide = () => {
    setHidden(true);
    try {
      localStorage.setItem(KEY, "1");
    } catch {}
  };
  if (hidden || !steps.length || done === steps.length) return null;

  const next = steps.find((s) => !s.done)!;
  const nextAt = steps.indexOf(next) + 1;
  const meta = STEP_META[next.key];
  const mins = steps.filter((s) => !s.done).reduce((t, s) => t + (STEP_META[s.key]?.mins ?? 1), 0);
  const first = name.trim().split(/\s+/)[0];
  const meet = steps.find((s) => s.key === "meet");
  const meetOpen = !meet || meet.done;
  const title = (s: WeekStep) => (s.key === "profile" ? copy.profileTitle : s.title);
  const text = (s: WeekStep) => (s.key === "profile" ? copy.profileText : s.key === "meet" ? copy.meetText : s.key === "connect" ? copy.connectText : s.text);

  // review (8 Dec): one slim bar by default, so the community starts higher up; "Show all steps" opens the full card
  if (!wide) {
    const left = steps.length - done;
    return (
      <section className="card gs5bar" aria-label="Your first week">
        <Ring done={done} total={steps.length} />
        <div className="stack grow" style={{ gap: 2, minWidth: 0 }}>
          <strong>{left === 1 ? "One step left" : `${left} steps left`}: {title(next).replace(/\.$/, "")}</strong>
          <button type="button" className="linkbtn small muted" style={{ alignSelf: "flex-start" }} onClick={() => setWide(true)}>Show all steps</button>
        </div>
        <Link href={next.href} className="btn sm">{next.cta}</Link>
        <button type="button" className="linkbtn muted small gs5x" onClick={hide} aria-label="Hide this checklist">✕</button>
      </section>
    );
  }

  return (
    <section className="card gs5" aria-labelledby="first-week-title">
      <div className="gs5top">
        <div className="stack grow" style={{ gap: 4, minWidth: 0 }}>
          <p className="eyebrow">Your first week</p>
          <h2 id="first-week-title">{done ? "Nice work" : "Welcome"}{first ? `, ${first}` : ""}. {copy.hi}</h2>
          <p className="gs5sub">{done ? `${steps.length - done} step${steps.length - done === 1 ? "" : "s"} left · about ${mins} minute${mins === 1 ? "" : "s"}` : copy.sub.replace("about 6 minutes", `about ${mins} minutes`)}</p>
        </div>
        <Ring done={done} total={steps.length} />
        <button type="button" className="linkbtn muted small gs5x" onClick={hide} aria-label="Hide this checklist">✕</button>
      </div>
      <button type="button" className="linkbtn small muted" onClick={() => setWide(false)}>Show less</button>

      <ol className="gs5path" style={{ gridTemplateColumns: `repeat(${steps.length},1fr)` }}>
        {steps.map((s, i) => {
          const now = s === next;
          const label = STEP_META[s.key]?.label ?? s.title;
          return (
            <li key={s.key} className={s.done ? "done" : now ? "now" : ""}>
              {s.done ? (
                <span className="gs5step" aria-label={`Step ${i + 1}: ${title(s)}, done`}><span className="gs5n" aria-hidden="true"><Ic n="check" s={14} /></span><span className="gs5t">{label}</span></span>
              ) : (
                <Link className="gs5step" href={s.href} aria-label={`Step ${i + 1}: ${title(s)}${now ? ", next" : ""}`} aria-current={now ? "step" : undefined}><span className="gs5n" aria-hidden="true">{i + 1}</span><span className="gs5t">{label}</span></Link>
              )}
            </li>
          );
        })}
      </ol>

      <div className="gs5next">
        <span className="gs5ic"><Ic n={meta?.icon ?? "spark"} s={22} /></span>
        <div className="stack grow" style={{ gap: 3, minWidth: 0 }}>
          <span className="gs5tag">Next up · step {nextAt} of {steps.length}{meta ? ` · ${meta.mins} min` : ""}</span>
          <strong>{title(next)}</strong>
          <span className="gs5d">{text(next)}{meta ? ` ${meta.why}` : ""}</span>
        </div>
        <Link href={next.href} className="btn gs5go">{next.cta} →</Link>
      </div>

      <div className="gs5val" aria-label="Waiting for you">
        {meetOpen && matches !== null ? (
          <Link className="gs5stat" href="/matches"><span className="n">{matches}</span><span className="stack" style={{ gap: 0, minWidth: 0 }}><strong>{copy.matchLabel}</strong><span className="small">{copy.matchHint}</span></span></Link>
        ) : (
          <Link className="gs5stat locked" href={meet?.href ?? "/profile/edit#looking"}><span className="n"><Ic n="lock" s={18} /></span><span className="stack" style={{ gap: 0, minWidth: 0 }}><strong>{copy.matchLabel}</strong><span className="small">Unlocks when you say who you want to meet</span></span></Link>
        )}
        <Link className="gs5stat" href="/network/connections"><span className="n">{connections}</span><span className="stack" style={{ gap: 0, minWidth: 0 }}><strong>Connections</strong><span className="small">{connections >= 3 ? `More ${copy.unlocks} are open to you` : `${3 - connections} more opens up ${copy.unlocks}`}</span></span></Link>
        {picks.length > 0 ? (
          <Link className="gs5stat" href="/matches"><span className="gs5av">{picks.map((p) => <ZipAv key={p.id} name={p.name} src={p.avatar} size="s" />)}</span><span className="stack" style={{ gap: 0, minWidth: 0 }}><strong>{picks.length} {copy.picksLabel}</strong><span className="small">Picked for you today</span></span></Link>
        ) : (
          <Link className="gs5stat" href="/members"><span className="n"><Ic n="users" s={18} /></span><span className="stack" style={{ gap: 0, minWidth: 0 }}><strong>Browse members</strong><span className="small">Owners and teams across Canada</span></span></Link>
        )}
      </div>
    </section>
  );
}
