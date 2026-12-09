"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { requireCms, isUuid } from "@/lib/cms";
import { flashUrl, friendlyDbError } from "@/lib/cms-flash";

/** CMS review R1 (Dec 10, SK): Launch clean-up (admins). Nothing happens without a typed confirmation or a confirm. */

async function back(message: string, tone: "error" | "ok" = "error"): Promise<never> {
  const h = await headers();
  redirect(flashUrl(h.get("referer"), h.get("host"), message, tone));
}

export async function cmsDeleteDemo(form: FormData) {
  if (String(form.get("confirm") ?? "").trim().toUpperCase() !== "DELETE DEMO") return back("Type DELETE DEMO to confirm.");
  const owner = String(form.get("owner") ?? "");
  if (!isUuid(owner)) return back("Choose who owns the demo groups from now on.");
  const { supabase } = await requireCms("admin");
  const { data: moved, error: e1 } = await supabase.rpc("cms_demo_handover", { p_owner: owner });
  if (e1) return back(friendlyDbError(e1));
  const { data: demo, error: e2 } = await supabase.from("profiles").select("id").eq("is_sample", true).limit(500);
  if (e2) return back(friendlyDbError(e2));
  let n = 0;
  const failed: string[] = [];
  for (const { id } of (demo ?? []) as { id: string }[]) {
    const { error } = await supabase.rpc("cms_delete_account", { p_user: id });
    if (error) failed.push(id); else n++;
  }
  await supabase.rpc("cms_log", { p_action: "member.delete_demo", p_entity: "profiles", p_entity_id: owner, p_data: { deleted: n, groups_moved: Number(moved ?? 0) } });
  revalidatePath("/", "layout");
  if (failed.length) return back(`${n} demo accounts deleted; ${failed.length} could not be (an admin or team account is marked as demo — change that first). Groups moved: ${Number(moved ?? 0)}.`);
  return back(`Done. ${n} demo accounts and their content are deleted; ${Number(moved ?? 0)} groups moved to the owner you chose.`, "ok");
}

export async function cmsDeleteJunk(memberId: string) {
  if (!isUuid(memberId)) return back("That account could not be found.");
  const { supabase } = await requireCms("admin");
  const { error } = await supabase.rpc("cms_delete_account", { p_user: memberId });
  if (error) return back(friendlyDbError(error));
  revalidatePath("/", "layout");
  return back("Account deleted.", "ok");
}

/** Reviews: Hide (members don't see it; it leaves the rating) and Show again. */
export async function cmsSetReviewStatus(companyId: string, authorId: string, status: "published" | "hidden") {
  if (!isUuid(companyId) || !isUuid(authorId)) return back("That review could not be found.");
  const { supabase } = await requireCms("posts");
  const { data, error } = await supabase.from("company_reviews").update({ status }).eq("company_id", companyId).eq("author_id", authorId).select("company_id");
  if (error) return back(friendlyDbError(error));
  if (!data?.length) return back("Nothing changed. The review may be gone.");
  await supabase.rpc("cms_log", { p_action: status === "hidden" ? "review.hide" : "review.unhide", p_entity: "company_reviews", p_entity_id: `${companyId}:${authorId}`, p_data: {} });
  revalidatePath("/", "layout");
  return back(status === "hidden" ? "Review hidden. It no longer counts toward the rating." : "Review shown again.", "ok");
}

/** Business listings: change a misspelled city to the suggested spelling (after a confirm). */
export async function cmsFixCity(companyId: string, city: string) {
  const fix = city.trim().slice(0, 80);
  if (!isUuid(companyId) || !fix) return back("That business could not be found.");
  const { supabase } = await requireCms("business");
  const { data, error } = await supabase.from("companies").update({ city: fix }).eq("id", companyId).select("name");
  if (error) return back(friendlyDbError(error));
  if (!data?.length) return back("Nothing changed. The page may be gone.");
  await supabase.rpc("cms_log", { p_action: "business.update", p_entity: "companies", p_entity_id: companyId, p_data: { name: (data[0] as { name: string }).name, fields: ["city"], city: fix } });
  revalidatePath("/", "layout");
  return back(`City changed to ${fix}.`, "ok");
}
