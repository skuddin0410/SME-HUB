import { Suspense } from "react";
import { WelcomeWeekCard } from "@/components/safety/welcome-card";
import { MapleBox } from "@/components/maple/dock";
import { TrendingTags } from "@/components/zip/hashtags";
import Link from "next/link";
import { FundingCard } from "@/components/grants/funding-card";
import { getViewer } from "@/lib/hub";
import { headerSrc, type MemberHeader } from "@/lib/header";
import { BLOG } from "@/lib/content";
import { getMyReady } from "@/lib/ready";
import { ReadyStrength } from "@/components/ready/card";
import { Ic } from "@/components/zip/ic";
import { Scene } from "@/components/zip/scene";
import { ZipAv } from "@/components/zip/bits";
import { JoinGroupButton } from "@/components/feed-client";
import { RsvpBtn } from "@/components/zip/rsvp-btn";
import { MemberOfTheDay } from "@/components/zip/motd";
import { BusinessOfTheDay } from "@/components/zip/botd";
import { DeadlineCard } from "@/components/tools/deadline-card";
import { GoodMorning } from "@/components/matches/good-morning";
import { leadsWaiting } from "@/lib/leads";
import { evWhen } from "@/lib/events";
import "@/styles/leads.css";
import { LeftNav, type NavGroup } from "@/components/zip/left-nav";
import { BusinessPageShortcut, myBusinessPages } from "@/components/business/page-shortcut";
import { DailySpotlight } from "@/components/home/home-cards";

const ART_SCENES = ["laptop", "nodes", "solar", "bars", "law", "ship"];

/** Left rail: the member's shortcuts, Entrepreneur of the Day (Update 11), Business of the Day (Update 72), then the newest articles. */
/** Dec 7 (SK): on Home (`home`), one daily spotlight instead of both, and no article list (one article a day is in the feed). */
export async function ZipLeftRail({ home = false }: { home?: boolean } = {}) {
  const { supabase, userId } = await getViewer();
  if (!userId) return home ? <DailySpotlight /> : <><MemberOfTheDay /><BusinessOfTheDay /><ZipArticles /></>;
  const [inbox, saved, waiting, owned, anyLead] = await Promise.all([
    supabase.from("messages").select("id", { count: "exact", head: true }).eq("recipient_id", userId).is("read_at", null),
    supabase.from("saved_posts").select("post_id", { count: "exact", head: true }).eq("user_id", userId),
    leadsWaiting(supabase),
    supabase.from("companies").select("id", { count: "exact", head: true }).eq("owner_id", userId),
    supabase.from("leads").select("id", { count: "exact", head: true }),
  ]);
  // Update 30: the "My leads" shortcut, for members with a business or with leads (hidden until the leads table exists)
  const showLeads = waiting !== null && ((owned.count ?? 0) > 0 || (anyLead.count ?? 0) > 0);
  const unread = inbox.count ?? 0;
  // Round 3 (item 7): the shortcuts are grouped by what the member is doing, with small section labels
  const groups: NavGroup[] = [
    { label: "Quick access", rows: [
      { href: "/messages", ic: "msg", label: "Messages", count: unread },
      { href: "/matches", ic: "spark", label: "AI Matches" },
    ] },
    { label: "Community", rows: [
      { href: "/groups", ic: "users", label: "Groups" },
      { href: "/rewards", ic: "crown", label: "My rewards" },
      { href: "/leaderboard", ic: "trophy", label: "Top Contributors" },
      { href: "/write", ic: "edit", label: "Write a blog post" },
    ] },
    { label: "Business growth", rows: [
      { href: "/businesses/mine", ic: "store", label: "My Businesses" },
      { href: "/grants", ic: "coin", label: "Grant Finder" },
      { href: "/deadlines", ic: "cal2", label: "Deadlines" },
      { href: "/tools", ic: "calc", label: "Business tools" },
    ] },
    { label: "Saved", rows: [
      { href: "/feed?saved=1", ic: "bookmark", label: "Bookmarks", count: saved.count ?? 0, muted: true },
    ] },
  ];
  return (
    <>
      <LeftNav groups={groups} />
      {home ? <DailySpotlight /> : <><MemberOfTheDay /><BusinessOfTheDay /><ZipArticles /></>}
      {showLeads && (
        <Link className="card ldcard" href="/leads">
          <span className="ldci"><Ic n="msg" s={18} /></span>
          <span><b>My leads</b><small>{waiting ? `${waiting} waiting for your reply` : "All caught up"}</small></span>
          {waiting ? <em aria-label={`${waiting} waiting`}>{waiting}</em> : null}
        </Link>
      )}
    </>
  );
}

function ZipArticles() {
  return (
    <div className="card">
      <div className="row">
        <h2 className="grow eyebrow" style={{ color: "var(--muted)", fontSize: 12 }}>Recent articles</h2>
        <span className="tag ca">CA Editorial</span>
      </div>
      <div>
        {BLOG.slice(0, 6).map((a, n) => (
          <Link key={a.slug} className="art" href={`/blog/${a.slug}`}>
            <span className="th" aria-hidden="true"><Scene n={ART_SCENES[n % ART_SCENES.length]} h={600} /></span>
            <span>
              <b>{a.title}</b>
              <span>CanadianSME Magazine</span>
            </span>
          </Link>
        ))}
      </div>
      <Link className="seeall" href="/blog">See all articles<Ic n="right" s={16} /></Link>
    </div>
  );
}

/** Right rail: the member's card, Ask Maple, the pavilion, this week's session and groups to explore. */
/**
 * On Home (`home`) the column is: welcome-week rules, the business page, Ask Maple, the daily spotlight and Groups to
 * explore. Deadlines and funding are in Today (components/home/today.tsx). Good morning, the
 * pavilion, Can you help (now in the feed), trending hashtags, the live session (now in This week) and How the week runs
 * are left out there. Other pages that use this column are unchanged.
 */
export async function ZipRightRail({ home = false }: { home?: boolean } = {}) {
  const { supabase, userId, profile } = await getViewer();
  if (!userId || !profile) return <ZipJoinCard />;
  const none = Promise.resolve({ data: [] as unknown[] });
  const [connections, ev, groups, mine, rsv, quest, ready, bizPages] = await Promise.all([
    supabase.rpc("connection_count", { member: userId }),
    home ? none : supabase.from("hub_events").select("*").eq("status", "published").order("position").limit(2),
    supabase.from("groups").select("id, slug, name, is_private, group_members(count)").eq("status", "active").order("created_at", { ascending: false }).limit(4),
    supabase.from("group_members").select("group_id").eq("user_id", userId),
    home ? none : supabase.from("event_rsvps").select("event_id").eq("user_id", userId),
    home ? none : supabase.from("posts").select("id, body, kind, author:profiles!posts_author_id_fkey(full_name)").eq("kind", "question").order("created_at", { ascending: false }).limit(12),
    home ? Promise.resolve(null) : getMyReady(),
    myBusinessPages(supabase, userId).catch(() => []),
  ]);
  const nConn = (connections.data as number | null) ?? 0;
  const event = (ev.data ?? [])[1] ?? (ev.data ?? [])[0];
  const rsvped = ((rsv.data ?? []) as { event_id: string }[]).some((r) => r.event_id === event?.id);
  const joined = new Set(((mine.data ?? []) as { group_id: string }[]).map((m) => m.group_id));
  const gs = (groups.data ?? []) as unknown as { id: string; slug: string; name: string; is_private: boolean; group_members: { count: number }[] }[];
  const questions = ((quest.data ?? []) as unknown as { id: string; body: string; author: { full_name: string | null } | null }[]).slice(0, 3);
  return (
    <>
      <Suspense fallback={null}><WelcomeWeekCard /></Suspense>
      {!home && <Suspense fallback={null}><DeadlineCard where="top" /></Suspense>}
      {home ? (
        // Home shows the business, not the member's photo card; the profile stays under "Me" in the header
        bizPages.length > 0 && <div className="card"><h2>Your business page</h2><BusinessPageShortcut list={bizPages} /></div>
      ) : (
      <div className="card pcard">
        {/* the member's own header (photo or colour), as on their profile; the standard dark band until they choose one */}
        {(() => {
          const src = headerSrc(profile as unknown as MemberHeader);
          return <div className={src ? "pban own" : "pban"} style={src ? { backgroundImage: `url("${src.replace(/"/g, "%22")}")` } : undefined} />;
        })()}
        <div className="pbody">
          <div className="ptop">
            <div className="pfwrap">
              <ZipAv name={profile.full_name ?? "Member"} src={profile.avatar_url} size="pf" />
              <span className="on" role="img" aria-label="Online" />
            </div>
            {/* Round 5 (item 3): "Edit profile" (the person) is labelled apart from the Business Page below */}
            <Link className="btn sm ghost" style={{ marginTop: 10, background: "var(--surface-2)", borderColor: "transparent" }} href="/profile/edit" aria-label="Edit your profile"><Ic n="user" s={13} />Edit profile</Link>
          </div>
          <div className="stack">
            <Link className="namebtn pname" href={`/members/${userId}`}>{profile.full_name}</Link>
            {profile.headline ? <span className="muted small">{profile.headline}</span> : <Link className="linkbtn" href="/profile/edit">+ Add a headline</Link>}
          </div>
          <BusinessPageShortcut list={bizPages} />
          {ready && <ReadyStrength items={ready.items} />}
          <Link className="linkbtn pbcta" href="/profile/edit"><Ic n="spark" s={14} />Build my profile with AI</Link>
          <div className="pstats">
            <div>
              <span className="muted small">Connections</span>
              <span className="r"><span className="n" style={{ color: "var(--link)" }}>{nConn}</span><Link className="small" href="/members" style={{ color: "#A1A1AA", textDecoration: "none" }}>Grow</Link></span>
            </div>
            <div>
              <span className="muted small">Potential customers</span>
              <span className="r" style={{ paddingRight: 0 }}><span className="n">–</span><Link className="small" href="/profile/edit" style={{ color: "#A1A1AA", textDecoration: "none" }}>Set up</Link></span>
            </div>
          </div>
          <Link className="pvrow" href="/profile/views"><Ic n="eye" s={15} /><span className="grow">Who viewed my profile</span><Ic n="right" s={14} /></Link>
        </div>
      </div>
      )}

      <MapleBox />
      {home && <Suspense fallback={null}><DailySpotlight /></Suspense>}
      {!home && <>
      <Suspense fallback={null}><GoodMorning /></Suspense>

      <div className="card" style={{ borderColor: "#FECACA" }}>
        <div className="row"><h2 className="grow">Made in Canada Pavilion</h2><span className="claim">New</span></div>
        <p className="muted small">Canadian manufacturers, owner-run services and AI tools built here.</p>
        <Link className="btn sm" href="/pavilion" prefetch={false} style={{ alignSelf: "flex-start" }}>Visit the pavilion</Link>
      </div>

      <div className="card">
        <h2>Can you help?</h2>
        {questions.length ? (
          <>
            <div className="list">
              {questions.map((q) => (
                <div key={q.id} className="stack">
                  <span className="small">{q.body.slice(0, 84)}…</span>
                  <span className="muted small">{q.author?.full_name ?? "A member"}</span>
                </div>
              ))}
            </div>
            <Link className="btn sm ghost" style={{ alignSelf: "flex-start" }} href="/feed?kind=question">See questions</Link>
          </>
        ) : (
          <p className="muted small">Every question has an answer right now.</p>
        )}
      </div>

      <Suspense fallback={null}><TrendingTags /></Suspense>

      {event && (
        <div className="card">
          <p className="eyebrow">This week’s live session</p>
          <h2 style={{ fontSize: 15, lineHeight: 1.3 }}>{event.title}</h2>
          <p className="muted small">{event.when_label || evWhen(event as unknown as { starts_at: string | null; ends_at: string | null; tz: string })}</p>
          <RsvpBtn eventId={event.id} saved={rsvped} signedIn />
        </div>
      )}
      </>}

      {gs.length > 0 && (
        <div className="card">
          <h2>Groups to explore</h2>
          <div className="list">
            {gs.map((g) => (
              <div key={g.id} className="row">
                <Link className="namebtn grow" data-act="openGroup" href={`/groups/${g.slug}`}>{g.name}</Link>
                {g.is_private ? <Link className="btn sm" href={`/groups/${g.slug}`}>View</Link> : <JoinGroupButton groupId={g.id} initial={joined.has(g.id)} signedIn />}
              </div>
            ))}
          </div>
        </div>
      )}

      {!home && <>
      <div className="card">
        <h2>How the week runs</h2>
        <div className="list">
          <div className="stack"><strong>Monday</strong><span className="muted small">Question of the week</span></div>
          <div className="stack"><strong>Wednesday</strong><span className="muted small">Live session with an expert</span></div>
          <div className="stack"><strong>Friday</strong><span className="muted small">Member wins (Entrepreneur of the Day every day)</span></div>
        </div>
      </div>
      <Suspense fallback={null}><DeadlineCard where="bottom" /></Suspense>
      <Suspense fallback={null}><FundingCard /></Suspense>
      </>}
    </>
  );
}

function ZipJoinCard() {
  return (
    <div className="card pcard">
      <div className="pban" />
      <div className="pbody" style={{ paddingTop: 14 }}>
        <div className="pname">Where Canadian business owners meet.</div>
        <p className="muted small">Ask questions, share what is working and find the people who can help you grow.</p>
        <Link className="btn" href="/auth/sign-up">Join free</Link>
        <Link className="linkbtn" style={{ alignSelf: "center", color: "var(--link)" }} href="/auth/login">I already have an account</Link>
      </div>
    </div>
  );
}
