import type { MetadataRoute } from "next";
import { createClient } from "@supabase/supabase-js";
import { GUIDES, RESOURCE_PAGES, SECTIONS } from "@/lib/content";
import { POLICIES_V2 } from "@/lib/policies";
import { INDEXABLE, SITE_URL } from "@/lib/seo";
import { hubServerHeaders } from "@/lib/supabase/hub-key";
import { catHref, cityHref } from "@/lib/directory-seo";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (!INDEXABLE) return [];
  // a visitor's view of the database: only what anyone can see ends up in the sitemap
  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false }, global: { headers: hubServerHeaders() } });
  const [members, companies, groups, sales] = await Promise.all([
    supabase.from("profiles").select("id, created_at").eq("status", "active").order("created_at", { ascending: false }).limit(20000),
    supabase.from("companies").select("slug, updated_at, category, city, province").eq("status", "published").limit(20000),
    supabase.from("groups").select("slug, created_at").eq("is_private", false).limit(5000),
    supabase.rpc("sale_browse"),
  ]);

  const fixed = ["/feed", "/members", "/businesses", "/groups", "/about", "/membership-plans", "/help", "/contact", "/how-smb-circle-works", "/pavilion", /* "/courses", "/for-sale": paused (lib/paused.ts) */ "/guides", "/resources"];
  const stories = Object.values(SECTIONS).flatMap((s) => [s.path, ...s.items.map((i) => `${s.path}/${i.slug}`)]);
  const reference = [...GUIDES.map((g) => `/guides/${g.slug}`), ...RESOURCE_PAGES.map((r) => `/resources/${r.slug}`), "/policies", ...POLICIES_V2.map((p) => `/policies/${p.slug}`)];

  // the directory's category and city pages that list at least one business (30 Nov 2026)
  const listed = (companies.data ?? []) as { category: string | null; city: string | null; province: string | null }[];
  const landing = new Set<string>();
  for (const c of listed) {
    const place = c.city && c.province ? { city: c.city, province: c.province } : null;
    if (c.category) landing.add(catHref(c.category));
    if (place) landing.add(cityHref(place.city, place.province));
    if (c.category && place) landing.add(catHref(c.category, place));
  }

  return [
    ...[...fixed, ...stories, ...reference].map((path) => ({ url: `${SITE_URL}${path}` })),
    ...[...landing].sort().map((path) => ({ url: `${SITE_URL}${path}` })),
    ...(members.data ?? []).map((m) => ({ url: `${SITE_URL}/members/${m.id}`, lastModified: m.created_at as string })),
    ...(companies.data ?? []).map((c) => ({ url: `${SITE_URL}/businesses/${c.slug}`, lastModified: c.updated_at as string })),
    ...(groups.data ?? []).map((g) => ({ url: `${SITE_URL}/groups/${g.slug}`, lastModified: g.created_at as string })),
    ...((sales.data ?? []) as { slug: string }[]).map((l) => ({ url: `${SITE_URL}/for-sale/${l.slug}` })),
  ];
}
