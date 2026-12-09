"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { requireCms, isUuid, cleanSearch } from "@/lib/cms";
import { flashPath, flashUrl, friendlyDbError } from "@/lib/cms-flash";

/**
 * CMS Phase 6d (Dec 9, SK): clean-up tools. The official mark and member merges are for admins; business merges for
 * the people who look after businesses; restoring a post version for anyone who looks after posts.
 */

type Db = Awaited<ReturnType<typeof requireCms>>["supabase"];

async function log(supabase: Db, action: string, entity: string, entityId: string, data: Record<string, unknown> = {}) {
  await supabase.rpc("cms_log", { p_action: action, p_entity: entity, p_entity_id: entityId, p_data: data });
  revalidatePath("/", "layout");
}

async function back(message: string, tone: "error" | "ok" = "error"): Promise<never> {
  const h = await headers();
  redirect(flashUrl(h.get("referer"), h.get("host"), message, tone));
}

export async function cmsSetOfficial(companyId: string, on: boolean) {
  if (!isUuid(companyId)) return back("That business could not be found.");
  const { supabase } = await requireCms("admin");
  const { data, error } = await supabase.from("companies").update({ official: on }).eq("id", companyId).select("id");
  if (error) return back(friendlyDbError(error));
  if (!data?.length) return back("Nothing changed. The page may be gone.");
  await log(supabase, on ? "business.official" : "business.unofficial", "companies", companyId);
  return back(on ? "Marked as an official CanadianSME page." : "The official mark is off.", "ok");
}

export type Pick = { id: string; name: string; sub: string };

export async function cmsFindBusinesses(q: string, not: string): Promise<Pick[]> {
  const term = cleanSearch(q);
  if (term.length < 2) return [];
  const { supabase } = await requireCms("business");
  const { data } = await supabase.from("companies").select("id, name, slug, city, province").neq("status", "deleted").neq("id", isUuid(not) ? not : "00000000-0000-0000-0000-000000000000").ilike("name", `%${term}%`).order("name").limit(8);
  return ((data ?? []) as { id: string; name: string; slug: string; city: string | null; province: string | null }[])
    .map((c) => ({ id: c.id, name: c.name, sub: [`/businesses/${c.slug}`, [c.city, c.province].filter(Boolean).join(", ")].filter(Boolean).join(" · ") }));
}

export async function cmsFindAccounts(q: string, not: string): Promise<Pick[]> {
  const term = cleanSearch(q);
  if (term.length < 2) return [];
  const { supabase } = await requireCms("admin");
  const { data } = await supabase.from("profiles").select("id, full_name, headline").neq("id", isUuid(not) ? not : "00000000-0000-0000-0000-000000000000").ilike("full_name", `%${term}%`).order("full_name").limit(8);
  return ((data ?? []) as { id: string; full_name: string; headline: string | null }[]).map((p) => ({ id: p.id, name: p.full_name, sub: p.headline ?? "" }));
}

const typedMerge = (form: FormData) => String(form.get("confirm") ?? "").trim().toUpperCase() === "MERGE";

export async function cmsMergeCompanies(keep: string, drop: string, form: FormData) {
  if (!isUuid(keep) || !isUuid(drop)) return back("Choose the two pages first.");
  if (!typedMerge(form)) return back("Type MERGE to confirm.");
  const { supabase } = await requireCms("business");
  const { data: names } = await supabase.from("companies").select("id, name").in("id", [keep, drop]);
  const nameOf = (id: string) => ((names ?? []) as { id: string; name: string }[]).find((c) => c.id === id)?.name ?? "the other page";
  const { error } = await supabase.rpc("cms_merge_companies", { p_keep: keep, p_drop: drop });
  if (error) return back(friendlyDbError(error));
  await log(supabase, "business.merge", "companies", keep, { name: nameOf(keep), merged: nameOf(drop), merged_id: drop });
  redirect(flashPath(`/cms/businesses/${keep}`, `Merged. Everything from “${nameOf(drop)}” is on this page now, and its old address sends visitors here.`));
}

export async function cmsMergeMembers(keep: string, drop: string, form: FormData) {
  if (!isUuid(keep) || !isUuid(drop)) return back("Choose the two accounts first.");
  if (!typedMerge(form)) return back("Type MERGE to confirm.");
  const { supabase } = await requireCms("admin");
  const { data: names } = await supabase.from("profiles").select("id, full_name").in("id", [keep, drop]);
  const nameOf = (id: string) => ((names ?? []) as { id: string; full_name: string }[]).find((p) => p.id === id)?.full_name ?? "the other account";
  const { error } = await supabase.rpc("cms_merge_members", { p_keep: keep, p_drop: drop });
  if (error) return back(friendlyDbError(error));
  await log(supabase, "member.merge", "profiles", keep, { name: nameOf(keep), merged_id: drop });
  redirect(flashPath(`/cms/members/${keep}`, "Accounts merged. The other account is suspended with the note “Merged into” this one."));
}

export async function cmsRestorePostVersion(editId: string) {
  if (!isUuid(editId)) return back("That version could not be found.");
  const { supabase } = await requireCms("posts");
  const { data, error } = await supabase.rpc("cms_restore_post_version", { p_edit: editId });
  if (error) return back(friendlyDbError(error));
  await log(supabase, "post.restore", "posts", String(data), { version: editId });
  return back("Restored. The version before the restore is kept in the history.", "ok");
}
