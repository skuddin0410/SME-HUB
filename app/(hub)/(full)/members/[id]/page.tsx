/* eslint-disable @next/next/no-img-element */
import { cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AUTHOR_FIELDS, DEGREE_LABEL, fetchPosts, getDegrees, getLinks, getViewer, MEMBER_TYPES, PAGE_SIZE, type Author, type Post, type Profile } from "@/lib/hub";
import { absolute, jsonLd, pageMeta } from "@/lib/seo";
import { DEMO_IMAGES, demoAvatar } from "@/lib/demo";
import { Empty, Pager, PostCard } from "@/components/hub";
import { Cover } from "@/components/hub-client";
import { blockMember } from "@/app/(hub)/actions";
import { MyTagsCard } from "@/components/zip/hashtags";
import { IntroButton, RecActions, RecommendForm, RequestRecButton, type Candidate } from "@/components/profile-extras";
import { PROFILE_TYPES, RELATIONSHIPS } from "@/lib/profile-extra";
import { ConnectBtn, FollowBtn, MoreMenu } from "@/components/zip/member-actions";
import { Ic } from "@/components/zip/ic";
import { VouchBar, type Voucher } from "@/components/zip/vouch-bar";
import { CONNECT_BY, REQUEST_CATEGORIES, STAGES, WAYS, label as mlabel, type Matching, type MemberRequest } from "@/lib/matching";
import { ProfileDetails, type DetailCell } from "@/components/zip/profile-details";
import type { Field } from "@/lib/zip/settings";
import { ZipAv } from "@/components/zip/bits";
import { getHubSettings } from "@/lib/zip/settings-load";
import { readMinutes, STATUS_LABEL, when as blogDate, type MemberBlog } from "@/lib/zip/member-blogs";
import { displayName, profileActions } from "@/lib/zip/profile-rules";
import { getMyReady, getSignals } from "@/lib/ready";
import { missLine } from "@/lib/ready-shared";
import { ReadyAv, } from "@/components/ready/provider";
import { ReadyCard, SpotlightBanner } from "@/components/ready/card";
import { AiProfileButton } from "@/components/ready/ai-button";
import { Suspense } from "react";
import { ProfileStoriesSection } from "@/components/stories/sections";
import { AdvisorSections } from "@/components/advisors/sections";
import { RecognitionSection } from "@/components/recognition-section";
import "@/styles/recognition.css";
import { TierAvatar, TypeBadge } from "@/components/zip/type-badge";
import { PhotoZoom } from "@/components/zip/photo-zoom";
import { ProfileIntro } from "@/components/zip/profile-intro";
import { ActivityGallery, GalleryCard, type GalleryPost } from "@/components/zip/activity-gallery";
import { VENTURE_FIELDS, sortVentures, ventureColour, ventureInitials, ventureYears, type Venture } from "@/lib/ventures";
import { EditHeaderButton } from "@/components/zip/header-editor";
import { headerSrc, type MemberHeader } from "@/lib/header";
import "@/styles/u31-40.css";
import "@/styles/zip.css";
import "@/styles/zip-extra.css";

type Details = { helps_with: string[]; needs: string[]; availability: string[]; social_links: Record<string, string>; custom_fields?: Record<string, string> };
type Rec = { id: string; author_id: string; relationship: keyof typeof RELATIONSHIPS; body: string; hidden: boolean; created_at: string; author: { id: string; full_name: string; headline: string } | null };

type Listing = { slug: string; name: string; category: string; logo_url: string | null };

const valid = (id: string) => /^[0-9a-f-]{36}$/i.test(id);

// one read shared by the page and its search-engine tags
const getMember = cache(async (id: string) => {
  const { supabase } = await getViewer();
  const { data } = await supabase.from("profiles").select("id, full_name, headline, bio, location, website, avatar_url, member_type, profile_type, role, status, created_at, founding_number, plan").eq("id", id).maybeSingle();
  return data as (Profile & { profile_type: keyof typeof PROFILE_TYPES; founding_number: number | null; plan?: string | null }) | null;
});

// Update 39: the member's own header (photo or colour). Read on its own so the page still works before migration 0069.
const getHeader = cache(async (id: string): Promise<MemberHeader | null> => {
  const { supabase } = await getViewer();
  const { data, error } = await supabase.from("profiles").select("header_url, header_src, header_crop, header_colour").eq("id", id).maybeSingle();
  return error ? null : (data as MemberHeader | null);
});

// Update 33: the member's choices others follow (paused, Google, online dot). Defaults until migration 0071.
const getFlags = cache(async (id: string) => {
  const { supabase } = await getViewer();
  const { data, error } = await supabase.rpc("member_flags", { p_ids: [id] });
  const f = !error && Array.isArray(data) ? (data[0] as { paused?: boolean; indexable?: boolean; show_online?: boolean } | undefined) : undefined;
  return { paused: f?.paused === true, indexable: f ? f.indexable === true : true, online: f?.show_online !== false };
});

const photo = (m: Profile) => m.avatar_url ?? (DEMO_IMAGES ? demoAvatar(m.id) : null);

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const member = valid(id) ? await getMember(id) : null;
  if (!member) return { title: "Member not found" };
  const name = member.full_name || "Member";
  return pageMeta({
    title: member.headline ? `${name} - ${member.headline}` : name,
    description: member.bio || [member.headline, member.location, `${name} is on SMB Circle, Canada's small business network.`].filter(Boolean).join(". "),
    path: `/members/${id}`,
    image: photo(member),
    type: "profile",
    // Update 33: search engines only when the member turned on "Let Google show my profile"; never while paused
    index: member.status === "active" && (await getFlags(id)).indexable && !(await getFlags(id)).paused,
  });
}

const TABS = [["about", "About"], ["posts", "Posts"], ["connections", "Connections"], ["groups", "Groups"], ["blog", "Blog"]] as const;
type Conn = { id: string; full_name: string; headline: string; location: string; avatar_url: string | null; profile_type: string };
type Grp = { id: string; slug: string; name: string; description: string; members: number };

const when = (iso: string, opts: Intl.DateTimeFormatOptions) => new Date(iso).toLocaleDateString("en-CA", opts);
function activeLabel(at: string | null) {
  if (!at) return null;
  const days = (Date.now() - new Date(at).getTime()) / 86_400_000;
  return { label: days < 1 ? "Active today" : days < 7 ? "Active this week" : days < 31 ? "Active this month" : "Active earlier", today: days < 1 };
}

export default async function MemberPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string; tab?: string; range?: string }>;
}) {
  const { id } = await params;
  if (!valid(id)) notFound();
  const sp = await searchParams;
  const page = Number(sp.page) || 1;
  // the team chooses which tabs show, their order and the one that opens first
  const ps = await getHubSettings("profiles");
  const visibleTabs = (ps.tabs as [string, string, boolean][])
    .filter(([, , on]) => on)
    .map(([k, label]) => [k === "conn" ? "connections" : k, label] as (typeof TABS)[number] | [string, string])
    .filter(([k]) => TABS.some(([t]) => t === k)) as unknown as (typeof TABS)[number][];
  const tabList = visibleTabs.length ? visibleTabs : TABS;
  const defKey = String(ps.defTab) === "conn" ? "connections" : String(ps.defTab);
  const firstTab = (tabList.some(([k]) => k === defKey) ? defKey : tabList[0][0]) as (typeof TABS)[number][0];
  const tab0 = tabList.some(([k]) => k === sp.tab) ? (sp.tab as (typeof TABS)[number][0]) : firstTab;
  const viewer = await getViewer();
  const { supabase, userId } = viewer;

  const member = await getMember(id);
  if (!member) notFound();
  const isMe = id === userId;
  const flags = await getFlags(id);
  if (flags.paused && !isMe) {
    // Update 33: "Pause my profile"
    return (
      <div className="zip"><div className="wrap" style={{ paddingTop: 16, paddingBottom: 40 }}>
        <div className="card bcgone">
          <h1>This member is taking a break</h1>
          <p className="muted" style={{ margin: 0 }}>{(member.full_name || "This member").split(" ")[0]} has paused their profile for now. Check back later.</p>
          <Link className="btn ghost" href="/members">Find other members</Link>
        </div>
      </div></div>
    );
  }
  const header = await getHeader(id);
  const headerPic = headerSrc(header);
  // Update 15 (profile as in the zip): "Profile views" is a tab of the member's own profile when the feature is on
  const pvOn = isMe && !!ps.pv.on;
  const tab: (typeof TABS)[number][0] | "views" = pvOn && sp.tab === "views" ? "views" : tab0;

  // Update 56: "Businesses I run" (empty until migration 0085 adds the table)
  const venturesP = supabase.from("profile_ventures").select(VENTURE_FIELDS).eq("user_id", id).limit(12);
  // Update 75: pins whose end date has passed come off before the posts are read
  if (tab === "posts" || tab === "about") await supabase.rpc("expire_profile_pins", { p_author: id }).then(() => null, () => null);
  // Speed: every read below (and recording the visit) happens at the same time
  const [links, posts, listingRows, countRow, otherRows, mutualRow, detailRows, followerRow, followRow, recRows, askedRows, myRecRows, activeRow, sectionRow, candRow] = await Promise.all([
    getLinks(),
    tab === "posts" ? fetchPosts(supabase, userId, { authorId: id, page }) : tab === "about" ? fetchPosts(supabase, userId, { authorId: id, page: 1, limit: 10 }) : Promise.resolve([]),
    supabase.from("companies").select("slug, name, category, logo_url").eq("owner_id", id).order("created_at").limit(4),
    supabase.rpc("connection_count", { member: id }),
    supabase.from("profiles").select(AUTHOR_FIELDS).neq("id", id).order("created_at", { ascending: false }).limit(8),
    userId && !isMe ? supabase.rpc("mutual_connections", { other: id }) : null,
    supabase.rpc("get_profile_details", { p_ids: [id] }),
    supabase.rpc("follower_count", { member: id }),
    userId && !isMe ? supabase.from("follows").select("followee_id").eq("follower_id", userId).eq("followee_id", id).maybeSingle() : null,
    supabase.from("recommendations").select("id, author_id, relationship, body, hidden, created_at, author:profiles!recommendations_author_id_fkey(id, full_name, headline)").eq("subject_id", id).order("created_at", { ascending: false }).limit(20),
    isMe && userId ? supabase.from("recommendation_requests").select("requester_id, requester:profiles!recommendation_requests_requester_id_fkey(full_name)").eq("asked_id", userId) : null,
    userId && !isMe ? supabase.from("recommendation_requests").select("requester_id").eq("requester_id", userId).eq("asked_id", id).maybeSingle() : null,
    supabase.rpc("profile_last_active", { p_id: id }),
    // the Details section: every profile field the team set up, with what this viewer may see (the database decides)
    tab === "about" ? supabase.rpc("profile_details_section", { p_member: id }) : null,
    userId && !isMe ? supabase.rpc("intro_candidates", { p_target: id }) : null,
    // visiting someone else's profile counts as a view (the database skips private browsers and blocked pairs)
    userId && !isMe && ps.pv.on ? supabase.rpc("record_profile_view", { p_id: id }) : null,
  ]);
  // Update 61: the verified work-email badge (Settings › Verifications); nothing shows until migration 0089 is applied
  // Update 66 (review item 6): Featured Member badge after a published Spotlight (none before migration 0095)
  const featuredRes = await supabase.rpc("featured_members", { p_ids: [id] });
  const featured = !featuredRes.error && ((featuredRes.data ?? []) as unknown[]).length > 0;
  const verifiedDomain = ((await supabase.from("work_verifications").select("domain").eq("member_id", id).maybeSingle()).data as { domain?: string } | null)?.domain ?? null;
  // Update 65 (review items 1 and 20): matching answers, open requests, vouches and the pinned recommendation.
  // Each read is on its own so the page works before migration 0094 is applied.
  const [mmRes, mrRes] = userId
    ? await Promise.all([
        supabase.from("member_matching").select("who_i_help, ways, want_to_meet, service_area, languages, connect_by, stage, open_referrals").eq("member_id", id).maybeSingle(),
        supabase.from("member_requests").select("id, title, category, location, needed_by, status, created_at").eq("member_id", id).eq("status", "open").order("created_at", { ascending: false }).limit(3),
      ])
    : [{ data: null, error: null }, { data: null, error: null }];
  const matching = (mmRes.error ? null : mmRes.data) as Matching | null;
  const openRequests = (mrRes.error ? [] : (mrRes.data ?? [])) as MemberRequest[];
  const cells = (sectionRow?.data ?? null) as Record<string, DetailCell> | null;
  const details = ((detailRows.data ?? [])[0] ?? null) as (Details & { user_id: string }) | null;
  const followers = typeof followerRow.data === "number" ? followerRow.data : null;
  // Update 55 (SK): posts on a profile show as a gallery of small cards, like LinkedIn's Activity
  const gallery: GalleryPost[] = (posts as Post[]).filter((p) => p.status !== "scheduled").map((p) => {
    const media = p.images[0] ?? p.image_url ?? p.video_poster ?? p.cover_url ?? null;
    const shown = p.quoted && !p.body.trim() ? p.quoted : null;
    return {
      id: p.id,
      text: (shown ? shown.body : p.body).replace(/\s+/g, " ").trim().slice(0, 400),
      media,
      video: !!p.video_url,
      more: Math.max(0, p.images.length - 1),
      created_at: (shown ?? p).created_at,
      reactions: Object.values(p.counts).reduce<number>((a, n) => a + (n ?? 0), 0),
      comments: p.comments,
      reposts: p.reposts,
      // Dec 3 (SK): a plain repost of someone else's post shows "<name> reposted this" too
      repostOf: shown ? shown.author.full_name : p.repostedBy ? (p.author.full_name || "A member") : null,
      author: shown
        ? { name: shown.author.full_name || "A member", avatar: shown.author.avatar_url, headline: "" }
        : { name: p.business ? p.business.name : p.author.full_name || "A member", avatar: p.business ? p.business.logo_url : p.author.avatar_url, headline: p.business ? "Business page" : p.author.headline || "" },
    };
  });
  const following = !!followRow?.data;
  const recs0 = ((recRows.data ?? []) as unknown as Rec[]).filter((r) => !r.hidden || isMe || r.author_id === userId);
  // Update 65 (review item 20): who vouched for each recommendation, and the pinned one first
  const recIds = recs0.map((r) => r.id);
  const [vRes, pinRes] = recIds.length && userId
    ? await Promise.all([
        supabase.from("recommendation_vouches").select(`recommendation_id, relationship, note, voucher:profiles!recommendation_vouches_voucher_id_fkey(id, full_name, avatar_url)`).in("recommendation_id", recIds).order("created_at"),
        supabase.from("recommendations").select("id, pinned_at").in("id", recIds),
      ])
    : [{ data: [], error: null }, { data: [], error: null }];
  const vouchesBy = new Map<string, Voucher[]>();
  for (const v of (vRes.error ? [] : (vRes.data ?? [])) as unknown as { recommendation_id: string; relationship: string; note: string; voucher: { id: string; full_name: string; avatar_url: string | null } | null }[]) {
    if (!v.voucher) continue;
    vouchesBy.set(v.recommendation_id, [...(vouchesBy.get(v.recommendation_id) ?? []), { id: v.voucher.id, name: v.voucher.full_name || "Member", avatar: v.voucher.avatar_url, relationship: v.relationship, note: v.note }]);
  }
  const pinnedRec = ((pinRes.error ? [] : (pinRes.data ?? [])) as { id: string; pinned_at: string | null }[]).find((r) => r.pinned_at)?.id ?? null;
  const recs = [...recs0].sort((a, b) => Number(b.id === pinnedRec) - Number(a.id === pinnedRec));
  const iAmVerified = !!userId && !!((await supabase.from("work_verifications").select("member_id").eq("member_id", userId).maybeSingle()).data);
  const shown = recs.filter((r) => !r.hidden);
  const alreadyAsked = !!myRecRows?.data;
  const requests = ((askedRows?.data ?? []) as unknown as { requester_id: string; requester: { full_name: string } | null }[]);
  const myRec = recs.find((r) => r.author_id === userId);
  const candidates: Candidate[] =
    ((candRow?.data ?? []) as Candidate[]);
  const link = links.get(id) ?? "none";
  const listings = (listingRows.data ?? []) as Listing[];
  // Update 56: the businesses this member runs, plus any business page they own that is not on the list yet
  const ventRes = await venturesP;
  const ventures: Venture[] = sortVentures(ventRes.error ? [] : ((ventRes.data ?? []) as unknown as Venture[]))
    .map((v) => (v.company && v.company.status === "deleted" ? { ...v, company: null } : v));
  const runs: (Venture & { slug: string | null })[] = [
    ...ventures.map((v) => ({ ...v, slug: v.company?.status === "published" ? v.company.slug : null })),
    ...listings.filter((c) => !ventures.some((v) => v.company?.slug === c.slug)).map((c) => ({
      id: `page-${c.slug}`, company_id: null, name: c.name, role: "Owner", city: null, start_year: null, end_year: null, website: null,
      logo_url: c.logo_url, blurb: c.category, is_main: false, sort: 999, company: null, slug: c.slug,
    })),
  ];
  const mainRun = runs[0] ?? null;
  const connections = typeof countRow.data === "number" ? countRow.data : null;
  const others = ((otherRows.data ?? []) as Author[]).filter((p) => p.id !== userId).slice(0, 5);
  const degrees = await getDegrees(supabase, userId, [id, ...others.map((p) => p.id)]);
  const degree = degrees.get(id);
  const mutual = typeof mutualRow?.data === "number" ? mutualRow.data : 0;
  const site = member.website && (member.website.startsWith("http") ? member.website : `https://${member.website}`);
  const first = member.full_name.split(" ")[0] || "this member";
  // SMB Advisors get "Book a free call" in the header (handoff: profile header)
  // "active" comes with the advisor booking update (migration 0063); before it, any advisor profile counts
  const advQ = await supabase.from("advisor_profiles").select("user_id").eq("user_id", id).eq("active", true).maybeSingle();
  // Update 36: SMB Circle Advisors (the Advisor plan) are booked through the free consultation calendar
  const isAdvisor = !isMe && (!!(advQ.error ? (await supabase.from("advisor_profiles").select("user_id").eq("user_id", id).maybeSingle()).data : advQ.data)
    || (member as { plan?: string | null }).plan === "advisor" || (member as { profile_type?: string | null }).profile_type === "advisor");
  const active = activeLabel((activeRow.data as string | null) ?? null);

  // tab content that needs more reads
  let connList: Conn[] = [];
  if (tab === "connections" && userId) {
    if (isMe) {
      const rows = (await supabase.from("connections").select("requester_id, addressee_id").eq("status", "accepted")).data ?? [];
      const ids = rows.map((r) => (r.requester_id === userId ? r.addressee_id : r.requester_id) as string);
      connList = ids.length ? (((await supabase.from("profiles").select("id, full_name, headline, location, avatar_url, profile_type").in("id", ids).order("full_name")).data ?? []) as Conn[]) : [];
    } else {
      connList = ((await supabase.rpc("mutual_connection_list", { other: id })).data ?? []) as Conn[];
    }
  }
  const blogPosts = tab === "blog" ? (((await supabase.from("member_blogs").select("id, title, cat, image_url, blocks, status, published_at, created_at").eq("author_id", id).order("created_at", { ascending: false }).limit(30)).data ?? []) as unknown as Pick<MemberBlog, "id" | "title" | "cat" | "image_url" | "blocks" | "status" | "published_at" | "created_at">[]).filter((b) => b.status === "published" || isMe) : [];
  const groupList = tab === "groups" ? (((await supabase.rpc("profile_groups", { p_member: id })).data ?? []) as Grp[]) : [];
  const connLinks = connList.length ? links : links;
  const mine = isMe ? await getMyReady() : null;
  const applied = mine && mine.count === 5 && userId ? ((await supabase.from("spotlight_applications").select("id", { count: "exact", head: true }).eq("member_id", userId).in("status", ["received", "chosen"])).count ?? 0) > 0 : false;
  const miss = mine && mine.count < 5 ? missLine(mine.items, await getSignals(), { city: mine.city }) : null;
  // own profile views: the strip under the name and the "Profile views" tab
  const [pvRows, pvDays] = pvOn ? await Promise.all([supabase.rpc("my_profile_viewers"), supabase.rpc("my_profile_view_days")]) : [null, null];
  const pvList = ((pvRows?.data ?? []) as { viewer_id: string | null; last_at: string; shown: boolean }[]);
  const pvSeries = ((pvDays?.data ?? []) as { day: string; views: number }[]);
  const pvRange = ["today", "7", "30"].includes(String(sp.range)) ? String(sp.range) : "30";
  const pvDaysN = pvRange === "today" ? 1 : Number(pvRange);
  const pvTotal = pvSeries.slice(-pvDaysN).reduce((n, d) => n + d.views, 0);
  const pvIds = pvList.filter((v) => v.viewer_id).map((v) => v.viewer_id as string);
  const pvPeople = pvIds.length ? (((await supabase.from("profiles").select("id, full_name, headline, location, avatar_url, member_type, profile_type").in("id", pvIds)).data ?? []) as (Author & { location: string; profile_type: string })[]) : [];
  const pvBy = new Map(pvPeople.map((x) => [x.id, x]));
  const pvShown = pvList.filter((v) => v.viewer_id && pvBy.has(v.viewer_id) && Date.now() - new Date(v.last_at).getTime() < pvDaysN * 86_400_000);
  const pvHidden = pvList.filter((v) => !v.shown || !v.viewer_id).length;

  return (
    <div className="zip">
      {member.status === "active" && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={jsonLd({
            "@type": "ProfilePage",
            dateCreated: member.created_at,
            mainEntity: {
              "@type": "Person",
              name: member.full_name,
              description: member.bio || member.headline || undefined,
              jobTitle: member.headline || undefined,
              image: photo(member) ?? undefined,
              url: absolute(`/members/${id}`),
              homeLocation: member.location ? { "@type": "Place", name: member.location } : undefined,
              sameAs: site ? [site] : undefined,
              worksFor: runs.length ? runs.filter((v) => !v.end_year).map((v) => ({ "@type": "Organization", name: v.name, url: v.slug ? absolute(`/businesses/${v.slug}`) : v.website ?? undefined })) : undefined,
            },
          })}
        />
      )}
      <div className="wrap" style={{ paddingTop: 20, paddingBottom: 40 }}>
        <div className="cols">
          <section className="mid" style={{ gap: 20 }} aria-label="Profile">
            {mine && miss && <ReadyCard where="profile" miss={miss} />}
            {mine && !miss && !applied && <SpotlightBanner />}
            <div className="card phero" data-head={String(ps.header)}>
              <div className="pcover hdwrap">
                {headerPic ? <span className="hdrpic" style={{ backgroundImage: `url("${headerPic}")` }} role="img" aria-label="Profile header" /> : <Cover seed={member.id} className="h-full w-full" />}
                {isMe && header !== null && <EditHeaderButton me={{ name: member.full_name || "Member", headline: member.headline, avatar: member.avatar_url }} current={header} />}
              </div>
              <div className="pinfo">
                <div className="pavrow">
                  <span className="avwrap">
                    {/* Nov 29: gold or blue ring for SMB Circle Advisors and Business owners, beside the same badge */}
                    {(() => {
                      const pic = isMe && !member.avatar_url ? null : photo(member);
                      const plain = pic ? <ZipAv name={member.full_name || "M"} src={pic} size="hero" /> : isMe ? <ReadyAv me={{ name: member.full_name || "M", avatar: null }} size="hero" /> : <ZipAv name={member.full_name || "M"} src={null} size="hero" />;
                      // Nov 29: a real photo opens full size when clicked
                      const av = pic ? <PhotoZoom src={pic} name={member.full_name || "Member"}>{plain}</PhotoZoom> : plain;
                      return ps.head.type ? <TierAvatar type={member.profile_type}>{av}</TierAvatar> : av;
                    })()}
                    {ps.head.online && flags.online && active?.today && <i className="ondot" title="Active today" />}
                  </span>
                </div>
                <div className="pmain">
                  <div className="row prow" style={{ flexWrap: "wrap", gap: 8 }}>
                    <h1>{displayName(member.full_name, String(ps.dname))}</h1>
                    {/* Update 52 (SK): the badges sit beside the name, Founding Member first, all the same size */}
                    <span className="ptags">
                      {member.founding_number != null && <span className="tag badge">Founding Member</span>}
                      {ps.head.type && <TypeBadge type={member.profile_type} />}
                      {featured && <Link href="/spotlight" className="tag badge" style={{ textDecoration: "none" }}>Featured Member</Link>}
                      {verifiedDomain && <span className="tag vf" title={`Verified work email at ${verifiedDomain}`}><Ic n="check" s={11} />Verified · {verifiedDomain}</span>}
                      {/* 2 Dec 2026: no plan tags (Free member, Plus member, Business Owner); an Advisor still shows SMB Circle Advisor */}
                      {member.member_type === "advisor" && member.profile_type !== "advisor" && <TypeBadge type="advisor" />}
                      {member.status === "suspended" && <span className="tag" style={{ background: "#B91C1C", color: "#fff" }}>Suspended</span>}
                    </span>
                    {degree && <span className="deg">· {DEGREE_LABEL[degree]}</span>}
                  </div>
                  {member.headline && <span style={{ fontSize: 15 }}>{member.headline}</span>}
                  {/* Update 32: only the city. No "Contact info" link: phone and email live on the business card */}
                  {member.location && <span className="muted">{member.location}</span>}
                  {/* Update 53 (SK): the About text sits right under the city, with no heading */}
                  {member.bio ? <ProfileIntro text={member.bio} /> : isMe && <span className="muted small">You have not written an introduction yet. Use Edit profile or Rewrite with AI to add one.</span>}
                  {shown.length > 0 && <span className="recby"><Ic n="spark" s={13} />Recommended by {shown.length}</span>}
                  <span className="muted small">
                    {[ps.head.joined ? `Joined ${when(member.created_at, { year: "numeric", month: "short" })}` : null, ps.head.followers && followers !== null && followers > 0 ? `${followers} follower${followers === 1 ? "" : "s"}` : null, ps.head.last ? active?.label : null].filter(Boolean).join(" · ")}
                  </span>
                  {pvOn && ps.pv.strip !== false && (
                    <Link href={`/members/${id}?tab=views`} className="pvstrip">
                      <span className="sysav">{pvShown.slice(0, 5).map((v) => { const m = pvBy.get(v.viewer_id!)!; return <span key={m.id}><ZipAv name={m.full_name || "M"} src={m.avatar_url} size="s" /></span>; })}</span>
                      <span><strong>{pvSeries.reduce((n, d) => n + d.views, 0)} profile views</strong> in the last 30 days</span>
                      <span className="small" style={{ color: "var(--accent)", fontWeight: 600 }}>See who</span>
                    </Link>
                  )}
                  {connections !== null && <span className="muted">{connections >= 500 ? "500+" : connections} connection{connections === 1 ? "" : "s"}{mutual > 0 ? ` · ${mutual} mutual` : ""}</span>}
                  {!isMe && userId && candidates.length > 0 && link !== "connected" && (
                    <div className="introbox">
                      <span className="grow small">You both know someone. A warm introduction gets answered far more often than a cold message.</span>
                      <IntroButton targetId={id} name={first} candidates={candidates} />
                    </div>
                  )}
                </div>
                {/* Update 63 (review item 5): up to three businesses by name, main first, in the member's order; each opens
                    its business page; "View all N businesses" instead of "+N more". On phones the names scroll sideways. */}
                {mainRun && (
                  <div className="pruns" aria-label="Businesses">
                    {runs.slice(0, 3).map((r, i) => (
                      <Link key={r.id} href={r.slug ? `/businesses/${r.slug}` : `/members/${id}#businesses-run`} className={`prun${i === 0 ? " main" : ""}`}>
                        {/* Dec 3 (SK): the business's own logo, not a generic icon */}
                        {(r.logo_url ?? r.company?.logo_url) ? <span className="sq plogo"><img src={(r.logo_url ?? r.company?.logo_url)!} alt="" /></span> : <span className="sq"><Ic n="building" s={i === 0 ? 16 : 14} /></span>}
                        <span>{r.name}</span>
                      </Link>
                    ))}
                    {runs.length > 3 && <Link href={`/members/${id}#businesses-run`} className="pallruns">View all {runs.length} businesses</Link>}
                  </div>
                )}
                {/* Dec 3 (SK): the buttons run across the whole card under the name and the businesses, so they fit on one row */}
                <div className={`row prow pacts${isMe ? " pbtns" : ""}`} style={{ flexWrap: "wrap" }}>
                  {isMe ? (
                    <>
                      <Link href="/profile/edit" className="btn dark">Edit profile</Link>
                      <Link href="/mycard" className="btn line"><Ic n="qr" s={14} />Business card</Link>
                      <AiProfileButton rewrite={!!member.bio} />
                      {/* Update 54 (SK): My deadlines sits beside Settings and privacy, in amber so owners notice it */}
                      <span className="pgroup">
                        <Link href="/settings" className="btn ghost"><Ic n="lock" s={14} />Settings and privacy</Link>
                        <Link href="/deadlines" className="btn dl"><Ic n="cal2" s={14} />My deadlines</Link>
                      </span>
                    </>
                  ) : (
                    <>
                      {isAdvisor && <a href={`/members/${id}#advbook`} className="btn"><Ic n="cal" s={14} />Book a free call</a>}
                      {profileActions(ps).map((a, i) =>
                        a === "connect" ? <ConnectBtn key={a} otherId={id} initial={link} signedIn={!!userId} primary={i === 0} />
                        : a === "message" ? link === "connected" && <Link key={a} href={`/messages?with=${id}`} className="btn ghost"><Ic n="msg" s={14} />Message</Link>
                        : <FollowBtn key={a} otherId={id} initial={following} signedIn={!!userId} />,
                      )}
                      {site && <a href={site} target="_blank" rel="noreferrer nofollow" className="btn line">Visit my website</a>}
                      {userId && <MoreMenu copyPath={`/members/${id}`} blockName={first} onBlock={blockMember.bind(null, id)} />}
                    </>
                  )}
                </div>
              </div>
              <nav className="ptabs" aria-label="Profile sections">
                {tabList.map(([k, label]) => (
                  <Link key={k} href={k === firstTab ? `/members/${id}` : `/members/${id}?tab=${k}`} aria-current={tab === k ? "page" : undefined}>{label}</Link>
                ))}
                {pvOn && <Link href={`/members/${id}?tab=views`} aria-current={tab === "views" ? "page" : undefined}>Profile views</Link>}
              </nav>
            </div>
            {tab === "about" && runs.length > 0 && (
              <section className="card psec runs" id="businesses-run" aria-label="Businesses I run">
                <div className="row">
                  <h2 className="grow">{isMe ? "Businesses I run" : `Businesses ${first} runs`}</h2>
                  {isMe && <Link href="/profile/edit#businesses" className="btn line sm">Add or edit</Link>}
                </div>
                <ul className="runlist">
                  {runs.map((v) => {
                    const logo = v.logo_url ?? v.company?.logo_url ?? null;
                    const href = v.slug ? `/businesses/${v.slug}` : v.website;
                    const body = (
                      <>
                        {logo ? <img src={logo} alt="" className="runlogo" /> : <span className="runlogo" style={{ background: ventureColour(v.name) }} aria-hidden="true">{ventureInitials(v.name)}</span>}
                        <span className="runtxt">
                          <span className="runname">{v.name}{v.slug && <span className="runpill">On SMB Circle</span>}</span>
                          <span className="runrole">{v.role}</span>
                          <span className="runmeta">{[ventureYears(v), v.city].filter(Boolean).join(" · ")}</span>
                          {v.blurb && <span className="runblurb">{v.blurb}</span>}
                        </span>
                      </>
                    );
                    return (
                      <li key={v.id}>
                        {href ? (v.slug ? <Link href={href} className="runrow">{body}</Link> : <a href={href} target="_blank" rel="noreferrer nofollow" className="runrow">{body}</a>) : <span className="runrow">{body}</span>}
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
            {tab === "about" && isMe && runs.length === 0 && (
              <Link href="/profile/edit#businesses" className="card psec runadd"><Ic n="building" s={16} />Run more than one business? Add them all to your profile</Link>
            )}
            <Suspense fallback={null}><ProfileStoriesSection memberId={member.id} name={member.full_name || "Member"} avatar={photo(member)} /></Suspense>

            {tab === "views" && (
              <>
                <div className="card psec">
                  <div className="row" style={{ flexWrap: "wrap" }}>
                    <div className="stack grow" style={{ gap: 2, flexBasis: 240 }}><h2>Who viewed my profile</h2><span className="muted small" style={{ display: "flex", gap: 5, alignItems: "center" }}><Ic n="lock" s={12} />Only you can see this tab.</span></div>
                    <div className="chips" role="group" aria-label="Period">
                      {([["today", "Today"], ["7", "7 days"], ["30", "30 days"]] as const).map(([k, l]) => <Link key={k} className="chip" aria-pressed={pvRange === k} href={`/members/${id}?tab=views&range=${k}`} style={{ textDecoration: "none", display: "inline-flex", alignItems: "center" }}>{l}</Link>)}
                    </div>
                  </div>
                  <div className="pvstats">
                    <div><span className="n">{pvTotal}</span><span className="muted small">profile views</span></div>
                    <div><span className="n">{pvShown.length}</span><span className="muted small">different members</span></div>
                    <div><span className="n">{pvShown.filter((v) => pvBy.get(v.viewer_id!)?.profile_type === "advisor").length}</span><span className="muted small">were SMB Circle Advisors</span></div>
                  </div>
                </div>
                <div className="card psec">
                  <h2>Visitors</h2>
                  {pvShown.length ? (
                    <div className="list">
                      {pvShown.map((v) => { const m = pvBy.get(v.viewer_id!)!; return (
                        <div key={m.id} className="row" style={{ flexWrap: "wrap" }}>
                          <ZipAv name={m.full_name || "M"} src={m.avatar_url} />
                          <span className="stack grow" style={{ gap: 2, minWidth: 0, flexBasis: 200 }}>
                            <Link href={`/members/${m.id}`} className="namebtn">{m.full_name || "Member"}</Link>
                            <span className="muted small">{[m.headline, m.location].filter(Boolean).join(" · ")}</span>
                            <span className="muted small">Viewed {when(v.last_at, { month: "short", day: "numeric" })}</span>
                          </span>
                          <Link className="btn sm ghost" href={`/messages?with=${m.id}`}><Ic n="msg" s={14} />Message</Link>
                        </div>
                      ); })}
                    </div>
                  ) : <p className="muted">No one has viewed your profile in this period.</p>}
                  {pvHidden > 0 && <p className="small" style={{ borderTop: "1px solid var(--line)", paddingTop: 12 }}>Plus {pvHidden} more. Plus members see everyone who viewed them. <Link href="/membership-plans" style={{ color: "var(--accent)", fontWeight: 600 }}>See plans</Link></p>}
                </div>
              </>
            )}

            {tab === "about" && <Suspense fallback={null}><RecognitionSection memberId={id} isMe={isMe} /></Suspense>}
            {tab === "about" && (
              <>
                {/* Update 53: the About text moved into the header; this card keeps what they help with, look for and when they are free */}
                {((details && (details.helps_with.length > 0 || details.needs.length > 0 || details.availability.length > 0)) || (matching && (matching.ways.length > 0 || matching.who_i_help || matching.want_to_meet)) || openRequests.length > 0) && (
                <div className="card psec">
                  {/* Update 65 (review item 1): how they help, who they want to meet, and what they need right now */}
                  {matching && matching.ways.length > 0 && (
                    <div className="stack" style={{ gap: 6 }}><span className="eyebrow">How I can help</span><div className="chips">{matching.ways.map((w) => <span key={w} className="tag offer">{mlabel(WAYS, w)}</span>)}{matching.open_referrals && <span className="tag" style={{ background: "#DCFCE7", color: "#14532D" }}>Open to referrals</span>}</div></div>
                  )}
                  {matching?.who_i_help && <div className="stack" style={{ gap: 2 }}><span className="eyebrow">Who I help</span><span>{matching.who_i_help}</span></div>}
                  {matching?.want_to_meet && <div className="stack" style={{ gap: 2 }}><span className="eyebrow">Wants to meet</span><span>{matching.want_to_meet}</span></div>}
                  {openRequests.length > 0 && (
                    <div className="stack" style={{ gap: 6 }}>
                      <span className="eyebrow">Looking for right now</span>
                      {openRequests.map((r) => (
                        <div key={r.id} className="mreq">
                          <b>{r.title}</b>
                          <span className="muted small">{[mlabel(REQUEST_CATEGORIES, r.category), r.location, r.needed_by ? `needed by ${new Date(`${r.needed_by}T12:00:00`).toLocaleDateString("en-CA", { month: "short", day: "numeric" })}` : ""].filter(Boolean).join(" · ")}</span>
                          {!isMe && userId && <Link className="btn sm ghost" href={`/messages?with=${id}&text=${encodeURIComponent(`Hi ${first}, I can help with "${r.title}".`)}`}>I can help</Link>}
                        </div>
                      ))}
                    </div>
                  )}
                  {matching && (matching.service_area || matching.languages.length > 0 || matching.stage) && (
                    <div className="stack small" style={{ gap: 2 }}>
                      {matching.service_area && <span><span className="muted">Serves:</span> {matching.service_area}</span>}
                      {matching.languages.length > 0 && <span><span className="muted">Languages:</span> {matching.languages.join(", ")}</span>}
                      {matching.stage && <span><span className="muted">Stage:</span> {mlabel(STAGES, matching.stage)}</span>}
                      <span><span className="muted">Best way to connect:</span> {mlabel(CONNECT_BY, matching.connect_by)}</span>
                    </div>
                  )}
                  {details && details.helps_with.length > 0 && (
                    <div className="stack" style={{ gap: 6 }}><span className="eyebrow">Can help with</span><div className="chips">{details.helps_with.map((t) => <span key={t} className="tag offer">{t}</span>)}</div></div>
                  )}
                  {details && details.needs.length > 0 && (
                    <div className="stack" style={{ gap: 6 }}><span className="eyebrow">Looking for</span><div className="chips">{details.needs.map((t) => <span key={t} className="tag question">{t}</span>)}</div></div>
                  )}
                  {details && details.availability.length > 0 && (
                    <div className="stack" style={{ gap: 6 }}><span className="eyebrow">Free to chat</span><span>{details.availability.join(", ")}</span></div>
                  )}
                </div>
                )}

                <ActivityGallery posts={gallery} owner={first} followers={followers} isMe={isMe} allHref={`/members/${id}?tab=posts`} />

                {isMe && <MyTagsCard />}

                {(recs.length > 0 || (!isMe && link === "connected") || requests.length > 0) && (
                  <div className="card psec">
                    <div className="row" style={{ flexWrap: "wrap" }}>
                      <h2 className="grow">Recommendations</h2>
                      {shown.length > 0 && <span className="muted small">Recommended by {shown.length}</span>}
                    </div>
                    {isMe && requests.length > 0 && <p className="muted small">{requests.map((r) => r.requester?.full_name ?? "A member").join(", ")} asked you for a recommendation.</p>}
                    <div className="list">
                      {recs.map((r) => (
                        <div key={r.id} className="row" style={{ alignItems: "flex-start" }}>
                          <ZipAv name={r.author?.full_name || "M"} src={null} size="s" />
                          <div className="stack grow" style={{ gap: 3, minWidth: 0 }}>
                            <span>
                              <Link href={`/members/${r.author_id}`} className="namebtn">{r.author?.full_name || "Member"}</Link>{" "}
                              <span className="tag">{RELATIONSHIPS[r.relationship]}</span>
                              {r.hidden && <span className="tag" style={{ marginLeft: 6 }}>Hidden from your profile</span>}
                            </span>
                            <span className="muted small">{r.author?.headline ? `${r.author.headline} · ` : ""}{when(r.created_at, { year: "numeric", month: "short" })}</span>
                            <p className="rectext">“{r.body}”</p>
                            {r.id === pinnedRec && <span className="tag" style={{ alignSelf: "flex-start" }}>Pinned</span>}
                            {!r.hidden && (
                              <VouchBar recId={r.id} me={userId} vouchers={vouchesBy.get(r.id) ?? []} canVouch={!!userId && !isMe && r.author_id !== userId && (link === "connected" || iAmVerified)}
                                isSubject={isMe} pinned={r.id === pinnedRec} authorId={r.author_id} authorName={r.author?.full_name || "A member"} quote={r.body} />
                            )}
                          </div>
                          <RecActions id={r.id} subjectId={id} hidden={r.hidden} isSubject={isMe} isAuthor={r.author_id === userId} />
                        </div>
                      ))}
                    </div>
                    {recs.length === 0 && <p className="muted">{isMe ? "No recommendations yet. Ask clients and partners you have worked with." : "No recommendations yet."}</p>}
                    {!isMe && link === "connected" && (
                      <div className="row" style={{ flexWrap: "wrap", alignItems: "flex-start" }}>
                        <RecommendForm subjectId={id} name={first} existing={myRec ? { relationship: myRec.relationship, body: myRec.body } : undefined} />
                        {!alreadyAsked && <RequestRecButton askedId={id} name={first} />}
                      </div>
                    )}
                  </div>
                )}

                {cells && <ProfileDetails fields={ps.fields as Field[]} cells={cells} me={isMe} path={`/members/${id}`} nets={ps.nets as Record<string, boolean>} />}
                <Suspense fallback={null}><AdvisorSections memberId={member.id} name={member.full_name || "Member"} /></Suspense>

                {listings.length > 0 && runs.length === 0 && (
                  <div className="card psec">
                    <h2>Businesses</h2>
                    <div className="list">
                      {listings.map((c) => (
                        <Link key={c.slug} href={`/businesses/${c.slug}`} className="row">
                          {c.logo_url ? <img src={c.logo_url} alt="" style={{ width: 44, height: 44, borderRadius: 8, objectFit: "cover" }} /> : <span className="sq"><Ic n="building" s={18} /></span>}
                          <span className="stack" style={{ gap: 2 }}><strong>{c.name}</strong>{c.category && <span className="muted small">{c.category}</span>}</span>
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}

            {tab === "posts" && (
              <>
                <div className="card psec" style={{ gap: 2 }}><h2>Posts</h2><span className="muted">{isMe ? "Your posts" : `Posts by ${first}`}</span></div>
                {posts.length === 0 && <Empty title={isMe ? "You have not posted yet" : "Nothing posted yet"}>{isMe ? "Head to the feed and share your first update." : "When this member posts, it will show up here."}</Empty>}
                {/* Update 55: a gallery, two cards per row (one on phones); each card opens the full post */}
                {gallery.length > 0 && <div className="aggrid">{gallery.map((g) => <GalleryCard key={g.id} p={g} owner={first} />)}</div>}
                {isMe && (posts as Post[]).filter((p) => p.status === "scheduled").map((post) => <PostCard key={post.id} post={post} viewer={viewer} />)}
                <Pager page={page} hasMore={posts.length === PAGE_SIZE} base={`/members/${id}?tab=posts`} />
              </>
            )}

            {tab === "connections" && (
              <div className="card psec">
                <div className="row"><h2 className="grow">Connections</h2><span className="muted small">{isMe ? `${connList.length} in all` : `${connList.length} you both know`}</span></div>
                {!userId ? <p className="muted">Sign in to see the connections you share with {first}.</p> : connList.length === 0 ? (
                  <p className="muted">{isMe ? "No connections yet. Find owners in the " : `You and ${first} have no connections in common yet.`}{isMe && <Link href="/network" style={{ color: "var(--link)", fontWeight: 600 }}>member directory</Link>}{isMe && "."}</p>
                ) : (
                  <div className="list">
                    {connList.map((m) => {
                      return (
                        <div key={m.id} className="row" style={{ flexWrap: "wrap" }}>
                          <ZipAv name={m.full_name || "M"} src={m.avatar_url} />
                          <span className="stack grow" style={{ gap: 2, minWidth: 0, flexBasis: 200 }}>
                            <span><Link href={`/members/${m.id}`} className="namebtn">{m.full_name}</Link> <TypeBadge type={m.profile_type} /></span>
                            <span className="muted small">{[m.headline, m.location].filter(Boolean).join(" · ")}</span>
                          </span>
                          <ConnectBtn otherId={m.id} initial={connLinks.get(m.id) ?? "none"} signedIn={!!userId} small />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {tab === "groups" && (
              <div className="card psec">
                <h2>Groups</h2>
                {groupList.length === 0 ? <p className="muted">{first} has not joined a public group yet.</p> : (
                  <div className="list">
                    {groupList.map((g) => (
                      <Link key={g.id} href={`/groups/${g.slug}`} className="row" style={{ alignItems: "flex-start" }}>
                        <span className="stack grow" style={{ gap: 2 }}><strong>{g.name}</strong>{g.description && <span className="muted small">{g.description}</span>}</span>
                        <span className="muted small">{g.members} member{g.members === 1 ? "" : "s"}</span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === "blog" && (
              <div className="card psec">
                <h2>Blog</h2>
                {blogPosts.length === 0 ? <p className="muted">{isMe ? "You have" : `${first} has`} not published a blog post yet.</p> : (
                  <div style={{ display: "flex", flexDirection: "column" }}>
                    {blogPosts.map((b) => (
                      <div key={b.id} className="mbrow">
                        <span className="th"><img src={b.image_url || "/zip/img/community.jpg"} alt="" loading="lazy" /></span>
                        <div className="stack grow" style={{ gap: 5, minWidth: 0 }}>
                          <span className="acat">{b.cat}{b.status !== "published" ? ` · ${STATUS_LABEL[b.status]}` : ""}</span>
                          <Link className="atitle" style={{ font: "700 17px/1.3 var(--display)" }} href={`/member-blogs/${b.id}`}>{b.title}</Link>
                          <span className="ameta">{blogDate(b.published_at ?? b.created_at)} · {readMinutes(b.blocks)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {isMe && <Link href="/write" className="btn sm" style={{ alignSelf: "flex-start" }}>Write a post</Link>}
              </div>
            )}
          </section>

          {others.length > 0 && (
            <aside className="rail" style={{ flex: "1 1 300px" }} aria-label="More profiles">
              <div className="card morep" style={{ gap: 0 }}>
                <h2 style={{ fontSize: 18, marginBottom: 6 }}>More profiles for you</h2>
                {others.map((p) => (
                  <div key={p.id}>
                    <Link href={`/members/${p.id}`} aria-hidden="true" tabIndex={-1}><ZipAv name={p.full_name || "M"} src={p.avatar_url} /></Link>
                    <span className="stack grow" style={{ gap: 4, minWidth: 0 }}>
                      <span><Link href={`/members/${p.id}`} className="namebtn">{p.full_name || "Member"}</Link>{degrees.get(p.id) && <span className="deg"> · {DEGREE_LABEL[degrees.get(p.id)!]}</span>}</span>
                      <span className="small">{p.headline || MEMBER_TYPES[p.member_type]}</span>
                      <span><ConnectBtn otherId={p.id} initial={links.get(p.id) ?? "none"} signedIn={!!userId} small /></span>
                    </span>
                  </div>
                ))}
              </div>
            </aside>
          )}
        </div>
      </div>
    </div>
  );
}
