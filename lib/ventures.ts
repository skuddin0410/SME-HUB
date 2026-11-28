/** Update 56: one line in "Businesses I run". */
export type Venture = {
  id: string;
  company_id: string | null;
  name: string;
  role: string;
  city: string | null;
  start_year: number | null;
  end_year: number | null;
  website: string | null;
  logo_url: string | null;
  blurb: string | null;
  is_main: boolean;
  sort: number;
  company?: { slug: string; name: string; logo_url: string | null; status: string } | null;
};

export const VENTURE_FIELDS = "id, company_id, name, role, city, start_year, end_year, website, logo_url, blurb, is_main, sort, company:companies(slug, name, logo_url, status)";

/** Main business first, then the member's own order, then the newest. */
export function sortVentures(list: Venture[]) {
  return [...list].sort((a, b) => Number(b.is_main) - Number(a.is_main) || a.sort - b.sort || (b.start_year ?? 0) - (a.start_year ?? 0));
}

/** "2018 – Present", "2015 – 2020", "Since 2021" or "". */
export function ventureYears(v: Pick<Venture, "start_year" | "end_year">) {
  if (v.start_year && v.end_year) return `${v.start_year} – ${v.end_year}`;
  if (v.start_year) return `${v.start_year} – Present`;
  if (v.end_year) return `Until ${v.end_year}`;
  return "Present";
}

/** Two letters for a business with no logo: "CanadianSME Small Business" → "CS". */
export function ventureInitials(name: string) {
  const words = name.replace(/[^\p{L}\p{N}& ]/gu, " ").split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] ?? "B") + (words[1]?.[0] ?? words[0]?.[1] ?? "")).toUpperCase();
}

/** A steady colour per business name, so a business without a logo always gets the same tile. */
export function ventureColour(name: string) {
  const palette = ["#D42A2A", "#9D174D", "#B45309", "#1E3A8A", "#047857", "#6D28D9", "#0E7490", "#BE123C"];
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return palette[h % palette.length];
}

export const VENTURE_ROLES = ["Founder", "Co-founder", "Owner", "Co-owner", "Publisher", "Partner", "Director", "President", "CEO"];
