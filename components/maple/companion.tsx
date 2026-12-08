"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { MapleLeaf, MapleTag } from "@/components/maple/leaf";
import { useMaple } from "@/components/maple/provider";
import { useReady } from "@/components/ready/provider";
import { mapleBriefing, mapleNudge, type Briefing } from "@/app/(hub)/maple-manager-actions";
import { buildInsights, cfgIdleMs, cfgPerDay, isMeetLink, launchPlan, ROLE_LABEL, visibility, type Insight, type MgrRole, type NudgeAct } from "@/lib/maple-manager";
import { MeetModal } from "@/components/maple/meet-modal";

/**
 * Update 75: Maple, the hub manager, on screen. Maple rests while the member is away or the tab is hidden,
 * and wakes when they come back. At most a few times a day it raises one suggestion, with the reason.
 * Every suggestion is a link the member chooses to follow: Maple never posts, messages or changes anything.
 */

const BRIEF_KEY = "smehub.maple.brief.v1";
const DAY_KEY = "smehub.maple.mgr.v1";
const WELCOME_KEY = "smehub.maple.welcome.v1";
const BRIEF_TTL = 20 * 60_000;
// review (8 Dec): Home already has the profile card and "Your first week", so Maple's pop-up stays off it
const QUIET = ["/ask", "/maple", "/auth", "/cms", "/messages", "/feed"];
const SNOOZE_DAYS = 3;

type Day = { day: string; auto: number; seen: Record<string, string>; snooze: Record<string, number> };
const today = () => new Date().toLocaleDateString("en-CA");
const read = <T,>(k: string, d: T): T => {
  try {
    return (JSON.parse(localStorage.getItem(k) || "null") as T) ?? d;
  } catch {
    return d;
  }
};
const write = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* private browsing: fine */
  }
};
const dayStore = (): Day => {
  const d = read<Day | null>(DAY_KEY, null);
  const t = today();
  if (!d || d.day !== t) return { day: t, auto: 0, seen: d?.seen ?? {}, snooze: d?.snooze ?? {} };
  return d;
};

/* A tiny shared store, so the Maple panel can show "2 suggestions" and open them. */
type Shared = { count: number; open: (() => void) | null };
let shared: Shared = { count: 0, open: null };
const subs = new Set<() => void>();
const setShared = (s: Shared) => {
  shared = s;
  subs.forEach((f) => f());
};
export function useMapleBrief() {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => shared,
    () => shared,
  );
}

/** Another window (the AI set-up, a post, a dialog) is open: Maple waits its turn. */
const modalOpen = () => [...document.querySelectorAll<HTMLElement>('[aria-modal="true"]:not(.mgrwel)')].some((el) => (el.checkVisibility ? el.checkVisibility() : el.getClientRects().length > 0));

const log = (kind: string, key: string, act: NudgeAct) => void mapleNudge(kind, key, act).catch(() => {});

export function MapleCompanion() {
  const m = useMaple();
  const path = usePathname() ?? "/";
  const [brief, setBrief] = useState<Briefing | null>(null);
  const [away, setAway] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const [why, setWhy] = useState(false);
  const [meet, setMeet] = useState<{ kind: string; key: string } | null>(null);
  const [welcome, setWelcome] = useState(false);
  const last = useRef(Date.now());
  const active = !!m && m.member && m.settings.on;
  const quiet = QUIET.some((q) => path === q || path.startsWith(`${q}/`));

  // 1. the facts, once per 20 minutes (kept for the session), after the page has settled
  useEffect(() => {
    if (!active) return;
    let gone = false;
    const cached = (() => {
      try {
        const v = JSON.parse(sessionStorage.getItem(BRIEF_KEY) || "null") as { at: number; b: Briefing } | null;
        return v && Date.now() - v.at < BRIEF_TTL ? v.b : null;
      } catch {
        return null;
      }
    })();
    if (cached) {
      setBrief(cached);
      return;
    }
    const t = setTimeout(() => {
      mapleBriefing()
        .then((b) => {
          if (gone) return;
          setBrief(b);
          try {
            if (b) sessionStorage.setItem(BRIEF_KEY, JSON.stringify({ at: Date.now(), b }));
          } catch {
            /* fine */
          }
        })
        .catch(() => {});
    }, 2500);
    return () => {
      gone = true;
      clearTimeout(t);
    };
  }, [active]);

  const insights = useMemo<Insight[]>(() => {
    if (!brief) return [];
    const snooze = dayStore().snooze;
    return buildInsights(brief.facts, brief.cfg).filter((i) => !(snooze[i.key] > Date.now()));
  }, [brief]);
  const idleMs = brief ? cfgIdleMs(brief.cfg) : 120_000;

  // 2. rest when the tab is hidden or the member has been away for a while
  useEffect(() => {
    if (!active) return;
    const poke = () => {
      last.current = Date.now();
      if (away && !document.hidden) setAway(false);
    };
    const vis = () => (document.hidden ? setAway(true) : poke());
    const tick = setInterval(() => {
      if (document.hidden || Date.now() - last.current > idleMs) setAway(true);
    }, 15_000);
    const opts = { passive: true } as const;
    window.addEventListener("pointerdown", poke, opts);
    window.addEventListener("keydown", poke, opts);
    window.addEventListener("scroll", poke, opts);
    window.addEventListener("pointermove", poke, opts);
    document.addEventListener("visibilitychange", vis);
    return () => {
      clearInterval(tick);
      window.removeEventListener("pointerdown", poke);
      window.removeEventListener("keydown", poke);
      window.removeEventListener("scroll", poke);
      window.removeEventListener("pointermove", poke);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [active, away, idleMs]);

  // the red tab shows Maple's mood: resting, thinking, or with something to say
  const mood = !active ? "" : away ? "asleep" : m?.busy ? "thinking" : open !== null || welcome ? "insight" : insights.length ? "ready" : "awake";
  useEffect(() => {
    const el = document.documentElement;
    if (mood) el.dataset.maple = mood;
    else delete el.dataset.maple;
    return () => {
      delete el.dataset.maple;
    };
  }, [mood]);

  const show = useCallback((i: number) => {
    setWhy(false);
    setOpen(i);
  }, []);
  useEffect(() => {
    setShared({ count: insights.length, open: insights.length ? () => show(0) : null });
  }, [insights, show]);

  // 3. the welcome for new members, once
  useEffect(() => {
    if (!active || !brief || quiet || welcome || !m?.isNew || !brief.cfg.welcome) return;
    if (read<boolean>(WELCOME_KEY, false)) return;
    if (visibility(launchPlan(brief.facts)) >= 100) return;
    const t = setInterval(() => {
      // never on top of another window (a member who opened something themselves goes first)
      if (document.hidden || modalOpen()) return;
      clearInterval(t);
      setWelcome(true);
      write(WELCOME_KEY, true);
      log("welcome", brief.facts.role, "shown");
    }, 1500);
    return () => clearInterval(t);
  }, [active, brief, quiet, welcome, m?.isNew]);

  // 4. one suggestion on its own, a few seconds after the member starts using the page, within the daily limit
  useEffect(() => {
    if (!active || !brief || quiet || away || welcome || open !== null || m?.dock || !insights.length) return;
    if (m?.isNew && brief.cfg.welcome && !read<boolean>(WELCOME_KEY, false)) return;
    const d = dayStore();
    if (d.auto >= cfgPerDay(brief.cfg)) return;
    const i = insights.findIndex((x) => d.seen[x.key] !== d.day);
    if (i < 0) return;
    const t = setInterval(() => {
      if (document.hidden || modalOpen()) return;
      clearInterval(t);
      const s = dayStore();
      s.auto += 1;
      s.seen[insights[i].key] = s.day;
      write(DAY_KEY, s);
      log(insights[i].kind, insights[i].key, "shown");
      show(i);
    }, 8000);
    return () => clearInterval(t);
  }, [active, brief, quiet, away, welcome, open, m?.dock, m?.isNew, insights, show]);

  // a window opening while a suggestion shows puts the suggestion away (it isn't counted again today)
  useEffect(() => {
    if (open === null) return;
    const t = setInterval(() => modalOpen() && setOpen(null), 700);
    return () => clearInterval(t);
  }, [open]);

  // the panel opening, or moving to a quiet page, puts the suggestion away
  useEffect(() => {
    if (quiet || m?.dock) setOpen(null);
  }, [quiet, m?.dock]);

  if (!active || !brief) return meet ? <div className="zip" style={{ display: "contents" }}><MeetModal onClose={() => setMeet(null)} onSaved={() => log(meet.kind, meet.key, "completed")} /></div> : null;
  const cur = open !== null ? insights[open] : null;

  const later = () => {
    if (!cur) return;
    const s = dayStore();
    s.snooze[cur.key] = Date.now() + SNOOZE_DAYS * 86_400_000;
    write(DAY_KEY, s);
    log(cur.kind, cur.key, "dismissed");
    setOpen(null);
  };

  return (
    <div className="zip" style={{ display: "contents" }}>
      {cur && !away && (
        <aside className="mgrbub" role="dialog" aria-label="A suggestion from Maple" aria-live="polite">
          <div className="mgrhd">
            <MapleLeaf size={26} />
            <span className="grow"><b>Maple</b> <MapleTag /></span>
            {insights.length > 1 && <span className="muted small">{(open ?? 0) + 1} of {insights.length}</span>}
            <button type="button" className="dx" aria-label="Close" onClick={() => setOpen(null)}>×</button>
          </div>
          <b className="mgrt">{cur.title}</b>
          <p className="mgrx">{cur.text}</p>
          {cur.gain && <p className="mgrgain"><b>What you get:</b> {cur.gain}</p>}
          {why && <p className="mgrwhy">{cur.why} Maple only suggests. You decide, and nothing changes unless you do it.</p>}
          <div className="mgrbtns">
            {isMeetLink(cur.act[1]) ? (
              <button type="button" className="btn sm" onClick={() => { log(cur.kind, cur.key, "opened"); setMeet({ kind: cur.kind, key: cur.key }); setOpen(null); }}>{cur.act[0]}</button>
            ) : (
              <Link className="btn sm" href={cur.act[1]} onClick={() => { log(cur.kind, cur.key, "opened"); setOpen(null); }}>{cur.act[0]}</Link>
            )}
            <button type="button" className="btn sm ghost" onClick={later}>Not now</button>
            {insights.length > 1 && <button type="button" className="linkbtn small" onClick={() => show(((open ?? 0) + 1) % insights.length)}>Next</button>}
          </div>
          {!why && <button type="button" className="linkbtn small muted mgrwhyb" onClick={() => { setWhy(true); log(cur.kind, cur.key, "why"); }}>Why am I seeing this?</button>}
        </aside>
      )}
      {meet && <MeetModal onClose={() => setMeet(null)} onSaved={() => log(meet.kind, meet.key, "completed")} />}
      {welcome && <Welcome brief={brief} onClose={(how) => { setWelcome(false); log("welcome", brief.facts.role, how); }} onAsk={() => { setWelcome(false); log("welcome", brief.facts.role, "opened"); m?.openDock(); }} />}
    </div>
  );
}

/** "Hi, I'm Maple": the new member's launch plan and how ready their presence is. */
function Welcome({ brief, onClose, onAsk }: { brief: Briefing; onClose: (how: "opened" | "dismissed") => void; onAsk: () => void }) {
  const ready = useReady();
  const [role, setRole] = useState<MgrRole>(brief.facts.role);
  const steps = launchPlan(brief.facts, role);
  const score = visibility(steps);
  const next = steps.find((s) => !s.done);
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    box.current?.focus();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && close.current("dismissed");
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, []);
  const r = 34;
  const c = 2 * Math.PI * r;
  return (
    <div className="mgrscrim" onClick={(e) => e.target === e.currentTarget && onClose("dismissed")}>
      <div className="mgrwel" role="dialog" aria-modal="true" aria-labelledby="mgrwt" tabIndex={-1} ref={box}>
        <button type="button" className="dx mgrwx" aria-label="Close" onClick={() => onClose("dismissed")}>×</button>
        <div className="mgrwtop">
          <MapleLeaf size={44} big />
          <div className="stack" style={{ gap: 4 }}>
            <h2 id="mgrwt">{brief.facts.first ? `Welcome, ${brief.facts.first}. I’m Maple.` : "Welcome. I’m Maple."}</h2>
            <p className="muted">I’m SMB Circle’s AI hub manager. I’ll point out what will help you most here, and tell you why. You decide: I never post, message or change anything for you.</p>
          </div>
        </div>
        <div className="mgrroles" role="radiogroup" aria-label="How will you use SMB Circle?">
          {(Object.keys(ROLE_LABEL) as MgrRole[]).map((k) => (
            <button key={k} type="button" className="chip" role="radio" aria-checked={role === k} onClick={() => setRole(k)}>{ROLE_LABEL[k]}</button>
          ))}
        </div>
        <div className="mgrplan">
          <div className="mgrring" role="img" aria-label={`Your presence is ${score}% ready`}>
            <svg viewBox="0 0 80 80" width="96" height="96" aria-hidden="true">
              <circle cx="40" cy="40" r={r} fill="none" stroke="var(--line)" strokeWidth="7" />
              <circle cx="40" cy="40" r={r} fill="none" stroke="#C4201F" strokeWidth="7" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - score / 100)} transform="rotate(-90 40 40)" />
            </svg>
            <span><b>{score}%</b><small>ready</small></span>
          </div>
          <ol className="mgrsteps">
            {steps.map((s) => (
              <li key={s.key} className={s.done ? "done" : ""}>
                <span className="mgrck" aria-hidden="true">{s.done ? "✓" : ""}</span>
                {s.done ? <span>{s.label}<span className="sr-only"> (done)</span></span> : <Link href={s.href} onClick={() => onClose("opened")}>{s.label}</Link>}
              </li>
            ))}
          </ol>
        </div>
        <p className="small muted">{ready && ready.me.count < 5 ? "I can draft your profile from your website or 3 quick questions. You check everything before it’s saved. " : ""}A complete presence shows properly in search and the directory. I’ll check in now and then; turn me off any time in Settings.</p>
        <div className="mgrbtns">
          {ready && ready.me.count < 5 ? (
            <button type="button" className="btn" onClick={() => { onClose("opened"); ready.startAi(); }}>Let Maple draft my profile</button>
          ) : next ? (
            <Link className="btn" href={next.href} onClick={() => onClose("opened")}>Start: {next.label.charAt(0).toLowerCase()}{next.label.slice(1)}</Link>
          ) : null}
          <button type="button" className="btn ghost" onClick={onAsk}>Ask Maple a question</button>
          <button type="button" className="linkbtn small muted" onClick={() => onClose("dismissed")}>Later</button>
        </div>
      </div>
    </div>
  );
}

/** At the top of the Maple panel: "Maple has 2 suggestions for you". */
export function MapleBriefStrip() {
  const b = useMapleBrief();
  const m = useMaple();
  if (!b.count || !b.open) return null;
  return (
    <button type="button" className="mgrstrip" onClick={() => { m?.closeDock(); b.open?.(); }}>
      <span className="mgrdot" aria-hidden="true" />
      <span className="grow">{b.count === 1 ? "1 suggestion for you today" : `${b.count} suggestions for you today`}</span>
      <span className="small">See</span>
    </button>
  );
}
