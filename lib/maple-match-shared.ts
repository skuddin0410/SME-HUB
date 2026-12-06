/**
 * Update 83 (feedback round 4): how Maple matches people to a request, in a way it can explain.
 * Shared by the server (scoring) and the tests. No imports.
 */

/** Words that only say "find me someone", not what for. */
const ASKING = new Set(
  ("who can help me with find need looking for recommend someone somebody anyone know a an the for to me my i please person people " +
    "member members expert experts help helps hire get good best near local in on of and or with can could would you your our we " +
    "is are be do does who what where how someone's anybody some advice advise suggest connect introduce talk speak").split(" "),
);

/**
 * Words that mean the same thing to a small business owner. A request that says "bookkeeper" also finds members
 * who wrote "accounting", "QuickBooks" or "CPA". Every group is matched as word stems.
 */
export const SYNONYMS: string[][] = [
  ["bookkeep", "account", "cpa", "quickbooks", "xero", "tax", "gst", "hst", "payroll", "finance", "financial statement"],
  ["market", "brand", "social media", "seo", "advertis", "content", "promot", "instagram", "growth"],
  ["sales", "selling", "lead", "customer", "client", "business development", "b2b"],
  ["legal", "lawyer", "law", "contract", "lease", "paralegal", "complian", "incorporat", "trademark"],
  ["hiring", "hire", "recruit", "hr", "human resource", "staff", "employee", "talent", "onboard"],
  ["fund", "grant", "loan", "financ", "investor", "capital", "bank", "cash flow", "lending"],
  ["website", "web design", "web develop", "wordpress", "shopify", "e-commerce", "ecommerce", "online store", "developer"],
  ["automat", "artificial intelligence", "chatgpt", "software", "tech", "it support", "data"],
  ["export", "import", "trade", "customs", "shipping", "logistic", "freight", "supply chain"],
  ["design", "graphic", "logo", "print", "packaging", "photograph", "video"],
  ["cater", "food", "restaurant", "bakery", "chef", "event"],
  ["construct", "renovat", "contractor", "plumb", "electric", "trades", "carpent", "roof"],
  ["mentor", "coach", "strategy", "consult", "advisor", "business plan"],
  ["insurance", "insur", "risk", "benefits"],
  ["sustain", "esg", "green", "climate"],
];

/** The topic words in a request, each as a stem ("bookkeeper" -> "bookkeep"). */
export function topicWords(q: string): string[] {
  return String(q ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9à-ÿ\s/&+-]/g, " ")
    .split(/[\s/&+-]+/)
    .filter((w) => w.length >= 2 && !ASKING.has(w))
    .map((w) => w.replace(/(ers|er|ing|ings|ies|es|s)$/, "") || w)
    .filter((w) => w.length >= 2);
}

/** A request with no topic at all ("who can help me?") gets a clarifying question first. */
export const isBroad = (q: string) => topicWords(q).length === 0;

/** The request's words plus their synonyms, at most 24, for the database search (words under 3 letters only pick a group). */
export function expandTerms(q: string): string[] {
  const words = topicWords(q).map((w) => (w === "ai" ? "artificial intelligence" : w === "hr" ? "human resource" : w));
  const out = new Set(words);
  for (const g of SYNONYMS) if (words.some((w) => g.some((s) => (w.length >= 3 && s.startsWith(w)) || (s.split(" ")[0].length >= 3 && w.startsWith(s.split(" ")[0])) || w === s))) g.forEach((s) => out.add(s));
  return [...out].filter((t) => t.length >= 3).slice(0, 24);
}

/** The words a member's field matched, for "Why this match" ("bookkeeping", not the stem). */
export function matchedPhrases(text: string, terms: string[], max = 2): string[] {
  const parts = String(text ?? "").split(/[,|·;]+/).map((s) => s.trim()).filter(Boolean);
  const low = terms.map((t) => t.toLowerCase());
  return parts.filter((p) => low.some((t) => p.toLowerCase().includes(t))).slice(0, max);
}

export type PoolRow = {
  id: string; full_name: string | null; headline: string | null; location: string | null; avatar_url: string | null;
  profile_type: string | null; plan: string | null; helps: string[] | null; availability: string[] | null; biz: string | null;
  hit_helps: boolean; hit_headline: boolean; hit_biz: boolean; post_hits: number; rec_hits: number; recs: number; last_active: string | null;
};
export type Scored = { row: PoolRow; score: number; why: string[] };

const DAY = 86_400_000;

/**
 * Relevance first (what they say they help with counts most, then the business they run, their headline, what they
 * posted and what others recommend them for), then availability and recent activity. Popularity (followers) plays
 * no part, and repeating a keyword many times earns nothing extra. A member marked "not a match" for this request
 * is left out; "good match" moves them up.
 */
export function scoreMatches(rows: PoolRow[], terms: string[], opts: { city?: string; now?: number; bad?: Set<string>; good?: Set<string> } = {}): Scored[] {
  const now = opts.now ?? Date.now();
  const myCity = (opts.city ?? "").split(",")[0].trim().toLowerCase();
  return rows
    .filter((r) => !opts.bad?.has(r.id))
    .map((r) => {
      let s = 0;
      const why: string[] = [];
      if (r.hit_helps) {
        s += 40;
        const m = matchedPhrases((r.helps ?? []).join(", "), terms);
        why.push(m.length ? `Lists “${m.join("”, “")}” under Can help with` : "Says they can help with this");
      }
      if (r.hit_biz) {
        s += 25;
        const biz = (r.biz ?? "").split("|")[0].trim().split(/\s{2,}/)[0];
        why.push(biz ? `Runs a business in this area` : "Their business does this");
      }
      if (r.hit_headline) {
        s += 15;
        if (!r.hit_helps) why.push(`Headline: “${(r.headline ?? "").slice(0, 60)}”`);
      }
      if (r.rec_hits > 0) {
        s += 10 + Math.min(r.rec_hits, 3) * 3;
        why.push(`Recommended for this by ${r.rec_hits === 1 ? "a member" : `${r.rec_hits} members`}`);
      }
      if (r.post_hits > 0) {
        s += 6 + Math.min(r.post_hits, 3) * 2;
        why.push(`Posted about it recently`);
      }
      const avail = (r.availability ?? []).filter(Boolean);
      if (avail.length) {
        s += 6;
        why.push(`Open to ${avail.slice(0, 2).join(" and ").toLowerCase()}`);
      }
      const last = r.last_active ? now - new Date(r.last_active).getTime() : Infinity;
      if (last < 7 * DAY) { s += 8; why.push("Active this week"); }
      else if (last < 30 * DAY) s += 4;
      const city = (r.location ?? "").split(",")[0].trim().toLowerCase();
      if (myCity && city && city === myCity) { s += 5; why.push(`Also in ${r.location!.split(",")[0].trim()}`); }
      if (r.profile_type === "advisor" || r.plan === "advisor") s += 3;
      if (opts.good?.has(r.id)) s += 12;
      return { row: r, score: s, why: why.slice(0, 3) };
    })
    .filter((x) => x.score >= 15)
    .sort((a, b) => b.score - a.score || String(a.row.full_name).localeCompare(String(b.row.full_name)));
}

/** "Why this match" in one line. */
export const whyLine = (why: string[]) => why.join(" · ");

/** A short, specific title for a help request, from the member's own question. */
export function requestTitle(q: string): string {
  const s = String(q ?? "").replace(/\s+/g, " ").trim().replace(/[?.!]+$/, "");
  const words = topicWords(s);
  const clean = s.replace(/^(hi|hello|hey)[,!\s]+/i, "").replace(/^(who can help( me)?( with)?|can anyone help( me)?( with)?|i need( help)?( with)?|looking for|need)\s+/i, "");
  const base = clean.length >= 8 ? clean : words.join(" ");
  const t = base.charAt(0).toUpperCase() + base.slice(1);
  return (t.length > 90 ? `${t.slice(0, 87).trim()}…` : t) || "Looking for help with my business";
}

/** A first private message the member checks before sending. */
export function draftMessage(first: string, q: string, why: string): string {
  const ask = String(q ?? "").replace(/\s+/g, " ").trim();
  return `Hi ${first || "there"}, I found you through Maple on SMB Circle${why ? ` (${why.split(" · ")[0].replace(/^Lists /, "you list ").replace(/ under Can help with$/, "")})` : ""}. ${ask ? `I’m looking for help with this: ${ask.endsWith("?") || ask.endsWith(".") ? ask : `${ask}.`}` : "I’d value your advice on my business."} Would you be open to a quick chat?`;
}
