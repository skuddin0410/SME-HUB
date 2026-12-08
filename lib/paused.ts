/**
 * Dec 3 (SK): Jobs, Courses and Businesses for sale were paused. Dec 7 (SK): they are removed from SMB Circle.
 * Their menu links, plan perks and business-page Jobs tab are hidden, and old links go to Home with a short note.
 * The code and data stay for now, so nothing is lost: set a section back to false to bring it back.
 */
export const PAUSED = { jobs: true, courses: true, forSale: true } as const;

const PREFIXES: [keyof typeof PAUSED, string[]][] = [
  ["jobs", ["/jobs"]],
  ["courses", ["/courses"]],
  ["forSale", ["/for-sale", "/team/for-sale"]],
];

/** True when this link goes to a paused section (so menus and lists can leave it out). */
export function isPaused(href: string): boolean {
  const path = href.split(/[?#]/)[0];
  return PREFIXES.some(([k, ps]) => PAUSED[k] && ps.some((p) => path === p || path.startsWith(`${p}/`)));
}

/** Keeps only the links that are not paused. */
export const live = <T extends { href: string }>(items: T[]): T[] => items.filter((i) => !isPaused(i.href));

/** Dec 7 (SK): where an old link to a removed section goes, and the note shown there. */
export const REMOVED_TO: Record<keyof typeof PAUSED, string> = { jobs: "/feed?removed=jobs", courses: "/feed?removed=courses", forSale: "/feed?removed=forSale" };
export const REMOVED_NOTE: Record<keyof typeof PAUSED, string> = {
  jobs: "Jobs is no longer part of SMB Circle. You can still share a hiring post in the feed.",
  courses: "Courses are no longer part of SMB Circle.",
  forSale: "Businesses for sale is no longer part of SMB Circle.",
};
