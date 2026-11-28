/**
 * What the Hub team sets on the website's Mobile app settings page (hub_settings, key 'mobile').
 * Anything missing or malformed falls back to the defaults, so a bad edit can never break the app.
 */
/** LinkedIn-style bottom bar. Post always sits in the middle; Messages and Me live in the top bar. */
export const TAB_KEYS = ["home", "network", "post", "maple", "notifications"] as const;
export type TabKey = (typeof TAB_KEYS)[number];
export const SECTION_TYPES = ["events", "courses", "groups", "articles", "videos", "directory"] as const;
export type SectionType = (typeof SECTION_TYPES)[number];

export type Section = { type: SectionType; title: string; title_fr?: string; limit: number; ids?: string[]; filter?: string };
export type MorePage = { id: string; title: string; title_fr?: string; sections: Section[] };
export type MoreLink = { label: string; label_fr?: string; url: string };
export type MobileSettings = {
  tabs: TabKey[];
  more: MoreLink[];
  pages: MorePage[];
  storeEnabled: boolean;
  brand: { accent?: string };
};

export const DEFAULT_MOBILE: MobileSettings = {
  tabs: [...TAB_KEYS],
  more: [],
  pages: [
    { id: "show", title: "Small Business Show", title_fr: "Salon des petites entreprises", sections: [
      { type: "events", title: "Upcoming events", title_fr: "Événements à venir", limit: 5 },
      { type: "directory", title: "Exhibitors", title_fr: "Exposants", limit: 12, filter: "Trade show and booth services" },
    ] },
  ],
  storeEnabled: false,
  brand: {},
};

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const safeUrl = (v: unknown) => {
  const s = str(v, 300);
  return /^https:\/\/[^\s<>"]+$/.test(s) || /^\/[A-Za-z0-9/_?=&.-]*$/.test(s) ? s : "";
};

function section(raw: unknown): Section | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (!SECTION_TYPES.includes(r.type as SectionType)) return null;
  const title = str(r.title, 60);
  if (!title) return null;
  const ids = Array.isArray(r.ids) ? r.ids.filter((x): x is string => typeof x === "string" && /^[A-Za-z0-9_-]{1,100}$/.test(x)).slice(0, 20) : undefined;
  return {
    type: r.type as SectionType, title, title_fr: str(r.title_fr, 60) || undefined,
    limit: Math.min(20, Math.max(1, Number(r.limit) || 6)), ids: ids?.length ? ids : undefined, filter: str(r.filter, 80) || undefined,
  };
}

export function normalizeMobile(raw: unknown): MobileSettings {
  if (!raw || typeof raw !== "object") return DEFAULT_MOBILE;
  const r = raw as Record<string, unknown>;
  // the five tabs always exist; the team only changes the order of the four around Post, which stays in the middle.
  // Older saved settings used "discover" for the network tab; "messages" and "more" moved to the top bar.
  const old: Record<string, TabKey> = { discover: "network" };
  let tabs = (Array.isArray(r.tabs) ? r.tabs : []).map((x) => old[x as string] ?? x).filter((x): x is TabKey => TAB_KEYS.includes(x as TabKey));
  tabs = [...new Set(tabs)].filter((x) => x !== "post");
  for (const k of TAB_KEYS) if (k !== "post" && !tabs.includes(k)) tabs.push(k);
  tabs.splice(2, 0, "post");
  const more = (Array.isArray(r.more) ? r.more : []).slice(0, 12).map((m) => {
    const o = (m ?? {}) as Record<string, unknown>;
    return { label: str(o.label, 40), label_fr: str(o.label_fr, 40) || undefined, url: safeUrl(o.url) };
  }).filter((m) => m.label && m.url);
  const pages = Array.isArray(r.pages)
    ? r.pages.slice(0, 8).map((p) => {
      const o = (p ?? {}) as Record<string, unknown>;
      const id = /^[a-z0-9-]{1,40}$/.test(String(o.id)) ? String(o.id) : "";
      return { id, title: str(o.title, 60), title_fr: str(o.title_fr, 60) || undefined,
        sections: (Array.isArray(o.sections) ? o.sections : []).slice(0, 10).map(section).filter((s): s is Section => !!s) };
    }).filter((p) => p.id && p.title && p.sections.length)
    : DEFAULT_MOBILE.pages;
  const accent = str((r.brand as Record<string, unknown> | undefined)?.accent, 7);
  return { tabs, more, pages, storeEnabled: r.storeEnabled === true, brand: /^#[0-9A-Fa-f]{6}$/.test(accent) ? { accent } : {} };
}
