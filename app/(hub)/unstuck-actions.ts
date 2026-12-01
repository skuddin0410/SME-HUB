"use server";

import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/hub";
import { DAYS, isTopic, plain, type Hours } from "@/lib/unstuck";

/** Update 77: Get unstuck. Accepted answers, the before-you-post check and owner calls. The database checks every rule again. */

type Done = { ok?: boolean; error?: string };
const isId = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

/** The asker marks the answer that helped (null clears it). */
export async function acceptAnswer(postId: string, commentId: string | null): Promise<Done> {
  const v = await getViewer();
  if (!v.userId) return { error: "Sign in first." };
  if (!isId(postId) || (commentId !== null && !isId(commentId))) return { error: "That answer is not on this question." };
  const { error } = await v.supabase.rpc("accept_answer", { p_post: postId, p_comment: commentId });
  if (error) return { error: plain(error.message) };
  revalidatePath(`/posts/${postId}`);
  return { ok: true };
}

export type Similar = { id: string; title: string; body: string; answered: boolean; answers: number };

/** Before posting: up to 3 earlier questions that share the question's main words. */
export async function similarQuestions(text: string): Promise<Similar[]> {
  const words = [...new Set(String(text ?? "").toLowerCase().replace(/[^a-z0-9À-ɏ ]+/g, " ").split(/\s+/))]
    .filter((w) => w.length >= 4 && !STOP.has(w)).sort((a, b) => b.length - a.length).slice(0, 4);
  if (!words.length) return [];
  const v = await getViewer();
  const { data } = await v.supabase.from("posts")
    .select("id, title, body, answer_id, comments(count)")
    .eq("kind", "question").eq("status", "published").is("hidden_at", null)
    .or(words.map((w) => `title.ilike.%${w}%,body.ilike.%${w}%`).join(","))
    .order("created_at", { ascending: false }).limit(20);
  type Row = { id: string; title: string | null; body: string; answer_id: string | null; comments: { count: number }[] };
  const score = (r: Row) => words.filter((w) => `${r.title ?? ""} ${r.body}`.toLowerCase().includes(w)).length;
  return ((data ?? []) as Row[])
    .map((r) => ({ r, s: score(r) })).filter((x) => x.s >= Math.min(2, words.length)).sort((a, b) => b.s - a.s).slice(0, 3)
    .map(({ r }) => ({ id: r.id, title: r.title || r.body.slice(0, 90), body: r.body.slice(0, 160), answered: !!r.answer_id, answers: r.comments?.[0]?.count ?? 0 }));
}
const STOP = new Set(["what", "when", "where", "which", "should", "would", "could", "there", "their", "about", "with", "from", "have", "does", "this", "that", "your", "into", "anyone", "someone", "small", "business", "need", "help", "best", "good", "they", "them", "than", "then", "just", "like", "will", "been", "how"]);

/** Book an owner call. */
export async function bookPeer(peerId: string, startsAt: string, topic: string, postId: string | null): Promise<Done> {
  const v = await getViewer();
  if (!v.userId) return { error: "Sign in to book a call." };
  const t = String(topic ?? "").trim().slice(0, 600);
  if (!isId(peerId) || Number.isNaN(Date.parse(startsAt))) return { error: "That time is no longer available." };
  if (!t) return { error: "Write a line about what you want to talk about." };
  const { error } = await v.supabase.rpc("peer_book", { p_peer: peerId, p_start: new Date(startsAt).toISOString(), p_topic: t, p_post: isId(postId) ? postId : null });
  if (error) return { error: plain(error.message) };
  revalidatePath("/unstuck/owners");
  revalidatePath("/unstuck/calls");
  return { ok: true };
}

export async function cancelPeerCall(id: string): Promise<Done> {
  const v = await getViewer();
  if (!v.userId || !isId(id)) return { error: "No call to cancel." };
  const { error } = await v.supabase.rpc("peer_cancel", { p_id: id });
  if (error) return { error: plain(error.message) };
  revalidatePath("/unstuck/calls");
  return { ok: true };
}

export type OfferInput = { active: boolean; topics: string[]; been: string; pitch: string; len: number; perWeek: number; hours: Hours; link: string };

/** An owner's "Offer owner calls" settings. */
export async function savePeerOffer(o: OfferInput): Promise<Done> {
  const v = await getViewer();
  if (!v.userId) return { error: "Sign in first." };
  const topics = [...new Set((o.topics ?? []).filter(isTopic))];
  const link = String(o.link ?? "").trim();
  const hours = Object.fromEntries(DAYS.map((d) => [d, { am: !!o.hours?.[d]?.am, pm: !!o.hours?.[d]?.pm }]));
  if (link && !/^https:\/\/[^\s<>"]+$/.test(link)) return { error: "The meeting link must start with https://" };
  if (o.active && !link) return { error: "Add your meeting link (Zoom, Google Meet or Teams) so people can join." };
  if (o.active && !topics.length) return { error: "Pick at least one topic you can help with." };
  if (o.active && !Object.values(hours).some((h) => h.am || h.pm)) return { error: "Open at least one morning or afternoon." };
  const row = {
    user_id: v.userId, active: !!o.active, topics, link: link.slice(0, 300),
    been: String(o.been ?? "").trim().slice(0, 160), pitch: String(o.pitch ?? "").trim().slice(0, 160),
    len: o.len === 30 ? 30 : 20, per_week: Math.min(5, Math.max(1, Math.round(Number(o.perWeek) || 3))), hours, updated_at: new Date().toISOString(),
  };
  const { error } = await v.supabase.from("peer_offers").upsert(row);
  if (error) return { error: "Could not save. Try again." };
  revalidatePath("/unstuck/owners");
  return { ok: true };
}
