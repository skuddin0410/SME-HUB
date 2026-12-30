import { createClient } from "@/lib/supabase/server";
import { withLevels } from "@/lib/recognition";
import type { Mention } from "@/lib/mentions";
import { redirect } from "next/navigation";
import { cache } from "react";

import type { ReactionKind } from "@/lib/reactions";

export type Profile = {
  id: string;
  full_name: string;
  headline: string;
  bio: string;
  location: string;
  website: string;
  avatar_url: string | null;
  member_type: "owner" | "plus" | "elite" | "advisor";
  role: "member" | "admin" | "moderator" | "editor";
  status: "active" | "suspended";
  created_at: string;
};

export type Author = Pick<Profile, "id" | "full_name" | "headline" | "avatar_url" | "member_type"> & { /** Member Recognition level (Dec 5) */ level?: number; levelName?: string };

/** Update 42: how an anonymous question's author shows everywhere (no profile, no id). */
export const ANON_AUTHOR: Author = { id: "", full_name: "A business owner", headline: "Asked anonymously", avatar_url: null, member_type: "owner" } as Author;

export type Post = {
  /** Dec 4: who is @mentioned in the text (migration 0121) */
  mentions?: Mention[] | null;
  /** Dec 3 (SK): shown because this member reposted it (their profile, or the home feed of people in their network) */
  repostedBy?: { id: string; full_name: string | null } | null;
  /** Update 42: asked anonymously; mine = the viewer asked it */
  anon?: { mine: boolean; where: string } | null;
  id: string;
  body: string;
  image_url: string | null;
  visibility: "public" | "members" | "connections" | "private";
  created_at: string;
  pinned_at: string | null;
  /** Dec 3 (SK): hidden by the Hub team (kept, not deleted); only the author (on their own profile) and the team see it */
  hidden_at?: string | null;
  /** Dec 4 (SK): how many times signed-in members have seen it (once per member per day) */
  view_count?: number;
  kind: "update" | "question" | "win" | "offer" | "hiring" | "intro";
  group_id: string | null;
  author: Author;
  business: { id: string; name: string; slug: string; logo_url: string | null } | null;
  group: { name: string; slug: string } | null;
  likes: number;
  comments: number;
  /** which reactions the post has, and the viewer's own */
  kinds: ReactionKind[];
  myReaction: ReactionKind | null;
  reposts: number;
  reposted: boolean;
  /** how many of each reaction (Helpful, Insightful, Celebrate) */
  counts: Partial<Record<ReactionKind, number>>;
  /** the viewer bookmarked it */
  saved: boolean;
  link: LinkState;
  title: string;
  cover_url: string | null;
  edited_at: string | null;
  comments_closed: boolean;
  profile_pinned: boolean;
  /** Update 75: the pin's place (1 to 3) and when it comes off on its own */
  profile_pin_order?: number | null;
  profile_pin_until?: string | null;
  status: "published" | "scheduled";
  scheduled_at: string | null;
  quoted: QuotedPost | null;
  poll: PollData | null;
  /** Update 10: up to 10 photos (the first is also image_url) and 1 video with its poster picture */
  images: string[];
  video_url: string | null;
  video_poster: string | null;
  /** Update 26: one PDF per post, served through /api/post-pdf/<id>. Update 78: ?v=<file> changes when the PDF is
   *  replaced, so the browser shows the new one at once instead of its saved copy of the old one. */
  pdf: PostPdf | null;
};

export type PostPdf = { name: string; size: number; pages: number | null; url: string };

export type QuotedPost = { id: string; body: string; title: string; created_at: string; author: Pick<Author, "id" | "full_name" | "avatar_url"> };
export type PollData = { closesAt: string; options: { id: string; label: string; votes: number }[]; myVote: string | null };


export type CommentRow = { id: string; body: string; mentions?: Mention[] | null; created_at: string; edited_at: string | null; parent_id: string | null; author: Author; /** Dec 5: comment likes */ likes?: number; liked?: boolean };

export const MEMBER_TYPES: Record<Profile["member_type"], string> = {
  owner: "Business Owner",
  plus: "Plus member",
  elite: "Plus member", // Update 63 (review item 18): one name per plan: Free, Plus, Advisor
  advisor: "SMB Circle Advisor",
};

export const AUTHOR_FIELDS = "id, full_name, headline, avatar_url, member_type";
export const PAGE_SIZE = 20;

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Where the viewer stands with another member. */
export type LinkState = "none" | "sent" | "received" | "connected";

/** Whoever is looking at the page. Visitors get userId null. Asked once per request, however many layouts and pages call it. */
export const getViewer = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = (data?.claims?.sub as string | undefined) ?? null;
  let profile: Profile | null = null;
  if (userId) {
    const res = await supabase.from("profiles").select("*").eq("id", userId).maybeSingle();
    profile = res.data as Profile | null;
  }
  const claims = (data?.claims ?? null) as { app_metadata?: Record<string, unknown>; user_metadata?: Record<string, unknown> } | null;
  return { supabase, userId, profile, isStaff: !!profile && profile.role !== "member", claims };
});

/** The viewer's connection state with every member they have a link to. */
export const getLinks = cache(async (): Promise<Map<string, LinkState>> => {
  const { supabase, userId } = await getViewer();
  const map = new Map<string, LinkState>();
  if (!userId) return map;
  const { data } = await supabase.from("connections").select("requester_id, addressee_id, status");
  for (const r of data ?? []) {
    const mine = r.requester_id === userId;
    map.set(mine ? r.addressee_id : r.requester_id, r.status === "accepted" ? "connected" : mine ? "sent" : "received");
  }
  return map;
});

/** For pages and actions that need an account. Sends visitors to sign in. */
export async function requireUser() {
  const viewer = await getViewer();
  if (!viewer.userId) redirect("/auth/login");
  return { ...viewer, userId: viewer.userId };
}

/** For the admin area. */
export async function requireStaff() {
  const viewer = await getViewer();
  if (!viewer.userId) redirect("/admin/login");
  if (!viewer.isStaff) redirect("/admin/login?denied=1");
  return { ...viewer, userId: viewer.userId, profile: viewer.profile as Profile };
}

const POST_BASE = `id, body, mentions, image_url, images, video_url, video_poster, visibility, kind, created_at, pinned_at, group_id, title, cover_url, edited_at, comments_closed, profile_pinned, profile_pin_order, profile_pin_until, status, scheduled_at, quoted_post_id, hidden_at, view_count, author:profiles!posts_author_id_fkey(${AUTHOR_FIELDS}), business:companies!posts_business_id_fkey(id, name, slug, logo_url), group:groups!posts_group_id_fkey(name, slug), reactions(count), comments(count)`;
// Update 26: the PDF columns come from migration 0066; until it is applied the feed asks without them
// Update 42: anonymous questions (migration 0078); asked for with the PDF columns, so the same fallback covers both
const POST_SELECT = `${POST_BASE}, pdf_path, pdf_name, pdf_size, pdf_pages, is_anonymous, anon_where`;
// remembered for five minutes, so the columns are picked up soon after the migration lands
let pdfMissingAt = 0;

type Row = Omit<Post, "likes" | "comments" | "kinds" | "myReaction" | "reposts" | "reposted" | "link" | "counts" | "saved" | "quoted" | "poll" | "pdf"> & {
  quoted_post_id: string | null;
  pdf_path?: string | null;
  pdf_name?: string | null;
  pdf_size?: number | null;
  pdf_pages?: number | null;
  reactions: { count: number }[];
  comments: { count: number }[];
};

/** One page of posts. The database's security rules decide what this viewer may see. */
export async function fetchPosts(
  supabase: Supabase,
  userId: string | null,
  opts: { page?: number; before?: { createdAt: string; id: string }; mine?: boolean; reactedBy?: string; groupsOnly?: boolean; connectionsOnly?: boolean; followingOnly?: boolean; scheduledBy?: string; groupId?: string; authorId?: string; postId?: string; search?: string; kind?: string; limit?: number; savedBy?: string; businessId?: string; relevant?: boolean; tags?: string[]; after?: string } = {},
): Promise<Post[]> {
  const page = Math.max(1, opts.page ?? 1);
  const size = opts.limit ?? PAGE_SIZE;
  // Dec 3 (SK): reposts. A member's profile lists the posts they reposted, and the home feed shows posts reposted by
  // the people in your network, each with "<name> reposted this" on top (like LinkedIn)
  const reposters = new Map<string, string>(); // post id -> who reposted it
  const repostIds = async (who: string[]) => {
    if (!who.length) return [] as string[];
    const { data } = await supabase.from("reposts").select("post_id, user_id, created_at").in("user_id", who.slice(0, 500)).order("created_at", { ascending: false }).limit(300);
    for (const r of (data ?? []) as { post_id: string; user_id: string }[]) if (!reposters.has(r.post_id)) reposters.set(r.post_id, r.user_id);
    return [...reposters.keys()];
  };

  // bookmarks: only posts this member saved (the table's rules show each member their own)
  // the feed only shows published posts; an author's own scheduled posts are listed on their own page
  const build = async (select: string) => {
  let query = supabase.from("posts").select(opts.savedBy ? `${select}, saved_posts!inner(user_id)` : select);
    // Dec 3 (SK): hidden posts stay out of every list (the team included); the author still sees theirs on their own
    // profile, marked hidden, and a direct link still opens for the team
    if (!opts.postId && !(opts.authorId && opts.authorId === userId)) query = query.is("hidden_at", null);
  if (opts.savedBy) query = query.eq("saved_posts.user_id", opts.savedBy);
  // pinned posts lead the main feed only
  if (!opts.authorId && !opts.postId && !opts.search && !opts.kind && !opts.savedBy && !opts.tags) {
    query = query.order("pinned_at", { ascending: false, nullsFirst: false });
  }
  // on a member's profile, the post they pinned comes first
  // Update 75: up to 3 pinned posts, in the order the member chose
  if (opts.authorId && !opts.before && (opts.page ?? 1) === 1) query = query.order("profile_pinned", { ascending: false }).order("profile_pin_order", { ascending: true, nullsFirst: false });
  query = opts.scheduledBy
    ? query.eq("status", "scheduled").eq("author_id", opts.scheduledBy).order("scheduled_at", { ascending: true }).limit(size)
    : query.eq("status", "published").order("created_at", { ascending: false }).order("id", { ascending: false });
  if (!opts.scheduledBy) {
    // cursor paging (stable while new posts arrive) when given, page numbers otherwise
    if (opts.before) query = query.or(`created_at.lt.${opts.before.createdAt},and(created_at.eq.${opts.before.createdAt},id.lt.${opts.before.id})`).limit(size);
    else query = query.range((page - 1) * size, page * size - 1);
  }
  if (opts.mine && userId) query = query.eq("author_id", userId);
  if (userId && (opts.reactedBy || opts.connectionsOnly || opts.followingOnly)) {
    if (opts.reactedBy) {
      const { data: r } = await supabase.from("reactions").select("post_id").eq("user_id", userId).limit(500);
      query = query.in("id", (r ?? []).map((x) => x.post_id as string));
    } else if (opts.connectionsOnly) {
      const links = await getLinks();
      query = query.in("author_id", [...links].filter(([, v]) => v === "connected").map(([k]) => k));
    } else {
      const { data: f } = await supabase.from("follows").select("followee_id").eq("follower_id", userId).limit(500);
      query = query.in("author_id", (f ?? []).map((x) => x.followee_id as string));
    }
  }
  if (userId && opts.relevant) {
    // posts from me, my connections, people I follow, and my groups; nothing hidden or ranked
    // Dec 3 (SK): plus updates from businesses I follow or run (posted as the business, shown in my home feed)
    const [{ data: f }, { data: g }, { data: bf }, { data: bt }] = await Promise.all([
      supabase.from("follows").select("followee_id").eq("follower_id", userId).limit(500),
      supabase.from("group_members").select("group_id").eq("user_id", userId).limit(200),
      supabase.from("business_follows").select("company_id").eq("user_id", userId).limit(500),
      supabase.from("business_team").select("company_id").eq("user_id", userId).limit(50),
    ]);
    const links = await getLinks();
    const authors = [userId, ...[...links].filter(([, v]) => v === "connected").map(([k]) => k), ...(f ?? []).map((x) => x.followee_id as string)];
    const groups = (g ?? []).map((x) => x.group_id as string);
    const bizIds = [...new Set([...(bf ?? []), ...(bt ?? [])].map((x) => x.company_id as string))];
    const shared = await repostIds(authors.filter((a) => a !== userId));
    query = query.or(`author_id.in.(${authors.join(",")})${groups.length ? `,group_id.in.(${groups.join(",")})` : ""}${bizIds.length ? `,business_id.in.(${bizIds.join(",")})` : ""}${shared.length ? `,id.in.(${shared.join(",")})` : ""}`);
  }
  if (opts.groupsOnly) query = query.not("group_id", "is", null);
  if (opts.groupId) query = query.eq("group_id", opts.groupId);
  if (opts.businessId) query = query.eq("business_id", opts.businessId);
  if (opts.authorId) {
    const shared = opts.scheduledBy ? [] : await repostIds([opts.authorId]);
    query = shared.length ? query.or(`author_id.eq.${opts.authorId},id.in.(${shared.join(",")})`) : query.eq("author_id", opts.authorId);
  }
  if (opts.postId) query = query.eq("id", opts.postId);
  // hashtags: a rough match in the database; the screen then keeps only posts that really use the tag
  if (opts.tags?.length) query = query.or(opts.tags.filter((t) => /^[a-zà-ſ0-9_]+$/i.test(t)).map((t) => `body.ilike.%#${t}%`).join(","));
  if (opts.kind) query = query.eq("kind", opts.kind);
  // only posts newer than this (the "new posts" pill)
  if (opts.after) query = query.gt("created_at", opts.after);
  const fts = opts.search ? ftsQuery(opts.search) : "";
  if (fts) query = query.textSearch("fts", fts, { config: "english" });
  return query;
  };

  const withPdf = Date.now() - pdfMissingAt > 300_000;
  let { data, error } = await build(withPdf ? POST_SELECT : POST_BASE);
  if (error && withPdf && /pdf_(path|name|size|pages)|is_anonymous|anon_where/.test(error.message)) {
    pdfMissingAt = Date.now();
    ({ data, error } = await build(POST_BASE));
  }
  if (error) throw new Error(error.message);
  const raw = (data ?? []) as unknown as (Row & { is_anonymous?: boolean; anon_where?: string | null })[];
  if (raw.length === 0) return [];
  // Update 42: an anonymous question has no author in the database; it shows as "A business owner", and only the
  // asker is told it's theirs
  const anonIds = raw.filter((r) => r.is_anonymous || !r.author).map((r) => r.id);
  const myAnon = new Set<string>(userId && anonIds.length ? (((await supabase.rpc("my_anon_posts", { p_ids: anonIds })).data ?? []) as string[]) : []);
  const rows = raw.map(({ is_anonymous, anon_where, ...r }) =>
    is_anonymous || !r.author
      ? { ...r, author: { ...ANON_AUTHOR, headline: `Asked anonymously · ${anon_where || "Canada"}` }, business: null, anon: { mine: myAnon.has(r.id), where: anon_where || "Canada" } }
      : r,
  ) as unknown as Row[];

  // reaction kinds, the viewer's own reaction and reposts; posts still render if this call fails
  type Extra = { post_id: string; kinds: ReactionKind[]; my_kind: ReactionKind | null; reposts: number; reposted: boolean; counts?: Partial<Record<ReactionKind, number>>; saved?: boolean };
  // Speed: reactions, connections, quoted posts, polls and my poll votes are asked for in one round
  const ids = rows.map((r) => r.id);
  const quotedIds = [...new Set(rows.map((r) => r.quoted_post_id).filter((x): x is string => !!x))];
  const [{ data: extraRows }, links, quoted, { data: pollRows }, mine, { data: optionRows }] = await Promise.all([
    supabase.rpc("post_extras", { ids }),
    getLinks(),
    quotedIds.length
      ? supabase.from("posts").select(`id, body, title, created_at, author:profiles!posts_author_id_fkey(id, full_name, avatar_url)`).in("id", quotedIds)
      : Promise.resolve({ data: [] }),
    // Update 58: the poll and its answers are read separately. poll_options is linked to posts, not to polls, so
    // asking for polls with poll_options(...) inside failed (PGRST200) and no poll ever showed.
    supabase.from("polls").select("post_id, closes_at").in("post_id", ids),
    userId ? supabase.from("poll_votes").select("post_id, option_id").in("post_id", ids) : Promise.resolve({ data: [] }),
    supabase.from("poll_options").select("id, post_id, label, votes, position").in("post_id", ids),
  ]);
  const extras = new Map(((extraRows ?? []) as Extra[]).map((e) => [e.post_id, e]));
  // who reposted the posts shown because of a repost (not the author's own posts)
  const sharedBy = new Map<string, { id: string; full_name: string | null }>();
  const needNames = rows.filter((r) => reposters.has(r.id) && reposters.get(r.id) !== r.author.id && (!opts.authorId || r.author.id !== opts.authorId));
  if (needNames.length) {
    const ids2 = [...new Set(needNames.map((r) => reposters.get(r.id)!))];
    const { data: people } = await supabase.from("profiles").select("id, full_name").in("id", ids2);
    const byId = new Map(((people ?? []) as { id: string; full_name: string | null }[]).map((p) => [p.id, p]));
    for (const r of needNames) { const p = byId.get(reposters.get(r.id)!); if (p) sharedBy.set(r.id, p); }
  }
  const quotedMap = new Map<string, QuotedPost>();
  for (const x of (quoted.data ?? []) as unknown as QuotedPost[]) quotedMap.set(x.id, x.author ? x : { ...x, author: { id: "", full_name: "A business owner", avatar_url: null } as QuotedPost["author"] });
  const pollMap = new Map<string, PollData>();
  if (pollRows?.length) {
    const myVotes = new Map(((mine.data ?? []) as { post_id: string; option_id: string }[]).map((v) => [v.post_id, v.option_id]));
    const optionsOf = new Map<string, { id: string; label: string; votes: number; position: number }[]>();
    for (const o of (optionRows ?? []) as { id: string; post_id: string; label: string; votes: number; position: number }[]) {
      optionsOf.set(o.post_id, [...(optionsOf.get(o.post_id) ?? []), o]);
    }
    for (const p of pollRows as { post_id: string; closes_at: string }[]) {
      const options = (optionsOf.get(p.post_id) ?? []).sort((a, b) => a.position - b.position).map(({ id, label, votes }) => ({ id, label, votes }));
      if (options.length >= 2) pollMap.set(p.post_id, { closesAt: p.closes_at, options, myVote: myVotes.get(p.post_id) ?? null });
    }
  }
  const out: Post[] = rows.map(({ pdf_path, pdf_name, pdf_size, pdf_pages, ...r }) => {
    const e = extras.get(r.id);
    const likes = r.reactions[0]?.count ?? 0;
    return {
      ...r,
      images: r.images ?? [],
      video_url: r.video_url ?? null,
      video_poster: r.video_poster ?? null,
      pdf: pdf_path && pdf_name ? { name: pdf_name, size: pdf_size ?? 0, pages: pdf_pages ?? null, url: `/api/post-pdf/${r.id}?v=${encodeURIComponent(pdf_path.split("/").pop() ?? "").slice(0, 80)}` } : null,
      link: links.get(r.author.id) ?? "none",
      likes,
      comments: r.comments[0]?.count ?? 0,
      kinds: e?.kinds?.length ? e.kinds : likes > 0 ? ["like"] : [],
      myReaction: userId ? (e?.my_kind ?? null) : null,
      reposts: e?.reposts ?? 0,
      reposted: !!userId && !!e?.reposted,
      counts: e?.counts ?? (likes > 0 ? { like: likes } : {}),
      saved: !!userId && !!e?.saved,
      quoted: r.quoted_post_id ? (quotedMap.get(r.quoted_post_id) ?? null) : null,
      poll: pollMap.get(r.id) ?? null,
      repostedBy: sharedBy.get(r.id) ?? null,
    };
  });
  // Member Recognition (Dec 5): the author's level shows beside their name
  return withLevels(supabase, out);
}

export function timeAgo(iso: string) {
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 604800) return `${Math.floor(s / 86400)}d ago`;
  return new Date(iso).toLocaleDateString("en-CA", { year: "numeric", month: "short", day: "numeric" });
}

export function slugify(text: string) {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

/** Removes characters that have meaning in Supabase filter strings. */
export function cleanTerm(q: string) {
  return q.replace(/[%,()*\\]/g, " ").trim().slice(0, 80);
}

/**
 * Turns what someone typed into a Postgres full-text query: every word must match, and each word
 * also matches longer words that start with it ("dan logi" finds "Daniel ... Logistics").
 * Only letters and digits survive, so the result is always valid query syntax.
 */
export function ftsQuery(q: string) {
  return (q.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
    .slice(0, 8)
    .map((w) => `${w}:*`)
    .join(" & ");
}

export type Degree = 1 | 2 | 3;
export const DEGREE_LABEL: Record<Degree, string> = { 1: "1st", 2: "2nd", 3: "3rd+" };

/** The signed-in member's distance to each of these members. Empty for visitors. */
export async function getDegrees(supabase: Supabase, userId: string | null, ids: string[]) {
  const map = new Map<string, Degree>();
  if (!userId || ids.length === 0) return map;
  const { data } = await supabase.rpc("connection_degrees", { ids });
  for (const row of (data ?? []) as { id: string; degree: Degree }[]) map.set(row.id, row.degree);
  return map;
}
