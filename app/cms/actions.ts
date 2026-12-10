"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { requireCms, isUuid, cleanSearch } from "@/lib/cms";
import { BULK_FROM, bulkIds } from "@/lib/cms-business-status";
import { slugify } from "@/lib/hub";
import { flashPath, flashUrl, friendlyDbError, UNDO_PARAM } from "@/lib/cms-flash";
import { isBulkMemberAction, SUSPEND_REASONS, suspendText } from "@/lib/cms-members";
import { mail, people } from "@/lib/apps/mail";
import { siteUrl } from "@/lib/courses-mail";
import { isTeamRole, type TeamRole } from "@/lib/cms-roles";

// Every CMS change goes through the admin's own session, so the database's security rules apply,
// and each one is written to the activity log (cms_log) with the admin as the actor.

const text = (form: FormData, key: string, max = 500) =>
  String(form.get(key) ?? "")
    .trim()
    .slice(0, max);

function id(value: unknown): string {
  if (!isUuid(value)) throw new CmsError("That item could not be found. Reload the page.");
  return value;
}

/** A message meant for the admin: shown in the banner at the top of the CMS. */
class CmsError extends Error {}

function fail(error: { code?: string; message: string } | null | undefined) {
  if (error) {
    console.error("cms action:", error.code, error.message);
    throw new CmsError(friendlyDbError(error));
  }
}

/** Nothing was changed: it is gone already, or the database refused without an error. */
function changed(rows: unknown[] | null | undefined, what: string) {
  if (!rows?.length) throw new CmsError(`Nothing changed. ${what} may already be gone, or you may not be allowed to change it.`);
}

/** One write that must change a row: an error, or no row, is shown to the admin. */
async function must(query: PromiseLike<{ data: unknown[] | null; error: { code?: string; message: string } | null }>, what: string) {
  const { data, error } = await query;
  fail(error);
  changed(data, what);
}

/**
 * Runs one action. A failure sends the admin back to the page they were on with the message in the banner,
 * instead of throwing (a thrown message is hidden in production and replaces the whole page with an error box).
 */
async function run<T>(fn: () => Promise<T>): Promise<T | void> {
  try {
    return await fn();
  } catch (e) {
    // redirects (sign-in, "back to the list") are not failures
    if (typeof (e as { digest?: unknown })?.digest === "string" && String((e as { digest: string }).digest).startsWith("NEXT_REDIRECT")) throw e;
    if (!(e instanceof CmsError)) console.error("cms action failed:", e);
    const message = e instanceof CmsError ? e.message : "Something went wrong. Try again.";
    const h = await headers();
    redirect(flashUrl(h.get("referer"), h.get("host"), message));
  }
}

async function done(supabase: Awaited<ReturnType<typeof requireCms>>["supabase"], action: string, entity: string, entityId: string, data: Record<string, unknown> = {}) {
  await supabase.rpc("cms_log", { p_action: action, p_entity: entity, p_entity_id: entityId, p_data: data });
  // the CMS and every hub page show the change
  revalidatePath("/", "layout");
}

// ---------- members ----------
const PLANS = ["owner", "plus", "elite", "advisor"];

export async function cmsUpdateMember(memberId: string, form: FormData) {
  return run(async () => {
    id(memberId);
    const { supabase, profile } = await requireCms();
    const update: Record<string, string> = {};
    for (const [field, max] of [
      ["full_name", 80],
      ["headline", 160],
      ["location", 80],
      ["website", 200],
      ["bio", 2000],
    ] as const) {
      if (form.has(field)) update[field] = text(form, field, max);
    }
    const plan = text(form, "member_type");
    const status = text(form, "status");
    const role = text(form, "role");
    if (PLANS.includes(plan)) update.member_type = plan;
    if (["active", "suspended"].includes(status)) {
      if (status === "suspended" && memberId === profile.id) throw new CmsError("You cannot suspend your own account.");
      update.status = status;
    }
    if (["member", "admin"].includes(role) && memberId !== profile.id) update.role = role;
    if (update.website && !/^https?:\/\//i.test(update.website)) update.website = `https://${update.website}`;
    if (Object.keys(update).length === 0) return;
    await must(supabase.from("profiles").update(update).eq("id", memberId).select("id"), "This member");
    await done(supabase, "member.update", "profiles", memberId, { fields: Object.keys(update) });
  });
}

export async function cmsSetMemberStatus(memberId: string, status: "active" | "suspended") {
  return run(async () => {
    id(memberId);
    const { supabase, profile } = await requireCms("members");
    if (memberId === profile.id) throw new CmsError("You cannot suspend your own account.");
    if (status === "active") {
      fail((await supabase.rpc("cms_reactivate", { p_id: memberId })).error);
      await done(supabase, "member.reactivate", "profiles", memberId);
      return;
    }
    fail((await supabase.rpc("cms_suspend", { p_ids: [memberId], p_reason: "", p_note: "" })).error);
    await done(supabase, "member.suspend", "profiles", memberId);
  });
}

/**
 * Dec 9 (SK): suspend one member or many, with a reason and an optional note. The member sees both on their
 * "account suspended" bar and, unless the box is unticked, in the account-suspended email.
 */
export async function cmsSuspendMembers(form: FormData) {
  return run(async () => {
    const ids = bulkIds(form.getAll("ids"));
    if (!ids.length) throw new CmsError("Tick at least one member first.");
    const { supabase, profile } = await requireCms("members");
    if (ids.includes(profile.id)) throw new CmsError("You cannot suspend your own account.");
    const reason = SUSPEND_REASONS.find((r) => r === text(form, "reason", 120)) ?? "";
    const note = text(form, "note", 600);
    const { data, error } = await supabase.rpc("cms_suspend", { p_ids: ids, p_reason: reason, p_note: note });
    fail(error);
    if (form.get("email") === "on") {
      const who = await people(ids);
      const site = siteUrl();
      const why = suspendText(reason, note) || "The SMB Circle team suspended your account.";
      await Promise.all(
        ids.map((m) =>
          mail(
            "account-suspended",
            who.get(m),
            { suspend_until: "the team reactivates it", suspend_reason: why, guidelines_url: `${site}/policies/community-guidelines`, appeal_url: "mailto:notifications@smbcircle.com?subject=Please%20review%20my%20account" },
            { once: `cms-suspended-${m}-${new Date().toISOString().slice(0, 16)}` },
          ),
        ),
      );
    }
    for (const m of ids) await supabase.rpc("cms_log", { p_action: "member.suspend", p_entity: "profiles", p_entity_id: m, p_data: { reason, note } });
    revalidatePath("/", "layout");
    redirect(flashUrl((await headers()).get("referer"), (await headers()).get("host"), `${data ?? 0} ${data === 1 ? "member" : "members"} suspended.`, "ok"));
  });
}

/** Dec 9 (SK): the Members list's bulk bar: change plan, mark or unmark as demo, delete. */
export async function cmsBulkMembers(form: FormData) {
  return run(async () => {
    const act = form.get("act");
    if (!isBulkMemberAction(act) || act === "suspend" || act === "export") throw new CmsError("Choose what to do with the ticked members.");
    const ids = bulkIds(form.getAll("ids"));
    if (!ids.length) throw new CmsError("Tick at least one member first.");
    const { supabase, profile } = await requireCms();
    let n = 0;
    let msg = "";
    if (act === "plan") {
      const plan = text(form, "plan");
      if (!PLANS.includes(plan)) throw new CmsError("Choose a plan first.");
      const { data, error } = await supabase.from("profiles").update({ member_type: plan }).in("id", ids).select("id");
      fail(error);
      n = data?.length ?? 0;
      msg = `Plan changed for ${n} ${n === 1 ? "member" : "members"}.`;
      for (const m of data ?? []) await supabase.rpc("cms_log", { p_action: "member.update", p_entity: "profiles", p_entity_id: m.id, p_data: { fields: ["member_type"], member_type: plan } });
    } else if (act === "demo" || act === "undemo") {
      const { data, error } = await supabase.rpc("cms_set_demo", { p_ids: ids, p_demo: act === "demo" });
      fail(error);
      n = Number(data ?? 0);
      msg = act === "demo" ? `${n} marked as demo.` : `${n} marked as real members.`;
      for (const m of ids) await supabase.rpc("cms_log", { p_action: act === "demo" ? "member.demo" : "member.undemo", p_entity: "profiles", p_entity_id: m, p_data: {} });
    } else if (act === "delete") {
      const skip = ids.filter((m) => m === profile.id);
      for (const m of ids.filter((x) => !skip.includes(x))) {
        const { error } = await supabase.rpc("cms_delete_account", { p_user: m });
        if (!error) n++;
      }
      msg = `${n} ${n === 1 ? "account" : "accounts"} deleted.${skip.length ? " Your own account was skipped." : ""}${n + skip.length < ids.length ? " Some could not be deleted (admins can't be deleted here)." : ""}`;
    }
    revalidatePath("/", "layout");
    const h = await headers();
    redirect(flashUrl(h.get("referer"), h.get("host"), msg, "ok"));
  });
}

/** Dec 9 (SK): the one switch that shows or hides every demo account and its content on the site. */
export async function cmsSetDemoOnSite(show: boolean) {
  return run(async () => {
    const { supabase } = await requireCms();
    fail((await supabase.rpc("cms_set_demo_on_site", { p_show: show })).error);
    await done(supabase, show ? "settings.demo_shown" : "settings.demo_hidden", "hub_settings", "00000000-0000-0000-0000-000000000000", { show });
  });
}

/**
 * Dec 9 (SK): "Send set-up link" for a member who has never signed in (and wasn't added by an import, which has its own
 * link). They get the normal choose-a-password email; at most 3 an hour per member.
 */
export async function cmsSendSetupEmail(memberId: string) {
  return run(async () => {
    id(memberId);
    const { supabase } = await requireCms("members");
    const { data: rows, error } = await supabase.rpc("cms_users", { p_id: memberId, p_limit: 1 });
    fail(error);
    const m = ((rows ?? []) as { email: string; last_sign_in_at: string | null }[])[0];
    if (!m) throw new CmsError("This member couldn't be found.");
    if (m.last_sign_in_at) throw new CmsError("This member has signed in before. They can use “Forgot password” themselves.");
    const { data: ok } = await supabase.rpc("rate_hit", { p_key: `cms-setup:${memberId}`, p_max: 3, p_window: "1 hour" });
    if (ok === false) throw new CmsError("A set-up link was sent 3 times in the last hour. Try again later.");
    const { error: e2 } = await supabase.auth.resetPasswordForEmail(m.email, { redirectTo: `${siteUrl()}/auth/confirm?next=/auth/update-password` });
    if (e2) throw new CmsError("The email couldn't be sent. Try again in a few minutes.");
    await supabase.rpc("cms_log", { p_action: "member.setup_link", p_entity: "profiles", p_entity_id: memberId, p_data: { by: "email" } });
    const h = await headers();
    redirect(flashUrl(h.get("referer"), h.get("host"), `Set-up link sent to ${m.email}.`, "ok"));
  });
}

export async function cmsRemoveAvatar(memberId: string) {
  return run(async () => {
    id(memberId);
    const { supabase } = await requireCms("members");
    await must(supabase.from("profiles").update({ avatar_url: null }).eq("id", memberId).select("id"), "This member");
    await done(supabase, "member.remove_photo", "profiles", memberId);
  });
}

export async function cmsDeleteMember(memberId: string) {
  return run(async () => {
    id(memberId);
    const { supabase } = await requireCms();
    fail((await supabase.rpc("cms_delete_account", { p_user: memberId })).error);
    revalidatePath("/", "layout");
    redirect("/cms/members?deleted=1");
  });
}

// ---------- posts and comments ----------
const KINDS = ["update", "question", "win", "offer", "hiring", "intro"];
const VISIBILITY = ["public", "members", "connections", "private"];

export async function cmsUpdatePost(postId: string, form: FormData) {
  return run(async () => {
    id(postId);
    const { supabase } = await requireCms("posts");
    const update: Record<string, string> = {};
    const body = text(form, "body", 5000);
    if (form.has("body")) {
      if (!body) throw new CmsError("A post cannot be empty.");
      update.body = body;
    }
    if (KINDS.includes(text(form, "kind"))) update.kind = text(form, "kind");
    if (VISIBILITY.includes(text(form, "visibility"))) update.visibility = text(form, "visibility");
    if (Object.keys(update).length === 0) return;
    await must(supabase.from("posts").update(update).eq("id", postId).select("id"), "This post");
    await done(supabase, "post.edit", "posts", postId, { fields: Object.keys(update) });
  });
}

export async function cmsPinPost(postId: string, pin: boolean) {
  return run(async () => {
    id(postId);
    const { supabase } = await requireCms("posts");
    await must(
      supabase
        .from("posts")
        .update({ pinned_at: pin ? new Date().toISOString() : null })
        .eq("id", postId)
        .select("id"),
      "This post",
    );
    await done(supabase, pin ? "post.pin" : "post.unpin", "posts", postId);
  });
}

/** Dec 3 (SK): hide a post from the hub without deleting it (the author keeps it on their own profile), or show it again */
export async function cmsHidePost(postId: string, hide: boolean) {
  return run(async () => {
    id(postId);
    const { supabase } = await requireCms("posts");
    await must(
      supabase
        .from("posts")
        .update({ hidden_at: hide ? new Date().toISOString() : null })
        .eq("id", postId)
        .select("id"),
      "This post",
    );
    await done(supabase, hide ? "post.hide" : "post.unhide", "posts", postId);
  });
}

export async function cmsDeletePost(postId: string, back?: string) {
  return run(async () => {
    id(postId);
    await trashAndOffer("post", [postId], "Post deleted.", back);
  });
}

export async function cmsDeleteComment(commentId: string) {
  return run(async () => {
    id(commentId);
    await trashAndOffer("comment", [commentId], "Comment deleted.");
  });
}

/** Dec 9 (SK): hide or show one comment (the author still sees a hidden one, as with posts). */
export async function cmsHideComment(commentId: string, hide: boolean) {
  return run(async () => {
    id(commentId);
    const { supabase } = await requireCms("posts");
    const { data, error } = await supabase.rpc("cms_hide_comments", { p_ids: [commentId], p_hide: hide });
    fail(error);
    if (!data) throw new CmsError("Nothing changed. The comment may already be gone.");
    await done(supabase, hide ? "comment.hide" : "comment.unhide", "comments", commentId);
  });
}

/** Dec 9 (SK): turn comments off (or on) for one post. */
export async function cmsSetPostComments(postId: string, open: boolean) {
  return run(async () => {
    id(postId);
    const { supabase } = await requireCms("posts");
    await must(supabase.from("posts").update({ comments_closed: !open }).eq("id", postId).select("id"), "This post");
    await done(supabase, open ? "post.comments_on" : "post.comments_off", "posts", postId);
  });
}

/** Dec 9 (SK): the Posts list's bulk bar: Hide, Show, Turn comments off or on, Delete (with Undo). */
export async function cmsBulkPosts(form: FormData) {
  return run(async () => {
    const ids = bulkIds(form.getAll("ids"));
    if (!ids.length) throw new CmsError("Tick at least one post first.");
    const act = String(form.get("act") ?? "");
    if (act === "delete") return trashAndOffer("post", ids, `${ids.length} ${ids.length === 1 ? "post" : "posts"} deleted.`);
    const { supabase } = await requireCms("posts");
    const now = new Date().toISOString();
    const update: Record<string, unknown> | null =
      act === "hide" ? { hidden_at: now } : act === "show" ? { hidden_at: null } : act === "comments_off" ? { comments_closed: true } : act === "comments_on" ? { comments_closed: false } : null;
    if (!update) throw new CmsError("Choose what to do with the ticked posts.");
    const { data, error } = await supabase.from("posts").update(update).in("id", ids).select("id");
    fail(error);
    for (const r of data ?? []) await supabase.rpc("cms_log", { p_action: `post.${act}`, p_entity: "posts", p_entity_id: r.id, p_data: {} });
    revalidatePath("/", "layout");
    const n = data?.length ?? 0;
    const what = { hide: "hidden", show: "shown again", comments_off: "closed to new comments", comments_on: "open to comments again" }[act as "hide"];
    const h = await headers();
    redirect(flashUrl(h.get("referer"), h.get("host"), `${n} ${n === 1 ? "post" : "posts"} ${what}.`, "ok"));
  });
}

/** Dec 9 (SK): the Comments list's bulk bar: Hide, Show, Delete (with Undo). */
export async function cmsBulkComments(form: FormData) {
  return run(async () => {
    const ids = bulkIds(form.getAll("ids"));
    if (!ids.length) throw new CmsError("Tick at least one comment first.");
    const act = String(form.get("act") ?? "");
    if (act === "delete") return trashAndOffer("comment", ids, `${ids.length} ${ids.length === 1 ? "comment" : "comments"} deleted.`);
    if (act !== "hide" && act !== "show") throw new CmsError("Choose what to do with the ticked comments.");
    const { supabase } = await requireCms("posts");
    const { data, error } = await supabase.rpc("cms_hide_comments", { p_ids: ids, p_hide: act === "hide" });
    fail(error);
    for (const c of ids) await supabase.rpc("cms_log", { p_action: act === "hide" ? "comment.hide" : "comment.unhide", p_entity: "comments", p_entity_id: c, p_data: {} });
    revalidatePath("/", "layout");
    const n = Number(data ?? 0);
    const h = await headers();
    redirect(flashUrl(h.get("referer"), h.get("host"), `${n} ${n === 1 ? "comment" : "comments"} ${act === "hide" ? "hidden" : "shown again"}.`, "ok"));
  });
}

/**
 * Dec 9 (SK): every CMS delete of a post, comment, business page or review goes to the trash first, and the page
 * shows "Deleted. Undo" for 10 seconds. The trash is emptied after 30 days.
 */
async function trashAndOffer(entity: "post" | "comment" | "company" | "review", ids: string[], message: string, back?: string) {
  const { supabase } = await requireCms("posts");
  const { data: batch, error } = await supabase.rpc("cms_trash_items", { p_entity: entity, p_ids: ids });
  fail(error);
  const table = { post: "posts", comment: "comments", company: "companies", review: "company_reviews" }[entity];
  for (const x of ids) await supabase.rpc("cms_log", { p_action: `${entity === "company" ? "business" : entity}.delete`, p_entity: table, p_entity_id: x, p_data: { undo: batch } });
  revalidatePath("/", "layout");
  const h = await headers();
  const url = back ? flashPath(back, message) : flashUrl(h.get("referer"), h.get("host"), message, "ok");
  redirect(`${url}&${UNDO_PARAM}=${encodeURIComponent(String(batch))}`);
}

/** "Undo" after a delete: everything deleted in that go comes back as it was. */
export async function cmsUndoDelete(batch: string) {
  return run(async () => {
    id(batch);
    const { supabase } = await requireCms("any");
    const { data, error } = await supabase.rpc("cms_restore_batch", { p_batch: batch });
    fail(error);
    await supabase.rpc("cms_log", { p_action: "trash.restore", p_entity: "cms_trash", p_entity_id: batch, p_data: { count: data } });
    revalidatePath("/", "layout");
    const h = await headers();
    redirect(flashUrl(h.get("referer"), h.get("host"), Number(data) ? "Restored. Everything is back as it was." : "Nothing to restore: it was already put back.", "ok"));
  });
}

// ---------- groups ----------
export async function cmsCreateGroup(form: FormData) {
  return run(async () => {
    const { supabase, userId } = await requireCms("posts");
    const name = text(form, "name", 80);
    if (name.length < 3) throw new CmsError("Give the group a name of at least 3 characters.");
    const slug = `${slugify(name)}-${Math.random().toString(36).slice(2, 6)}`;
    const { data, error } = await supabase
      .from("groups")
      .insert({ name, slug, description: text(form, "description", 600), is_private: form.get("is_private") === "on", created_by: userId })
      .select("id")
      .single();
    fail(error);
    // the add_group_creator trigger makes the admin the group's first member
    await done(supabase, "group.create", "groups", data!.id, { name });
    redirect(`/cms/groups/${data!.id}`);
  });
}

export async function cmsUpdateGroup(groupId: string, form: FormData) {
  return run(async () => {
    id(groupId);
    const { supabase } = await requireCms("posts");
    const name = text(form, "name", 80);
    if (name.length < 3) throw new CmsError("Give the group a name of at least 3 characters.");
    await must(
      supabase
        .from("groups")
        .update({ name, description: text(form, "description", 600), is_private: form.get("is_private") === "on" })
        .eq("id", groupId)
        .select("id"),
      "This group",
    );
    await done(supabase, "group.edit", "groups", groupId, { name });
  });
}

/** Dec 9 (SK): archive a group (readable, closed to new posts) or open it again. The gentle choice before Delete. */
export async function cmsArchiveGroup(groupId: string, archive: boolean) {
  return run(async () => {
    id(groupId);
    const { supabase } = await requireCms("posts");
    await must(supabase.from("groups").update({ status: archive ? "archived" : "active" }).eq("id", groupId).select("id"), "This group");
    await done(supabase, archive ? "group.archive" : "group.unarchive", "groups", groupId);
  });
}

export async function cmsDeleteGroup(groupId: string) {
  return run(async () => {
    id(groupId);
    const { supabase } = await requireCms();
    await must(supabase.from("groups").delete().eq("id", groupId).select("id"), "This group");
    await done(supabase, "group.delete", "groups", groupId);
    redirect("/cms/groups");
  });
}

export async function cmsSetGroupRole(groupId: string, memberId: string, role: "member" | "admin") {
  return run(async () => {
    id(groupId);
    id(memberId);
    const { supabase } = await requireCms("posts");
    await must(supabase.from("group_members").update({ role }).eq("group_id", groupId).eq("user_id", memberId).select("user_id"), "This member");
    await done(supabase, role === "admin" ? "group.make_admin" : "group.remove_admin", "group_members", `${groupId}:${memberId}`);
  });
}

export async function cmsRemoveFromGroup(groupId: string, memberId: string) {
  return run(async () => {
    id(groupId);
    id(memberId);
    const { supabase } = await requireCms("posts");
    await must(supabase.from("group_members").delete().eq("group_id", groupId).eq("user_id", memberId).select("user_id"), "This member");
    await done(supabase, "group.remove_member", "group_members", `${groupId}:${memberId}`);
  });
}

export async function cmsCancelInvite(groupId: string, memberId: string) {
  return run(async () => {
    id(groupId);
    id(memberId);
    const { supabase } = await requireCms("posts");
    await must(supabase.from("group_invites").delete().eq("group_id", groupId).eq("user_id", memberId).select("user_id"), "This invite");
    await done(supabase, "group.cancel_invite", "group_invites", `${groupId}:${memberId}`);
  });
}

// ---------- businesses ----------
export async function cmsUpdateCompany(companyId: string, form: FormData) {
  return run(async () => {
    id(companyId);
    const { supabase } = await requireCms("business");
    const name = text(form, "name", 120);
    if (!name) throw new CmsError("A business needs a name.");
    let website = text(form, "website", 200);
    if (website && !/^https?:\/\//i.test(website)) website = `https://${website}`;
    await must(
      supabase
        .from("companies")
        .update({ name, category: text(form, "category", 80), website, description: text(form, "description", 3000) })
        .eq("id", companyId)
        .select("id"),
      "This business",
    );
    await done(supabase, "business.edit", "companies", companyId, { name });
  });
}

/** Publish a draft (or a page waiting for approval) straight from CMS Business listings: the team's decision. */
export async function cmsPublishCompany(companyId: string) {
  return run(async () => {
    id(companyId);
    const { supabase } = await requireCms("business");
    const { data, error } = await supabase.from("companies").update({ status: "published" }).eq("id", companyId).in("status", ["draft", "pending", "rejected"]).select("id");
    fail(error);
    if (!data?.length) throw new CmsError("This page is already published or was deleted.");
    await done(supabase, "business.publish", "companies", companyId);
  });
}

/** Bulk status change from CMS Business listings: the ticked pages become published, or go back to draft. */
export async function cmsBulkCompanyStatus(form: FormData) {
  return run(async () => {
    const { supabase } = await requireCms("business");
    const to = String(form.get("to") ?? "");
    if (to !== "published" && to !== "draft") throw new CmsError("Choose what to do with the selected businesses.");
    const ids = bulkIds(form.getAll("ids"));
    if (!ids.length) throw new CmsError("Select at least one business.");
    const { data, error } = await supabase
      .from("companies")
      .update({ status: to })
      .in("id", ids)
      .in("status", [...BULK_FROM[to]])
      .select("id");
    fail(error);
    await done(supabase, to === "published" ? "business.bulk_publish" : "business.bulk_draft", "companies", `${(data ?? []).length} pages`, { ids: (data ?? []).map((r) => r.id) });
  });
}

/** Publish every draft that matches the current search, on every page of results (CMS Business listings). */
export async function cmsPublishAllDrafts(q: string) {
  return run(async () => {
    const { supabase } = await requireCms("business");
    const term = cleanSearch(q);
    let query = supabase.from("companies").update({ status: "published" }).eq("status", "draft");
    if (term) query = query.or(`name.ilike.%${term}%,category.ilike.%${term}%,description.ilike.%${term}%`);
    const { data, error } = await query.select("id");
    fail(error);
    await done(supabase, "business.bulk_publish", "companies", `${(data ?? []).length} pages`, { all_drafts: true, search: term, ids: (data ?? []).map((r) => r.id) });
  });
}

export async function cmsDeleteCompany(companyId: string) {
  return run(async () => {
    id(companyId);
    await trashAndOffer("company", [companyId], "Business page deleted.");
  });
}

/** Deleted from its own CMS edit page: back to the list afterwards. */
export async function cmsDeleteCompanyAndLeave(companyId: string) {
  return run(async () => {
    id(companyId);
    await trashAndOffer("company", [companyId], "Business page deleted.", "/cms/businesses");
  });
}

const COMPANY_STATUS = ["draft", "pending", "published", "rejected"];
/** The team sets a business page's status from its CMS edit page (Status and owner), with an optional note for the log. */
export async function cmsSetCompanyStatus(companyId: string, form: FormData) {
  return run(async () => {
    id(companyId);
    const status = String(form.get("status") ?? "");
    if (!COMPANY_STATUS.includes(status)) throw new CmsError("Choose a status.");
    const note = String(form.get("note") ?? "")
      .trim()
      .slice(0, 300);
    const { supabase } = await requireCms("business");
    const { data, error } = await supabase.from("companies").update({ status }).eq("id", companyId).neq("status", "deleted").select("id");
    fail(error);
    if (!data?.length) throw new CmsError("This page was deleted.");
    await done(supabase, "business.status", "companies", companyId, { status, ...(note ? { note } : {}) });
  });
}

export async function cmsDeleteReview(companyId: string, authorId: string) {
  return run(async () => {
    id(companyId);
    id(authorId);
    await trashAndOffer("review", [`${companyId}:${authorId}`], "Review deleted.");
  });
}

// ---------- connections ----------
export async function cmsRemoveConnection(requesterId: string, addresseeId: string) {
  return run(async () => {
    id(requesterId);
    id(addresseeId);
    const { supabase } = await requireCms();
    await must(supabase.from("connections").delete().eq("requester_id", requesterId).eq("addressee_id", addresseeId).select("requester_id"), "This connection");
    await done(supabase, "connection.remove", "connections", `${requesterId}:${addresseeId}`);
  });
}

// ---------- reports ----------
export async function cmsSetReport(reportId: string, status: "open" | "resolved") {
  return run(async () => {
    id(reportId);
    const { supabase } = await requireCms("inbox");
    await must(supabase.from("reports").update({ status }).eq("id", reportId).select("id"), "This report");
    await done(supabase, status === "resolved" ? "report.resolve" : "report.reopen", "reports", reportId);
  });
}

/** Resolve a report by acting on it: remove the post, or suspend the member. */
export async function cmsActOnReport(reportId: string, act: "remove_post" | "suspend_member", targetId: string) {
  return run(async () => {
    id(reportId);
    id(targetId);
    const { supabase, profile } = await requireCms("inbox");
    if (act === "remove_post") {
      await must(supabase.from("reports").update({ status: "resolved" }).eq("id", reportId).select("id"), "This report");
      await must(supabase.from("posts").delete().eq("id", targetId).select("id"), "This post");
      await done(supabase, "report.remove_post", "reports", reportId, { post: targetId });
    } else {
      if (targetId === profile.id) throw new CmsError("You cannot suspend your own account.");
      await must(supabase.from("profiles").update({ status: "suspended" }).eq("id", targetId).select("id"), "This member");
      await must(supabase.from("reports").update({ status: "resolved" }).eq("id", reportId).select("id"), "This report");
      await done(supabase, "report.suspend_member", "reports", reportId, { member: targetId });
    }
  });
}

// ---------- team (CMS Phase 6a: Admin, Moderator, Editor) ----------
const ROLE_WORD: Record<TeamRole, string> = { admin: "an admin", moderator: "a moderator", editor: "an editor" };

/** Adds someone (who already has an SMB Circle account) to the team with a role. */
export async function cmsAddTeamMember(form: FormData) {
  return run(async () => {
    const { supabase, userId } = await requireCms();
    const email = text(form, "email", 200).toLowerCase();
    const role = text(form, "role", 20);
    if (!email.includes("@")) throw new CmsError("Enter their email address.");
    if (!isTeamRole(role)) throw new CmsError("Choose a role.");
    const { data } = await supabase.rpc("cms_users", { p_search: email, p_limit: 5 });
    const match = ((data ?? []) as { id: string; email: string }[]).find((u) => u.email.toLowerCase() === email);
    if (!match) throw new CmsError("No SMB Circle account uses that email. They need to sign up first.");
    if (match.id === userId) throw new CmsError("You are already on the team.");
    const { error } = await supabase.from("team_roles").upsert({ user_id: match.id, role, granted_by: userId }, { onConflict: "user_id" });
    fail(error);
    await done(supabase, "team.add", "team_roles", match.id, { email, role });
    const h = await headers();
    redirect(flashUrl(h.get("referer"), h.get("host"), `${email} is now ${ROLE_WORD[role]}.`, "ok"));
  });
}

/** Changes someone's role. Nobody changes their own. */
export async function cmsSetTeamRole(memberId: string, role: string) {
  return run(async () => {
    id(memberId);
    const { supabase, userId } = await requireCms();
    if (memberId === userId) throw new CmsError("You cannot change your own role. Ask another admin.");
    if (!isTeamRole(role)) throw new CmsError("Choose a role.");
    const { data, error } = await supabase.from("team_roles").update({ role, granted_by: userId }).eq("user_id", memberId).select("user_id");
    fail(error);
    changed(data, "This team member");
    await done(supabase, "team.role", "team_roles", memberId, { role });
  });
}

/** Takes away CMS access. Their hub account stays. */
export async function cmsRemoveTeamMember(memberId: string) {
  return run(async () => {
    id(memberId);
    const { supabase, userId } = await requireCms();
    if (memberId === userId) throw new CmsError("You cannot remove your own access. Ask another admin.");
    const { data, error } = await supabase.from("team_roles").delete().eq("user_id", memberId).select("user_id");
    fail(error);
    changed(data, "This team member");
    await done(supabase, "team.remove", "team_roles", memberId);
  });
}
