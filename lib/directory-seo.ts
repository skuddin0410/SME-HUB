import type { Crumb } from "@/components/zip/crumbs";

/**
 * Category and city pages of the business directory, for search engines (30 Nov 2026):
 *   /businesses/category/food-drink             Food & Drink businesses in Canada
 *   /businesses/city/toronto-on                 Small businesses in Toronto, ON
 *   /businesses/category/food-drink/toronto-on  Food & Drink businesses in Toronto, ON
 * The same directory page with those filters fixed, its own title, heading, breadcrumbs and structured data.
 * Business page addresses always end in a 4-character code, so "category" and "city" can't clash with them.
 */
export type Landing = {
  category?: string;
  city?: string;
  province?: string;
  path: string;
  title: string; // the page title and the last breadcrumb
  h1: string;
  h1Place: string;
  lead: string;
  crumbs: Crumb[];
};

export const slug = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);

export const citySlug = (city: string, province: string) => `${slug(city)}-${province.toLowerCase()}`;

export function catHref(category: string, place?: { city: string; province: string }) {
  return place?.city && place.province ? `/businesses/category/${slug(category)}/${citySlug(place.city, place.province)}` : `/businesses/category/${slug(category)}`;
}
export const cityHref = (city: string, province: string) => `/businesses/city/${citySlug(city, province)}`;

/** The category whose address part matches, from the team's list. */
export const findCategory = (part: string, categories: readonly string[]) => categories.find((c) => slug(c) === part) ?? null;
/** The city whose address part matches, from the cities that have published businesses. */
export const findCity = (part: string, cities: readonly { city: string; province: string }[]) =>
  cities.find((c) => c.city && c.province && citySlug(c.city, c.province) === part) ?? null;

export function landing(category: string | null, place: { city: string; province: string } | null): Landing {
  const where = place ? `${place.city}, ${place.province}` : "";
  const crumbs: Crumb[] = [["Business Directory", "/businesses"]];
  if (category && place) {
    crumbs.push([category, catHref(category)], [place.city]);
    return {
      category, city: place.city, province: place.province, crumbs, path: catHref(category, place),
      title: `${category} businesses in ${where}`, h1: `${category} businesses`, h1Place: `in ${where}`,
      lead: `Local ${category.toLowerCase()} businesses in ${place.city}. See who is open, read member reviews, then message the business directly.`,
    };
  }
  if (category) {
    crumbs.push([category]);
    return {
      category, crumbs, path: catHref(category),
      title: `${category} businesses in Canada`, h1: `${category} businesses`, h1Place: "across Canada",
      lead: `Canadian ${category.toLowerCase()} businesses, by city. See who is open, read member reviews, then message the business directly.`,
    };
  }
  crumbs.push([where]);
  return {
    city: place!.city, province: place!.province, crumbs, path: cityHref(place!.city, place!.province),
    title: `Small businesses in ${where}`, h1: "Small businesses", h1Place: `in ${where}`,
    lead: `Local businesses in ${place!.city}, from cafes to accountants. See who is open, read member reviews, then message the business directly.`,
  };
}

/** The search-result description, with the real count (a page with no businesses is kept out of search results). */
export function landingDescription(l: Landing, count: number) {
  const what = l.category ? `${l.category.toLowerCase()} businesses` : "small businesses";
  const where = l.city ? ` in ${l.city}, ${l.province}` : " across Canada";
  return `${count} ${what}${where} on SMB Circle, Canada's small business network. Opening hours, member reviews and a direct line to the owner.`;
}
