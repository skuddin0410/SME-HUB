/**
 * Speed phase 0: how fast the Hub feels to members, measured in their browsers.
 * Only the kind of page is kept (never an id, a handle or a name), plus the timing and phone/computer.
 */

export const METRICS = ["TTFB", "FCP", "LCP", "INP", "CLS", "NAV"] as const;
export type Metric = (typeof METRICS)[number];
export type SpeedSample = { metric: Metric; value: number; route: string; mobile: boolean };

/** The Hub's pages with a changing part, as in app/: a static name (businesses/mine) wins over a [slug]. */
const PATTERNS = [
  "advisors/[handle]", "blog/[slug]", "businesses/[slug]", "businesses/category/[cat]", "businesses/category/[cat]/[place]",
  "businesses/city/[place]", "businesses/mine/[slug]", "c/[handle]", "consult/[id]", "courses/[slug]", "courses/[slug]/learn/[lesson]",
  "courses/edit/[id]", "deadlines/[file]", "events/[slug]", "for-sale/[slug]", "grants/[id]", "groups/[slug]", "guides/[slug]",
  "hashtags/[tag]", "help/[id]", "jobs/[id]", "member-blogs/[id]", "members/[id]", "news/[slug]", "podcast/[slug]",
  "policies/[slug]", "posts/[id]", "resources/[slug]", "thread/[id]", "tools/[id]",
].map((p) => p.split("/"));

const STATIC = new Set(PATTERNS.flatMap((p) => p.filter((s) => !s.startsWith("["))).concat(["mine", "post", "safe", "host", "manage", "saved", "teaching", "my-learning", "edit", "messages", "new"]));
const ID = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\d+)$/i;

function short(s: string) {
  return s.length > 120 ? s.slice(0, 120) : s;
}

/** "/members/3f2b…" → "/members/[id]"; "/groups/toronto-founders/members" → "/groups/[slug]/members". */
export function routeOf(path: string): string {
  const clean = String(path ?? "").split(/[?#]/)[0];
  if (!clean.startsWith("/")) return "/";
  const parts = clean.split("/").filter(Boolean);
  if (!parts.length) return "/";
  // the longest known pattern that fits the start of the path; any further parts are kept (ids hidden)
  let best: string[] | null = null;
  for (const p of PATTERNS) {
    if (p.length > parts.length) continue;
    const fits = p.every((seg, i) => (seg.startsWith("[") ? !STATIC.has(parts[i]) || ID.test(parts[i]) : seg === parts[i]));
    if (fits && (!best || p.length > best.length || (p.length === best.length && p.filter((s) => s.startsWith("[")).length < best.filter((s) => s.startsWith("[")).length))) best = p;
  }
  const head = best ? best.map((seg) => (seg.startsWith("[") ? (seg === "[handle]" || seg === "[tag]" || seg === "[cat]" || seg === "[place]" || seg === "[file]" || seg === "[lesson]" ? "[slug]" : seg) : seg)) : [];
  const tail = parts.slice(head.length).map((s) => (ID.test(s) ? "[id]" : /^[a-z0-9-]{1,40}$/i.test(s) ? s : "[x]"));
  return short("/" + [...head, ...tail].join("/"));
}

/** What the browser sent, checked: known metric, a real number in range, at most 20 a time. */
export function cleanSamples(raw: unknown): SpeedSample[] {
  if (!Array.isArray(raw)) return [];
  const out: SpeedSample[] = [];
  for (const r of raw) {
    if (out.length >= 20) break;
    if (!r || typeof r !== "object") continue;
    const { m, v, p, mob } = r as { m?: unknown; v?: unknown; p?: unknown; mob?: unknown };
    if (typeof m !== "string" || !(METRICS as readonly string[]).includes(m)) continue;
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0) continue;
    const metric = m as Metric;
    if (metric === "CLS" ? v > 10 : v > 60_000) continue;
    out.push({ metric, value: metric === "CLS" ? Math.round(v * 1000) / 1000 : Math.round(v), route: routeOf(typeof p === "string" ? p : "/"), mobile: mob === true });
  }
  return out;
}
