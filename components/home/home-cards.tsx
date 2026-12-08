import Link from "next/link";
import { getViewer } from "@/lib/hub";
import { currentWeekly, people, threadStats } from "@/lib/threads";
import { ZipAv } from "@/components/zip/bits";
import { THREAD_DAYS, torontoDow, type ThreadKey } from "@/lib/threads-shared";
import { evWhen } from "@/lib/events";
import { RsvpBtn } from "@/components/zip/rsvp-btn";
import { BLOG } from "@/lib/content";
import { getMyDeadlines } from "@/lib/deadlines-server";
import { dlWhen } from "@/lib/deadlines";
import { getGrantMe, getGrants } from "@/lib/grants-server";
import { matchesFor } from "@/lib/grants";
import { getMemberOfTheDay } from "@/lib/motd";
import { getBusinessOfTheDay } from "@/lib/botd";
import { MemberOfTheDay } from "@/components/zip/motd";
import { BusinessOfTheDay } from "@/components/zip/botd";
import "@/styles/home-declutter.css";

/*
 * Dec 7 (SK): the decluttered Home page (approved in the version 3 preview).
 * Merged: This week's threads and the live session into one short card; the tax deadline and funding into one
 * "For your business" card; Entrepreneur and Business of the Day into one daily spotlight.
 * Moved into the feed: one CanadianSME Magazine article a day and "Can you help?" member questions.
 */

/** Copy for each day's card (Dec 9, SK: the three-card "This week on SMB Circle" design). */
const WEEK_COPY: Record<ThreadKey, { sub: string; empty: string; title?: string }> = {
  mon: { sub: "Share one thing you want to get done this week.", empty: "Be the first to reply" },
  wed: { title: "Ask an SMB Circle Advisor", sub: "Advisors answer here every Wednesday from 12–2 PM.", empty: "Be the first to ask" },
  fri: { sub: "The one place on SMB Circle to promote your business.", empty: "Be the first to reply" },
};

const CHAT = <svg className="hdic" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" /></svg>;
const ART: Record<ThreadKey, React.ReactNode> = {
  mon: <svg className="hdart2" viewBox="0 0 80 80" fill="none" aria-hidden="true"><circle cx="40" cy="40" r="34" stroke="#fff" strokeOpacity=".9" strokeWidth="5" /><circle cx="40" cy="40" r="22" stroke="#F5A524" strokeWidth="5" /><circle cx="40" cy="40" r="9" fill="#F5A524" /><path d="M40 40 68 12" stroke="#fff" strokeWidth="4" strokeLinecap="round" /></svg>,
  wed: <svg className="hdart2" viewBox="0 0 24 24" fill="none" stroke="#0079C4" strokeWidth="1.8" aria-hidden="true"><circle cx="12" cy="8" r="3.5" /><path d="M5 20c0-3.9 3.1-7 7-7s7 3.1 7 7" /></svg>,
  fri: <svg className="hdart2" viewBox="0 0 80 80" fill="none" aria-hidden="true"><path d="M24 14h32v18a16 16 0 0 1-32 0V14Z" fill="#F5A524" /><path d="M24 20H12c0 10 4 16 13 17M56 20h12c0 10-4 16-13 17" stroke="#F5A524" strokeWidth="4" fill="none" /><rect x="35" y="48" width="10" height="12" fill="#D98A00" /><rect x="26" y="60" width="28" height="7" rx="2" fill="#B26A00" /></svg>,
};

/** "This week on SMB Circle": three day cards (Monday, Wednesday, Friday; today's is navy), plus this week's live session with Save my seat. */
export async function HomeWeek() {
  const { supabase, userId } = await getViewer();
  const [wk, ev] = await Promise.all([
    currentWeekly(supabase),
    supabase.from("hub_events").select("*").eq("status", "published").order("position").limit(2),
  ]);
  const keys = wk ? (["mon", "wed", "fri"] as ThreadKey[]).filter((k) => wk[k]) : [];
  const event = (ev.data ?? [])[1] ?? (ev.data ?? [])[0];
  if (!keys.length && !event) return null;
  const [stats, rsv, adv] = await Promise.all([
    keys.length && wk ? threadStats(supabase, keys.map((k) => wk[k]!.id)) : Promise.resolve(new Map<string, { n: number }>()),
    event && userId ? supabase.from("event_rsvps").select("event_id").eq("user_id", userId).eq("event_id", event.id) : Promise.resolve({ data: [] as unknown[] }),
    people(supabase, wk?.wed?.advisors ?? []),
  ]);
  const dow = torontoDow();
  const today = (k: ThreadKey) => !!wk && THREAD_DAYS[k].dow === dow && Date.now() - new Date(wk[k]!.opens_at).getTime() < 86_400_000;
  const saved = ((rsv.data ?? []) as unknown[]).length > 0;
  const advisors = (wk?.wed?.advisors ?? []).map((a) => adv.get(a)).filter((x): x is NonNullable<typeof x> => !!x);
  return (
    <section className="card hdweek" aria-label="This week on SMB Circle">
      <div className="hdwh"><h2>This week on SMB Circle</h2><span className="muted small">New threads every Monday, Wednesday and Friday</span></div>
      {keys.length > 0 && (
        <div className="hdcards">
          {keys.map((k) => {
            const t = wk![k]!;
            const n = stats.get(t.id)?.n ?? 0;
            const now = today(k);
            return (
              <Link key={k} className={`hdc hdc-${k}${now ? " now" : ""}`} href={`/thread/${k}`}>
                <span className="hdtop">
                  <span className="hdd">{now ? "Today" : THREAD_DAYS[k].day}</span>
                  {ART[k]}
                </span>
                <h3>{WEEK_COPY[k].title ?? t.title}</h3>
                <p>{WEEK_COPY[k].sub}</p>
                {k === "wed" && advisors.length > 0 ? (
                  <span className="hdr hdfaces" aria-label={`Advisors: ${advisors.slice(0, 4).map((f) => f.full_name).join(", ")}`}>
                    {advisors.slice(0, 4).map((f) => <ZipAv key={f.id} name={f.full_name || "A"} src={f.avatar_url} size="s" />)}
                    {n > 0 && <span className="hdrn">{n} {n === 1 ? "reply" : "replies"}</span>}
                  </span>
                ) : (
                  <span className="hdr">{CHAT}{n === 0 ? WEEK_COPY[k].empty : `${n} ${n === 1 ? "reply" : "replies"}`}</span>
                )}
              </Link>
            );
          })}
        </div>
      )}
      {event && (
        <div className="hdlive2">
          <span className="hdlv">Live</span>
          <span className="hdlt"><b>{event.title}</b><span>{event.when_label || evWhen(event as unknown as { starts_at: string | null; ends_at: string | null; tz: string })}</span></span>
          <RsvpBtn eventId={event.id} saved={saved} signedIn={!!userId} />
        </div>
      )}
    </section>
  );
}

/** Toronto's day of the year, so the daily picks change at midnight Eastern time. */
function dayIndex() {
  const d = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Toronto" }));
  return Math.floor((d.getTime() - new Date(d.getFullYear(), 0, 0).getTime()) / 86_400_000);
}

/** One CanadianSME Magazine article a day, as a card in the feed (it replaces the Recent articles list). */
export function ArticleOfTheDay() {
  if (!BLOG.length) return null;
  const a = BLOG[dayIndex() % BLOG.length];
  const href = `/blog/${a.slug}`;
  return (
    <article className="card post hdart">
      <div className="row" style={{ alignItems: "center" }}>
        <span className="hdmag" aria-hidden="true">C</span>
        <div className="stack grow" style={{ gap: 0 }}><b className="hdnm">CanadianSME Magazine</b><span className="muted small">Today’s article</span></div>
        <span className="tag ca">Article</span>
      </div>
      <Link className="hdcover" href={href}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {a.image ? <span className="pic"><img src={a.image} alt="" loading="lazy" /></span> : <span className="pic pic0" />}
        <span className="hdct"><small>CanadianSME Magazine</small><b>{a.title}</b></span>
      </Link>
      <div className="row" style={{ gap: 12, alignItems: "center" }}>
        <Link className="btn sm" href={href}>Read the article</Link>
        <Link className="small muted" href="/blog">More from the magazine</Link>
      </div>
    </article>
  );
}

/** "Can you help?": two recent questions nobody has answered yet, in the feed (it replaces the right-column card). */
export async function CanYouHelp() {
  const { supabase } = await getViewer();
  const { data } = await supabase
    .from("posts")
    .select("id, body, comments(count), author:profiles!posts_author_id_fkey(full_name)")
    .eq("kind", "question")
    .eq("status", "published")
    .order("created_at", { ascending: false })
    .limit(20);
  const open = ((data ?? []) as unknown as { id: string; body: string; comments: { count: number }[]; author: { full_name: string | null } | null }[])
    .filter((q) => (q.comments?.[0]?.count ?? 0) === 0)
    .slice(0, 2);
  if (!open.length) return null;
  return (
    <article className="card post hdhelp">
      <div className="hdhh">
        <span className="hdhi" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="#B26A00" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.4M12 16h.01" /></svg></span>
        <span className="hdhx"><h2>Can you help?</h2><span>Members are waiting for an answer</span></span>
        <Link className="hdhall" href="/feed?kind=question">See all</Link>
      </div>
      {open.map((q) => {
        const nm = q.author?.full_name ?? "A member";
        const text = q.body.replace(/\s+/g, " ").trim();
        return (
          <Link key={q.id} className="hdq" href={`/posts/${q.id}`}>
            <span className="hdqa" aria-hidden="true">{(nm.trim()[0] || "M").toUpperCase()}</span>
            <span className="hdqt"><span className="hdqq">{text.length > 160 ? `${text.slice(0, 160)}…` : text}</span><span className="hdqm">{nm} · no answers yet</span></span>
            <span className="hdqb">Answer</span>
          </Link>
        );
      })}
    </article>
  );
}

const day = (iso: string) => Number(iso.slice(8, 10));

/** "For your business": the next tax deadline (or set them up) and how many funding programs match. Members only. */
export async function ForYourBusiness() {
  const [D, me] = await Promise.all([getMyDeadlines(), getGrantMe()]);
  if (!D && !me) return null;
  let deadline: React.ReactNode = null;
  if (D) {
    if (!D.setup) {
      deadline = (
        <div className="hdfb">
          <span className="hdn" aria-hidden="true">31</span>
          <span className="stack" style={{ gap: 4 }}>
            <b>Never miss a tax deadline</b>
            <small className="muted">Add your GST/HST, payroll and tax dates and we’ll remind you before each one.</small>
            <Link className="btn sm ghost" href="/deadlines" style={{ alignSelf: "flex-start" }}>Set up my deadlines</Link>
          </span>
        </div>
      );
    } else {
      const next = D.list.find((o) => !D.done[o.key]);
      deadline = next ? (
        <Link className="hdfb" href="/deadlines">
          <span className="hdn" aria-hidden="true">{day(next.iso)}</span>
          <span className="stack" style={{ gap: 1 }}><b>Next deadline: {next.t}</b><small className="muted">{dlWhen(next.iso, D.today)}</small></span>
        </Link>
      ) : (
        <p className="small muted hdfb" style={{ margin: 0 }}>No deadlines due. You’re all caught up.</p>
      );
    }
  }
  const n = me ? matchesFor(await getGrants(), me.prov).length : 0;
  return (
    <div className="card hdbiz">
      <h2>For your business</h2>
      {deadline}
      {me && (
        <div className="hdfb">
          <span className="hdn" aria-hidden="true">$</span>
          <span className="stack" style={{ gap: 2 }}>
            <b>{n} funding {n === 1 ? "program matches" : "programs match"}</b>
            <small className="muted">Grants and loans for your business.</small>
            <Link className="small" style={{ fontWeight: 600 }} href="/grants">Open Grant Finder ›</Link>
          </span>
        </div>
      )}
    </div>
  );
}

/** One daily spotlight: Business of the Day on even days, Entrepreneur of the Day on odd days (the other one if today's is missing). */
export async function DailySpotlight() {
  const [m, b] = await Promise.all([getMemberOfTheDay(), getBusinessOfTheDay()]);
  const bizDay = dayIndex() % 2 === 0;
  const showBiz = bizDay ? !!b : !m && !!b;
  if (!m && !b) return null;
  const tomorrow = showBiz ? (m ? "Entrepreneur of the Day" : null) : b ? "Business of the Day" : null;
  return showBiz ? <BusinessOfTheDay tomorrow={tomorrow} /> : <MemberOfTheDay tomorrow={tomorrow} />;
}
