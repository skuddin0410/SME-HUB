import Link from "next/link";
import { getViewer } from "@/lib/hub";
import { currentWeekly, threadStats } from "@/lib/threads";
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

/** "This week": Monday, Wednesday and Friday threads on one line each, plus this week's live session with Save my seat. */
export async function HomeWeek() {
  const { supabase, userId } = await getViewer();
  const [wk, ev] = await Promise.all([
    currentWeekly(supabase),
    supabase.from("hub_events").select("*").eq("status", "published").order("position").limit(2),
  ]);
  const keys = wk ? (["mon", "wed", "fri"] as ThreadKey[]).filter((k) => wk[k]) : [];
  const event = (ev.data ?? [])[1] ?? (ev.data ?? [])[0];
  if (!keys.length && !event) return null;
  const [stats, rsv] = await Promise.all([
    keys.length && wk ? threadStats(supabase, keys.map((k) => wk[k]!.id)) : Promise.resolve(new Map<string, { n: number }>()),
    event && userId ? supabase.from("event_rsvps").select("event_id").eq("user_id", userId).eq("event_id", event.id) : Promise.resolve({ data: [] as unknown[] }),
  ]);
  const dow = torontoDow();
  const today = (k: ThreadKey) => !!wk && THREAD_DAYS[k].dow === dow && Date.now() - new Date(wk[k]!.opens_at).getTime() < 86_400_000;
  const saved = ((rsv.data ?? []) as unknown[]).length > 0;
  return (
    <section className="card hdweek" aria-label="This week on SMB Circle">
      <div className="hdwh"><h2>This week</h2>{keys.length > 0 && <Link className="small" href={`/thread/${keys[0]}`}>Open</Link>}</div>
      <div className="hdwl">
        {keys.map((k) => {
          const t = wk![k]!;
          const n = stats.get(t.id)?.n ?? 0;
          const now = today(k);
          return (
            <Link key={k} className={`hdtw${now ? " now" : ""}`} href={`/thread/${k}`}>
              <b>{now ? "Today" : THREAD_DAYS[k].day.slice(0, 3)}</b> {t.title} <span className="muted">· {n} {n === 1 ? "reply" : "replies"}</span>
            </Link>
          );
        })}
        {event && (
          <span className="hdtw hdlive">
            <b>Live</b> {event.title} <span className="muted">· {event.when_label || evWhen(event as unknown as { starts_at: string | null; ends_at: string | null; tz: string })}</span>{" "}
            <RsvpBtn eventId={event.id} saved={saved} signedIn={!!userId} />
          </span>
        )}
      </div>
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
      <div className="row"><b className="hdnm grow">Can you help?</b><span className="muted small">Questions from members</span></div>
      <div className="list">
        {open.map((q) => (
          <Link key={q.id} className="stack hdq" style={{ gap: 2 }} href={`/posts/${q.id}`}>
            <span className="body">“{q.body.length > 110 ? `${q.body.slice(0, 110)}…` : q.body}”</span>
            <span className="muted small">{q.author?.full_name ?? "A member"} · no answers yet</span>
          </Link>
        ))}
      </div>
      <div className="row" style={{ gap: 8 }}><Link className="btn sm" href="/feed?kind=question">Answer a question</Link></div>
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
