/**
 * Dec 7 (SK): the Members page's referral tabs. A member "can help me" when one of their skills shares a word with
 * something I said I need; "I can help" when something they are looking for shares a word with what I offer.
 * Words shorter than 4 letters ("and", "for") are ignored.
 */
function words(list: string[]): string[] {
  const out = new Set<string>();
  for (const s of list) for (const w of String(s).toLowerCase().split(/[^a-zà-ÿ]+/)) if (w.length > 3) out.add(w);
  return [...out];
}

/** The items in `list` that share a word with anything in `want`. */
export function hits(list: string[], want: string[]): string[] {
  const w = new Set(words(want));
  if (!w.size) return [];
  return list.filter((x) => words([x]).some((k) => w.has(k)));
}

/** "Toronto, ON" → "ON". */
export const provinceOf = (location: string | null | undefined) => (location ?? "").split(",").pop()?.trim().toUpperCase().slice(0, 2) ?? "";

export const MEMBER_TABS = [
  ["helpme", "Can help me"],
  ["ihelp", "I can help"],
  ["near", "Near me"],
  ["all", "Everyone"],
] as const;
export type MemberTab = (typeof MEMBER_TABS)[number][0];
