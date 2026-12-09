/** Pure helpers for the CMS: no server or browser imports, so they are unit tested directly. */

export const CMS_PAGE = 25;

/** Page number from the query string: whole, at least 1, at most 10,000. */
export function pageOf(value: string | undefined): number {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n >= 1 ? Math.min(n, 10_000) : 1;
}

/** The inclusive row range Supabase's .range() wants for a page. */
export function rangeOf(page: number, size = CMS_PAGE): [number, number] {
  return [(page - 1) * size, page * size - 1];
}

/** A link to the same list with some filters changed; empty values are dropped. */
export function withParams(path: string, params: Record<string, string | number | undefined | null>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && String(v) !== "") q.set(k, String(v));
  const s = q.toString();
  return s ? `${path}?${s}` : path;
}

/** Search text that is safe inside a PostgREST or() filter (no commas, brackets or wildcards). */
export function cleanSearch(value: string | undefined): string {
  return (value ?? "").replace(/[,()%*\\:"']/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

export function fmtDate(iso: string | null | undefined, withTime = false): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleString("en-CA", {
    year: "numeric",
    month: "short",
    day: "numeric",
    ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}),
    timeZone: "America/Toronto",
  });
}

/** "just now", "5m ago", "3h ago", "2d ago", then a date. */
export function timeAgo(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "never";
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  if (s < 86400 * 7) return `${Math.round(s / 86400)}d ago`;
  return fmtDate(iso);
}

export type CmsEvent = {
  id: number;
  at: string;
  source: "hub" | "cms";
  actor_id: string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  data: Record<string, unknown>;
};

const NOUN: Record<string, string> = {
  profiles: "member",
  posts: "post",
  comments: "comment",
  reactions: "reaction",
  reposts: "repost",
  saved_posts: "bookmark",
  connections: "connection",
  groups: "group",
  group_members: "group membership",
  group_invites: "group invite",
  companies: "business listing",
  company_reviews: "business review",
  messages: "message",
  reports: "report",
  blocks: "block",
  welcome_emails: "welcome email",
};

const row = (e: CmsEvent): Record<string, unknown> =>
  (e.action === "update" ? (e.data.row as Record<string, unknown>) : e.data) ?? {};
const changed = (e: CmsEvent): Record<string, { from: unknown; to: unknown }> =>
  (e.data.changed as Record<string, { from: unknown; to: unknown }>) ?? {};

/** One activity-log entry as a short sentence for the CMS feed. */
export function describeEvent(e: CmsEvent): string {
  const r = row(e);
  const noun = NOUN[e.entity] ?? e.entity.replace(/_/g, " ");
  if (e.source === "cms") {
    const name = typeof e.data.name === "string" && e.data.name ? ` ${e.data.name}` : "";
    return `Admin action: ${e.action.replace(".", " ")}${name}`;
  }
  if (e.action === "insert") {
    switch (e.entity) {
      case "profiles":
        return `New member joined${r.full_name ? `: ${r.full_name}` : ""}`;
      case "posts":
        return `New ${r.kind && r.kind !== "update" ? `${r.kind} ` : ""}post${r.group_id ? " in a group" : ""}`;
      case "reactions":
        return `Reacted ${r.kind === "love" ? "Insightful" : r.kind === "celebrate" ? "Celebrate" : "Helpful"} to a post`;
      case "connections":
        return "Sent a connection request";
      case "group_members":
        return "Joined a group";
      case "messages":
        return "Sent a direct message";
      case "reports":
        return `Reported ${r.post_id ? "a post" : "a member"}`;
      case "welcome_emails":
        return "Welcome email sent";
      case "saved_posts":
        return "Bookmarked a post";
      default:
        return `New ${noun}${typeof r.name === "string" ? `: ${r.name}` : ""}`;
    }
  }
  if (e.action === "delete") return `Deleted a ${noun}`;
  const c = changed(e);
  if (e.entity === "connections" && (c.status?.to as string) === "accepted") return "Accepted a connection request";
  if (e.entity === "messages" && c.read_at) return "Read a direct message";
  if (e.entity === "profiles" && c.status) return `Member ${c.status.to === "suspended" ? "suspended" : "reactivated"}`;
  if (e.entity === "profiles" && c.member_type) return `Plan changed to ${String(c.member_type.to)}`;
  if (e.entity === "profiles" && c.role) return `Role changed to ${String(c.role.to)}`;
  if (e.entity === "posts" && "pinned_at" in c) return c.pinned_at.to ? "Pinned a post" : "Unpinned a post";
  if (e.entity === "reports" && c.status) return `Report marked ${String(c.status.to)}`;
  const fields = Object.keys(c).filter((k) => k !== "updated_at");
  return `Updated a ${noun}${fields.length ? ` (${fields.slice(0, 3).join(", ")})` : ""}`;
}

/** Where an activity-log entry points in the CMS, when it has a page. */
export function eventHref(e: CmsEvent): string | null {
  const r = row(e);
  const id = (k: string) => (isUuid(r[k]) ? (r[k] as string) : null);
  if (e.action === "delete" && e.entity !== "reactions") return null;
  switch (e.entity) {
    case "profiles":
      return id("id") ? `/cms/members/${id("id")}` : null;
    case "posts":
      return id("id") ? `/cms/posts/${id("id")}` : null;
    case "comments":
    case "reactions":
    case "reposts":
    case "saved_posts":
      return id("post_id") ? `/cms/posts/${id("post_id")}` : null;
    case "groups":
      return id("id") ? `/cms/groups/${id("id")}` : null;
    case "group_members":
    case "group_invites":
      return id("group_id") ? `/cms/groups/${id("group_id")}` : null;
    case "companies":
      return "/cms/businesses";
    case "company_reviews":
      return "/cms/reviews";
    case "connections":
      return "/cms/connections";
    case "messages":
      return "/cms/messages";
    case "reports":
      return "/cms/reports";
    case "blocks":
      return "/cms/blocks";
    default:
      return null;
  }
}

/** The member an activity-log entry is mainly about (for the avatar beside it). */
export function eventPerson(e: CmsEvent): string | null {
  if (e.actor_id) return e.actor_id;
  const r = row(e);
  for (const k of ["author_id", "user_id", "requester_id", "sender_id", "owner_id", "reporter_id", "id"]) {
    if (isUuid(r[k]) && (k !== "id" || e.entity === "profiles")) return r[k] as string;
  }
  return null;
}

export const ENTITY_FILTERS: { value: string; label: string }[] = [
  { value: "profiles", label: "Members" },
  { value: "posts", label: "Posts" },
  { value: "comments", label: "Comments" },
  { value: "reactions", label: "Reactions" },
  { value: "reposts", label: "Reposts" },
  { value: "saved_posts", label: "Bookmarks" },
  { value: "connections", label: "Connections" },
  { value: "messages", label: "Messages" },
  { value: "groups", label: "Groups" },
  { value: "group_members", label: "Group members" },
  { value: "companies", label: "Businesses" },
  { value: "company_reviews", label: "Reviews" },
  { value: "reports", label: "Reports" },
  { value: "blocks", label: "Blocks" },
  { value: "welcome_emails", label: "Emails" },
];

/** A row from cms_users(): the profile plus sign-in details from auth. */
export type CmsUser = {
  id: string;
  email: string;
  full_name: string;
  headline: string;
  location: string;
  avatar_url: string | null;
  member_type: "owner" | "plus" | "elite" | "advisor";
  role: "member" | "admin" | "moderator" | "editor";
  status: "active" | "suspended";
  created_at: string;
  last_sign_in_at: string | null;
  email_confirmed_at: string | null;
  provider: string;
  posts: number;
  connections: number;
  /** a demo account (Dec 9, SK) */
  is_sample: boolean;
  total: number;
};

/**
 * Routing for the CMS subdomain (cms.smbhub.ca). On that host every page path is served from
 * app/cms, so "/" is the dashboard and "/members" is the members list; paths that already start
 * with /cms, and the shared /api, /auth, /_next and /brand paths, pass through unchanged.
 * Returns the path to rewrite to, or null to leave the request alone.
 */
export function cmsRewrite(host: string | null, path: string): string | null {
  const name = (host ?? "").toLowerCase().split(":")[0];
  if (!name.startsWith("cms.")) return null;
  if (path === "/cms" || path.startsWith("/cms/")) return null;
  if (/^\/(api|auth|_next|brand)(\/|$)/.test(path) || /\.[a-z0-9]{2,5}$/i.test(path)) return null;
  return path === "/" ? "/cms" : `/cms${path}`;
}

const U = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
/** Every page the CMS has, as the address reads on the CMS subdomain (without /cms). */
const CMS_ROUTES = new RegExp(
  `^/(|login|activity|audit|audit/export|blocks|businesses(/import|/new|/${U})?|comments|connections|emails(/[^/]+)?|messages|notifications|reports|reviews|staff` +
    `|members(/${U})?|posts(/${U})?|groups(/${U})?|content(/[a-z-]+(/new|/[^/]+)?)?|settings(/[a-z-]+)?)/?$`,
  "i",
);

/**
 * On the CMS subdomain, a link to a hub page (for example "Preview" on a business, or "Go to the feed" on a team
 * page shown inside the CMS) belongs on the hub, not in the CMS. Returns the hub address to send it to, or null.
 * The hub is NEXT_PUBLIC_SITE_URL, or the same domain without "cms.".
 */
export function cmsHubRedirect(host: string | null, path: string, search = "", hubUrl = ""): string | null {
  const name = (host ?? "").toLowerCase().split(":")[0];
  if (!name.startsWith("cms.")) return null;
  if (path === "/cms" || path.startsWith("/cms/")) return null;
  if (/^\/(api|auth|_next|brand)(\/|$)/.test(path) || /\.[a-z0-9]{2,5}$/i.test(path)) return null;
  if (CMS_ROUTES.test(path)) return null;
  const hub = (hubUrl || `https://${name.slice(4)}`).replace(/\/$/, "");
  return `${hub}${path}${search}`;
}

// ---------- Audit log (team actions) ----------

/** Names for the tables the audit log can mention, as the team knows them. */
const AUDIT_NOUN: Record<string, string> = {
  ...NOUN,
  hub_settings: "settings",
  mod_settings: "moderation settings",
  safety_config: "safety settings",
  maple_answers: "Maple answer",
  maple_settings: "Maple settings",
  team_roles: "team access",
  hub_events: "event",
  jobs: "job",
  grant_programs: "grant program",
  courses: "course",
  sale_listings: "for-sale listing",
  pavilion_listings: "Pavilion listing",
  advisor_profiles: "advisor",
  help_articles: "help article",
  help_topics: "help topic",
  help_videos: "help video",
  member_blogs: "member blog",
  member_of_day: "Entrepreneur of the Day",
  report_categories: "report category",
  business_claims: "business claim",
  business_reports: "business report",
  spotlight_applications: "spotlight application",
  stories: "story",
  story_items: "story item",
  weekly_threads: "weekly thread",
  thread_replies: "thread reply",
  industries: "industry",
  specialities: "speciality",
  allowed_sites: "allowed website",
  blocked_sites: "blocked website",
  held_items: "held item",
  contact_messages: "contact message",
  host_requests: "host request",
  recommendations: "recommendation",
  profile_ventures: "business on a profile",
  store_products: "store product",
  import_jobs: "company import",
};
export const auditNoun = (entity: string) => AUDIT_NOUN[entity] ?? entity.replace(/_/g, " ");

const AUTO_VERB: Record<string, string> = { insert: "Added", update: "Changed", delete: "Deleted" };

/** One audit entry as a short line: "Suspended a member", "Changed settings: feed", "Deleted a post". */
// team actions logged by name whose generic wording ("Bulk import business") reads badly
const AUDIT_ACTION: Record<string, string> = {
  "business.bulk_import": "Imported companies from Excel",
  "member.setup_link": "Made a new set-up link for a member",
};

export function describeAudit(e: CmsEvent): string {
  const auto = e.data.auto === true;
  if (!auto && AUDIT_ACTION[e.action]) return AUDIT_ACTION[e.action];
  if (!auto) {
    const name = typeof e.data.name === "string" && e.data.name ? `: ${e.data.name}` : "";
    const [what, verb] = e.action.split(".");
    if (verb) return `${verb.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase())} ${auditNoun(what === "member" ? "profiles" : what === "post" ? "posts" : what)}${name}`;
    return `${e.action.replace(/_/g, " ")}${name}`;
  }
  const noun = auditNoun(e.entity);
  const r = (e.data.row as Record<string, unknown>) ?? {};
  if (e.entity === "hub_settings") return `${AUTO_VERB[e.action] ?? "Changed"} settings: ${e.entity_id ?? ""}`;
  const label = ["full_name", "name", "title", "question", "label", "slug"].map((k) => r[k]).find((v) => typeof v === "string" && v) as string | undefined;
  return `${AUTO_VERB[e.action] ?? e.action} ${/^[aeiou]/i.test(noun) ? "an" : "a"} ${noun}${label ? `: ${label.slice(0, 80)}` : ""}`;
}

/** What changed, as "field: before → after" lines (at most 8). */
export function auditChanges(e: CmsEvent): string[] {
  const c = (e.data.changed as Record<string, { from: unknown; to: unknown }> | undefined) ?? {};
  const show = (v: unknown) => (v === null || v === undefined || v === "" ? "empty" : typeof v === "object" ? JSON.stringify(v).slice(0, 60) : String(v).slice(0, 60));
  const lines = Object.entries(c).map(([k, v]) => (v && typeof v === "object" && "from" in v ? `${k.replace(/_/g, " ")}: ${show(v.from)} → ${show(v.to)}` : `${k.replace(/_/g, " ")}: edited`));
  if (!lines.length && e.data.auto !== true) {
    const rest = Object.entries(e.data).filter(([k]) => k !== "name");
    return rest.slice(0, 8).map(([k, v]) => `${k.replace(/_/g, " ")}: ${show(v)}`);
  }
  return lines.slice(0, 8);
}

/** Where an audit entry's record lives in the CMS, when it still exists and has a page. */
export function auditHref(e: CmsEvent): string | null {
  if (e.action === "delete" || e.action.endsWith(".delete")) return null;
  const id = e.entity_id ?? "";
  switch (e.entity) {
    case "profiles":
      return isUuid(id) ? `/cms/members/${id}` : null;
    case "posts":
      return isUuid(id) ? `/cms/posts/${id}` : null;
    case "groups":
      return isUuid(id) ? `/cms/groups/${id}` : null;
    case "hub_settings":
      return `/cms/settings/${id}`;
    default:
      return eventHref({ ...e, data: { ...e.data, ...(((e.data.row as object) ?? {}) as Record<string, unknown>) } });
  }
}

export type AuditSp = { page?: string; admin?: string; entity?: string; kind?: string; from?: string; to?: string; q?: string };
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The Audit log's filters, cleaned: only values the page offers. Shared by the page and its CSV download. */
export function auditFilters(sp: AuditSp) {
  return {
    admin: isUuid(sp.admin) ? sp.admin : "",
    entity: /^[a-z_]{2,40}$/.test(sp.entity ?? "") ? sp.entity! : "",
    kind: ["insert", "update", "delete"].includes(sp.kind ?? "") ? sp.kind! : "",
    from: DAY.test(sp.from ?? "") ? sp.from! : "",
    to: DAY.test(sp.to ?? "") ? sp.to! : "",
    // CMS Phase 6a: a name to look for (letters, digits, spaces and a few marks only, so it is safe in a filter)
    q: (sp.q ?? "").replace(/[^\p{L}\p{N} .-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60),
  };
}

/** The search filter for a name in an audit entry (as stored by the team, or in the automatic entry's row). */
export const auditNameFilter = (q: string) =>
  ["data->>name", "data->>title", "data->>email", "data->row->>name", "data->row->>title", "data->row->>full_name"].map((c) => `${c}.ilike.*${q}*`).join(",");

/** Start and end of a calendar day in Toronto, as UTC timestamps (handles daylight saving). */
export function torontoDayBounds(day: string): { start: string; end: string } {
  const offset = (d: Date) => {
    const part = new Intl.DateTimeFormat("en-US", { timeZone: "America/Toronto", timeZoneName: "longOffset" }).formatToParts(d).find((p) => p.type === "timeZoneName")?.value ?? "GMT-05:00";
    const m = /GMT([+-])(\d{2}):?(\d{2})?/.exec(part);
    return m ? `${m[1]}${m[2]}:${m[3] ?? "00"}` : "-05:00";
  };
  const noon = new Date(`${day}T12:00:00Z`);
  const o = offset(noon);
  return { start: new Date(`${day}T00:00:00${o}`).toISOString(), end: new Date(`${day}T23:59:59.999${o}`).toISOString() };
}
