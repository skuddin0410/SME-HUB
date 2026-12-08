import "server-only";
import { getViewer } from "@/lib/hub";

/** Update 42: weekly threads and group check-ins, read from the database (the schedule creates them at 8 am ET). */

export type Thread = {
  id: string; kind: "mon" | "wed" | "fri" | "group"; group_id: string | null; title: string; sub: string; rules: string[];
  host_id: string | null; advisors: string[]; opens_at: string; closes_at: string;
};
export type Person = { id: string; full_name: string | null; headline: string | null; avatar_url: string | null; member_type?: string | null };
/** Update 75: a Friday promotion's own fields */
export type Promo = { does?: string; helps?: string; offer?: string; where?: string; cta?: string; link?: string; ends?: string; biz?: string };
export type Reply = {
  id: string; parent_id: string | null; body: string; is_host: boolean; is_advisor: boolean; helpful: number; created_at: string;
  solved_at?: string | null; promo?: Promo | null;
  author: Person | null; voted: boolean; answers: Reply[];
};
/** Update 75: what members see beside an Advisor's name: their field and province */
export type AdvisorInfo = { field: string; province: string };

type DB = Awaited<ReturnType<typeof getViewer>>["supabase"];
const FIELDS = "id, kind, group_id, title, sub, rules, host_id, advisors, opens_at, closes_at";
const PERSON = "id, full_name, headline, avatar_url, member_type";

/** The three weekly threads people see now: this week's, or last week's until the new one opens. */
export async function currentWeekly(supabase: DB) {
  const { data, error } = await supabase.from("weekly_threads").select(FIELDS).in("kind", ["mon", "wed", "fri"]).lte("opens_at", new Date().toISOString()).order("opens_at", { ascending: false }).limit(6);
  if (error) return null; // migration 0078 not applied yet: the strip simply doesn't show
  const out: Partial<Record<"mon" | "wed" | "fri", Thread>> = {};
  for (const t of (data ?? []) as Thread[]) if (!out[t.kind as "mon"]) out[t.kind as "mon"] = t;
  return out;
}

/** Reply counts and up to 4 recent faces per thread. */
export async function threadStats(supabase: DB, ids: string[]) {
  const stats = new Map<string, { n: number; faces: Person[] }>();
  if (!ids.length) return stats;
  const { data } = await supabase.from("thread_replies").select(`thread_id, author:profiles!thread_replies_author_id_fkey(${PERSON})`).in("thread_id", ids).order("created_at", { ascending: false }).limit(2000);
  for (const r of (data ?? []) as unknown as { thread_id: string; author: Person | null }[]) {
    const s = stats.get(r.thread_id) ?? { n: 0, faces: [] };
    s.n += 1;
    if (r.author && s.faces.length < 4 && !s.faces.some((f) => f.id === r.author!.id)) s.faces.push(r.author);
    stats.set(r.thread_id, s);
  }
  return stats;
}

export async function people(supabase: DB, ids: string[]) {
  if (!ids.length) return new Map<string, Person>();
  const { data } = await supabase.from("profiles").select(PERSON).in("id", ids);
  return new Map(((data ?? []) as Person[]).map((p) => [p.id, p]));
}

/** "mon", "wed" or "fri": the latest of that kind; "g_<group slug>": that group's latest check-in; otherwise a thread id. */
export async function findThread(supabase: DB, key: string): Promise<{ thread: Thread; group: { id: string; slug: string; name: string } | null } | null> {
  let q = supabase.from("weekly_threads").select(FIELDS).lte("opens_at", new Date().toISOString()).order("opens_at", { ascending: false }).limit(1);
  type G = { id: string; slug: string; name: string };
  let group: G | null = null;
  if (["mon", "wed", "fri"].includes(key)) q = q.eq("kind", key);
  else if (key.startsWith("g_")) {
    const { data: g } = await supabase.from("groups").select("id, slug, name").eq("slug", key.slice(2)).maybeSingle();
    if (!g) return null;
    group = g as G;
    q = q.eq("kind", "group").eq("group_id", g.id);
  } else if (/^[0-9a-f-]{36}$/i.test(key)) q = q.eq("id", key);
  else return null;
  const { data } = await q.maybeSingle();
  if (!data) return null;
  const thread = data as Thread;
  if (thread.group_id && !group) {
    const { data: g } = await supabase.from("groups").select("id, slug, name").eq("id", thread.group_id).maybeSingle();
    group = (g as G | null) ?? null;
  }
  return { thread, group };
}

export async function threadReplies(supabase: DB, threadId: string, userId: string | null): Promise<Reply[]> {
  const { data } = await supabase
    .from("thread_replies")
    .select(`id, parent_id, body, is_host, is_advisor, helpful, created_at, solved_at, promo, author:profiles!thread_replies_author_id_fkey(${PERSON})`)
    .eq("thread_id", threadId)
    .is("hidden_at", null)
    .order("created_at", { ascending: true })
    .limit(1000);
  const rows = (data ?? []) as unknown as Omit<Reply, "voted" | "answers">[];
  const mine = new Set<string>();
  if (userId && rows.length) {
    const { data: v } = await supabase.from("thread_votes").select("reply_id").in("reply_id", rows.map((r) => r.id));
    for (const x of (v ?? []) as { reply_id: string }[]) mine.add(x.reply_id);
  }
  const all = rows.map((r) => ({ ...r, voted: mine.has(r.id), answers: [] as Reply[] }));
  const byId = new Map(all.map((r) => [r.id, r]));
  const top: Reply[] = [];
  for (const r of all) {
    if (r.parent_id && byId.has(r.parent_id)) byId.get(r.parent_id)!.answers.push(r);
    else if (!r.parent_id) top.push(r);
  }
  return top;
}

/** Update 75: is the viewer following this discussion? */
export async function isFollowing(supabase: DB, threadId: string, userId: string | null) {
  if (!userId) return false;
  const { data, error } = await supabase.from("thread_follows").select("thread_id").eq("thread_id", threadId).eq("user_id", userId).maybeSingle();
  return !error && !!data;
}

const PROVINCES: Record<string, string> = { AB: "Alberta", BC: "British Columbia", MB: "Manitoba", NB: "New Brunswick", NL: "Newfoundland and Labrador", NS: "Nova Scotia", NT: "Northwest Territories", NU: "Nunavut", ON: "Ontario", PE: "Prince Edward Island", QC: "Quebec", SK: "Saskatchewan", YT: "Yukon" };

/** Update 75: each Advisor's field (from their Advisor profile) and province (from their location), by member id. */
export async function advisorInfo(supabase: DB, ids: string[]) {
  const out = new Map<string, AdvisorInfo>();
  if (!ids.length) return out;
  const [{ data: ap }, { data: pr }] = await Promise.all([
    supabase.from("advisor_profiles").select("user_id, field").in("user_id", ids),
    supabase.from("profiles").select("id, location").in("id", ids),
  ]);
  const loc = new Map(((pr ?? []) as { id: string; location: string | null }[]).map((p) => [p.id, p.location ?? ""]));
  for (const id of ids) {
    const field = ((ap ?? []) as { user_id: string; field: string }[]).find((a) => a.user_id === id)?.field ?? "";
    const l = loc.get(id) ?? "";
    const code = l.match(/\b(AB|BC|MB|NB|NL|NS|NT|NU|ON|PE|QC|SK|YT)\b/)?.[1];
    const province = code ? PROVINCES[code] : Object.values(PROVINCES).find((p) => l.toLowerCase().includes(p.toLowerCase())) ?? "";
    out.set(id, { field, province });
  }
  return out;
}

/** Update 75: the archive of earlier weekly threads, newest first, with reply counts; or replies matching a search. */
export async function threadArchive(supabase: DB, opts: { kind?: "mon" | "wed" | "fri"; q?: string }) {
  const tq = supabase.from("weekly_threads").select(FIELDS).in("kind", opts.kind ? [opts.kind] : ["mon", "wed", "fri"]).lte("opens_at", new Date().toISOString()).order("opens_at", { ascending: false }).limit(40);
  const { data: threads } = await tq;
  const list = (threads ?? []) as Thread[];
  const q = (opts.q ?? "").trim().replace(/[%_,()]/g, " ").slice(0, 80);
  let matches: { id: string; thread_id: string; body: string; helpful: number; solved_at: string | null; author: Person | null }[] = [];
  if (q.length >= 2 && list.length) {
    const { data } = await supabase
      .from("thread_replies")
      .select(`id, thread_id, body, helpful, solved_at, author:profiles!thread_replies_author_id_fkey(${PERSON})`)
      .in("thread_id", list.map((t) => t.id))
      .is("hidden_at", null)
      .ilike("body", `%${q}%`)
      .order("helpful", { ascending: false })
      .limit(40);
    matches = (data ?? []) as unknown as typeof matches;
  }
  return { threads: list, matches };
}

/* ---------- Update 83 (feedback round 4): Ask an Advisor topics and the Advisor Knowledge Library ---------- */

/** The topic each Wednesday question was filed under (migration 0118; empty before it runs). */
export async function replyTopics(supabase: DB, ids: string[]): Promise<Record<string, string>> {
  if (!ids.length) return {};
  const { data, error } = await supabase.from("thread_reply_topics").select("reply_id, topic").in("reply_id", ids);
  if (error) return {};
  return Object.fromEntries(((data ?? []) as { reply_id: string; topic: string }[]).map((r) => [r.reply_id, r.topic]));
}

export type LibraryItem = {
  id: string; thread_id: string; question: string; asked: string; topic: string; solved: boolean;
  answer: { body: string; advisor: Person | null; field: string };
};

const KEY = (q: string) => [...new Set(q.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3 && !["what", "with", "have", "should", "would", "does", "that", "this", "when", "where", "which", "about", "there", "their", "your"].includes(w)))].slice(0, 5);

/**
 * Questions from past Ask an Advisor threads that an SMB Circle Advisor answered, newest first: the Advisor Knowledge Library
 * (/thread/library) and the "answered before" suggestions under the question box. Search matches the question's words.
 */
export async function advisorLibrary(supabase: DB, opts: { q?: string; topic?: string; limit?: number } = {}): Promise<LibraryItem[]> {
  const limit = Math.min(opts.limit ?? 30, 60);
  const { data: th } = await supabase.from("weekly_threads").select("id").eq("kind", "wed").order("opens_at", { ascending: false }).limit(60);
  const tids = ((th ?? []) as { id: string }[]).map((t) => t.id);
  if (!tids.length) return [];
  const words = KEY(opts.q ?? "");
  let qq = supabase
    .from("thread_replies")
    .select(`id, thread_id, body, created_at, author_id`)
    .in("thread_id", tids)
    .is("parent_id", null)
    .is("hidden_at", null)
    .order("created_at", { ascending: false })
    .limit(300);
  if (words.length) qq = qq.or(words.map((w) => `body.ilike.%${w}%`).join(","));
  const { data: qs } = await qq;
  const Q = (qs ?? []) as { id: string; thread_id: string; body: string; created_at: string }[];
  if (!Q.length) return [];
  const { data: ans } = await supabase
    .from("thread_replies")
    .select(`id, parent_id, body, solved_at, created_at, author:profiles!thread_replies_author_id_fkey(${PERSON})`)
    .in("parent_id", Q.map((q) => q.id))
    .eq("is_advisor", true)
    .is("hidden_at", null)
    .order("created_at", { ascending: true });
  const A = (ans ?? []) as unknown as { parent_id: string; body: string; solved_at: string | null; author: Person | null }[];
  const best = new Map<string, (typeof A)[number]>();
  for (const a of A) { const cur = best.get(a.parent_id); if (!cur || (!cur.solved_at && a.solved_at)) best.set(a.parent_id, a); }
  const topics = await replyTopics(supabase, Q.map((q) => q.id));
  const info = await advisorInfo(supabase, [...new Set(A.map((a) => a.author?.id).filter(Boolean) as string[])]);
  const score = (q: string) => words.filter((w) => q.toLowerCase().includes(w)).length;
  return Q.filter((q) => best.has(q.id) && (!opts.topic || topics[q.id] === opts.topic))
    .sort((a, b) => (words.length ? score(b.body) - score(a.body) : 0) || b.created_at.localeCompare(a.created_at))
    .slice(0, limit)
    .map((q) => {
      const a = best.get(q.id)!;
      return { id: q.id, thread_id: q.thread_id, question: q.body, asked: q.created_at, topic: topics[q.id] ?? "", solved: A.some((x) => x.parent_id === q.id && x.solved_at), answer: { body: a.body, advisor: a.author, field: (a.author && info.get(a.author.id)?.field) || "" } };
    });
}
