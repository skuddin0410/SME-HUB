/**
 * Every read and write the app makes. All go to the same Supabase tables and functions as the website, so the
 * database's own row rules decide what this member may see or do: nothing here grants access by itself.
 */
import { supabase } from "./supabase";
import { SITE_URL, SUPABASE_KEY, SUPABASE_URL } from "./config";
import { checkProfile, SELF_TYPES, type ProfileEdit } from "./profile-rules";
import { checkPost, readPostSettings, type NewPost, type PostSettings } from "./post-rules";
import { CARD_STYLES, checkCardPatch, type CardData, type CardSettings, type CardStyle } from "./card";

export type Person = { id: string; full_name: string; avatar_url: string | null; headline?: string };
export type BizMini = { id: string; name: string; slug: string; logo_url: string | null };
export type Post = {
  id: string; body: string; title?: string | null; kind?: string | null; image_url: string | null; images?: string[] | null;
  created_at: string; visibility: string; group_id: string | null; business_id: string | null; is_anonymous?: boolean;
  author: Person | null; business: BizMini | null; group: { slug: string; name: string } | null;
  reactions: { count: number }[]; comments: { count: number }[]; reposts?: { count: number }[];
  poll?: { closes_at: string } | { closes_at: string }[] | null; poll_options?: { id: string; label: string; position: number; votes: number }[];
};

const POST = `id, body, title, kind, image_url, images, created_at, visibility, group_id, business_id, is_anonymous,
  author:profiles!posts_author_id_fkey(id, full_name, avatar_url, headline),
  business:companies!posts_business_id_fkey(id, name, slug, logo_url),
  group:groups(slug, name), reactions(count), comments(count), reposts(count),
  poll:polls(closes_at), poll_options(id, label, position, votes)`;

function ok<T>(r: { data: T | null; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
}

// ---------- feed and posts ----------
export async function feed(before?: { created_at: string; id: string }, opts: { groupId?: string; authorId?: string; businessId?: string } = {}) {
  let q = supabase.from("posts").select(POST).eq("status", "published").is("hidden_at", null)
    .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(20);
  if (opts.groupId) q = q.eq("group_id", opts.groupId);
  if (opts.authorId) q = q.eq("author_id", opts.authorId);
  if (opts.businessId) q = q.eq("business_id", opts.businessId);
  if (before) q = q.or(`created_at.lt.${before.created_at},and(created_at.eq.${before.created_at},id.lt.${before.id})`);
  return ok(await q) as unknown as Post[];
}
export async function post(id: string) {
  return ok(await supabase.from("posts").select(POST).eq("id", id).maybeSingle()) as unknown as Post | null;
}
export async function myReactions(ids: string[], me: string) {
  if (!ids.length) return new Set<string>();
  const rows = ok(await supabase.from("reactions").select("post_id").eq("user_id", me).in("post_id", ids)) as { post_id: string }[];
  return new Set(rows.map((r) => r.post_id));
}
export async function react(postId: string, me: string, on: boolean) {
  if (on) ok(await supabase.from("reactions").upsert({ post_id: postId, user_id: me, kind: "like" }));
  else ok(await supabase.from("reactions").delete().eq("post_id", postId).eq("user_id", me));
}
/** Reposts go into the same table as the website's Repost button; the post then shows in the member's network. */
export async function repost(postId: string, me: string) {
  ok(await supabase.from("reposts").upsert({ post_id: postId, user_id: me }, { ignoreDuplicates: true }));
}
export async function comments(postId: string) {
  return ok(await supabase.from("comments").select("id, body, created_at, author:profiles!comments_author_id_fkey(id, full_name, avatar_url)")
    .eq("post_id", postId).order("created_at")) as unknown as { id: string; body: string; created_at: string; author: Person | null }[];
}
export async function addComment(postId: string, me: string, body: string) {
  ok(await supabase.from("comments").insert({ post_id: postId, author_id: me, body: body.trim() }));
}
export async function createPost(me: string, p: { body: string; visibility: string; business_id?: string | null; group_id?: string | null; image_url?: string | null }) {
  return ok(await supabase.from("posts").insert({ author_id: me, ...p, body: p.body.trim() }).select("id").single()) as { id: string };
}
/** What the Hub team has switched on for posting, read the same way as the website. */
export async function postSettings(me: string): Promise<PostSettings> {
  const [f, p] = await Promise.all([
    supabase.from("hub_settings").select("value").eq("key", "feed").maybeSingle(),
    supabase.from("profiles").select("role, plan, profile_type").eq("id", me).maybeSingle(),
  ]);
  return readPostSettings((f.data?.value ?? null) as Record<string, unknown> | null, p.data as { role?: string; plan?: string; profile_type?: string } | null);
}
/**
 * Publishes a post with the website's rules: the same posts row (type, title, photos, audience, business or group),
 * a poll through add_poll, or an anonymous question through ask_anonymously. A post the safety check holds for
 * review comes back as held, exactly like on the website.
 */
export async function publishPost(me: string, draft: NewPost): Promise<{ error: string } | { id: string | null; held: boolean }> {
  const c = checkPost(draft, await postSettings(me));
  if ("error" in c) return c;
  const p = c.ok;
  if (p.anonymous) {
    const r = await supabase.rpc("ask_anonymously", { p_title: p.title, p_body: p.body, p_group: p.group });
    if (r.error) return { error: r.error.message };
    const d = r.data as { id?: string; held?: boolean };
    return { id: d.id ?? null, held: Boolean(d.held) };
  }
  const { data, error } = await supabase.from("posts").insert({
    author_id: me, body: p.body, title: p.title, kind: p.kind, visibility: p.audience, group_id: p.group, business_id: p.asBusiness,
    image_url: p.photos[0] ?? null, ...(p.photos.length ? { images: p.photos } : {}),
  }).select("id").maybeSingle();
  if (!data && (!error || error.code === "PGRST116")) {
    const held = await supabase.rpc("safety_just_held");
    if (held.data === true) return { id: null, held: true };
  }
  if (error || !data) return { error: error?.message.includes("safety: ") ? error.message.replace(/^.*safety: /, "") : "Your post was not saved. Check your connection and try again." };
  const id = (data as { id: string }).id;
  if (p.poll) {
    const closes = new Date(Date.now() + p.poll.days * 86_400_000).toISOString();
    const r = await supabase.rpc("add_poll", { p_post: id, p_options: p.poll.options, p_closes: closes });
    if (r.error) { await supabase.from("posts").delete().eq("id", id); return { error: r.error.message }; }   // no half-made post
  }
  return { id, held: false };
}
/** Polls: my vote on one post, and voting (the database counts it and refuses a closed poll). */
export async function myPollVote(postId: string, me: string) {
  const r = await supabase.from("poll_votes").select("option_id").eq("post_id", postId).eq("user_id", me).maybeSingle();
  return (r.data as { option_id: string } | null)?.option_id ?? null;
}
export async function votePoll(postId: string, optionId: string, me: string) {
  ok(await supabase.from("poll_votes").insert({ post_id: postId, option_id: optionId, user_id: me }));
}
// ---------- safety: report and block (the same reports and blocks the website and the Hub team's queue use) ----------
/** The website's report reasons for posts. Anything else is stored as "other". */
export const REPORT_REASONS = ["spam", "harassment", "inappropriate", "misinformation", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
const reasonOf = (r: string) => ((REPORT_REASONS as readonly string[]).includes(r) ? r : "other");
const dup = (e: { message?: string; code?: string } | null) => Boolean(e && (e.code === "23505" || /duplicate/i.test(e.message ?? "")));
export async function report(me: string, postId: string, reason: string) {
  const r = await supabase.from("reports").insert({ reporter_id: me, post_id: postId, reason: reasonOf(reason) });
  if (r.error && !dup(r.error)) throw new Error(r.error.message);
}
/**
 * Reports a member. Comments and messages are reported the same way the website reports a scam message: against the
 * person who wrote them, with the words attached so the Hub team can see what was said.
 */
export async function reportMember(me: string, member: string, reason: string, what?: { kind: "comment" | "message"; body: string }) {
  const label = what ? `${what.kind === "comment" ? "Comment" : "Message"}: ${reasonOf(reason)}` : reasonOf(reason);
  const r = await supabase.from("reports").insert({ reporter_id: me, profile_id: member, reason: label.slice(0, 60), note: what ? what.body.slice(0, 1000) : null });
  if (r.error && !dup(r.error)) throw new Error(r.error.message);
}
export async function reportStory(me: string, storyId: string, reason: string) {
  const r = await supabase.from("reports").insert({ reporter_id: me, story_id: storyId, reason: reasonOf(reason) });
  if (r.error && !dup(r.error)) throw new Error(r.error.message);
}
/**
 * Blocks a member, as the website's Block does: they can't message you or see your profile, their posts, comments and
 * stories disappear for you (the database does this), and any connection between you ends.
 */
export async function blockMember(me: string, other: string) {
  ok(await supabase.from("blocks").upsert({ blocker_id: me, blocked_id: other }, { ignoreDuplicates: true }));
  await supabase.from("connections").delete().or(`and(requester_id.eq.${me},addressee_id.eq.${other}),and(requester_id.eq.${other},addressee_id.eq.${me})`);
}
export async function unblockMember(me: string, other: string) {
  ok(await supabase.from("blocks").delete().eq("blocker_id", me).eq("blocked_id", other));
}
/**
 * Account deletion, with the website's rule (Settings → Hub team's "who can close their own account"): "all", "free"
 * (the default: members on a paid plan cancel first) or "team" (the team closes accounts on request).
 */
export async function canDeleteAccount(me: string): Promise<"yes" | "paid" | "team"> {
  const [st, p] = await Promise.all([
    supabase.from("hub_settings").select("value").eq("key", "profiles").maybeSingle(),
    supabase.from("profiles").select("plan").eq("id", me).maybeSingle(),
  ]);
  const del = String(((st.data?.value ?? {}) as { del?: string }).del ?? "free");
  const plan = (p.data as { plan?: string } | null)?.plan;
  if (del === "team") return "team";
  if (del !== "all" && plan && plan !== "free") return "paid";
  return "yes";
}
export async function deleteAccount(me: string): Promise<string | null> {
  if ((await canDeleteAccount(me)) !== "yes") return "not-allowed";
  const { error } = await supabase.rpc("delete_my_account");
  if (error) return /last admin/i.test(error.message) ? "last-admin" : error.message;
  await supabase.auth.signOut();
  return null;
}
export async function blockedMembers(me: string) {
  return ok(await supabase.from("blocks").select("blocked_id, created_at, who:profiles!blocks_blocked_id_fkey(id, full_name, headline, avatar_url)")
    .eq("blocker_id", me).order("created_at", { ascending: false })) as unknown as { blocked_id: string; who: Person | null }[];
}
export async function savePost(me: string, postId: string, on: boolean) {
  if (on) ok(await supabase.from("saved_posts").upsert({ user_id: me, post_id: postId }));
  else ok(await supabase.from("saved_posts").delete().eq("user_id", me).eq("post_id", postId));
}
export async function savedPosts(me: string) {
  return ok(await supabase.from("posts").select(`${POST}, saved_posts!inner(user_id)`).eq("saved_posts.user_id", me)
    .order("created_at", { ascending: false }).limit(50)) as unknown as Post[];
}
/** Businesses this member may post or share a story for (owner, manager or editor on the business team). */
export async function myBusinesses(me: string) {
  const rows = ok(await supabase.from("business_team").select("role, company:companies(id, name, slug, logo_url, status)").eq("user_id", me)) as unknown as
    { role: string; company: (BizMini & { status: string }) | null }[];
  return rows.filter((r) => r.company?.status === "published" && ["owner", "manager", "editor"].includes(r.role)).map((r) => r.company!) as BizMini[];
}

/** Uploads a photo the member picked to the website's media bucket (the same rules as the website: images, up to 5 MB). */
export async function uploadImage(me: string, uri: string, type = "image/jpeg", kind?: "avatar" | "header") {
  const ext = type.includes("png") ? "png" : type.includes("webp") ? "webp" : "jpg";
  // profile photos and headers use the website's own file names (avatar-<id>.jpg), so the website accepts them too
  const path = `${me}/${kind ? `${kind}-` : ""}${crypto.randomUUID()}.${ext}`;
  const body = await (await fetch(uri)).arrayBuffer();
  if (body.byteLength > 5 * 1024 * 1024) throw new Error("Photos can be up to 5 MB.");
  ok(await supabase.storage.from("media").upload(path, body, { contentType: type }));
  return supabase.storage.from("media").getPublicUrl(path).data.publicUrl;
}

// ---------- stories ----------
export type StoryItem = { id: string; kind: "image" | "video"; path: string; poster_path: string | null; position: number };
export type Story = { id: string; caption: string; published_at: string; author: Person | null; company: BizMini | null; items: StoryItem[] };
export async function stories() {
  const since = new Date(Date.now() - 48 * 3600_000).toISOString(); // the database decides what is still live (story_visible)
  return ok(await supabase.from("stories").select(`id, caption, published_at, author:profiles!stories_author_id_fkey(id, full_name, avatar_url),
    company:companies(id, name, slug, logo_url), items:story_items(id, kind, path, poster_path, position)`)
    .eq("status", "published").gt("published_at", since).order("published_at", { ascending: false }).limit(40)) as unknown as Story[];
}
export async function storySettings() {
  const r = await supabase.from("hub_settings").select("value").eq("key", "stories").maybeSingle();
  const v = (r.data?.value ?? {}) as Record<string, unknown>;
  return { hours: Number(v.dur) || 24, maxVideo: Number(v.maxVid) || 60, perStory: Number(v.perStory) || 5 };
}
export async function storyMediaUrl(item: StoryItem) {
  if (item.path.startsWith("sample/")) return `${SITE_URL}/api/story-media/${item.id}`;
  const r = await supabase.storage.from("stories").createSignedUrl(item.path, 600);
  return r.data?.signedUrl ?? null;
}
export async function markStorySeen(itemId: string, me: string) {
  await supabase.from("story_seen").upsert({ item_id: itemId, viewer_id: me });
}
/** Uploads each photo or video, then creates the story through the same database function as the website. */
export async function publishStory(me: string, caption: string, audience: string, company: string | null,
  media: { uri: string; kind: "image" | "video"; mime: string; seconds?: number }[]) {
  const items = [];
  for (const m of media) {
    const ext = m.kind === "video" ? (m.mime.includes("quicktime") ? "mov" : "mp4") : m.mime.includes("png") ? "png" : m.mime.includes("webp") ? "webp" : "jpg";
    const path = `${me}/${crypto.randomUUID()}.${ext}`;
    const body = await (await fetch(m.uri)).arrayBuffer();
    ok(await supabase.storage.from("stories").upload(path, body, { contentType: m.mime }));
    items.push({ path, kind: m.kind, seconds: m.seconds ? Math.round(m.seconds * 10) / 10 : null });
  }
  const id = ok(await supabase.rpc("story_create", { p_caption: caption, p_audience: audience, p_company: company, p_items: items })) as string;
  const st = ok(await supabase.from("stories").select("status").eq("id", id).single()) as { status: string };
  return { id, pending: st.status === "pending" };
}

// ---------- discover ----------
export type BizResult = { id: string; slug: string; name: string; category: string; description: string; logo_url: string | null; city: string; province: string; rating: number | null; reviews: number; followers: number };
export async function searchBusinesses(q: string, province = "", city = "", terms = "") {
  return ok(await supabase.rpc("search_businesses", { q, p_prov: province, p_city: city, p_terms: terms, p_limit: 30 })) as BizResult[];
}
export async function searchPeople(q: string, province?: string) {
  return ok(await supabase.rpc("search_members", { q, p_province: province || null, p_limit: 30 })) as (Person & { location: string })[];
}
export async function searchGroups(q: string) {
  let r = supabase.from("groups").select("id, slug, name, description, is_private").order("name").limit(30);
  if (q) r = r.ilike("name", `%${q.replace(/[%_]/g, "")}%`);
  return ok(await r) as { id: string; slug: string; name: string; description: string; is_private: boolean }[];
}
export async function searchPosts(q: string) {
  if (!q) return [];
  return ok(await supabase.from("posts").select(POST).eq("status", "published").textSearch("fts", q, { type: "websearch", config: "english" })
    .order("created_at", { ascending: false }).limit(30)) as unknown as Post[];
}

// ---------- businesses ----------
export async function business(slug: string) {
  const b = ok(await supabase.from("companies").select("id, slug, name, category, description, website, logo_url, cover_url, status").eq("slug", slug).maybeSingle()) as
    (BizMini & { category: string; description: string; website: string; cover_url: string | null; status: string }) | null;
  if (!b) return null;
  const [services, followers, place] = await Promise.all([
    supabase.from("business_services").select("id, name, description, price_type, price").eq("company_id", b.id).order("position"),
    supabase.rpc("business_follower_count", { cid: b.id }),
    supabase.rpc("search_businesses", { q: b.name, p_limit: 5 }),
  ]);
  const hit = ((place.data ?? []) as BizResult[]).find((x) => x.id === b.id);
  return { ...b, services: (services.data ?? []) as { id: string; name: string; description: string; price_type: string; price: number | null }[],
    followers: Number(followers.data ?? 0), city: hit?.city ?? "", province: hit?.province ?? "", rating: hit?.rating ?? null, reviews: hit?.reviews ?? 0 };
}
export async function isFollowing(companyId: string, me: string) {
  const r = await supabase.from("business_follows").select("company_id").eq("company_id", companyId).eq("user_id", me).maybeSingle();
  return Boolean(r.data);
}
export async function follow(companyId: string, me: string, on: boolean) {
  if (on) ok(await supabase.from("business_follows").upsert({ company_id: companyId, user_id: me }));
  else ok(await supabase.from("business_follows").delete().eq("company_id", companyId).eq("user_id", me));
}
/** The same two rows the website's "Message the team" form writes; the owner sees it in the business inbox and My leads. */
export async function sendInquiry(companyId: string, me: string, body: string, kind: "message" | "quote" = "message") {
  const q = ok(await supabase.from("business_inquiries").insert({ company_id: companyId, sender_id: me, kind }).select("id").single()) as { id: string };
  ok(await supabase.from("business_inquiry_messages").insert({ inquiry_id: q.id, author_id: me, body: body.trim() }));
  return q.id;
}
export type Inquiry = { id: string; status: string; last_at: string; company: BizMini | null };
export async function myInquiries(me: string) {
  return ok(await supabase.from("business_inquiries").select("id, status, last_at, company:companies(id, name, slug, logo_url)")
    .eq("sender_id", me).order("last_at", { ascending: false }).limit(50)) as unknown as Inquiry[];
}
export async function inquiryThread(id: string) {
  const [q, msgs] = await Promise.all([
    supabase.from("business_inquiries").select("id, status, sender_id, company:companies(id, name, slug, logo_url)").eq("id", id).maybeSingle(),
    supabase.from("business_inquiry_messages").select("id, body, created_at, author_id, as_business, author:profiles!business_inquiry_messages_author_id_fkey(id, full_name, avatar_url)").eq("inquiry_id", id).order("created_at"),
  ]);
  if (!q.data) return null;
  return { ...(q.data as unknown as { id: string; status: string; sender_id: string; company: BizMini | null }),
    messages: (msgs.data ?? []) as unknown as { id: string; body: string; created_at: string; author_id: string; as_business: boolean; author: Person | null }[] };
}
export async function replyInquiry(id: string, me: string, body: string) {
  ok(await supabase.from("business_inquiry_messages").insert({ inquiry_id: id, author_id: me, body: body.trim() }));
}

// ---------- my network (the same rows as the website's My connections page) ----------
export type NetPerson = Person & { location?: string; cover_url?: string | null };
export type Network = {
  invites: NetPerson[]; connected: string[]; sent: string[]; connections: number; groups: number; following: number;
  people: NetPerson[]; city: string; businesses: (BizResult & { cover_url?: string | null })[];
};
const AUTHOR = "id, full_name, headline, avatar_url";
export async function network(me: string): Promise<Network> {
  const [links, people, groups, follows, mine, biz] = await Promise.all([
    supabase.from("connections").select(`requester_id, addressee_id, status, requester:profiles!connections_requester_id_fkey(${AUTHOR})`),
    supabase.from("profiles").select(`${AUTHOR}, location`).neq("id", me).order("created_at", { ascending: false }).limit(60),
    supabase.from("group_members").select("group_id", { count: "exact", head: true }).eq("user_id", me),
    supabase.from("business_follows").select("company_id").eq("user_id", me),
    supabase.from("profiles").select("location").eq("id", me).maybeSingle(),
    supabase.rpc("search_businesses", { q: "", p_limit: 30 }),
  ]);
  const rows = (links.data ?? []) as unknown as { requester_id: string; addressee_id: string; status: string; requester: Person }[];
  const other = (r: { requester_id: string; addressee_id: string }) => (r.requester_id === me ? r.addressee_id : r.requester_id);
  const linked = new Set(rows.map(other));
  const city = String((mine.data as { location?: string } | null)?.location ?? "").split(",")[0].trim();
  const everyone = ((people.data ?? []) as NetPerson[]).filter((p) => !linked.has(p.id));
  const near = city ? everyone.filter((p) => (p.location ?? "").toLowerCase().includes(city.toLowerCase())) : [];
  const followed = new Set(((follows.data ?? []) as { company_id: string }[]).map((f) => f.company_id));
  return {
    invites: rows.filter((r) => r.status === "pending" && r.addressee_id === me).map((r) => r.requester),
    connected: rows.filter((r) => r.status === "accepted").map(other),
    sent: rows.filter((r) => r.status === "pending" && r.requester_id === me).map(other),
    connections: rows.filter((r) => r.status === "accepted").length,
    groups: groups.count ?? 0, following: followed.size,
    people: [...near, ...everyone.filter((p) => !near.includes(p))].slice(0, 12), city: near.length ? city : "",
    businesses: ((biz.data ?? []) as BizResult[]).filter((b) => !followed.has(b.id)).slice(0, 6),
  };
}
/** Everyone this member is connected to (accepted both ways), A to Z — the website's My connections list. */
export async function myConnections(me: string): Promise<NetPerson[]> {
  const r = await supabase.from("connections")
    .select(`requester_id, addressee_id, a:profiles!connections_requester_id_fkey(${AUTHOR}, location), b:profiles!connections_addressee_id_fkey(${AUTHOR}, location)`)
    .eq("status", "accepted").or(`requester_id.eq.${me},addressee_id.eq.${me}`).limit(1000);
  if (r.error) throw r.error;
  const rows = (r.data ?? []) as unknown as { requester_id: string; a: NetPerson | null; b: NetPerson | null }[];
  return rows.map((x) => (x.requester_id === me ? x.b : x.a)).filter((p): p is NetPerson => !!p)
    .sort((p, q) => p.full_name.localeCompare(q.full_name));
}
/** Same checks as the website's Connect button: the Hub's connect switch and which profile types may ask which. */
export async function connect(me: string, other: string): Promise<"ok" | "off" | "notAllowed"> {
  const [st, pair] = await Promise.all([
    supabase.from("hub_settings").select("value").eq("key", "profiles").maybeSingle(),
    supabase.from("profiles").select("id, profile_type").in("id", [me, other]),
  ]);
  const ps = (st.data?.value ?? {}) as { connect?: boolean; autoFollow?: boolean; access?: Record<string, string[] | null> };
  if (ps.connect === false) return "off";
  const typeOf = (id: string) => ((pair.data ?? []) as { id: string; profile_type?: string }[]).find((p) => p.id === id)?.profile_type ?? "owner";
  const allowed = ps.access?.[typeOf(me)];
  if (allowed && !allowed.includes(typeOf(other))) return "notAllowed";
  ok(await supabase.from("connections").insert({ requester_id: me, addressee_id: other }));
  if (ps.autoFollow) await supabase.from("follows").upsert({ follower_id: me, followee_id: other }, { ignoreDuplicates: true });
  return "ok";
}
/** Who I'm already connected with (or have asked) and which businesses I follow, for the Follow and Connect buttons on posts. */
export async function relations(me: string) {
  const [links, follows] = await Promise.all([
    supabase.from("connections").select("requester_id, addressee_id, status"),
    supabase.from("business_follows").select("company_id").eq("user_id", me),
  ]);
  const people: Record<string, "connected" | "pending"> = {};
  for (const r of (links.data ?? []) as { requester_id: string; addressee_id: string; status: string }[])
    people[r.requester_id === me ? r.addressee_id : r.requester_id] = r.status === "accepted" ? "connected" : "pending";
  return { people, biz: ((follows.data ?? []) as { company_id: string }[]).map((f) => f.company_id) };
}
export async function acceptInvite(me: string, requester: string) {
  ok(await supabase.from("connections").update({ status: "accepted" }).eq("requester_id", requester).eq("addressee_id", me));
}
export async function ignoreInvite(me: string, other: string) {
  ok(await supabase.from("connections").delete().or(`and(requester_id.eq.${me},addressee_id.eq.${other}),and(requester_id.eq.${other},addressee_id.eq.${me})`));
}

// ---------- notifications (the website's bell) ----------
export type Note = { id: string; type: string; note: string | null; href: string | null; post_id: string | null; read_at: string | null; created_at: string;
  actor: Person | null; post?: { body: string } | null };
export async function notifications(me: string) {
  return ok(await supabase.from("notifications").select(`id, type, note, href, post_id, read_at, created_at,
    actor:profiles!notifications_actor_id_fkey(${AUTHOR}), post:posts(body)`).eq("user_id", me).order("created_at", { ascending: false }).limit(50)) as unknown as Note[];
}
export async function markNotificationsRead(me: string) {
  await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", me).is("read_at", null);
}
/** The red numbers on the bell tab and the message icon. */
export async function unread(me: string) {
  const [n, m] = await Promise.all([
    supabase.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", me).is("read_at", null),
    supabase.from("messages").select("id", { count: "exact", head: true }).eq("recipient_id", me).is("read_at", null),
  ]);
  return { notes: n.count ?? 0, messages: m.count ?? 0 };
}

// ---------- people and messages ----------
export async function person(id: string) {
  return ok(await supabase.from("profiles").select("id, full_name, avatar_url, headline, bio, location, website").eq("id", id).maybeSingle()) as
    (Person & { bio: string; location: string; website: string }) | null;
}
/** Everything the website's profile page shows, with the same privacy rules (the database hides what this viewer may not see). */
export type ProfileFull = Person & {
  bio: string; location: string; website: string; cover_url: string | null; profile_type: string | null; created_at: string;
  founding_number: number | null; connections: number | null; followers: number | null; mutual: number;
  link: "self" | "connected" | "pending" | "none"; following: boolean; advisor: boolean;
  helps: string[]; needs: string[]; social: Record<string, string>;
  facts: { industry?: string; founded?: string; team?: string; email?: string; phone?: string };
  history: { role: string; org?: string; years?: string }[];
  businesses: { slug: string; name: string; category: string; logo_url: string | null }[];
  groups: { slug: string; name: string; members: number }[];
  recs: { id: string; relationship: string; body: string; created_at: string; author: Person | null }[];
};
export async function profile(id: string, me: string | null): Promise<ProfileFull | null> {
  const base = await supabase.from("profiles").select("id, full_name, headline, bio, location, website, avatar_url, profile_type, created_at, founding_number").eq("id", id).maybeSingle();
  if (!base.data) return null;
  const other = Boolean(me && me !== id);
  const [header, details, cells, conns, followers, mutual, link, follow, biz, groups, recs, adv] = await Promise.all([
    supabase.from("profiles").select("header_url").eq("id", id).maybeSingle(),
    supabase.rpc("get_profile_details", { p_ids: [id] }),
    supabase.rpc("profile_details_section", { p_member: id }),
    supabase.rpc("connection_count", { member: id }),
    supabase.rpc("follower_count", { member: id }),
    other ? supabase.rpc("mutual_connections", { other: id }) : Promise.resolve({ data: 0 }),
    other ? supabase.from("connections").select("status").or(`and(requester_id.eq.${me},addressee_id.eq.${id}),and(requester_id.eq.${id},addressee_id.eq.${me})`).maybeSingle() : Promise.resolve({ data: null }),
    other ? supabase.from("follows").select("followee_id").eq("follower_id", me!).eq("followee_id", id).maybeSingle() : Promise.resolve({ data: null }),
    supabase.from("companies").select("slug, name, category, logo_url").eq("owner_id", id).eq("status", "published").order("created_at").limit(4),
    supabase.rpc("profile_groups", { p_member: id }),
    supabase.from("recommendations").select("id, relationship, body, hidden, created_at, author:profiles!recommendations_author_id_fkey(id, full_name, headline, avatar_url)")
      .eq("subject_id", id).order("created_at", { ascending: false }).limit(20),
    supabase.from("advisor_profiles").select("user_id").eq("user_id", id).maybeSingle(),
  ]);
  const d = ((details.data ?? []) as { helps_with?: string[]; needs?: string[]; social_links?: Record<string, string> }[])[0] ?? {};
  const c = (cells.data ?? {}) as Record<string, { ok: boolean; v: unknown }>;
  const v = (k: string) => (c[k]?.ok && c[k].v != null && c[k].v !== "" ? c[k].v : undefined);
  const str = (k: string) => (typeof v(k) === "string" || typeof v(k) === "number" ? String(v(k)) : undefined);
  const b = base.data as Person & { bio: string | null; location: string | null; website: string | null; profile_type: string | null; created_at: string; founding_number: number | null };
  const st = (link.data as { status?: string } | null)?.status;
  return {
    ...b, bio: b.bio ?? "", location: b.location ?? "", website: b.website ?? "",
    cover_url: (header.data as { header_url?: string | null } | null)?.header_url ?? null,
    connections: typeof conns.data === "number" ? conns.data : null, followers: typeof followers.data === "number" ? followers.data : null,
    mutual: typeof mutual.data === "number" ? mutual.data : 0,
    link: !other ? "self" : st === "accepted" ? "connected" : st ? "pending" : "none", following: Boolean(follow.data), advisor: Boolean(adv.data),
    helps: d.helps_with ?? [], needs: d.needs ?? [], social: (v("social") as Record<string, string>) ?? d.social_links ?? {},
    facts: { industry: str("industry"), founded: str("founded"), team: str("team"), email: str("email"), phone: str("phone") },
    history: Array.isArray(v("history")) ? (v("history") as ProfileFull["history"]) : [],
    businesses: (biz.data ?? []) as ProfileFull["businesses"],
    groups: ((groups.data ?? []) as ProfileFull["groups"]),
    recs: ((recs.data ?? []) as unknown as (ProfileFull["recs"][number] & { hidden: boolean })[]).filter((r) => !r.hidden),
  };
}
/** The member's own profile, as the website's Edit profile page loads it. */
export async function myProfileEdit(me: string): Promise<ProfileEdit> {
  const [p, h, d] = await Promise.all([
    supabase.from("profiles").select("full_name, headline, bio, location, website, avatar_url, profile_type").eq("id", me).single(),
    supabase.from("profiles").select("header_url").eq("id", me).maybeSingle(),
    supabase.from("profile_details").select("helps_with, needs, availability, social_links, core").eq("user_id", me).maybeSingle(),
  ]);
  const b = ok(p) as { full_name: string; headline: string | null; bio: string | null; location: string | null; website: string | null; avatar_url: string | null; profile_type: string | null };
  const x = (d.data ?? {}) as { helps_with?: string[]; needs?: string[]; availability?: string[]; social_links?: Record<string, string>; core?: Record<string, unknown> };
  const core = (x.core ?? {}) as { industry?: string; founded?: string; team?: string; email?: string; phone?: string; history?: { role: string; org?: string; years?: string }[] };
  return {
    full_name: b.full_name ?? "", headline: b.headline ?? "", bio: b.bio ?? "", location: b.location ?? "", website: b.website ?? "",
    avatar_url: b.avatar_url, cover_url: (h.data as { header_url?: string | null } | null)?.header_url ?? null, profile_type: b.profile_type ?? "owner",
    helps: x.helps_with ?? [], needs: x.needs ?? [], availability: x.availability ?? [], social: x.social_links ?? {},
    industry: core.industry ?? "", founded: core.founded ?? "", team: core.team ?? "", email: core.email ?? "", phone: core.phone ?? "",
    history: (core.history ?? []).map((r) => ({ role: r.role, org: r.org ?? "", years: r.years ?? "" })),
  };
}
/**
 * Saves the profile with the website's rules: the same two tables the website's Edit profile page writes
 * (profiles, and the member's own profile_details row). Answers the team's custom questions keep their values.
 * Returns a plain-language problem, or null when saved.
 */
export async function saveProfile(me: string, edit: ProfileEdit): Promise<string | null> {
  const checked = checkProfile(edit);
  if ("error" in checked) return checked.error;
  const v = checked.ok;
  const prof: Record<string, unknown> = { full_name: v.full_name, headline: v.headline, bio: v.bio, location: v.location, website: v.website, avatar_url: v.avatar_url };
  if (SELF_TYPES.some(([k]) => k === v.profile_type)) prof.profile_type = v.profile_type;
  const r1 = await supabase.from("profiles").update(prof).eq("id", me);
  if (r1.error) return r1.error.message.includes("avatar") ? "That photo could not be used. Please choose it again." : "Could not save your profile. Check your connection and try again.";
  if (v.cover_url !== null) {
    const r2 = await supabase.from("profiles").update({ header_url: v.cover_url, header_src: v.cover_url, header_crop: { x: 50, y: 50, z: 1 }, header_colour: null }).eq("id", me);
    if (r2.error) return r2.error.message.includes("header_limit") ? "You can change your header 10 times a day. Try again tomorrow." : "Your cover photo could not be saved. Please choose it again.";
  }
  // keep any other answers already in "core" (like a nickname set on the website)
  const old = ((await supabase.from("profile_details").select("core").eq("user_id", me).maybeSingle()).data as { core?: Record<string, unknown> } | null)?.core ?? {};
  const core: Record<string, unknown> = { ...old };
  for (const k of ["industry", "founded", "team", "email", "phone"] as const) { if (v[k]) core[k] = v[k]; else delete core[k]; }
  if (v.history.length) core.history = v.history; else delete core.history;
  const r3 = await supabase.from("profile_details").upsert({ user_id: me, helps_with: v.helps, needs: v.needs, availability: v.availability, social_links: v.social, core });
  if (r3.error) return "Could not save your details. Check your connection and try again.";
  return null;
}
/** The people and businesses this member follows (Home → Following), newest first. */
export type Followed = { kind: "person" | "business"; id: string; name: string; sub: string; photo: string | null; slug?: string };
export async function following(me: string): Promise<Followed[]> {
  const [p, b] = await Promise.all([
    supabase.from("follows").select("created_at, who:profiles!follows_followee_id_fkey(id, full_name, headline, avatar_url)").eq("follower_id", me).order("created_at", { ascending: false }).limit(100),
    supabase.from("business_follows").select("created_at, company:companies(id, name, slug, category, logo_url)").eq("user_id", me).order("created_at", { ascending: false }).limit(100),
  ]);
  const people = ((p.data ?? []) as unknown as { created_at: string; who: { id: string; full_name: string; headline: string | null; avatar_url: string | null } | null }[])
    .filter((x) => x.who).map((x) => ({ at: x.created_at, f: { kind: "person" as const, id: x.who!.id, name: x.who!.full_name, sub: x.who!.headline ?? "", photo: x.who!.avatar_url } }));
  const biz = ((b.data ?? []) as unknown as { created_at: string; company: { id: string; name: string; slug: string; category: string; logo_url: string | null } | null }[])
    .filter((x) => x.company).map((x) => ({ at: x.created_at, f: { kind: "business" as const, id: x.company!.id, name: x.company!.name, sub: x.company!.category, photo: x.company!.logo_url, slug: x.company!.slug } }));
  return [...people, ...biz].sort((a, z) => z.at.localeCompare(a.at)).map((x) => x.f);
}
// ---------- business card (the website's My business card, Update 31) ----------
export type MyCard = { handle: string | null; settings: CardSettings | null; profile: Required<Omit<CardData, "handle" | "style" | "avatar">> & { avatar: string | null }; stats: { opens: number; saves: number } };
/** The member's own card. The first time, it is made with the website's safe defaults (only title, business and city show). */
export async function myCard(me: string): Promise<MyCard> {
  const [h, prof, det, biz] = await Promise.all([
    supabase.from("profiles").select("handle").eq("id", me).maybeSingle(),
    supabase.from("profiles").select("full_name, headline, location, website, avatar_url").eq("id", me).single(),
    supabase.from("profile_details").select("core").eq("user_id", me).maybeSingle(),
    supabase.from("companies").select("name").eq("owner_id", me).eq("status", "published").order("created_at").limit(1).maybeSingle(),
  ]);
  const handle = (h.data as { handle?: string | null } | null)?.handle ?? null;
  let card = await supabase.from("business_cards").select("*").eq("member_id", me).maybeSingle();
  if (!card.error && !card.data && handle) {
    await supabase.from("business_cards").insert({ member_id: me });
    card = await supabase.from("business_cards").select("*").eq("member_id", me).maybeSingle();
  }
  const month = new Date().toLocaleDateString("en-CA", { timeZone: "America/Toronto" }).slice(0, 8) + "01";
  const stats = await supabase.from("business_card_stats").select("opens, saves").eq("member_id", me).eq("month", month).maybeSingle();
  const pr = (prof.data ?? {}) as { full_name?: string; headline?: string | null; location?: string | null; website?: string | null; avatar_url?: string | null };
  const core = ((det.data as { core?: Record<string, string> } | null)?.core ?? {}) as Record<string, string>;
  const [t0, ...rest] = (pr.headline ?? "").split(", ");
  return {
    handle, settings: card.error ? null : (card.data as CardSettings | null),
    profile: { name: pr.full_name ?? "", avatar: pr.avatar_url ?? null, title: (t0 ?? "").trim(), business: (biz.data as { name?: string } | null)?.name ?? rest.join(", ").trim(),
      city: pr.location ?? "", phone: core.phone ?? "", email: core.email ?? "", website: pr.website ?? "" },
    stats: (stats.data as { opens: number; saves: number } | null) ?? { opens: 0, saves: 0 },
  };
}
/** Saves one change to the card straight away (style, a switch, or a card-only value), with the website's checks. */
export async function saveCard(me: string, patch: Partial<CardSettings>): Promise<string | null> {
  const bad = checkCardPatch(patch);
  if (bad) return bad;
  const clean: Record<string, unknown> = { member_id: me, ...patch };
  for (const [k, max] of [["title", 80], ["phone", 25], ["email", 254], ["website", 200]] as const)
    if (k in patch) clean[k] = (patch[k] ?? "").trim().slice(0, max) || null;
  const { error } = await supabase.from("business_cards").upsert(clean, { onConflict: "member_id" });
  return error ? "Could not save that. Try again." : null;
}
/** Someone's card from its link or QR: only what they switched on (card_public, the same as the website's card page). */
export type PublicCard = CardData & { id: string; paused?: boolean; bizSlug?: string; bizName?: string; bizRating?: number; bizReviews?: number };
export async function cardPublic(handle: string): Promise<PublicCard | null> {
  const r = await supabase.rpc("card_public", { p_handle: handle });
  const j = r.data as Record<string, unknown> | null;
  if (!j) return null;
  const s = (k: string) => (typeof j[k] === "string" && j[k] ? (j[k] as string) : undefined);
  return {
    id: String(j.id), handle: String(j.handle), name: String(j.name ?? "SMB Circle member"), avatar: s("avatar") ?? null, paused: j.paused === true,
    style: (s("style") as CardStyle) in CARD_STYLES ? (s("style") as CardStyle) : "classic",
    title: s("title"), business: s("business"), city: s("city"), phone: s("phone"), email: s("email"), website: s("website"),
    bizSlug: s("biz_slug"), bizName: s("biz_name"), bizRating: typeof j.biz_rating === "number" ? j.biz_rating : undefined, bizReviews: typeof j.biz_reviews === "number" ? j.biz_reviews : undefined,
  };
}
/** Counts an open or a contact save for the card owner's monthly totals (no details about the viewer are kept). */
export async function cardCount(handle: string, kind: "open" | "save") {
  await supabase.rpc("card_count", { p_handle: handle, p_kind: kind });
}

// ---------- My leads (the website's My leads, Update 30: everyone who contacted the member's business through SMB Circle) ----------
export type LeadStatus = "new" | "quoted" | "won" | "lost";
export type Lead = {
  id: string; source: "message" | "page" | "quote" | "request" | "consult" | "event"; need: string | null; status: LeadStatus; lost_reason: string | null;
  note: string | null; contact_email: string | null; contact_phone: string | null; follow_up_at: string | null; replied_at: string | null;
  created_at: string; last_contact_at: string; inquiry_id: string | null;
  contact: { id: string; full_name: string | null; avatar_url: string | null; location: string | null } | null;
  company: { slug: string; name: string } | null; events: { body: string; created_at: string }[];
};
const LEAD = "id, source, need, status, lost_reason, note, contact_email, contact_phone, follow_up_at, replied_at, created_at, last_contact_at, inquiry_id, contact:profiles!leads_contact_id_fkey(id, full_name, avatar_url, location), company:companies(slug, name), events:lead_events(body, created_at)";
/** Leads, newest activity first. Private to the member and their business inbox team (the database checks). */
export async function leads(): Promise<Lead[]> {
  const rows = ok(await supabase.from("leads").select(LEAD).order("last_contact_at", { ascending: false }).limit(300)) as unknown as Lead[];
  return rows.map((l) => ({ ...l, events: [...(l.events ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at)) }));
}
/** The red number on My leads: new leads still waiting for a first reply. */
export async function leadsWaiting(): Promise<number> {
  const r = await supabase.from("leads").select("id", { count: "exact", head: true }).eq("status", "new").is("replied_at", null);
  return r.count ?? 0;
}
/** What the owner may change, with the website's checks: status (and why it was lost), note, contact details, reminder. */
export async function updateLead(id: string, patch: { status?: LeadStatus; lost_reason?: string | null; note?: string | null; contact_email?: string | null; contact_phone?: string | null; follow_up_at?: string | null }): Promise<string | null> {
  const p = { ...patch };
  if (p.status && !["new", "quoted", "won", "lost"].includes(p.status)) return "Choose a status.";
  if ("lost_reason" in p) p.lost_reason = p.status === "lost" ? (p.lost_reason ?? "").trim().slice(0, 160) || null : null;
  if ("note" in p) p.note = (p.note ?? "").trim().slice(0, 2000) || null;
  if ("contact_email" in p) { const e = (p.contact_email ?? "").trim().slice(0, 254); if (e && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) return "Check the email address."; p.contact_email = e || null; }
  if ("contact_phone" in p) { const ph = (p.contact_phone ?? "").trim().slice(0, 20); if (ph && !/^\+?[0-9 ()-]{7,20}$/.test(ph)) return "Check the phone number."; p.contact_phone = ph || null; }
  const { error } = await supabase.from("leads").update(p).eq("id", id);
  return error ? "That didn’t save. Try again." : null;
}
/** "Remind me tomorrow": 9 am Eastern tomorrow, as on the website. */
export function tomorrowNineEastern(now = new Date()) {
  const t = new Date(now.getTime() + 86_400_000);
  const ymd = t.toLocaleDateString("en-CA", { timeZone: "America/Toronto" });
  const offset = /EDT|GMT-4/.test(t.toLocaleString("en-US", { timeZone: "America/Toronto", timeZoneName: "short" })) ? "-04:00" : "-05:00";
  return new Date(`${ymd}T09:00:00${offset}`).toISOString();
}

/** The member's Maple choice that the website also uses: may Maple add their city and skills to questions it sends to AI. */
export async function mapleUseProfile(me: string): Promise<boolean> {
  const r = await supabase.from("maple_settings").select("use_profile").eq("user_id", me).maybeSingle();
  return (r.data as { use_profile?: boolean } | null)?.use_profile ?? true;
}
export async function setMapleUseProfile(me: string, on: boolean) {
  ok(await supabase.from("maple_settings").upsert({ user_id: me, use_profile: on, updated_at: new Date().toISOString() }, { onConflict: "user_id" }));
}
/** Follow a member's posts without connecting (the website's Follow button). */
export async function followMember(me: string, id: string, on: boolean) {
  if (on) ok(await supabase.from("follows").upsert({ follower_id: me, followee_id: id }, { ignoreDuplicates: true }));
  else ok(await supabase.from("follows").delete().eq("follower_id", me).eq("followee_id", id));
}
export type Msg = { id: string; sender_id: string; recipient_id: string; body: string; created_at: string; read_at: string | null };
export async function conversations(me: string) {
  const rows = ok(await supabase.from("messages").select("id, sender_id, recipient_id, body, created_at, read_at")
    .or(`sender_id.eq.${me},recipient_id.eq.${me}`).order("created_at", { ascending: false }).limit(300)) as Msg[];
  const last = new Map<string, Msg & { unread: number }>();
  for (const m of rows) {
    const other = m.sender_id === me ? m.recipient_id : m.sender_id;
    const cur = last.get(other);
    const unread = m.recipient_id === me && !m.read_at ? 1 : 0;
    if (!cur) last.set(other, { ...m, unread });
    else cur.unread += unread;
  }
  const ids = [...last.keys()];
  const people = ids.length ? (ok(await supabase.from("profiles").select("id, full_name, avatar_url").in("id", ids)) as Person[]) : [];
  return ids.map((id) => ({ with: people.find((p) => p.id === id) ?? { id, full_name: "", avatar_url: null }, last: last.get(id)! }));
}
export async function thread(me: string, other: string) {
  return ok(await supabase.from("messages").select("id, sender_id, recipient_id, body, created_at, read_at")
    .or(`and(sender_id.eq.${me},recipient_id.eq.${other}),and(sender_id.eq.${other},recipient_id.eq.${me})`)
    .order("created_at").limit(300)) as Msg[];
}
export async function sendMessage(me: string, other: string, body: string) {
  ok(await supabase.from("messages").insert({ sender_id: me, recipient_id: other, body: body.trim() }));
}
export async function markRead(me: string, other: string) {
  await supabase.from("messages").update({ read_at: new Date().toISOString() }).eq("recipient_id", me).eq("sender_id", other).is("read_at", null);
}

// ---------- groups ----------
export async function group(slug: string, me: string | null) {
  const g = ok(await supabase.from("groups").select("id, slug, name, description, is_private").eq("slug", slug).maybeSingle()) as
    { id: string; slug: string; name: string; description: string; is_private: boolean } | null;
  if (!g) return null;
  const [mem, req] = me ? await Promise.all([
    supabase.from("group_members").select("user_id").eq("group_id", g.id).eq("user_id", me).maybeSingle(),
    supabase.from("group_join_requests").select("status").eq("group_id", g.id).eq("user_id", me).maybeSingle(),
  ]) : [{ data: null }, { data: null }];
  return { ...g, member: Boolean(mem.data), requested: (req.data as { status: string } | null)?.status === "pending" };
}
/** Public groups: join. Private groups: a request the group's admins decide on the website, as today. */
export async function joinGroup(g: { id: string; is_private: boolean }, me: string) {
  if (g.is_private) ok(await supabase.from("group_join_requests").upsert({ group_id: g.id, user_id: me, status: "pending" }));
  else ok(await supabase.from("group_members").insert({ group_id: g.id, user_id: me }));
}

// ---------- events ----------
export type HubEvent = { id: string; slug: string; title: string; starts_at: string | null; ends_at: string | null; tz: string; when_label: string;
  fmt: string; city: string; prov: string; venue: string; price: number | null; type: string; description: string; cancelled_at: string | null;
  img?: string | null; host?: { full_name: string } | null };
const EV = "id, slug, title, starts_at, ends_at, tz, when_label, fmt, city, prov, venue, price, type, description, cancelled_at, img, host:profiles!host_id(full_name)";
export async function events(limit = 30) {
  return ok(await supabase.from("hub_events").select(EV).eq("status", "published").is("cancelled_at", null)
    .or(`starts_at.gte.${new Date(Date.now() - 6 * 3600_000).toISOString()},starts_at.is.null`).order("starts_at", { ascending: true, nullsFirst: false }).limit(limit)) as unknown as HubEvent[];
}
export async function event(slug: string, me: string | null) {
  const e = ok(await supabase.from("hub_events").select(EV).eq("slug", slug).maybeSingle()) as unknown as HubEvent | null;
  if (!e) return null;
  const going = me ? Boolean((await supabase.from("event_rsvps").select("event_id").eq("event_id", e.id).eq("user_id", me).maybeSingle()).data) : false;
  // the meeting link (Zoom, YouTube Live) is only readable by the host and people who registered
  const link = going ? ((await supabase.from("hub_event_private").select("meeting_link").eq("event_id", e.id).maybeSingle()).data as { meeting_link: string } | null)?.meeting_link ?? "" : "";
  return { ...e, going, link };
}
export async function rsvp(eventId: string, me: string, on: boolean) {
  if (on) ok(await supabase.from("event_rsvps").insert({ event_id: eventId, user_id: me }));
  else ok(await supabase.from("event_rsvps").delete().eq("event_id", eventId).eq("user_id", me));
}

// ---------- learning ----------
export type Course = { id: string; slug: string; title: string; summary: string; cover_url?: string | null };
/** Course covers are stored as a website path (/sample/...) or a storage URL. */
export const coverUrl = (u?: string | null) => (!u ? null : u.startsWith("/") ? `${SITE_URL}${u}` : u);
export type Enrolment = { course_id: string; last_lesson_id: string | null; last_opened_at: string | null; completed_at: string | null; course: Course | null };
export async function myLearning(me: string) {
  return ok(await supabase.from("enrolments").select("course_id, last_lesson_id, last_opened_at, completed_at, course:courses(id, slug, title, summary, cover_url)")
    .eq("member_id", me).order("last_opened_at", { ascending: false, nullsFirst: false })) as unknown as Enrolment[];
}
export async function courseProgress(courseId: string) {
  const r = ok(await supabase.rpc("course_progress", { cid: courseId })) as { done: number; total: number }[];
  return r[0] ?? { done: 0, total: 0 };
}
export type Lesson = { id: string; title: string; type: "video" | "text" | "assignment" | "quiz"; minutes: number; position: number; section: { title: string; position: number } | null };
export async function course(slug: string) {
  const c = ok(await supabase.from("courses").select("id, slug, title, summary, cover_url").eq("slug", slug).maybeSingle()) as Course | null;
  if (!c) return null;
  const lessons = ok(await supabase.from("lessons").select("id, title, type, minutes, position, section:course_sections(title, position)").eq("course_id", c.id)) as unknown as Lesson[];
  lessons.sort((a, b) => (a.section?.position ?? 0) - (b.section?.position ?? 0) || a.position - b.position);
  return { ...c, lessons };
}
export async function lessonContent(lessonId: string) {
  return (await supabase.from("lesson_content").select("body, video_path, captions_path, poster_url").eq("lesson_id", lessonId).maybeSingle()).data as
    { body: string[]; video_path: string; captions_path: string; poster_url: string } | null;
}
export async function lessonAccess(lessonId: string) {
  return ok(await supabase.rpc("lesson_access", { p_lesson: lessonId })) as { ok: boolean; why?: string; prev?: boolean };
}
export async function canDownload(lessonId: string) {
  return Boolean(ok(await supabase.rpc("lesson_download_ok", { p_lesson: lessonId })));
}
/** A short-lived link to a lesson video, only given to someone the database lets open the lesson. */
export async function lessonVideoUrl(videoPath: string) {
  if (!videoPath || videoPath.startsWith("sample/")) return null; // the hand-off's sample videos stream from the website only
  return (await supabase.storage.from("course-files").createSignedUrl(videoPath, 3600)).data?.signedUrl ?? null;
}
export async function serverProgress(courseId: string, me: string) {
  return ok(await supabase.from("lesson_progress").select("lesson_id, done_at, video_pos, updated_at").eq("course_id", courseId).eq("member_id", me)) as
    { lesson_id: string; done_at: string | null; video_pos: number; updated_at: string }[];
}

// ---------- jobs, plans, settings ----------
export async function jobs() {
  return ok(await supabase.from("jobs").select("id, title, job_type, work_where, company:companies(name, slug, logo_url)").eq("status", "open")
    .gt("closes_at", new Date().toISOString()).order("created_at", { ascending: false }).limit(40)) as unknown as
    { id: string; title: string; job_type: string; work_where: string; company: BizMini | null }[];
}
export async function memberSettings(me: string) {
  return (await supabase.from("member_settings").select("push_messages, push_replies, push_events, push_learning").eq("member_id", me).maybeSingle()).data as
    Record<"push_messages" | "push_replies" | "push_events" | "push_learning", boolean> | null;
}
export async function setMemberSetting(me: string, key: string, value: boolean) {
  ok(await supabase.from("member_settings").update({ [key]: value }).eq("member_id", me));
}
export async function mobileSettingsRaw() {
  return (await supabase.from("hub_settings").select("value").eq("key", "mobile").maybeSingle()).data?.value ?? null;
}
/** Articles and podcast episodes live in the website's code; the website shares them at /api/mobile/content. */
export async function siteContent(): Promise<{ blog: Article[]; news: Article[]; podcast: Article[] }> {
  try {
    const r = await fetch(`${SITE_URL}/api/mobile/content`);
    if (r.ok) return await r.json();
  } catch { /* offline: sections show nothing */ }
  return { blog: [], news: [], podcast: [] };
}
export type Article = { title: string; url: string; image?: string };

// ---------- Maple, the AI assistant (the same maple-ask function and tables as the website) ----------
export type MapleAct = [label: string, kind: "nav" | "ask" | "profile", arg: string];
export type MaplePerson = { id: string; name: string; avatar: string | null; sub: string; advisor: boolean };
export type MapleAnswer = {
  t: string[]; acts?: MapleAct[]; src?: [string, string][]; pro?: boolean; chips?: string[]; lib?: string | true; limit?: boolean;
  need?: { advisors?: { n: number; kw?: string[] }; members?: { n: number; match?: string }; posts?: number }; kind?: "people" | "posts";
  people?: MaplePerson[];
};
export type MapleMsg = { id: string; by: "me" | "maple"; t: string; a?: MapleAnswer; rating?: -1 | 0 | 1; at: string };
export const MAPLE_SUGGEST = ["Are there grants for my business?", "When is my next GST/HST payment due?", "Find a bookkeeper who can help me", "How should I price a new service?"];

export async function mapleLeft() {
  const r = await supabase.rpc("maple_left");
  const v = (r.data ?? { used: 0, limit: 10 }) as { used: number; limit: number | null };
  return { used: Number(v.used) || 0, limit: v.limit == null ? null : Number(v.limit) };
}
export async function mapleHistory(me: string): Promise<MapleMsg[]> {
  const rows = ok(await supabase.from("maple_messages").select("id, role, body, meta, feedback, created_at").eq("user_id", me)
    .order("created_at", { ascending: false }).limit(40)) as { id: number; role: string; body: string; meta: { a?: MapleAnswer } | null; feedback: number | null; created_at: string }[];
  return rows.reverse().map((r) => ({ id: String(r.id), by: r.role === "member" ? "me" : "maple", t: r.body, a: r.meta?.a, rating: (r.feedback ?? 0) as -1 | 0 | 1, at: r.created_at }));
}
/** Asks Maple through the maple-ask function with the member's own sign-in; then adds the people it suggests. */
export async function askMaple(question: string): Promise<MapleMsg> {
  const { data: s } = await supabase.auth.getSession();
  const r = await fetch(`${SUPABASE_URL}/functions/v1/maple-ask`, {
    method: "POST",
    headers: { "content-type": "application/json", apikey: SUPABASE_KEY, authorization: `Bearer ${s.session?.access_token ?? ""}` },
    body: JSON.stringify({ question, found: { posts: 0, members: 0 } }),
  });
  const out = (await r.json().catch(() => ({}))) as { id?: number; a?: MapleAnswer; error?: string };
  if (!r.ok || !out.a) throw new Error(out.error ?? "Maple couldn’t answer right now. Try again in a minute.");
  const a = { ...out.a };
  const want = a.need?.advisors?.n || a.need?.members?.n || 0;
  if (want) {
    const kw = (a.need?.advisors?.kw ?? [a.need?.members?.match ?? question]).join(" ");
    const found = ((await supabase.rpc("search_members", { q: kw, p_type: a.need?.advisors ? "advisor" : null, p_limit: want })).data ?? []) as
      { id: string; full_name: string; avatar_url: string | null; headline: string }[];
    a.people = found.map((p) => ({ id: p.id, name: p.full_name, avatar: p.avatar_url, sub: p.headline, advisor: Boolean(a.need?.advisors) }));
  }
  return { id: String(out.id ?? Date.now()), by: "maple", t: a.t.join(" "), a, at: new Date().toISOString() };
}
export async function rateMaple(id: string, v: -1 | 0 | 1) {
  if (!/^\d+$/.test(id)) return;
  await supabase.from("maple_messages").update({ feedback: v === 0 ? null : v }).eq("id", Number(id));
}
/** "People to meet": the website's matchmaking picks, with the reasons it gives. */
export async function matches() {
  return ((await supabase.rpc("match_candidates")).data ?? []) as
    { member_id: string; full_name: string; avatar_url: string | null; headline: string; location: string; why: string[] }[];
}
