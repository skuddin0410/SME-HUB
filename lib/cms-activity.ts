import { describeEvent, isUuid, type CmsEvent } from "@/lib/cms-format";

/**
 * CMS review R2 (Dec 10, SK): Live activity in plain words. Each row names what changed ("left the group Retail
 * Roundtable"), and a burst of the same change becomes one line ("deleted the group Retail Roundtable and removed its
 * 12 members"). Pure, so it is tested; the names are looked up by the page (liveNamesFor).
 */

export type Ref = ["groups" | "profiles" | "companies" | "posts", string];
type Names = Map<string, string>;

const rowOf = (e: CmsEvent): Record<string, unknown> => ((e.action === "update" ? e.data.row : e.data) as Record<string, unknown>) ?? {};
const id = (v: unknown) => (isUuid(v) ? v : null);
const snip = (t: unknown, max = 60) => {
  const s = String(t ?? "").replace(/\s+/g, " ").trim();
  return s ? `“${s.length > max ? `${s.slice(0, max - 1)}…` : s}”` : "";
};
const stars = (n: unknown) => { const k = Math.max(0, Math.min(5, Number(n) || 0)); return k ? ` ${"★".repeat(k)}${"☆".repeat(5 - k)}` : ""; };

/** The records a line mentions, so their names can be loaded in one go. */
export function liveRefs(e: CmsEvent): Ref[] {
  const r = rowOf(e);
  const out: Ref[] = [];
  const g = id(r.group_id) ?? (e.entity === "groups" ? id(r.id) : null);
  if (g) out.push(["groups", g]);
  const c = id(r.company_id) ?? (e.entity === "companies" ? id(r.id) : null);
  if (c) out.push(["companies", c]);
  for (const k of ["user_id", "addressee_id", "recipient_id", "followee_id", "blocked_id", "profile_id"]) {
    const p = id(r[k]);
    if (p && p !== e.actor_id) out.push(["profiles", p]);
  }
  const post = id(r.post_id);
  if (post) out.push(["posts", post]);
  return out;
}

const nm = (names: Names, kind: Ref[0], v: unknown) => (isUuid(v) ? names.get(`${kind}:${v}`) : undefined);

/** One line: what this person did, with names. Falls back to the older wording for anything else. */
export function liveLine(e: CmsEvent, names: Names): string {
  const r = rowOf(e);
  const group = nm(names, "groups", r.group_id) ?? (e.entity === "groups" ? (typeof r.name === "string" ? r.name : nm(names, "groups", r.id)) : undefined);
  const theGroup = group ? `the group ${group}` : "a group";
  const company = nm(names, "companies", r.company_id) ?? (e.entity === "companies" && typeof r.name === "string" ? r.name : undefined);
  const person = (k: string) => nm(names, "profiles", r[k]);
  const post = nm(names, "posts", r.post_id);
  const ins = e.action === "insert", del = e.action === "delete";
  switch (e.entity) {
    case "group_members": {
      const self = !e.actor_id || r.user_id === e.actor_id;
      if (ins) return self ? `joined ${theGroup}` : `added ${person("user_id") ?? "a member"} to ${theGroup}`;
      if (del) return self ? `left ${theGroup}` : `removed ${person("user_id") ?? "a member"} from ${theGroup}`;
      break;
    }
    case "groups":
      if (ins) return `created ${theGroup}`;
      if (del) return `deleted ${theGroup}`;
      return `edited ${theGroup}`;
    case "posts":
      if (ins) return `posted${group ? ` in ${group}` : ""}${r.body ? `: ${snip(r.body)}` : ""}`;
      if (del) return `deleted a post${r.body ? ` ${snip(r.body, 40)}` : ""}`;
      break;
    case "comments":
      if (ins) return `commented${post ? ` on ${post}` : ""}${r.body ? `: ${snip(r.body, 50)}` : ""}`;
      break;
    case "reactions":
      if (ins) return `reacted ${r.kind === "love" ? "Insightful" : r.kind === "celebrate" ? "Celebrate" : "Helpful"}${post ? ` to ${post}` : " to a post"}`;
      break;
    case "connections":
      if (ins) return `sent a connection request${person("addressee_id") ? ` to ${person("addressee_id")}` : ""}`;
      if (del) return `removed a connection${person("addressee_id") ? ` with ${person("addressee_id")}` : ""}`;
      break;
    case "company_reviews":
      if (ins) return `reviewed ${company ?? "a business"}${stars(r.rating)}`;
      break;
    case "companies":
      if (ins) return `added the business page ${company ?? ""}`.trim();
      if (del) return `deleted the business page ${company ?? ""}`.trim();
      break;
    case "business_follows":
      if (ins) return `followed ${company ?? "a business"}`;
      break;
    case "profiles":
      if (ins) return "joined SMB Circle";
      break;
  }
  const old = describeEvent(e);
  return old.charAt(0).toLowerCase() + old.slice(1);
}

export type LiveItem = { e: CmsEvent; more: CmsEvent[]; summary: string | null };
const WINDOW = 2 * 60_000;
const close = (a: CmsEvent, b: CmsEvent) => Math.abs(new Date(a.at).getTime() - new Date(b.at).getTime()) <= WINDOW;

/** Folds bursts: a deleted group with its memberships, and the same change by the same person within two minutes. */
export function collapseEvents(events: CmsEvent[]): LiveItem[] {
  const used = new Set<number>();
  const out: LiveItem[] = [];
  for (let i = 0; i < events.length; i++) {
    if (used.has(i)) continue;
    const e = events[i];
    used.add(i);
    const more: CmsEvent[] = [];
    if (e.entity === "groups" && e.action === "delete") {
      const gid = rowOf(e).id;
      events.forEach((x, j) => {
        if (!used.has(j) && x.entity === "group_members" && x.action === "delete" && rowOf(x).group_id === gid && close(x, e)) { used.add(j); more.push(x); }
      });
      out.push({ e, more, summary: more.length ? `and removed its ${more.length} ${more.length === 1 ? "member" : "members"}` : null });
      continue;
    }
    let last = e;
    for (let j = i + 1; j < events.length; j++) {
      if (used.has(j)) continue;
      const x = events[j];
      if (x.actor_id !== e.actor_id || x.entity !== e.entity || x.action !== e.action || !close(x, last)) break;
      used.add(j); more.push(x); last = x;
    }
    out.push({ e, more, summary: more.length ? `and ${more.length} more like it` : null });
  }
  return out;
}
