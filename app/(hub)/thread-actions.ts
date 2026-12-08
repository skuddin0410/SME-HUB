"use server";
import { isTopic } from "@/lib/unstuck";
import { advisorLibrary } from "@/lib/threads";

import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/hub";

/** Update 42: replies, Helpful votes and host requests. The database checks every rule again. */

type Done = { ok?: boolean; error?: string; held?: boolean };
const isId = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

export async function replyToThread(threadId: string, body: string, parentId: string | null = null, promo: Record<string, string> | null = null, topic: string | null = null): Promise<Done> {
  const v = await getViewer();
  if (!v.userId) return { error: "Sign in to reply." };
  if (!isId(threadId) || (parentId !== null && !isId(parentId))) return { error: "This thread has ended." };
  const text = String(body ?? "").trim().slice(0, 2000);
  if (!text) return { error: "Write your reply first." };
  // Update 75: a Friday promotion's fields (the database checks each one again)
  const clean = promo ? Object.fromEntries(Object.entries(promo).filter(([k, x]) => ["does", "helps", "offer", "where", "cta", "link", "ends"].includes(k) && typeof x === "string" && x.trim()).map(([k, x]) => [k, x.trim().slice(0, k === "link" ? 300 : 200)])) : null;
  // p_promo only when there is one, so replies keep working on a database without migration 0105
  const args = { p_thread: threadId, p_body: text, p_parent: parentId, ...(clean && Object.keys(clean).length ? { p_promo: clean } : {}) };
  const { data, error } = await v.supabase.rpc("thread_reply", args);
  if (error) return { error: error.message };
  revalidatePath("/thread/[id]", "page");
  const d = data as { held?: boolean; blocked?: boolean } | null;
  // Update 76: stopped by the content rules (the member also sees the warning window)
  if (d?.blocked) return { error: "safety: This wasn’t shared. It breaks SMB Circle’s community rules." };
  // Update 83 (migration 0118): an Ask an Advisor question carries its topic, so the right Advisors hear about it
  if (!d?.held && !parentId && isTopic(topic)) {
    const { data: mine } = await v.supabase.from("thread_replies").select("id").eq("thread_id", threadId).eq("author_id", v.userId).is("parent_id", null).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (mine) await v.supabase.rpc("set_reply_topic", { p_reply: (mine as { id: string }).id, p_topic: topic });
  }
  return d?.held ? { held: true } : { ok: true };
}

/** Update 83: earlier Ask an Advisor answers that look like the question being typed (shown before it is posted). */
export async function similarAnswers(q: string): Promise<{ id: string; thread_id: string; question: string; advisor: string; field: string }[]> {
  const text = String(q ?? "").trim().slice(0, 300);
  if (text.length < 12) return [];
  const v = await getViewer();
  const L = await advisorLibrary(v.supabase, { q: text, limit: 3 }).catch(() => []);
  return L.map((x) => ({ id: x.id, thread_id: x.thread_id, question: x.question.slice(0, 160), advisor: x.answer.advisor?.full_name ?? "An SMB Circle Advisor", field: x.answer.field }));
}

export async function voteReply(replyId: string, on: boolean): Promise<Done & { n?: number }> {
  const v = await getViewer();
  if (!v.userId) return { error: "Sign in to vote." };
  if (!isId(replyId)) return { error: "That reply isn’t here any more." };
  const { data, error } = await v.supabase.rpc("thread_vote", { p_reply: replyId, p_on: !!on });
  if (error) return { error: "That didn’t save. Try again." };
  return { ok: true, n: data as number };
}

/** "I'd like to host": goes to the team's Moderation area. */
export async function requestHost(): Promise<Done & { already?: boolean }> {
  const v = await getViewer();
  if (!v.userId) return { error: "Sign in to offer to host." };
  const { data, error } = await v.supabase.rpc("request_host");
  if (error) return { error: "That didn’t send. Try again." };
  revalidatePath("/moderation");
  return { ok: true, already: data === "already" };
}

/** The team: make the member the host of a public group, or decline. */
export async function decideHost(requestId: string, groupId: string | null, approve: boolean): Promise<Done> {
  const v = await getViewer();
  if (!v.userId || !v.isStaff || !isId(requestId) || (approve && !isId(groupId))) return { error: approve ? "Choose a public group." : "Not allowed." };
  const { error } = await v.supabase.rpc("host_decide", { p_request: requestId, p_group: approve ? groupId : null, p_approve: approve });
  if (error) return { error: error.message.includes("Choose") ? "Choose a public group." : error.message.includes("already") ? "Someone on the team already decided this one." : "That didn’t save. Try again." };
  revalidatePath("/moderation");
  revalidatePath("/groups", "layout");
  return { ok: true };
}

/** Update 75: follow a discussion to hear about new replies. */
export async function followThread(threadId: string, on: boolean): Promise<Done> {
  const v = await getViewer();
  if (!v.userId) return { error: "Sign in to follow." };
  if (!isId(threadId)) return { error: "This thread has ended." };
  const { error } = await v.supabase.rpc("thread_follow", { p_thread: threadId, p_on: !!on });
  return error ? { error: "That didn’t save. Try again." } : { ok: true };
}

/** Update 75: the member who asked marks an Advisor's answer as the one that solved it. */
export async function solveAnswer(answerId: string, on: boolean): Promise<Done> {
  const v = await getViewer();
  if (!v.userId) return { error: "Sign in first." };
  if (!isId(answerId)) return { error: "That answer isn’t here any more." };
  const { error } = await v.supabase.rpc("thread_solve", { p_answer: answerId, p_on: !!on });
  if (error) return { error: error.message.includes("Only") ? "Only the member who asked can mark an answer as solved." : "That didn’t save. Try again." };
  revalidatePath("/thread/[id]", "page");
  return { ok: true };
}
