import type { SupabaseClient } from "@supabase/supabase-js";
import { TOPICS, type Peer, type TopicKey } from "@/lib/unstuck";

/** Update 77: Get unstuck reads (server only). Questions are the Hub's question posts. */

export type Question = {
  id: string; title: string; body: string; topic: string | null; createdAt: string; answered: boolean; answers: number;
  who: string; where: string | null;
};
export type QTab = "new" | "open" | "answered";

type Row = {
  id: string; title: string | null; body: string; topic: string | null; created_at: string; answer_id: string | null;
  is_anonymous: boolean; anon_where: string | null; author: { full_name: string | null } | null; comments: { count: number }[];
};

export async function fetchQuestions(supabase: SupabaseClient, o: { topic?: TopicKey | null; tab?: QTab; q?: string; limit?: number }): Promise<Question[]> {
  let qb = supabase.from("posts")
    .select("id, title, body, topic, created_at, answer_id, is_anonymous, anon_where, author:profiles!posts_author_id_fkey(full_name), comments(count)")
    .eq("kind", "question").eq("status", "published").is("hidden_at", null).is("group_id", null);
  if (o.topic) qb = qb.eq("topic", o.topic);
  if (o.tab === "answered") qb = qb.not("answer_id", "is", null);
  if (o.tab === "open") qb = qb.is("answer_id", null);
  const words = (o.q ?? "").toLowerCase().replace(/[^a-z0-9À-ɏ ]+/g, " ").split(/\s+/).filter((w) => w.length >= 2).slice(0, 4);
  for (const w of words) qb = qb.or(`title.ilike.%${w}%,body.ilike.%${w}%`);
  const { data } = await qb.order("created_at", { ascending: false }).limit(o.limit ?? 30);
  return ((data ?? []) as unknown as Row[]).map((r) => ({
    id: r.id, title: r.title || (r.body.length > 110 ? `${r.body.slice(0, 110)}…` : r.body), body: r.body, topic: r.topic, createdAt: r.created_at,
    answered: !!r.answer_id, answers: r.comments?.[0]?.count ?? 0,
    who: r.is_anonymous ? `A member${r.anon_where ? ` in ${r.anon_where}` : ""}` : r.author?.full_name || "A member", where: r.anon_where,
  }));
}

/** How many questions each topic has (8 small counts, run together). */
export async function topicCounts(supabase: SupabaseClient): Promise<Record<string, number>> {
  const res = await Promise.all(TOPICS.map((t) => supabase.from("posts").select("id", { count: "exact", head: true })
    .eq("kind", "question").eq("status", "published").is("hidden_at", null).eq("topic", t.key)));
  return Object.fromEntries(TOPICS.map((t, i) => [t.key, res[i].count ?? 0]));
}

/** Owners who offer calls (signed-in members only; never their meeting link). */
export async function peerDirectory(supabase: SupabaseClient, topic: TopicKey | null): Promise<Peer[]> {
  const { data, error } = await supabase.rpc("peer_directory", { p_topic: topic });
  return error ? [] : ((data ?? []) as Peer[]);
}

/** The member's own industry, from their profile details. */
export async function myIndustry(supabase: SupabaseClient, userId: string | null): Promise<string | null> {
  if (!userId) return null;
  const { data } = await supabase.from("profile_details").select("core").eq("user_id", userId).maybeSingle();
  const ind = (data as { core?: { industry?: string } } | null)?.core?.industry;
  return ind?.trim() || null;
}

export const ago = (iso: string) => {
  const m = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : m < 43_200 ? `${Math.round(m / 1440)} d ago` : new Date(iso).toLocaleDateString("en-CA", { month: "short", day: "numeric" });
};
