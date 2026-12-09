/** CMS Phase 6d (Dec 9, SK): field checks, duplicates, merges and post edit history. No server code. */

export const PROVINCE_CODES = ["AB", "BC", "MB", "NB", "NL", "NS", "NT", "NU", "ON", "PE", "QC", "SK", "YT"];

/** What needs fixing on a business page. The same checks as cms_business_checks() in the database. */
export function businessIssues(c: { city?: string | null; province?: string | null; website?: string | null }): string[] {
  const out: string[] = [];
  if (!(c.city ?? "").trim()) out.push("No city");
  const p = (c.province ?? "").trim().toUpperCase();
  if (!p) out.push("No province");
  else if (!PROVINCE_CODES.includes(p)) out.push("Province isn’t one of the 13");
  const w = (c.website ?? "").trim();
  if (!w) out.push("No website");
  else if (!/^https:\/\/[^\s/]+\.[a-z]{2,}/i.test(w)) out.push("Website isn’t a proper https:// address");
  return out;
}

export type DiffPart = { t: "same" | "del" | "ins"; s: string };

/** Word-by-word difference between an older and a newer text (spaces kept), for the edit history. */
export function wordDiff(before: string, after: string): DiffPart[] {
  // words, spaces and punctuation are separate pieces, so "supplier." and "supplier" share the word
  const tokens = (x: string) => x.match(/\s+|[\p{L}\p{N}'’-]+|[^\s\p{L}\p{N}]/gu) ?? [];
  const a = tokens(before);
  const b = tokens(after);
  // longest common subsequence over tokens; posts are short, so the full table is fine
  const n = a.length, m = b.length;
  const L: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const raw: DiffPart[] = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { raw.push({ t: "same", s: a[i] }); i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) raw.push({ t: "del", s: a[i++] });
    else raw.push({ t: "ins", s: b[j++] });
  }
  while (i < n) raw.push({ t: "del", s: a[i++] });
  while (j < m) raw.push({ t: "ins", s: b[j++] });
  // join neighbours of the same kind
  const out: DiffPart[] = [];
  for (const p of raw) {
    const last = out[out.length - 1];
    if (last && last.t === p.t) last.s += p.s;
    else out.push({ ...p });
  }
  return out;
}

type Label = [string, string, string];
const COMPANY: Label[] = [
  ["posts.business_id", "post", "posts"], ["company_reviews.company_id", "review", "reviews"], ["business_follows.company_id", "follower", "followers"],
  ["business_team.company_id", "team member", "team members"], ["business_inquiries.company_id", "enquiry", "enquiries"],
  ["business_jobs.company_id", "job", "jobs"], ["jobs.company_id", "job", "jobs"], ["business_services.company_id", "service", "services"],
  ["business_products.company_id", "product", "products"], ["business_photos.company_id", "photo", "photos"], ["business_events.company_id", "event", "events"],
  ["stories.company_id", "story", "stories"], ["leads.company_id", "lead", "leads"],
];
const MEMBER: Label[] = [
  ["posts.author_id", "post", "posts"], ["comments.author_id", "comment", "comments"],
  ["connections.requester_id", "connection", "connections"], ["connections.addressee_id", "connection", "connections"],
  ["messages.sender_id", "message", "messages"], ["messages.recipient_id", "message", "messages"],
  ["group_members.user_id", "group membership", "group memberships"], ["event_rsvps.user_id", "event registration", "event registrations"],
  ["enrolments.member_id", "course enrolment", "course enrolments"], ["companies.owner_id", "business page", "business pages"],
  ["follows.follower_id", "follow", "follows"], ["follows.followee_id", "follower", "followers"],
];

/** cms_merge_preview's table counts as plain lines ("3 posts"), plus how many other items move too. */
export function mergeLines(preview: Record<string, number>, kind: "company" | "member"): { lines: string[]; other: number } {
  const labels = kind === "company" ? COMPANY : MEMBER;
  const totals = new Map<string, { n: number; one: string; many: string }>();
  let other = 0;
  for (const [key, n] of Object.entries(preview)) {
    const l = labels.find((x) => x[0] === key);
    if (!l) { other += n; continue; }
    const cur = totals.get(l[1]) ?? { n: 0, one: l[1], many: l[2] };
    cur.n += n;
    totals.set(l[1], cur);
  }
  const order = [...new Set(labels.map((l) => l[1]))];
  const lines = order.filter((k) => totals.has(k)).map((k) => { const t = totals.get(k)!; return `${t.n} ${t.n === 1 ? t.one : t.many}`; });
  return { lines, other };
}

/** Groups items by a key, groups in the order first seen. */
export function groupBy<T>(items: T[], key: (x: T) => string): T[][] {
  const m = new Map<string, T[]>();
  for (const x of items) { const k = key(x); m.set(k, [...(m.get(k) ?? []), x]); }
  return [...m.values()];
}
