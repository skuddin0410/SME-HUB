/** CMS Phase 4a (Dec 9, SK): words instead of raw values, and counts that read right ("1 post", not "1 posts"). */

/** "1 post", "3 posts", "1 reply", "2 replies". */
export function plural(n: number, one: string, many?: string): string {
  const word = n === 1 ? one : (many ?? (/[^aeiou]y$/.test(one) ? `${one.slice(0, -1)}ies` : /(s|x|ch|sh)$/.test(one) ? `${one}es` : `${one}s`));
  return `${n.toLocaleString("en-CA")} ${word}`;
}

/** "a business", "an event", "an hour". */
export function aAn(word: string): string {
  const w = word.trim();
  return `${/^(?:[aeio]|u(?!ni|se|sa|su|ro)|hour|honest)/i.test(w) ? "an" : "a"} ${w}`;
}

export const POST_KINDS: Record<string, string> = { update: "Update", question: "Question", win: "Win", offer: "Offer", hiring: "Hiring", intro: "Introduction" };
export const VISIBILITY: Record<string, string> = { public: "Public", members: "Members only", connections: "Connections only", private: "Only me" };

/**
 * The plans as the CMS names them: Free, Plus, Advisor. "elite" is an old name for Plus (Update 63) and used to show
 * as a second "Plus member" in every plan menu; it is read as Plus and never offered.
 */
export const CMS_PLANS: Record<string, string> = { owner: "Free", plus: "Plus", advisor: "Advisor" };
export const planLabel = (p: string | null | undefined) => (p === "elite" ? "Plus" : CMS_PLANS[p ?? ""] ?? "Free");

/** A raw value shown through a form's own option labels: "start" becomes "Getting started". */
export function optionLabel(v: unknown, options: [string, string][] | undefined): string | null {
  if (v === null || v === undefined || !options?.length) return null;
  return options.find(([k]) => k === String(v))?.[1] ?? null;
}
