import "server-only";
import { cache } from "react";
import { getViewer } from "@/lib/hub";
import { getBusinessSettings } from "@/lib/business-server";
import { findCategory, findCity, landing, landingDescription, type Landing } from "@/lib/directory-seo";
import { pageMeta } from "@/lib/seo";

const PART = /^[a-z0-9-]{1,80}$/;

/** The category and/or city page for these address parts, with how many published businesses it lists. */
export const resolveLanding = cache(async (cat: string | null, place: string | null): Promise<{ land: Landing; count: number } | null> => {
  if ((cat !== null && !PART.test(cat)) || (place !== null && !PART.test(place))) return null;
  const { supabase } = await getViewer();
  const settings = await getBusinessSettings();
  const category = cat === null ? null : findCategory(cat, settings.categories);
  if (cat !== null && !category) return null;
  let city: { city: string; province: string } | null = null;
  if (place !== null) {
    const { data } = await supabase.rpc("directory_facets");
    city = findCity(place, ((data as { cities?: { city: string; province: string }[] } | null)?.cities ?? []));
    if (!city) return null;
  }
  let q = supabase.from("companies").select("id", { count: "exact", head: true }).eq("status", "published");
  if (category) q = q.eq("category", category);
  if (city) q = q.eq("city", city.city).eq("province", city.province);
  const { count } = await q;
  return { land: landing(category, city), count: count ?? 0 };
});

export function landingMeta(r: { land: Landing; count: number } | null, page: number) {
  if (!r) return { title: "Page not found" };
  return pageMeta({
    title: page > 1 ? `${r.land.title} (page ${page})` : r.land.title,
    description: landingDescription(r.land, r.count),
    path: page > 1 ? `${r.land.path}?page=${page}` : r.land.path,
    // a page with no businesses yet stays out of search results (no thin pages)
    index: r.count > 0,
  });
}
