/**
 * Dec 3 (SK): Jobs, Courses and Businesses for sale are paused for a few months. Their menu links are hidden and their
 * pages answer "not found". The code and data stay as they are: set a section back to false to bring it back.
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
