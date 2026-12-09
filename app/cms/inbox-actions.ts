"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { requireCms, isUuid } from "@/lib/cms";
import { flashPath, flashUrl, friendlyDbError } from "@/lib/cms-flash";
import { replyEmail } from "@/lib/cms-inbox-team";
import { topicInbox, topicLabel } from "@/lib/contact";
import { sendEmail } from "@/lib/email/send";
import type { Sender } from "@/lib/email/senders";

/**
 * CMS Phase 6b (Dec 9, SK): Inbox teamwork. Assign contact messages, held items and reports; reply to a contact
 * message from the CMS (emailed from support@, kept in the message's history); notes; saved replies.
 */

export type InboxState = { error?: string; fields?: Record<string, string> };
type Db = Awaited<ReturnType<typeof requireCms>>["supabase"];
const TABLE = { contact: "contact_messages", held: "held_items", report: "reports" } as const;
export type InboxKind = keyof typeof TABLE;

async function back(message: string, tone: "error" | "ok" = "error"): Promise<never> {
  const h = await headers();
  redirect(flashUrl(h.get("referer"), h.get("host"), message, tone));
}
async function log(supabase: Db, action: string, entity: string, id: string, data: Record<string, unknown> = {}) {
  await supabase.rpc("cms_log", { p_action: action, p_entity: entity, p_entity_id: id, p_data: data });
}
const contactPath = (id: string) => `/cms/settings/contact/${id}`;

/** Gives an inbox item to a team member, or to nobody (assignee ""). */
export async function cmsAssign(kind: InboxKind, itemId: string, assignee: string): Promise<{ error?: string }> {
  if (!(kind in TABLE) || !isUuid(itemId) || (assignee && !isUuid(assignee))) return { error: "That item could not be found. Reload the page." };
  const { supabase, userId } = await requireCms("inbox");
  const { data, error } = await supabase.from(TABLE[kind]).update({ assigned_to: assignee || null }).eq("id", itemId).select("id");
  if (error) return { error: friendlyDbError(error) };
  if (!data?.length) return { error: "Nothing changed. It may already be gone." };
  if (kind === "contact") {
    const { data: who } = assignee ? await supabase.from("profiles").select("full_name").eq("id", assignee).maybeSingle() : { data: null };
    await supabase.from("contact_events").insert({ message_id: itemId, actor_id: userId, kind: "assign", body: assignee ? ((who as { full_name: string } | null)?.full_name ?? "a team member") : "" });
  }
  await log(supabase, `${kind}.assign`, TABLE[kind], itemId, { to: assignee || null });
  revalidatePath("/cms", "layout");
  return {};
}

const SENDER: Record<string, Sender> = { plans: "billing", listing: "business" };

/** Sends a reply to the person who wrote, from support@ with the topic's inbox as the reply address. */
export async function cmsContactReply(messageId: string, _prev: InboxState, form: FormData): Promise<InboxState> {
  if (!isUuid(messageId)) return { error: "That message could not be found. Reload the page." };
  const body = String(form.get("body") ?? "").replace(/\r\n/g, "\n").trim();
  if (!body) return { error: "Write your reply first.", fields: { body: "Write your reply first." } };
  if (body.length > 6000) return { error: "The reply can be at most 6,000 characters.", fields: { body: "Shorten the reply." } };
  const handled = form.get("handled") === "on";
  const template = String(form.get("template") ?? "");
  const { supabase, userId } = await requireCms("inbox");
  const { data: m } = await supabase.from("contact_messages").select("id, name, email, topic, message, handled_at").eq("id", messageId).maybeSingle();
  if (!m) return { error: "That message could not be found. Reload the page." };
  const msg = m as { id: string; name: string; email: string; topic: string; message: string; handled_at: string | null };
  const email = replyEmail(body, { name: msg.name, message: msg.message, topicLabel: topicLabel(msg.topic) });
  try {
    await sendEmail({ ...email, from: SENDER[msg.topic] ?? "hello", to: msg.email, replyTo: topicInbox(msg.topic), idempotencyKey: `contact-reply-${messageId}-${Buffer.from(body).toString("base64").slice(0, 40)}` });
  } catch (e) {
    console.error("contact reply:", e);
    return { error: "The email couldn't be sent. Try again in a moment; nothing was saved." };
  }
  await supabase.from("contact_events").insert({ message_id: messageId, actor_id: userId, kind: "reply", body });
  if (handled && !msg.handled_at) {
    await supabase.from("contact_messages").update({ handled_at: new Date().toISOString() }).eq("id", messageId);
    await supabase.from("contact_events").insert({ message_id: messageId, actor_id: userId, kind: "handled" });
  }
  if (isUuid(template)) await supabase.rpc("saved_reply_used", { p_id: template });
  await log(supabase, "contact.reply", "contact_messages", messageId, { name: msg.name });
  revalidatePath("/cms", "layout");
  redirect(flashPath(contactPath(messageId), `Reply sent to ${msg.email}.${handled ? " Marked as handled." : ""}`));
}

/** An internal note (only the team sees it). */
export async function cmsContactNote(messageId: string, _prev: InboxState, form: FormData): Promise<InboxState> {
  if (!isUuid(messageId)) return { error: "That message could not be found. Reload the page." };
  const body = String(form.get("body") ?? "").trim();
  if (!body) return { error: "Write the note first.", fields: { body: "Write the note first." } };
  if (body.length > 4000) return { error: "A note can be at most 4,000 characters." };
  const { supabase, userId } = await requireCms("inbox");
  const { error } = await supabase.from("contact_events").insert({ message_id: messageId, actor_id: userId, kind: "note", body });
  if (error) return { error: friendlyDbError(error) };
  redirect(flashPath(contactPath(messageId), "Note saved. Only the team sees it."));
}

/** Handled, or open again. */
export async function cmsContactHandled(messageId: string, handled: boolean) {
  if (!isUuid(messageId)) return back("That message could not be found. Reload the page.");
  const { supabase, userId } = await requireCms("inbox");
  const { data, error } = await supabase.from("contact_messages").update({ handled_at: handled ? new Date().toISOString() : null }).eq("id", messageId).select("id");
  if (error) return back(friendlyDbError(error));
  if (!data?.length) return back("Nothing changed. The message may already be gone.");
  await supabase.from("contact_events").insert({ message_id: messageId, actor_id: userId, kind: handled ? "handled" : "reopened" });
  await log(supabase, handled ? "contact.handled" : "contact.reopen", "contact_messages", messageId);
  revalidatePath("/cms", "layout");
  return back(handled ? "Marked as handled." : "Open again.", "ok");
}

// ---------- saved replies ----------
export async function cmsSaveReply(replyId: string | null, _prev: InboxState, form: FormData): Promise<InboxState> {
  if (replyId !== null && !isUuid(replyId)) return { error: "That saved reply could not be found. Reload the page." };
  const title = String(form.get("title") ?? "").replace(/\s+/g, " ").trim();
  const topic = String(form.get("topic") ?? "").trim();
  const body = String(form.get("body") ?? "").replace(/\r\n/g, "\n").trim();
  const fields: Record<string, string> = {};
  if (!title) fields.title = "Give it a name the team will recognise.";
  else if (title.length > 80) fields.title = "The name can be at most 80 characters.";
  if (!body) fields.body = "Write the reply.";
  else if (body.length > 4000) fields.body = "The reply can be at most 4,000 characters.";
  if (topic.length > 40) fields.topic = "Choose a topic.";
  if (Object.keys(fields).length) return { error: "Check the highlighted fields.", fields };
  const { supabase, userId } = await requireCms("inbox");
  const row = { title, topic, body, updated_at: new Date().toISOString() };
  const res = replyId === null
    ? await supabase.from("saved_replies").insert({ ...row, created_by: userId }).select("id").single()
    : await supabase.from("saved_replies").update(row).eq("id", replyId).select("id").maybeSingle();
  if (res.error) return { error: friendlyDbError(res.error) };
  if (!res.data) return { error: "That saved reply no longer exists." };
  const id = (res.data as { id: string }).id;
  await log(supabase, replyId === null ? "saved_reply.create" : "saved_reply.update", "saved_replies", id, { name: title });
  redirect(flashPath(`/cms/settings/saved-replies?id=${id}`, "Saved. Everyone on the team can use it now."));
}

export async function cmsDeleteReply(replyId: string) {
  if (!isUuid(replyId)) return back("That saved reply could not be found. Reload the page.");
  const { supabase } = await requireCms("inbox");
  const { data, error } = await supabase.from("saved_replies").delete().eq("id", replyId).select("id, title");
  if (error) return back(friendlyDbError(error));
  if (!data?.length) return back("Nothing changed. It may already be gone.");
  await log(supabase, "saved_reply.delete", "saved_replies", replyId, { name: (data[0] as { title: string }).title });
  redirect(flashPath("/cms/settings/saved-replies", "Saved reply deleted."));
}
