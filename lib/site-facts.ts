/**
 * Dec 3 (SK): the facts a business's own web pages state plainly: social links, email, phone, address, booking link,
 * logo, cover picture, name and description. No network and no AI here (lib/site-autofill.ts does those), so this is
 * easy to test. Keys match the business import columns (lib/import/template.ts), so the form and the checks agree.
 */
export type SiteFields = Partial<
  Record<
    "name" | "category" | "sub" | "kind" | "description" | "about" | "city" | "province" | "street" | "postal" | "bizEmail" | "phone"
    | "bookingUrl" | "serviceArea" | "instagram" | "facebook" | "linkedin" | "logoUrl" | "coverUrl",
    string
  >
>;

const PROV = "AB|BC|MB|NB|NL|NS|NT|NU|ON|PE|QC|SK|YT";
const PROV_NAMES: Record<string, string> = {
  alberta: "AB", "british columbia": "BC", manitoba: "MB", "new brunswick": "NB", "newfoundland and labrador": "NL", newfoundland: "NL",
  "nova scotia": "NS", "northwest territories": "NT", nunavut: "NU", ontario: "ON", "prince edward island": "PE", quebec: "QC", québec: "QC",
  saskatchewan: "SK", yukon: "YT",
};
const POSTAL = /\b([ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z])\s?(\d[ABCEGHJ-NPRSTV-Z]\d)\b/i;
const ent = (s: string) => s.replace(/&amp;/g, "&").replace(/&#39;|&rsquo;|&#8217;/g, "’").replace(/&quot;/g, "\"").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&#x2F;|&#47;/g, "/");
const squash = (s: string) => ent(s).replace(/\s+/g, " ").trim();
const visible = (html: string) => squash(html.replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, " ").replace(/<br\s*\/?>/gi, ", ").replace(/<[^>]+>/g, " "));
const metaOf = (html: string, name: string) => {
  const m = html.match(new RegExp(`<meta[^>]+(?:name|property)=["']${name}["'][^>]*content=["']([^"']*)["']`, "i")) ?? html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:name|property)=["']${name}["']`, "i"));
  return m ? squash(m[1]) : "";
};
const abs = (href: string, base: string) => { try { const u = new URL(ent(href.trim()), base); return u.protocol === "https:" || u.protocol === "http:" ? u : null; } catch { return null; } };

/** The most common value, first seen wins a tie (a footer link repeated on every page beats a one-off share link). */
function best(values: string[]): string {
  const n = new Map<string, number>();
  for (const v of values) n.set(v, (n.get(v) ?? 0) + 1);
  let top = "";
  let max = 0;
  for (const [v, c] of n) if (c > max) { top = v; max = c; }
  return top;
}

/** A business's own profile link on a social site, never a share button, a post or a login page. */
export function socialLink(href: string): { key: "instagram" | "facebook" | "linkedin"; url: string } | null {
  const u = abs(href, "https://x.invalid/");
  if (!u) return null;
  const host = u.hostname.replace(/^(www|m|web|business|ca)\./, "").toLowerCase();
  const parts = u.pathname.split("/").filter(Boolean);
  if (host === "instagram.com") {
    const h = parts[0];
    if (!h || parts.length > 1 || /^(p|reel|reels|explore|accounts|stories|tv|share)$/i.test(h) || !/^[A-Za-z0-9_.]{1,30}$/.test(h)) return null;
    return { key: "instagram", url: `https://www.instagram.com/${h}` };
  }
  if (host === "facebook.com" || host === "fb.com") {
    if (!parts.length || /^(sharer|sharer\.php|share|dialog|plugins|tr|login|groups|events|watch|photo|photo\.php|story\.php|hashtag|help|policies|privacy)$/i.test(parts[0])) return null;
    if (parts[0] === "profile.php") { const id = u.searchParams.get("id"); return id && /^\d+$/.test(id) ? { key: "facebook", url: `https://www.facebook.com/profile.php?id=${id}` } : null; }
    if (parts[0] === "pages") return parts.length >= 3 ? { key: "facebook", url: `https://www.facebook.com/${parts.slice(0, 3).join("/")}` } : null;
    if (!/^[A-Za-z0-9.\-_]{2,80}$/.test(parts[0])) return null;
    return { key: "facebook", url: `https://www.facebook.com/${parts[0]}` };
  }
  if (host === "linkedin.com") {
    if (parts.length < 2 || !/^(company|in|school|showcase)$/i.test(parts[0]) || !/^[A-Za-z0-9\-_.%]{2,100}$/.test(parts[1])) return null;
    return { key: "linkedin", url: `https://www.linkedin.com/${parts[0].toLowerCase()}/${parts[1]}` };
  }
  return null;
}

/** "(416) 555-0134" → "416-555-0134"; Canadian and US numbers only (10 digits, optional leading 1). */
export function phoneOf(raw: string): string {
  const d = raw.replace(/[^\d]/g, "").replace(/^1(?=\d{10}$)/, "");
  if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(d)) return "";
  return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
}

const BAD_EMAIL = /(example\.|sentry|wixpress|godaddy|domain\.com|email\.com|yourdomain|@2x|\.(png|jpe?g|gif|webp|svg)$)/i;
const BOOKING = /(calendly\.com|acuityscheduling\.com|booksy\.com|setmore\.com|janeapp\.com|vagaro\.com|fresha\.com|square\.site|squareup\.com\/appointments|simplybook\.me|schedulicity\.com|mindbodyonline\.com|opentable\.(com|ca)|resy\.com|tockhq\.com|youcanbook\.me|zcal\.co|cal\.com)/i;

type Ld = Record<string, unknown>;
function ldNodes(html: string): Ld[] {
  const out: Ld[] = [];
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const j = JSON.parse(m[1].trim());
      const walk = (x: unknown) => {
        if (Array.isArray(x)) x.forEach(walk);
        else if (x && typeof x === "object") {
          out.push(x as Ld);
          const g = (x as Ld)["@graph"];
          if (g) walk(g);
        }
      };
      walk(j);
    } catch {
      /* a broken block is skipped */
    }
  }
  return out;
}
const s = (v: unknown) => (typeof v === "string" ? squash(v) : "");
const urlOf = (v: unknown): string => (typeof v === "string" ? v : v && typeof v === "object" ? s((v as Ld).url) || s((v as Ld).contentUrl) : "");

/** Everything the pages state plainly. `pages[0]` is the home page; `base` is its address (for relative links). */
export function extractSiteFacts(pages: string[], base: string): SiteFields {
  const out: SiteFields = {};
  const home = pages[0] ?? "";
  const all = pages.join("\n");
  const hrefs = [...all.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["']/gi)].map((m) => ent(m[1]));
  const ld = pages.flatMap(ldNodes);
  const biz = ld.find((n) => /LocalBusiness|Organization|Store|Restaurant|Service|Corporation|ProfessionalService|Bakery|Shop|Agency/i.test(String(n["@type"] ?? ""))) ?? {};
  const sameAs = ([] as unknown[]).concat(biz.sameAs ?? [], ...ld.map((n) => n.sameAs ?? [])).filter((x): x is string => typeof x === "string");

  // social links: the business's own profile (structured data first, then the links on its pages)
  for (const key of ["instagram", "facebook", "linkedin"] as const) {
    const found = [...sameAs, ...sameAs, ...hrefs].map(socialLink).filter((x) => x?.key === key).map((x) => x!.url);
    if (found.length) out[key] = best(found);
  }

  // email and phone: structured data, then mailto: / tel: links, then the visible text
  const domain = (() => { try { return new URL(base).hostname.replace(/^www\./, "").toLowerCase(); } catch { return ""; } })();
  const emails = [s(biz.email).replace(/^mailto:/i, ""), ...hrefs.filter((h) => /^mailto:/i.test(h)).map((h) => decodeURIComponent(h.slice(7).split("?")[0]))]
    .concat([...visible(all).matchAll(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi)].map((m) => m[0]))
    .map((e) => e.trim().toLowerCase())
    .filter((e) => /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(e) && !BAD_EMAIL.test(e) && e.length <= 120);
  const ownDomain = emails.filter((e) => domain && e.endsWith(`@${domain}`));
  if (emails.length) out.bizEmail = best(ownDomain.length ? ownDomain : emails);
  const phones = [phoneOf(s(biz.telephone)), ...hrefs.filter((h) => /^tel:/i.test(h)).map((h) => phoneOf(decodeURIComponent(h.slice(4))))]
    .concat([...visible(all).matchAll(/(?:\+?1[\s.-]?)?\(?\b[2-9]\d{2}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g)].map((m) => phoneOf(m[0])))
    .filter(Boolean);
  if (phones.length) out.phone = best(phones);

  // address: structured data first, then "street, City, ON A1A 1A1" in the text
  const addr = (biz.address && typeof biz.address === "object" ? (Array.isArray(biz.address) ? biz.address[0] : biz.address) : null) as Ld | null;
  if (addr) {
    const street = s(addr.streetAddress);
    const city = s(addr.addressLocality);
    const region = s(addr.addressRegion);
    const pc = s(addr.postalCode).toUpperCase().match(POSTAL);
    if (street && street.length <= 120) out.street = street;
    if (city && city.length <= 80) out.city = city;
    const prov = new RegExp(`^(${PROV})$`, "i").test(region) ? region.toUpperCase() : PROV_NAMES[region.toLowerCase()];
    if (prov) out.province = prov;
    if (pc) out.postal = `${pc[1].toUpperCase()} ${pc[2].toUpperCase()}`;
  }
  if (!out.postal || !out.city) {
    const text = visible(all);
    const m = text.match(new RegExp(`(\\d{1,6}[A-Za-z]?[- ][^,\\n]{2,60}?),\\s*(?:(?:Suite|Unit|#)\\s*[\\w-]+,\\s*)?([A-Za-zÀ-ÿ.' -]{2,40}),?\\s+(${PROV}|${Object.keys(PROV_NAMES).join("|")})\\.?,?\\s+([ABCEGHJ-NPRSTVXY]\\d[ABCEGHJ-NPRSTV-Z])\\s?(\\d[ABCEGHJ-NPRSTV-Z]\\d)`, "i"));
    if (m) {
      out.street ||= m[1].trim().slice(0, 120);
      out.city ||= m[2].trim().slice(0, 80);
      out.province ||= /^[A-Z]{2}$/i.test(m[3]) ? m[3].toUpperCase() : PROV_NAMES[m[3].toLowerCase()];
      out.postal ||= `${m[4].toUpperCase()} ${m[5].toUpperCase()}`;
    } else if (!out.postal) {
      const pc = text.match(new RegExp(`([A-Za-zÀ-ÿ.' -]{2,40}),?\\s+(${PROV})\\.?,?\\s+${POSTAL.source}`, "i"));
      if (pc) {
        out.city ||= pc[1].trim().split(/\s{2,}|,/).pop()!.trim().slice(0, 80);
        out.province ||= pc[2].toUpperCase();
        out.postal = `${pc[3].toUpperCase()} ${pc[4].toUpperCase()}`;
      }
    }
  }

  // booking link: a known booking service linked from the site
  const booking = hrefs.find((h) => /^https?:/i.test(h) && BOOKING.test(h));
  if (booking && booking.length <= 200) out.bookingUrl = booking; // the import's limit (lib/import/companies.ts)

  // logo: structured data, then the site's app icon (at least 180 px), then an <img> named "logo"
  const logo = urlOf(biz.logo)
    || (home.match(/<link[^>]+rel=["'][^"']*apple-touch-icon[^"']*["'][^>]*href=["']([^"']+)["']/i) ?? home.match(/<link[^>]+href=["']([^"']+)["'][^>]*rel=["'][^"']*apple-touch-icon/i) ?? [])[1]
    || (home.match(/<img[^>]+(?:class|id|alt)=["'][^"']*logo[^"']*["'][^>]*src=["']([^"']+\.(?:png|jpe?g|webp)(?:\?[^"']*)?)["']/i) ?? home.match(/<img[^>]+src=["']([^"']*logo[^"']*\.(?:png|jpe?g|webp)(?:\?[^"']*)?)["']/i) ?? [])[1]
    || "";
  const logoUrl = logo ? abs(logo, base) : null;
  const fits = (u: string) => u.length <= 500; // the import's limit for picture links
  if (logoUrl && !/\.svg(\?|$)/i.test(logoUrl.pathname) && fits(logoUrl.toString())) out.logoUrl = logoUrl.toString().replace(/^http:/, "https:");

  // cover: the picture the site shares on social media
  const cover = metaOf(home, "og:image") || metaOf(home, "twitter:image") || urlOf(Array.isArray(biz.image) ? biz.image[0] : biz.image);
  const coverUrl = cover ? abs(cover, base) : null;
  if (coverUrl && !/\.svg(\?|$)/i.test(coverUrl.pathname) && fits(coverUrl.toString()) && coverUrl.toString() !== out.logoUrl) out.coverUrl = coverUrl.toString().replace(/^http:/, "https:");

  // name and description: what the site calls itself
  const title = squash((home.match(/<title[^>]*>([\s\S]*?)<\/title>/i) ?? [])[1] ?? "");
  const name = s(biz.name) || metaOf(home, "og:site_name") || title.split(/\s[|\-–—:·]\s|\s[|–—·]|[|–—·]\s/)[0].trim();
  if (name && name.length <= 100) out.name = name;
  const desc = s(biz.description) || metaOf(home, "description") || metaOf(home, "og:description");
  if (desc.length >= 20) out.description = desc.slice(0, 1000);
  return out;
}
