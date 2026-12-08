import { Suspense } from "react";
import { AdvisorSlider } from "@/components/advisors/slider";
import { AnimatedList } from "@/components/zip/animated-list";
import Link from "next/link";
import { redirect } from "next/navigation";
import { FeedMore } from "@/components/feed-more";
import { FeedAutoUpdate } from "@/components/feed-auto-update";
import { Ic } from "@/components/zip/ic";
import { fetchPosts, getViewer } from "@/lib/hub";
import { FEED } from "@/lib/feed-rules";
import { pinnedThenLatest } from "@/lib/feed";
import { KINDS, type Kind } from "@/lib/demo";
import { Empty, PostCard } from "@/components/hub";
import { PostBox } from "@/components/zip/post-box";
import { HomeWeek, ArticleOfTheDay, CanYouHelp } from "@/components/home/home-cards";
import { canStartPost, getComposerRules, getHubSettings } from "@/lib/zip/settings-load";
import { FirstWeek, type WeekPick, type WeekStep } from "@/components/first-week";
import { weekRole, type WeekRole } from "@/lib/first-week";
import { getPostingBusinesses } from "@/lib/business-server";
import { getMyTags, aliasesOf, getTagIndex, getTagRules } from "@/lib/zip/hashtags-server";
import { extractTags } from "@/lib/zip/hashtags";
import { pageMeta } from "@/lib/seo";
import { getMyReady, getSignals } from "@/lib/ready";
import { missLine } from "@/lib/ready-shared";
import { ReadyCard } from "@/components/ready/card";

export const metadata = pageMeta({ title: "Feed", description: "What Canadian small business owners are posting: questions, wins, offers and hiring.", path: "/feed" });

const FILTERS: { key: string; label: string }[] = [
  { key: "", label: "Everything" },
  { key: "question", label: "Questions" },
  { key: "win", label: "Wins" },
  { key: "offer", label: "Offers" },
  { key: "hiring", label: "Hiring" },
  { key: "intro", label: "Intros" },
];


const SAVED_TYPES: { key: string; label: string }[] = [
  { key: "", label: "All saved" },
  { key: "update", label: "Posts" },
  { key: "question", label: "Questions" },
  { key: "hiring", label: "Hiring" },
  { key: "offer", label: "Offers and resources" },
  { key: "win", label: "Wins" },
];

type Params = { tag?: string; page?: string; n?: string; before?: string; scope?: string; kind?: string; sort?: string; saved?: string; compose?: string; text?: string; as?: string };

// the "Show:" choices, worded as in the design (Update 9)
const SCOPES: { key: string; label: string }[] = [
  { key: "", label: "All updates" },
  { key: "mine", label: "Created by me" },
  { key: "reacted", label: "I have reacted to" },
  { key: "groups", label: "From my groups" },
  { key: "conn", label: "From my connections" },
  { key: "follow", label: "From people I follow" },
  { key: "tags", label: "Hashtags I follow" },
];

/** "2026-11-22T10:00:00+00:00_<uuid>" from the Show older link. */
function parseCursor(raw?: string) {
  const m = raw?.match(/^(.+)_([0-9a-f-]{36})$/i);
  return m && !Number.isNaN(Date.parse(m[1])) ? { createdAt: m[1], id: m[2] } : undefined;
}

function href(p: Params) {
  const q = new URLSearchParams(Object.entries(p).filter(([, v]) => v) as [string, string][]).toString();
  return q ? `/feed?${q}` : "/feed";
}

const NEW_MEMBER_DAYS = 30;
/** Update 62: the most posts one feed page grows to before "Show older posts" takes over. */
const SHOW_MAX = 100;

/** Groups the member belongs to, for "Post to" in the post window. */
async function myGroups(viewer: Awaited<ReturnType<typeof getViewer>>): Promise<{ id: string; name: string }[]> {
  if (!viewer.userId) return [];
  const { data } = await viewer.supabase.from("group_members").select("group:groups!inner(id, name, status)").eq("user_id", viewer.userId).eq("group.status", "active").limit(100);
  return ((data ?? []) as unknown as { group: { id: string; name: string } | null }[]).flatMap((r) => (r.group ? [{ id: r.group.id, name: r.group.name }] : []));
}

/** The checklist is for new members only, and each step ticks itself from what the member has done. */
type Week = { steps: WeekStep[]; count: number; name: string; role: WeekRole; matches: number | null; picks: WeekPick[] };
async function firstWeekSteps(viewer: Awaited<ReturnType<typeof getViewer>>): Promise<Week | null> {
  const { supabase, userId, profile } = viewer;
  if (!userId || !profile) return null;
  const age = Date.now() - new Date(profile.created_at).getTime();
  if (age > NEW_MEMBER_DAYS * 86_400_000) return null;
  // 6 Dec: who the member is (owner, working professional, advisor) and their first matches, for the welcome
  const [{ data: connections }, mm, kind, owns, prefs] = await Promise.all([
    supabase.rpc("connection_count", { member: userId }),
    // "Who you want to meet" lives in Edit profile (Update 65). If migration 0094 isn't applied yet, the step stays hidden.
    supabase.from("member_matching").select("want_to_meet").eq("member_id", userId).maybeSingle(),
    supabase.from("profiles").select("profile_type").eq("id", userId).maybeSingle(),
    supabase.from("business_team").select("company_id", { count: "exact", head: true }).eq("user_id", userId).eq("role", "owner"),
    supabase.from("match_prefs").select("user_id").eq("user_id", userId).maybeSingle(),
  ]);
  const role = weekRole((kind.data as { profile_type?: string } | null)?.profile_type, (owns.count ?? 0) > 0, profile.headline);
  let matches: number | null = null;
  let picks: WeekPick[] = [];
  if (prefs.data && !prefs.error) {
    const { data: cands, error } = await supabase.rpc("match_candidates").order("score", { ascending: false }).limit(50);
    if (!error) {
      const list = (cands ?? []) as { member_id: string; full_name: string; avatar_url: string | null }[];
      matches = list.length;
      picks = list.slice(0, 3).map((m) => ({ id: m.member_id, name: m.full_name, avatar: m.avatar_url }));
    }
  }
  const count = (connections as number | null) ?? 0;
  const meetReady = !mm.error;
  const meetDone = !!(mm.data as { want_to_meet?: string } | null)?.want_to_meet?.trim();
  const steps: WeekStep[] = [
    {
      key: "profile",
      title: "Set up your business profile",
      text: "Add your role, city and what you can help with.",
      cta: "Edit profile",
      href: "/profile/edit",
      done: !!(profile.headline && profile.location && profile.bio),
    },
    {
      key: "meet",
      title: "Say who you want to meet",
      text: "Pick your ideal customers and the businesses that send you work.",
      cta: "Choose",
      href: "/profile/edit#looking",
      done: meetDone,
      soon: !meetReady,
    },
    {
      key: "connect",
      title: "Connect with people you already know",
      text: "Start with 3 owners you have worked with.",
      cta: "Find people",
      href: "/members",
      done: count >= 3,
    },
    { key: "referrals", title: "See your first referral opportunities", text: "Three people worth meeting, picked for you today.", cta: "See them", href: "/feed", done: false, soon: true },
  ];
  return { steps, count, name: profile.full_name ?? "", role, matches, picks };
}

export default async function FeedPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const page = Number(params.page) || 1;
  const kind = params.kind && params.kind in KINDS ? (params.kind as Kind) : undefined;
  const viewer = await getViewer();
  if (!viewer.userId) redirect("/");
  const saved = params.saved === "1" && !!viewer.userId;
  const compose = params.compose && params.compose in KINDS ? (params.compose as Kind) : undefined;
  // Speed: everything below depends only on who is signed in, so it is asked for at the same time, not one after another
  const [fs, tr] = await Promise.all([getHubSettings("feed"), getTagRules()]);
  const scopes = SCOPES.filter((x) => !x.key || (x.key === "tags" ? tr.on && tr.follow : (fs.filters as Record<string, boolean>)[x.key] !== false));
  const scope = viewer.userId && scopes.some((x) => x.key && x.key === params.scope) ? params.scope : undefined;
  const before = parseCursor(params.before);
  // Update 62 (review item 13): "n" = how many posts are on screen. More posts are added below on the same page,
  // so the member never loses their place. After 100 the older "Show older posts" pages take over.
  const shown = Math.min(SHOW_MAX, Math.max(FEED.pageSize, Math.round((Number(params.n) || FEED.pageSize) / FEED.pageSize) * FEED.pageSize));
  const followedP = scope === "tags" ? getMyTags(viewer.supabase, viewer.userId) : Promise.resolve([] as string[]);
  const postsP = followedP.then((followed) => {
    const aliases = followed.flatMap((t) => aliasesOf(t, tr.merge));
    return scope === "tags" && !aliases.length ? [] : fetchPosts(viewer.supabase, viewer.userId, {
      page,
      before,
      kind,
      savedBy: saved ? viewer.userId! : undefined,
      mine: scope === "mine",
      reactedBy: scope === "reacted" ? viewer.userId! : undefined,
      groupsOnly: scope === "groups",
      connectionsOnly: scope === "conn",
      followingOnly: scope === "follow",
      relevant: !!fs.relevant && !scope && !saved && !kind,
      tags: scope === "tags" ? aliases : undefined,
      limit: before ? FEED.pageSize : shown,
    });
  });
  const readyP = getMyReady().then(async (mine) => {
    const notReady = !!mine && mine.count < 5;
    const miss = notReady && mine ? missLine(mine.items, await getSignals(), { city: mine.city }) : null;
    const week = viewer.profile && !notReady ? await firstWeekSteps(viewer) : null;
    return { notReady, miss, week };
  });
  // Speed card (2 Dec): the Stories row and "This week on SMB Circle" used to arrive after the feed was on screen and push
  // everything below them down (layout shift 0.18). They now load at the same time as the posts and appear with them.
  // If either can't load, the feed still shows without it.
  // Dec 7 (SK): the decluttered Home page. No Stories row; This week is one short card; one magazine article and
  // "Can you help?" sit at the top of the posts on the first page of Everything.
  const showWeekly = !saved && !kind && !scope && page === 1 && !before;
  const showExtras = !saved && !kind && !scope && page === 1 && !before && !params.tag;
  const showAdvisors = !saved && !kind && !scope && page === 1 && !before && !params.tag;
  const [mayPost, followed, fetchedAll, { notReady, miss, week }, groups, businesses, rules, tagIndex, weeklyStrip, helpCard] = await Promise.all([
    canStartPost(viewer.supabase, viewer.userId),
    followedP,
    postsP,
    readyP,
    myGroups(viewer),
    getPostingBusinesses(viewer.userId),
    getComposerRules(),
    tr.on && tr.auto ? getTagIndex(viewer.supabase) : Promise.resolve([]),
    showWeekly ? HomeWeek().catch(() => null) : Promise.resolve(null),
    showExtras ? CanYouHelp().catch(() => null) : Promise.resolve(null),
  ]);
  const fetched = scope === "tags" ? fetchedAll.filter((p) => extractTags(p.body, tr).some((t) => followed.includes(t))) : fetchedAll;
  // Update 50 (SK): members always see the newest posts first; there is no "Most useful" order any more
  const posts = saved || before || scope ? fetched : pinnedThenLatest(fetched);
  const keep = { kind, scope, saved: saved ? "1" : undefined };
  const last = fetched[fetched.length - 1];
  const full = fetched.length === (before ? FEED.pageSize : shown);
  const grow = full && !before && shown < SHOW_MAX ? href({ ...keep, n: String(shown + FEED.pageSize) }) : null;
  const older = full && !grow && last ? `${last.created_at}_${last.id}` : null;

  return (
    <>
      <h1 className="sr-only">Home feed</h1>
      {/* the getting-started card, then the post box (Dec 7: no Stories row on Home) */}
      {notReady && miss && !saved && !kind && page === 1 && <ReadyCard where="home" miss={miss} />}
      {week && !saved && !kind && page === 1 && <FirstWeek steps={week.steps} connections={week.count} name={week.name} role={week.role} matches={week.matches} picks={week.picks} />}
      {mayPost && viewer.profile && (
        <PostBox
          me={viewer.profile}
          initialKind={compose}
          initialBiz={params.as && /^[0-9a-f-]{36}$/i.test(params.as) && businesses.some((b) => b.id === params.as) ? params.as : undefined}
          groups={groups}
          businesses={businesses}
          rules={rules}
          tagRules={tr.on ? { per: tr.per, min: tr.min, max: tr.max, blocked: tr.blocked, removed: tr.removed, merge: tr.merge } : null}
          tagHints={tr.on && tr.auto ? tagIndex.slice(0, 60).map((t) => ({ tag: t.tag, uses: t.uses })) : undefined}
          initialText={params.tag && /^[a-z0-9_à-ſ]{2,40}$/i.test(params.tag) ? `#${params.tag.toLowerCase()} ` : params.text ? String(params.text).slice(0, 500) : undefined}
          free={!viewer.isStaff && !["plus", "advisor"].includes(String((viewer.profile as { plan?: string }).plan))}
          staff={viewer.isStaff}
        />
      )}
      {/* Update 42 / Dec 7: this week's threads and live session, in one short card */}
      {weeklyStrip}

      {saved ? (
        <div className="tools"><h2 style={{ font: "700 15px var(--display)" }}>Saved bookmarks</h2></div>
      ) : (
        // Dec 7 (SK): one row of filter buttons instead of the Show menu (an address with ?scope= still works)
        <div className="tools"><h2 style={{ font: "700 15px var(--display)" }}>{scope ? scopes.find((x) => x.key === scope)?.label ?? "Latest from the community" : "Latest from the community"}</h2>{scope && <Link className="small" href={href({ kind })} style={{ fontWeight: 600 }}>Show all posts</Link>}</div>
      )}
      {(fs.topics || saved) && <nav className="chips" aria-label="Filter the feed">
        {saved ? (
          <>
            {/* Round 5 (item 2): saved posts sorted by type: posts, questions, jobs and offers or resources */}
            {SAVED_TYPES.map((f) => (
              <Link key={f.key} href={href({ saved: "1", kind: f.key || undefined })} aria-current={(kind ?? "") === f.key ? "true" : undefined} className="chip">
                {f.label}
              </Link>
            ))}
            <Link href={href({})} className="chip">Back to the feed</Link>
          </>
        ) : (
          FILTERS.map((f) => (
            <Link key={f.key} href={href({ ...keep, kind: f.key || undefined })} aria-current={(kind ?? "") === f.key ? "true" : undefined} className="chip">
              {f.label}
            </Link>
          ))
        )}
      </nav>}

      {/* Update 71: new posts from any member appear by themselves (no "N new posts" button) */}
      {fs.refresh && !saved && page === 1 && !before && (
        <FeedAutoUpdate
          since={fetched.reduce((m, p) => (p.created_at > m ? p.created_at : m), new Date(0).toISOString())}
          kind={kind}
          scope={scope}
        />
      )}

      {posts.length === 0 && (
        <Empty title={saved ? "No saved bookmarks yet" : kind ? `No ${KINDS[kind].label.toLowerCase()} posts yet` : "The feed is quiet"}>
          <p>{saved ? kind ? "Nothing of this type saved yet. Try All saved." : "Press Save under any post to keep it here." : "Switch back to Everything or share the first update with Canadian founders."}</p>
          {(saved || kind) && (
            <Link href="/feed" className="btn sm" style={{ alignSelf: "flex-start" }}>Reset filter</Link>
          )}
        </Empty>
      )}
      {showExtras && posts.length > 0 && <ArticleOfTheDay />}
      {showExtras && posts.length > 0 && helpCard}
      <AnimatedList className="flex flex-col gap-4">
        {posts.flatMap((post, i) => {
          const card = <PostCard key={post.id} post={post} viewer={viewer} />;
          // 6 Dec: "Talk to an SMB Circle Advisor" after the second post on the first page of Everything
          return i === 1 && showAdvisors ? [card, <Suspense key="advisors" fallback={null}><AdvisorSlider /></Suspense>] : [card];
        })}
      </AnimatedList>
      {grow && <FeedMore next={grow} />}
      {older && (
        <div className="flex justify-center">
          <Link href={href({ ...keep, before: older })} rel="next" className="btn ghost">
            Show older posts
          </Link>
        </div>
      )}
    </>
  );
}
