import type { CmsEvent } from "@/lib/cms-format";

/**
 * CMS Phase 6a (Dec 9, SK): the audit log in plain words. "Deleted the group “Toronto Food Founders”" instead of
 * "Delete groups 3f2a91c0"; "Status: Waiting for approval → Published" instead of "status: pending → published".
 * Pure, so it is tested without a database. Names the entry didn't store are looked up by the page (resolveNames).
 */

/** What each kind of record is called, with "the" / "a". */
const NOUN: Record<string, string> = {
  profiles: "member", posts: "post", comments: "comment", groups: "group", companies: "business page", hub_events: "event",
  courses: "course", help_articles: "help article", help_topics: "help topic", grant_programs: "grant program", reviews: "review",
  business_reviews: "review", team_roles: "team member", hub_settings: "settings", import_jobs: "company import", connections: "connection",
  business_photos: "business photo", business_private: "business contact details", business_services: "business service",
  lessons: "lesson", course_sections: "course section", event_speakers: "event speaker", held_items: "held item",
  contact_messages: "contact message", reports: "report", workflows: "workflow", jobs: "job",
};
const nounOf = (entity: string, what?: string) => NOUN[what ?? ""] ?? NOUN[entity] ?? entity.replace(/_/g, " ").replace(/s$/, "");
const WHAT: Record<string, string> = { member: "profiles", post: "posts", comment: "comments", group: "groups", business: "companies", event: "hub_events", course: "courses", team: "team_roles", staff: "team_roles", review: "reviews" };

/** Verbs for "thing.verb" actions. */
const VERB: Record<string, string> = {
  create: "Added", add: "Added", update: "Changed", delete: "Deleted", hide: "Hid", unhide: "Showed again", pin: "Pinned", unpin: "Unpinned",
  suspend: "Suspended", reactivate: "Reactivated", archive: "Archived", unarchive: "Opened again", publish: "Published", unpublish: "Moved back to draft",
  draft: "Moved back to draft", cancel: "Cancelled", restore: "Restored", duplicate: "Duplicated", export: "Exported", remove: "Removed",
  grant: "Gave CMS access to", revoke: "Took CMS access from", role: "Changed the role of", lesson_update: "Changed a lesson in",
  manual_add: "Added", flagship: "Made a flagship event:", unflagship: "Removed flagship from", registration_cancel: "Cancelled a registration for",
  enrolment_remove: "Removed someone from", instructor_order: "Reordered the instructors of", demo: "Marked as demo", undemo: "Marked as real",
  // CMS Phase 6c: group tools
  edit: "Changed", add_member: "Added a member to", remove_member: "Removed a member from", make_moderator: "Made a moderator in",
  remove_moderator: "Took a moderator role away in", make_admin: "Made a group admin in", remove_admin: "Took a group admin role away in",
  approve_request: "Let someone into", decline_request: "Declined a request to join", invite_email: "Sent email invitations for",
  invite_resend: "Sent an invitation again for", invite_cancel: "Cancelled an invitation to", cancel_invite: "Cancelled an invitation to",
  move_group: "Moved to another group:", transfer: "Transferred ownership of",
  // CMS Phase 6d: clean-up
  official: "Marked as official:", unofficial: "Took the official mark off", merge: "Merged a duplicate into",
};

/** Actions whose wording is its own sentence. */
const SENTENCE: Record<string, string> = {
  "business.bulk_import": "Imported companies from Excel",
  "member.setup_link": "Made a new set-up link for",
  "member.export": "Exported members to a spreadsheet",
  "undo": "Undid a delete",
};

const STATUS_WORD: Record<string, string> = {
  pending: "Waiting for approval", published: "Published", draft: "Draft", rejected: "Not approved", active: "Active", suspended: "Suspended",
  archived: "Archived", deleted: "Deleted", open: "Open", closed: "Closed", held: "Held for review", removed: "Removed", checked: "Checked",
  rolled_back: "Undone", done: "Done", running: "Running", paused: "Paused", live: "Live",
};
const BUSINESS_STATUS_VERB: Record<string, string> = { published: "Published", draft: "Moved to draft", rejected: "Did not approve", pending: "Sent back for approval" };

/** Field names as people say them. Anything not here is turned into words ("cover_fade" → "Cover fade"). */
const FIELD: Record<string, string> = {
  full_name: "Name", name: "Name", title: "Title", headline: "Headline", location: "City", city: "City", prov: "Province", province: "Province",
  website: "Website", sub: "Speciality", category: "Category", kind: "How customers reach them", description: "Description", about: "About",
  status: "Status", plan: "Plan", member_type: "Plan", role: "Role", is_private: "Private", is_sample: "Demo account", logo_url: "Logo",
  cover_url: "Cover photo", avatar_url: "Profile photo", cover_fade: "Cover fade", hours: "Opening hours", closures: "Closed days",
  show_email: "Email shown", show_phone: "Phone shown", show_address: "Address shown", show_whatsapp: "WhatsApp shown", contact_vis: "Who sees contact details",
  primary_action: "Main button", booking_url: "Booking link", social: "Social links", tz: "Time zone", service_area: "Area served",
  starts_at: "Starts", ends_at: "Ends", cancelled_at: "Cancelled", price: "Price", cap: "Capacity", flagship: "Flagship", fmt: "Format",
  summary: "Summary", topic: "Topic", level: "Level", access: "Access", body: "Text", visibility: "Who can see it", hidden_at: "Hidden",
  comments_closed: "Comments turned off", pinned_at: "Pinned", suspend_reason: "Suspension reason", bio: "Bio", handle: "Profile address",
};
const SKIP = new Set(["updated_at", "created_at", "id", "search", "fts", "position", "updated_by", "edited_at", "last_seen_at", "slug_history"]);

const PLAN: Record<string, string> = { free: "Free", owner: "Free", plus: "Plus", elite: "Plus", advisor: "Advisor" };
const ROLE: Record<string, string> = { member: "Member", admin: "Admin", moderator: "Moderator", editor: "Editor" };
const KIND: Record<string, string> = { storefront: "A place customers visit", service: "They go to the customer", online: "Online" };
const cap = (s: string) => s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

export const fieldLabel = (k: string) => FIELD[k] ?? cap(k.replace(/_url$/, "").replace(/_at$/, ""));

/** One value, as people would say it. */
export function valueWords(field: string, v: unknown): string {
  if (v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length)) return "empty";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "string") {
    if (field === "status") return STATUS_WORD[v] ?? cap(v);
    if (field === "plan" || field === "member_type") return PLAN[v] ?? cap(v);
    if (field === "role") return ROLE[v] ?? cap(v);
    if (field === "kind") return KIND[v] ?? cap(v);
    if (field === "cover_fade" || field === "level" || field === "access" || field === "visibility" || field === "fmt") return cap(v === "inperson" ? "in person" : v);
    if (/^https?:\/\/.+\.(png|jpe?g|webp|gif)(\?.*)?$/i.test(v)) return "a picture";
    if (/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(v)) {
      const d = new Date(v);
      if (!Number.isNaN(d.getTime())) return d.toLocaleString("en-CA", { timeZone: "America/Toronto", dateStyle: "medium", timeStyle: "short" });
    }
    const t = v.replace(/\s+/g, " ").trim();
    return t.length > 60 ? `${t.slice(0, 57)}…` : t;
  }
  if (typeof v === "number") return v.toLocaleString("en-CA");
  return "changed";
}

export type Change = { label: string; from: string; to: string };

/** What changed, as before → after (at most 8). Objects (hours, links) say only that they changed. */
export function auditChangeList(e: CmsEvent): Change[] {
  const c = (e.data.changed as Record<string, { from: unknown; to: unknown }> | undefined) ?? {};
  const out: Change[] = [];
  for (const [k, v] of Object.entries(c)) {
    if (SKIP.has(k) || !v || typeof v !== "object" || !("to" in v)) continue;
    const complex = (x: unknown) => x !== null && typeof x === "object";
    if (complex(v.from) || complex(v.to)) out.push({ label: fieldLabel(k), from: "", to: "changed" });
    else {
      const from = valueWords(k, v.from);
      const to = valueWords(k, v.to);
      if (from !== to) out.push({ label: fieldLabel(k), from, to });
    }
  }
  return out.slice(0, 8);
}

/** Extra facts a team action stored (rows imported, the new role…), as short lines. Names are left out (they're in the sentence). */
export function auditFacts(e: CmsEvent): string[] {
  if (e.data.auto === true) return [];
  const d = e.data;
  if (e.action === "business.bulk_import") {
    const rows = Number(d.rows ?? 0);
    const links = Number(d.links ?? 0);
    return [`${rows} ${rows === 1 ? "company" : "companies"} added${links ? `, ${links} web ${links === 1 ? "link" : "links"}` : ""}`];
  }
  const out: string[] = [];
  for (const [k, v] of Object.entries(d)) {
    if (["name", "title", "auto", "row", "changed", "email"].includes(k) || v === null || typeof v === "object") continue;
    if (k === "count") out.push(`${Number(v).toLocaleString("en-CA")} rows`);
    else if (k === "draft") out.push(v ? "Saved as a draft" : "Published straight away");
    else out.push(`${fieldLabel(k)}: ${valueWords(k, v)}`);
  }
  return out.slice(0, 6);
}

/** The name stored with an entry, if any (team actions store "name" or "title"; automatic ones store the row). */
export function storedName(e: CmsEvent): string | null {
  const pick = (o: Record<string, unknown> | undefined) =>
    o ? (["name", "full_name", "title", "question", "label", "email"].map((k) => o[k]).find((v) => typeof v === "string" && v.trim()) as string | undefined) : undefined;
  return pick(e.data) ?? pick(e.data.row as Record<string, unknown> | undefined) ?? null;
}

/**
 * The sentence: "Deleted the group", plus the name it is about (shown after it), or null when there is none.
 * `name` is the stored or looked-up name; "(no longer exists)" is passed in by the page for deleted records it can't name.
 */
export function auditSentence(e: CmsEvent, name: string | null): { verb: string; name: string | null } {
  if (SENTENCE[e.action]) return { verb: SENTENCE[e.action], name: e.action === "member.setup_link" ? name : null };
  if (e.entity === "hub_settings") return { verb: "Changed the settings:", name: cap(String(e.entity_id ?? "")) };
  const [what, verbKey] = e.action.includes(".") ? e.action.split(".") : [null, e.action === "insert" ? "create" : e.action];
  const entity = what ? WHAT[what] ?? e.entity : e.entity;
  const noun = nounOf(entity, what ?? undefined);
  if (what === "business" && verbKey === "status") {
    const s = String(e.data.status ?? "");
    return { verb: `${BUSINESS_STATUS_VERB[s] ?? "Changed the status of"} the business page`, name };
  }
  if (what === "team" && verbKey === "role") {
    const r = String(e.data.role);
    return { verb: `Made ${r === "admin" ? "an admin" : r === "editor" ? "an editor" : "a moderator"}:`, name };
  }
  if (what === "team" && verbKey === "add") return { verb: `Added to the team as ${ROLE[String(e.data.role)] ?? "team member"}:`, name };
  const verb = VERB[verbKey ?? ""] ?? cap(verbKey ?? e.action);
  // "Made a flagship event:" names the thing itself; "Gave CMS access to" and "Removed someone from" end with their preposition
  if (verb.endsWith(":")) return { verb, name };
  if (/ (to|from|of|for|in)$/.test(verb)) return { verb: `${verb} the ${noun}`, name };
  if (name) return { verb: `${verb} the ${noun}`, name };
  return { verb: `${verb} ${/^[aeiou]/i.test(noun) ? "an" : "a"} ${noun}`, name: null };
}

/**
 * One team action often writes two entries: the team's own ("business.update") and the database's automatic one
 * with the field changes. Shows them as one: the team's wording with the automatic entry's changes.
 */
export function mergeAudit(events: CmsEvent[], windowMs = 10_000): (CmsEvent & { merged?: CmsEvent[] })[] {
  const out: (CmsEvent & { merged?: CmsEvent[] })[] = [];
  const used = new Set<number>();
  for (const e of events) {
    if (used.has(e.id)) continue;
    if (e.data.auto === true) {
      const owner = events.find((m) => !used.has(m.id) && m.id !== e.id && m.data.auto !== true && m.actor_id === e.actor_id && m.entity === e.entity
        && m.entity_id === e.entity_id && Math.abs(Date.parse(m.at) - Date.parse(e.at)) <= windowMs);
      if (owner) continue; // shown with its team entry
      out.push(e);
      continue;
    }
    const twins = events.filter((a) => !used.has(a.id) && a.data.auto === true && a.actor_id === e.actor_id && a.entity === e.entity
      && a.entity_id === e.entity_id && Math.abs(Date.parse(a.at) - Date.parse(e.at)) <= windowMs);
    twins.forEach((t) => used.add(t.id));
    out.push(twins.length ? { ...e, merged: twins } : e);
  }
  return out;
}

/** The changes for an entry, including those of the automatic entries merged into it. */
export function changesOf(e: CmsEvent & { merged?: CmsEvent[] }): Change[] {
  const all = [e, ...(e.merged ?? [])].flatMap(auditChangeList);
  const seen = new Set<string>();
  return all.filter((c) => (seen.has(c.label) ? false : (seen.add(c.label), true))).slice(0, 8);
}
