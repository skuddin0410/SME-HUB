import "server-only";
import { requireCms } from "@/lib/cms";
import { getBusinessSettings } from "@/lib/business-server";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * The bulk company import is for admins only, not moderators (requireCms() lets moderators in).
 * Every page, route and server action of the import starts here; the database functions check is_admin() again.
 */
export class NotAdminError extends Error {
  constructor() {
    super("Admins only");
  }
}

export async function isImportAdmin(supabase: SupabaseClient): Promise<boolean> {
  const { data, error } = await supabase.rpc("is_admin");
  return !error && data === true;
}

export async function requireImportAdmin() {
  const viewer = await requireCms();
  if (!(await isImportAdmin(viewer.supabase))) throw new NotAdminError();
  return viewer;
}

/** At most `max` uses per hour of `what` for this admin (rate_hit, migration 0043). */
export async function withinLimit(supabase: SupabaseClient, what: "import-check" | "import-run" | "manual-add" | "site-read", userId: string, max: number): Promise<boolean> {
  const { data, error } = await supabase.rpc("rate_hit", { p_key: `${what}:${userId}`, p_max: max, p_window: "1 hour" });
  return !error && data !== false;
}

/** The live category list and each category's specialities (the template's dropdowns and the row checks). */
export async function importLists(supabase: SupabaseClient): Promise<{ categories: string[]; specialities: Record<string, string[]> }> {
  const settings = await getBusinessSettings();
  const { data } = await supabase.from("specialities").select("industry, name").order("industry").order("sort").order("name");
  const specialities: Record<string, string[]> = {};
  for (const s of (data ?? []) as { industry: string; name: string }[]) (specialities[s.industry] ??= []).push(s.name);
  return { categories: settings.categories, specialities };
}
