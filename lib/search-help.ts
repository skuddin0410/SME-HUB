import { CATSYN, TAXO } from "@/lib/categories";

/**
 * Update 65 (review item 14): help when a business search finds nothing: a spelling suggestion ("Did you mean
 * bookkeeping?") from the category words, and related categories.
 */
const LISTED = TAXO.flatMap(([main, , subs]) => [main, ...subs]).flatMap((t) => t.toLowerCase().split(/[^a-zà-ÿ]+/));
// one of each too ("bakery" beside "bakeries"), and the everyday words such as "lawyer"
const WORDS = [...new Set([...LISTED, ...LISTED.map((w) => w.replace(/ies$/, "y").replace(/([^s])s$/, "$1")), ...Object.keys(CATSYN)])].filter((w) => w.length > 3);

function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

/** The query with each misspelt word replaced by the closest category word, or null when nothing changes. */
export function didYouMean(q: string): string | null {
  let changed = false;
  const out = q.toLowerCase().split(/\s+/).map((w) => {
    if (w.length < 4 || WORDS.includes(w)) return w;
    let best = w, bd = w.length < 6 ? 1 : Math.max(2, Math.floor(w.length / 4)); // a short word may be one letter out
    for (const c of WORDS) {
      if (Math.abs(c.length - w.length) > bd) continue;
      const dd = distance(w, c);
      if (dd > 0 && dd <= bd) { best = c; bd = dd - 1; }
    }
    if (best !== w) changed = true;
    return best;
  });
  return changed ? out.join(" ") : null;
}

/** Up to 3 main categories whose name or sub-categories share a word with the query. */
export function relatedCategories(q: string, available: string[]): string[] {
  const ws = q.toLowerCase().split(/\s+/).filter((w) => w.length > 3).map((w) => w.slice(0, Math.max(4, w.length - 2)));
  if (!ws.length) return [];
  return TAXO.filter(([main, , subs]) => available.includes(main) && ws.some((w) => [main, ...subs].some((t) => t.toLowerCase().includes(w)))).map(([m]) => m).slice(0, 3);
}
