"use server";

import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/hub";
import { createPost } from "@/app/(hub)/actions";
import { sendMessage } from "@/app/(hub)/actions";
import { askIntro } from "@/app/(hub)/network-actions";
import { mapleMatch, matchKey, mapleMissing } from "@/lib/maple-server";
import { draftMessage, requestTitle } from "@/lib/maple-match-shared";
import { TOPICS, isTopic } from "@/lib/unstuck";
import type { MaplePerson } from "@/supabase/functions/_shared/maple-rules";

/**
 * Update 83 (feedback round 4): what Maple does after it answers.
 *  - "Good match" / "Not a match" on each suggested person (Maple learns from it for that request).
 *  - Ask the community: a structured help request, posted as a question with a status, and a note to matched members.
 *  - Get human help: 3 to 5 matched members or Advisors, each with a private message Maple drafts for the member to check.
 */

const NOT_READY = "This is almost ready. Please try again later.";
const uuidOk = (s: string) => /^[0-9a-f-]{36}$/i.test(s);

/** "Good match" (true), "Not a match" (false) or take the mark off (null) for one person suggested for a request. */
export async function rateMatch(personId: string, q: string, good: boolean | null): Promise<{ ok?: true; error?: string }> {
  const { supabase, userId } = await getViewer();
  if (!userId) return { error: "Please sign in." };
  if (!uuidOk(personId)) return { error: "That member wasn’t found." };
  const key = matchKey(q);
  const r = good === null
    ? await supabase.from("maple_match_feedback").delete().eq("user_id", userId).eq("person_id", personId).eq("query", key)
    : await supabase.from("maple_match_feedback").upsert({ user_id: userId, person_id: personId, query: key, good }, { onConflict: "user_id,person_id,query" });
  if (r.error) return { error: mapleMissing(r.error.message) ? NOT_READY : "That didn’t save. Try again." };
  return { ok: true };
}

export type HelpPerson = MaplePerson & { draft: string; connected: boolean; via: { id: string; name: string } | null };

/** Get human help: the people Maple would suggest, privately, with a first message to check before sending. */
export async function humanHelp(q: string): Promise<{ people?: HelpPerson[]; left?: number; error?: string }> {
  const { supabase, userId } = await getViewer();
  if (!userId) return { error: "Please sign in." };
  const question = String(q ?? "").replace(/\s+/g, " ").trim().slice(0, 600);
  if (question.length < 3) return { error: "Tell Maple what you need help with first." };
  const found = await mapleMatch(supabase, userId, question, 5);
  if (found === null) return { error: NOT_READY };
  const people = await Promise.all(found.map(async (p) => {
    const [{ data: conn }, { data: mutual }] = await Promise.all([
      supabase.rpc("is_connected", { other: p.id }),
      supabase.rpc("mutual_connection_list", { other: p.id }),
    ]);
    const via = ((mutual ?? []) as { id: string; full_name: string | null }[])[0];
    const first = String(p.name).split(/\s+/)[0] ?? "";
    return { ...p, draft: draftMessage(first, question, p.why ?? ""), connected: conn === true, via: via ? { id: via.id, name: via.full_name || "a shared connection" } : null };
  }));
  const { count } = await supabase.from("help_contacts").select("to_id", { count: "exact", head: true }).eq("user_id", userId).gte("created_at", new Date(Date.now() - 86_400_000).toISOString());
  return { people, left: Math.max(0, 5 - (count ?? 0)) };
}

/** Sends the private message the member checked. At most 5 new people a day from Maple, and only where messages are allowed. */
export async function sendHelpMessage(toId: string, text: string): Promise<{ ok?: true; error?: string; intro?: boolean }> {
  const { supabase, userId } = await getViewer();
  if (!userId) return { error: "Please sign in." };
  if (!uuidOk(toId)) return { error: "That member wasn’t found." };
  const body = String(text ?? "").trim();
  if (body.length < 10) return { error: "Write a short message first." };
  if (body.length > 1500) return { error: "Keep the message under 1,500 characters." };
  const { data: ok, error } = await supabase.rpc("help_contact_take", { p_to: toId });
  if (error) return { error: mapleMissing(error.message) ? NOT_READY : "That didn’t send. Try again." };
  if (ok !== true) return { error: "You’ve reached today’s limit of 5 new people from Maple. Try again tomorrow, or ask the community." };
  try {
    const r = await sendMessage(toId, body);
    if (r && "error" in r && r.error) return { error: r.error };
    if (r && "held" in r) return { ok: true };
  } catch (e) {
    const m = (e as Error).message;
    return { error: m.includes("connected") || m.includes("connections") ? "You’re not connected yet, so a private message isn’t possible. Request a warm introduction instead." : m, intro: true };
  }
  return { ok: true };
}

/** Request a warm introduction through a shared connection, with the member's note. */
export async function helpIntro(viaId: string, targetId: string, note: string) {
  if (!uuidOk(viaId) || !uuidOk(targetId)) return { error: "That member wasn’t found." };
  return askIntro(viaId, targetId, note);
}

export type HelpDraft = { title: string; question: string; topic: string; place: string; timing: string; need: string };

/** The editable preview Maple fills in for Ask the community. */
export async function helpRequestDraft(q: string): Promise<{ draft?: HelpDraft; error?: string }> {
  const { supabase, userId, profile } = await getViewer();
  if (!userId) return { error: "Please sign in." };
  const question = String(q ?? "").replace(/\s+/g, " ").trim().slice(0, 600);
  const t = question.toLowerCase();
  const topic = (
    /tax|gst|hst|bookkeep|account|cpa|payroll/.test(t) ? "tax" : /law|legal|contract|lease|permit|licen/.test(t) ? "legal"
      : /grant|loan|fund|cash|financ|price|pricing/.test(t) ? "financing" : /market|customer|client|sales|social|seo|brand|review/.test(t) ? "marketing"
      : /hire|hiring|staff|employee|recruit|\bhr\b/.test(t) ? "hr" : /\bai\b|automat|software|chatgpt|tech/.test(t) ? "ai"
      : /export|import|trade|customs|ship/.test(t) ? "export" : /sustain|esg|green/.test(t) ? "esg" : ""
  );
  void supabase;
  return { draft: { title: requestTitle(question), question, topic, place: String(profile?.location ?? ""), timing: "", need: "" } };
}

const TIMING: Record<string, string> = { asap: "As soon as possible", week: "This week", month: "This month", flexible: "I’m flexible" };

/** Posts the help request as a question in the feed, with its status, and tells up to 5 matched members. */
export async function postHelpRequest(d: HelpDraft, human: string): Promise<{ ok?: true; postId?: string; notified?: number; held?: boolean; error?: string }> {
  const { supabase, userId } = await getViewer();
  if (!userId) return { error: "Please sign in." };
  const title = String(d.title ?? "").trim().slice(0, 120);
  const need = String(d.need ?? "").trim().slice(0, 1500);
  const question = String(d.question ?? "").trim().slice(0, 600);
  const place = String(d.place ?? "").trim().slice(0, 100);
  const timing = TIMING[d.timing] ? d.timing : "";
  const topic = isTopic(d.topic) ? d.topic : "";
  if (title.length < 6) return { error: "Add a short title that says what you need." };
  if (!need && !question) return { error: "Say what help you need." };
  const lines = [
    need || question,
    " ",
    place && `📍 Where: ${place}`,
    timing && `🕒 When: ${TIMING[timing]}`,
    topic && `🏷️ Topic: ${TOPICS.find((x) => x.key === topic)?.label}`,
  ].filter((x): x is string => typeof x === "string" && x !== "");
  const body = lines.join("\n").replace(/\n \n/g, "\n\n").trim();

  const form = new FormData();
  form.set("kind", "question");
  form.set("title", title);
  form.set("body", body);
  form.set("visibility", "public");
  form.set("human", String(human ?? ""));
  if (topic) form.set("topic", topic);
  const r = await createPost({}, form);
  if (r.error) return { error: r.error };
  if (r.held) return { ok: true, held: true };
  // the post just made (createPost doesn't return its id)
  const since = new Date(Date.now() - 120_000).toISOString();
  const { data: post } = await supabase.from("posts").select("id").eq("author_id", userId).eq("title", title).gte("created_at", since).order("created_at", { ascending: false }).limit(1).maybeSingle();
  const postId = (post as { id?: string } | null)?.id;
  if (!postId) return { ok: true };
  const ins = await supabase.from("help_requests").insert({ user_id: userId, post_id: postId, question, topic, place, timing }).select("id").maybeSingle();
  let notified = 0;
  const reqId = (ins.data as { id?: string } | null)?.id;
  if (reqId) {
    const people = await mapleMatch(supabase, userId, `${question} ${need} ${title}`, 5);
    if (people?.length) {
      const { data: n } = await supabase.rpc("help_request_notify", { p_request: reqId, p_members: people.map((p) => p.id) });
      notified = typeof n === "number" ? n : 0;
    }
  }
  revalidatePath("/", "layout");
  return { ok: true, postId, notified };
}

/** Open, In discussion or Resolved: only the member who asked can change it. */
export async function setHelpStatus(postId: string, status: string): Promise<{ ok?: true; error?: string }> {
  const { supabase, userId } = await getViewer();
  if (!userId) return { error: "Please sign in." };
  if (!uuidOk(postId) || !["open", "discussion", "resolved"].includes(status)) return { error: "Choose a status." };
  const { data, error } = await supabase.from("help_requests").update({ status, updated_at: new Date().toISOString() }).eq("post_id", postId).eq("user_id", userId).select("post_id");
  if (error) return { error: mapleMissing(error.message) ? NOT_READY : "That didn’t save. Try again." };
  if (!data?.length) return { error: "Only the member who asked can change this." };
  revalidatePath(`/posts/${postId}`);
  return { ok: true };
}

export type MyRequest = { post_id: string; title: string; status: string; replies: number; created_at: string; last: { name: string; text: string } | null };

/** The member's help requests with their replies, shown back inside Maple. */
export async function myHelpRequests(): Promise<{ list?: MyRequest[]; error?: string }> {
  const { supabase, userId } = await getViewer();
  if (!userId) return { error: "Please sign in." };
  const { data, error } = await supabase.from("help_requests").select("post_id, status, created_at, post:posts(title)").eq("user_id", userId).order("created_at", { ascending: false }).limit(5);
  if (error) return { list: [] };
  const rows = (data ?? []) as unknown as { post_id: string; status: string; created_at: string; post: { title: string | null } | null }[];
  const list = await Promise.all(rows.map(async (r) => {
    const { data: cs, count } = await supabase.from("comments").select("body, author:profiles!comments_author_id_fkey(full_name)", { count: "exact" }).eq("post_id", r.post_id).order("created_at", { ascending: false }).limit(1);
    const c = ((cs ?? []) as unknown as { body: string; author: { full_name: string | null } | null }[])[0];
    return { post_id: r.post_id, title: r.post?.title || "Your request", status: r.status, replies: count ?? 0, created_at: r.created_at, last: c ? { name: c.author?.full_name || "A member", text: c.body.slice(0, 140) } : null };
  }));
  return { list };
}
