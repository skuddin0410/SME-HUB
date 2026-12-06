"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { requireCms, isUuid, cleanSearch } from "@/lib/cms";
import { BULK_FROM, bulkIds } from "@/lib/cms-business-status";
import { slugify } from "@/lib/hub";
import { flashUrl, friendlyDbError } from "@/lib/cms-flash";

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
    const { supabase, profile } = await requireCms();
    if (memberId === profile.id) throw new CmsError("You cannot suspend your own account.");
    await must(supabase.from("profiles").update({ status }).eq("id", memberId).select("id"), "This member");
    await done(supabase, status === "suspended" ? "member.suspend" : "member.reactivate", "profiles", memberId);
  });
}

export async function cmsRemoveAvatar(memberId: string) {
  return run(async () => {
    id(memberId);
    const { supabase } = await requireCms();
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
    const { supabase } = await requireCms();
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
    const { supabase } = await requireCms();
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
    const { supabase } = await requireCms();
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
    const { supabase } = await requireCms();
    await must(supabase.from("posts").delete().eq("id", postId).select("id"), "This post");
    await done(supabase, "post.delete", "posts", postId);
    if (back) redirect(back);
  });
}

export async function cmsDeleteComment(commentId: string) {
  return run(async () => {
    id(commentId);
    const { supabase } = await requireCms();
    await must(supabase.from("comments").delete().eq("id", commentId).select("id"), "This comment");
    await done(supabase, "comment.delete", "comments", commentId);
  });
}

// ---------- groups ----------
export async function cmsCreateGroup(form: FormData) {
  return run(async () => {
    const { supabase, userId } = await requireCms();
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
    const { supabase } = await requireCms();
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
    const { supabase } = await requireCms();
    await must(supabase.from("group_members").update({ role }).eq("group_id", groupId).eq("user_id", memberId).select("user_id"), "This member");
    await done(supabase, role === "admin" ? "group.make_admin" : "group.remove_admin", "group_members", `${groupId}:${memberId}`);
  });
}

export async function cmsRemoveFromGroup(groupId: string, memberId: string) {
  return run(async () => {
    id(groupId);
    id(memberId);
    const { supabase } = await requireCms();
    await must(supabase.from("group_members").delete().eq("group_id", groupId).eq("user_id", memberId).select("user_id"), "This member");
    await done(supabase, "group.remove_member", "group_members", `${groupId}:${memberId}`);
  });
}

export async function cmsCancelInvite(groupId: string, memberId: string) {
  return run(async () => {
    id(groupId);
    id(memberId);
    const { supabase } = await requireCms();
    await must(supabase.from("group_invites").delete().eq("group_id", groupId).eq("user_id", memberId).select("user_id"), "This invite");
    await done(supabase, "group.cancel_invite", "group_invites", `${groupId}:${memberId}`);
  });
}

// ---------- businesses ----------
export async function cmsUpdateCompany(companyId: string, form: FormData) {
  return run(async () => {
    id(companyId);
    const { supabase } = await requireCms();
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
    const { supabase } = await requireCms();
    const { data, error } = await supabase.from("companies").update({ status: "published" }).eq("id", companyId).in("status", ["draft", "pending", "rejected"]).select("id");
    fail(error);
    if (!data?.length) throw new CmsError("This page is already published or was deleted.");
    await done(supabase, "business.publish", "companies", companyId);
  });
}

/** Bulk status change from CMS Business listings: the ticked pages become published, or go back to draft. */
export async function cmsBulkCompanyStatus(form: FormData) {
  return run(async () => {
    const { supabase } = await requireCms();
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
    const { supabase } = await requireCms();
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
    const { supabase } = await requireCms();
    await must(supabase.from("companies").delete().eq("id", companyId).select("id"), "This business");
    await done(supabase, "business.delete", "companies", companyId);
  });
}

/** Deleted from its own CMS edit page: back to the list afterwards. */
export async function cmsDeleteCompanyAndLeave(companyId: string) {
  return run(async () => {
    await cmsDeleteCompany(companyId);
    redirect("/cms/businesses");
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
    const { supabase } = await requireCms();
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
    const { supabase } = await requireCms();
    await must(supabase.from("company_reviews").delete().eq("company_id", companyId).eq("author_id", authorId).select("company_id"), "This review");
    await done(supabase, "review.delete", "company_reviews", `${companyId}:${authorId}`);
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
    const { supabase } = await requireCms();
    await must(supabase.from("reports").update({ status }).eq("id", reportId).select("id"), "This report");
    await done(supabase, status === "resolved" ? "report.resolve" : "report.reopen", "reports", reportId);
  });
}

/** Resolve a report by acting on it: remove the post, or suspend the member. */
export async function cmsActOnReport(reportId: string, act: "remove_post" | "suspend_member", targetId: string) {
  return run(async () => {
    id(reportId);
    id(targetId);
    const { supabase, profile } = await requireCms();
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

// ---------- staff ----------
export async function cmsGrantAdmin(form: FormData) {
  return run(async () => {
    const { supabase } = await requireCms();
    const email = text(form, "email", 200).toLowerCase();
    if (!email.includes("@")) throw new CmsError("Enter the member's email address.");
    const { data } = await supabase.rpc("cms_users", { p_search: email, p_limit: 5 });
    const match = ((data ?? []) as { id: string; email: string }[]).find((u) => u.email.toLowerCase() === email);
    if (!match) throw new CmsError("No SMB Circle account uses that email. They need to sign up first.");
    await must(supabase.from("profiles").update({ role: "admin" }).eq("id", match.id).select("id"), "This member");
    await done(supabase, "staff.grant", "profiles", match.id, { email });
  });
}

export async function cmsRevokeAdmin(memberId: string) {
  return run(async () => {
    id(memberId);
    const { supabase, profile } = await requireCms();
    if (memberId === profile.id) throw new CmsError("You cannot remove your own admin access.");
    await must(supabase.from("profiles").update({ role: "member" }).eq("id", memberId).select("id"), "This member");
    await done(supabase, "staff.revoke", "profiles", memberId);
  });
}
