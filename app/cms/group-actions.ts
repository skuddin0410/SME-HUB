"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { requireCms, isUuid, cleanSearch } from "@/lib/cms";
import { flashUrl, friendlyDbError } from "@/lib/cms-flash";
import { groupInviteEmail, parseEmails, readGroupForm } from "@/lib/cms-groups";
import { bulkIds } from "@/lib/cms-business-status";
import { siteUrl } from "@/lib/courses-mail";
import { sendEmail } from "@/lib/email/send";

/**
 * CMS Phase 6c (Dec 9, SK): group tools. Every change goes through the team member's own session (the database's
 * rules apply) and is written to the activity log. Moderators and admins use them; only admins transfer a group.
 */

export type GroupFormState = { error?: string; fields?: Record<string, string> };
type Db = Awaited<ReturnType<typeof requireCms>>["supabase"];

const mediaPrefix = () => `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/media/`;

async function log(supabase: Db, action: string, entity: string, entityId: string, data: Record<string, unknown> = {}) {
  await supabase.rpc("cms_log", { p_action: action, p_entity: entity, p_entity_id: entityId, p_data: data });
  revalidatePath("/", "layout");
}

/** Back to the page the team member was on, with a message in the banner. */
async function back(message: string, tone: "error" | "ok" = "error"): Promise<never> {
  const h = await headers();
  redirect(flashUrl(h.get("referer"), h.get("host"), message, tone));
}

/** The Details tab: name, type, description, rules, cover and how people join. */
export async function cmsSaveGroup(groupId: string, _prev: GroupFormState, form: FormData): Promise<GroupFormState> {
  if (!isUuid(groupId)) return { error: "That group could not be found. Reload the page." };
  const { supabase } = await requireCms("posts");
  const [{ data: s }, { data: cur }] = await Promise.all([
    supabase.from("group_settings").select("types").maybeSingle(),
    supabase.from("groups").select("category").eq("id", groupId).maybeSingle(),
  ]);
  const types = [...((s as { types: string[] } | null)?.types ?? []), (cur as { category: string } | null)?.category ?? ""].filter(Boolean);
  const read = readGroupForm(form, mediaPrefix(), types);
  if ("fields" in read) return { error: "Check the highlighted fields.", fields: read.fields };
  const res = await supabase.from("groups").update(read.ok).eq("id", groupId).select("id");
  if (res.error) return { error: friendlyDbError(res.error) };
  if (!res.data?.length) return { error: "That group no longer exists, or you can't change it." };
  await log(supabase, "group.edit", "groups", groupId, { name: read.ok.name });
  return {};
}

/** Member search for "Add a member" (moderators can use it, unlike the content search). */
export async function cmsFindPeople(q: string): Promise<{ id: string; full_name: string; headline: string; avatar_url: string | null }[]> {
  const term = cleanSearch(q);
  if (term.length < 2) return [];
  const { supabase } = await requireCms("posts");
  const { data } = await supabase.from("profiles").select("id, full_name, headline, avatar_url").eq("status", "active").ilike("full_name", `%${term}%`).order("full_name").limit(8);
  return ((data ?? []) as { id: string; full_name: string; headline: string | null; avatar_url: string | null }[]).map((p) => ({ ...p, headline: p.headline ?? "" }));
}

export async function cmsAddGroupMember(groupId: string, memberId: string): Promise<{ error?: string; ok?: string }> {
  if (!isUuid(groupId) || !isUuid(memberId)) return { error: "That member could not be found." };
  const { supabase } = await requireCms("posts");
  const { data, error } = await supabase.rpc("cms_add_group_member", { p_group: groupId, p_user: memberId });
  if (error) return { error: friendlyDbError(error) };
  if (!data) return { ok: "They're already in the group." };
  await log(supabase, "group.add_member", "group_members", `${groupId}:${memberId}`);
  return { ok: "Added. They got a notification." };
}

export async function cmsSetGroupMemberRole(groupId: string, memberId: string, role: "member" | "moderator") {
  if (!isUuid(groupId) || !isUuid(memberId)) return back("That member could not be found.");
  const { supabase } = await requireCms("posts");
  const { data, error } = await supabase.from("group_members").update({ role }).eq("group_id", groupId).eq("user_id", memberId).neq("role", "admin").select("user_id");
  if (error) return back(friendlyDbError(error));
  if (!data?.length) return back("Nothing changed. The owner's role changes only when the group is transferred.");
  await log(supabase, role === "moderator" ? "group.make_moderator" : "group.remove_moderator", "group_members", `${groupId}:${memberId}`);
}

/** Let in or decline someone who asked to join. */
export async function cmsDecideJoin(groupId: string, memberId: string, approve: boolean) {
  if (!isUuid(groupId) || !isUuid(memberId)) return back("That request could not be found.");
  const { supabase } = await requireCms("posts");
  const { error } = await supabase.rpc("decide_group_request", { p_group: groupId, p_user: memberId, p_approve: approve });
  if (error) return back(friendlyDbError(error));
  await log(supabase, approve ? "group.approve_request" : "group.decline_request", "group_members", `${groupId}:${memberId}`);
  return back(approve ? "Let in. They're a member now." : "Request declined.", "ok");
}

export type InviteState = { error?: string; ok?: string };

async function sendInvites(supabase: Db, groupId: string, emails: string[]) {
  const [{ data: g }, { data: me }] = await Promise.all([
    supabase.from("groups").select("name, description").eq("id", groupId).maybeSingle(),
    supabase.auth.getUser().then(async ({ data }) => supabase.from("profiles").select("full_name").eq("id", data.user?.id ?? "").maybeSingle()),
  ]);
  const group = g as { name: string; description: string | null } | null;
  if (!group) return 0;
  const msg = groupInviteEmail({
    group: group.name, description: group.description ?? "",
    inviter: (me as { full_name: string } | null)?.full_name?.trim() || "The SMB Circle team",
    url: `${siteUrl()}/auth/sign-up`,
  });
  let sent = 0;
  for (const to of emails) {
    try {
      await sendEmail({ ...msg, from: "community", to, idempotencyKey: `group-invite-${groupId}-${to}-${new Date().toISOString().slice(0, 13)}` });
      sent++;
    } catch (e) {
      console.error("group invite email:", (e as Error).message);
    }
  }
  return sent;
}

/** "Invite by email": members get an invitation in SMB Circle; anyone else gets an email to join. */
export async function cmsInviteByEmail(groupId: string, _prev: InviteState, form: FormData): Promise<InviteState> {
  if (!isUuid(groupId)) return { error: "That group could not be found. Reload the page." };
  const { ok, bad } = parseEmails(String(form.get("emails") ?? ""));
  if (bad.length) return { error: `These don't look like email addresses: ${bad.slice(0, 5).join(", ")}` };
  if (!ok.length) return { error: "Add at least one email address." };
  if (ok.length > 50) return { error: "Send up to 50 invitations at a time." };
  const { supabase } = await requireCms("posts");
  const { data, error } = await supabase.rpc("cms_group_invite_emails", { p_group: groupId, p_emails: ok });
  if (error) return { error: friendlyDbError(error) };
  const r = data as { invited: number; already: number; emailed: string[]; pending: string[] };
  const sent = await sendInvites(supabase, groupId, r.emailed);
  await log(supabase, "group.invite_email", "groups", groupId, { invited: r.invited, emailed: r.emailed.length });
  const parts = [
    r.invited ? `${r.invited} ${r.invited === 1 ? "member" : "members"} invited in SMB Circle` : "",
    r.emailed.length ? `${sent} ${sent === 1 ? "email" : "emails"} sent to people not on SMB Circle yet` : "",
    r.already ? `${r.already} already in the group` : "",
    r.pending.length ? `${r.pending.length} already invited by email (use Send again)` : "",
  ].filter(Boolean);
  if (sent < r.emailed.length) return { error: `${parts.join(". ")}. ${r.emailed.length - sent} could not be emailed; try Send again later.` };
  return { ok: `${parts.join(". ")}.` };
}

export async function cmsResendEmailInvite(groupId: string, inviteId: string) {
  if (!isUuid(groupId) || !isUuid(inviteId)) return back("That invitation could not be found.");
  const { supabase } = await requireCms("posts");
  const { data, error } = await supabase.from("group_email_invites").update({ sent_at: new Date().toISOString() }).eq("id", inviteId).eq("group_id", groupId).select("email");
  if (error) return back(friendlyDbError(error));
  const email = (data?.[0] as { email: string } | undefined)?.email;
  if (!email) return back("That invitation is gone. They may have joined already.");
  const sent = await sendInvites(supabase, groupId, [email]);
  if (!sent) return back("The email couldn't be sent. Try again in a few minutes.");
  await log(supabase, "group.invite_resend", "groups", groupId, { email });
  return back(`Invitation sent again to ${email}.`, "ok");
}

export async function cmsCancelEmailInvite(groupId: string, inviteId: string) {
  if (!isUuid(groupId) || !isUuid(inviteId)) return back("That invitation could not be found.");
  const { supabase } = await requireCms("posts");
  const { data, error } = await supabase.from("group_email_invites").delete().eq("id", inviteId).eq("group_id", groupId).select("email");
  if (error) return back(friendlyDbError(error));
  if (!data?.length) return back("That invitation is gone already.");
  await log(supabase, "group.invite_cancel", "groups", groupId, { email: (data[0] as { email: string }).email });
}

/** Posts tab: move the ticked posts to another group. */
export async function cmsMoveGroupPosts(form: FormData) {
  const ids = bulkIds(form.getAll("ids"));
  const to = String(form.get("to") ?? "");
  if (!ids.length) return back("Tick at least one post first.");
  if (!isUuid(to)) return back("Choose the group to move them to.");
  const { supabase } = await requireCms("posts");
  const { data, error } = await supabase.rpc("cms_move_posts", { p_ids: ids, p_to: to });
  if (error) return back(friendlyDbError(error));
  const n = Number(data ?? 0);
  for (const id of ids) await supabase.rpc("cms_log", { p_action: "post.move_group", p_entity: "posts", p_entity_id: id, p_data: { to } });
  revalidatePath("/", "layout");
  return back(`${n} ${n === 1 ? "post" : "posts"} moved. The authors got a notification.`, "ok");
}

/** Owner and status tab: make another member the owner (admins only). */
export async function cmsTransferGroup(groupId: string, form: FormData) {
  const to = String(form.get("to") ?? "");
  if (!isUuid(groupId) || !isUuid(to)) return back("Choose the new owner first.");
  const { supabase } = await requireCms("admin");
  const { error } = await supabase.rpc("cms_transfer_group", { p_group: groupId, p_user: to });
  if (error) return back(friendlyDbError(error));
  await log(supabase, "group.transfer", "groups", groupId, { to });
  return back("Ownership transferred. Both of them got a notification.", "ok");
}
