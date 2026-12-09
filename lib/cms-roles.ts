/**
 * CMS Phase 6a (Dec 9, SK): team roles. Admins can do everything; Moderators look after the inbox, posts, comments,
 * groups, reviews and members (suspend, not delete); Editors look after content, events, courses and business
 * listings. Every CMS page and action names the area it belongs to; anything that names none is for admins only.
 */

export const TEAM_ROLES = ["admin", "moderator", "editor"] as const;
export type TeamRole = (typeof TEAM_ROLES)[number];
export type Area = "any" | "inbox" | "members" | "posts" | "content" | "business" | "admin";

export const ROLE_LABEL: Record<TeamRole, string> = { admin: "Admin", moderator: "Moderator", editor: "Editor" };

export const ROLE_CAN: Record<TeamRole, string[]> = {
  admin: ["Everything, including Team, Settings and the audit log"],
  moderator: ["Inbox: moderation, contact messages, reports", "Posts, comments, groups and reviews: hide, delete, Undo", "Members: view, suspend, reactivate"],
  editor: ["Events, courses, help centre, grants and other content", "Attendance and exhibitors", "Business listings: edit, approve"],
};
export const ROLE_CANNOT: Record<TeamRole, string[]> = {
  admin: [],
  moderator: ["Delete members, change plans, Settings"],
  editor: ["Members, moderation, Settings"],
};

const AREA_ROLES: Record<Exclude<Area, "any">, readonly TeamRole[]> = {
  inbox: ["admin", "moderator"],
  members: ["admin", "moderator"],
  posts: ["admin", "moderator"],
  content: ["admin", "editor"],
  business: ["admin", "editor"],
  admin: ["admin"],
};

export const isTeamRole = (v: unknown): v is TeamRole => typeof v === "string" && (TEAM_ROLES as readonly string[]).includes(v);

/** Can someone with this role use this area? Unknown roles (members) can use nothing. */
export function canUse(role: unknown, area: Area): boolean {
  if (!isTeamRole(role)) return false;
  if (area === "any" || role === "admin") return true;
  return AREA_ROLES[area].includes(role);
}

/** The area a CMS address belongs to (longest matching start wins). Used for the menu. */
const PATHS: [string, Area][] = [
  ["/cms/settings/moderation", "inbox"],
  ["/cms/settings/contact", "inbox"],
  ["/cms/settings/saved-replies", "inbox"],
  ["/cms/settings/businesses", "business"],
  ["/cms/settings", "admin"],
  ["/cms/reports", "inbox"],
  ["/cms/members/export", "admin"],
  ["/cms/members/merge", "admin"],
  ["/cms/members/duplicates", "admin"],
  ["/cms/members/launch", "admin"],
  ["/cms/members", "members"],
  ["/cms/posts", "posts"],
  ["/cms/comments", "posts"],
  ["/cms/groups", "posts"],
  ["/cms/reviews", "posts"],
  ["/cms/content", "content"],
  ["/cms/event-export", "content"],
  ["/cms/course-export", "content"],
  ["/cms/attendance", "content"],
  ["/cms/exhibitors", "content"],
  ["/cms/businesses", "business"],
];
export function pathArea(path: string): Area {
  if (path === "/cms" || path === "/cms/") return "any";
  let best: [string, Area] | null = null;
  for (const p of PATHS) if ((path === p[0] || path.startsWith(`${p[0]}/`)) && (!best || p[0].length > best[0].length)) best = p;
  return best ? best[1] : "admin";
}

/** The plain message when someone opens or does something outside their role. */
export function deniedText(role: unknown): string {
  const r = isTeamRole(role) ? ROLE_LABEL[role] : "not on the team";
  return `Your role (${r}) doesn't include that. Ask an admin if you need it.`;
}
