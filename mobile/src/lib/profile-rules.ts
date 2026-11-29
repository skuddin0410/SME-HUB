/**
 * The website's rules for editing a profile (lib/profile-extra.ts and network-actions.ts on the website), copied so
 * the app accepts exactly what the website accepts. The database checks the same limits again.
 */
export const INDUSTRIES: readonly string[] = ["Food & Drink","Catering & Events","Retail & Shops","Online & E-commerce","Professional Services","Finance, Accounting & Insurance","Legal","Real Estate & Property","Construction & Trades","Home Services","Cleaning & Facilities","Automotive","Logistics & Transport","Manufacturing & Makers","Wholesale & Import/Export","Technology & IT","Marketing, Media & Design","Health & Medical","Wellness, Fitness & Beauty","Education & Training","Childcare & Family","Pets & Animals","Arts, Culture & Entertainment","Travel, Tourism & Hospitality","Agriculture & Farming","Energy & Environment","Staffing & HR","Security & Safety","Personal & Lifestyle Services","Non-profit & Community","Government & Public Sector Suppliers","Other"];
export const TEAM_SIZES = ["Just me", "2 to 5 people", "6 to 20 people", "21 to 50 people"] as const;
export const AVAILABILITY = ["Weekday mornings", "Weekday afternoons", "Evenings", "Weekends"] as const;
/** Types a member may pick for themselves; Advisor and Team are given by the Hub team. */
export const SELF_TYPES = [["owner", "Business owner"], ["maker", "Maker"], ["provider", "Service provider"]] as const;
export const SOCIAL_NETWORKS = [["linkedin", "LinkedIn"], ["facebook", "Facebook"], ["instagram", "Instagram"], ["x", "X"], ["youtube", "YouTube"], ["tiktok", "TikTok"]] as const;
export const LIMITS = { name: 80, headline: 160, bio: 2000, location: 80, website: 200, item: 60, items: 12, history: 6 };

/** Splits "a, b ,c" into at most `max` unique items of 1 to 60 characters. */
export function splitList(raw: string | string[], max = LIMITS.items): string[] {
  const seen = new Set<string>();
  for (const part of (Array.isArray(raw) ? raw : raw.split(/[,\n]/))) {
    const t = part.trim().slice(0, LIMITS.item);
    if (t) seen.add(t);
  }
  return [...seen].slice(0, max);
}

/** Social links must be plain https addresses. A bare "linkedin.com/in/x" is accepted and given https://. */
export function cleanSocialUrl(raw: string): string | null {
  const t = raw.trim();
  if (!t || /^[a-z][a-z0-9+.-]*:(?!\/\/)/i.test(t)) return null;
  const url = /^https?:\/\//i.test(t) ? t.replace(/^http:\/\//i, "https://") : `https://${t}`;
  return /^https:\/\/[^\s<>"']{3,200}$/.test(url) ? url : null;
}

export type ProfileEdit = {
  full_name: string; headline: string; bio: string; location: string; website: string;
  avatar_url: string | null; cover_url: string | null; profile_type: string;
  helps: string[]; needs: string[]; availability: string[]; social: Record<string, string>;
  industry: string; founded: string; team: string; email: string; phone: string;
  history: { role: string; org: string; years: string }[];
};

/** Checks a profile the way the website does. Returns the first problem in plain words, or the cleaned profile. */
export function checkProfile(p: ProfileEdit, now = new Date()): { error: string } | { ok: ProfileEdit } {
  const full_name = p.full_name.trim().slice(0, LIMITS.name);
  if (!full_name) return { error: "Add your name so people can find you." };
  const social: Record<string, string> = {};
  for (const [key, label] of SOCIAL_NETWORKS) {
    const raw = (p.social[key] ?? "").trim();
    if (!raw) continue;
    const url = cleanSocialUrl(raw);
    if (!url) return { error: `${label} needs to be a web address, like linkedin.com/in/yourname.` };
    social[key] = url;
  }
  const founded = p.founded.trim();
  if (founded && (!/^(18|19|20)\d\d$/.test(founded) || Number(founded) > now.getFullYear())) return { error: "Year founded needs to be a year, like 2012." };
  const email = p.email.trim().slice(0, 120);
  if (email && !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(email)) return { error: "That contact email does not look right." };
  const phone = p.phone.trim();
  if (phone && !/^[0-9+()\-. ]{7,25}$/.test(phone)) return { error: "That phone number does not look right." };
  const website = p.website.trim().slice(0, LIMITS.website);
  if (website && !cleanSocialUrl(website)) return { error: "Your website needs to be a web address, like yourbusiness.ca." };
  return { ok: {
    ...p, full_name, headline: p.headline.trim().slice(0, LIMITS.headline), bio: p.bio.trim().slice(0, LIMITS.bio),
    location: p.location.trim().slice(0, LIMITS.location), website, social, founded, email, phone,
    helps: splitList(p.helps), needs: splitList(p.needs),
    availability: p.availability.filter((a) => (AVAILABILITY as readonly string[]).includes(a)),
    industry: INDUSTRIES.includes(p.industry) ? p.industry : "",
    team: (TEAM_SIZES as readonly string[]).includes(p.team) ? p.team : "",
    history: p.history.map((h) => ({ role: h.role.trim().slice(0, 80), org: h.org.trim().slice(0, 80), years: h.years.trim().slice(0, 40) })).filter((h) => h.role).slice(0, LIMITS.history),
  } };
}
