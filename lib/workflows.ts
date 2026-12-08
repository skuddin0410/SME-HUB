/**
 * Workflows (Dec 5, SK): the shapes and plain-English wording shared by Admin → Workflows and its server actions.
 * The database (migration 0124) runs the workflows; this file only describes them.
 */

export type WfStatus = "draft" | "active" | "paused" | "archived";
export type WfMode = "event" | "audience" | "schedule";
export type WfTrigger = "" | "member_joined" | "tag_added" | "exhibitor_confirmed" | "event_registered" | "course_completed" | "reports_reached" | "attendance_confirmed" | "level_reached";

export type WfCheck = { k: "check"; test: string; title?: string; days?: number; tag?: string };
export type WfStep =
  | { k: "delay"; days?: number; hours?: number }
  | { k: "delay_until"; ref: "event_start" | "event_end" | "renewal"; hours?: number }
  | WfCheck
  | { k: "if"; test: string; title?: string; days?: number; tag?: string; then: WfStep[]; else: WfStep[] }
  | { k: "message"; text: string; href?: string }
  | { k: "email"; subject: string; text: string; marketing?: boolean }
  | { k: "notify"; text: string; title?: string; href?: string; push_kind?: "events" | "learning" | "replies" | "messages" }
  | { k: "tag_add" | "tag_remove"; tag: string }
  | { k: "group_add"; group: string }
  | { k: "badge"; from?: "course" | "fixed"; badge?: string }
  | { k: "flag_moderation"; text?: string }
  | { k: "close_comments" }
  // Member Recognition rewards (Dec 5)
  | { k: "award_points"; points: number; reason?: string }
  | { k: "thank_you"; text: string }
  | { k: "event_invite"; event: string; text?: string }
  | { k: "course_access"; course: string }
  | { k: "discount"; discount: string };

export type Audience = {
  province?: string; industry?: string; role?: string; tag?: string; inactive_days?: number; active_days?: number;
  group_id?: string; event_id?: string; course_id?: string; course?: "enrolled" | "completed" | "not_completed";
  expiring_days?: number; exhibitors_of?: string; per_company?: boolean;
  /** Member Recognition level range (Dec 5) */
  min_level?: number; max_level?: number;
};
export type Schedule = { kind?: "once" | "daily" | "weekly" | "monthly"; date?: string; time?: string; dow?: number; day?: number; tz?: string; include_processed?: boolean };

export type Workflow = {
  id: string; name: string; description: string; status: WfStatus; mode: WfMode; trigger: WfTrigger;
  trigger_cfg: { tag?: string; event_id?: string; course_id?: string; event_type?: string; threshold?: number; level?: string };
  audience: Audience; schedule: Schedule; next_run_at: string | null; steps: WfStep[];
  settings: { cooldown_days?: number; key_by?: string }; template_key: string | null; legacy: unknown; updated_at: string;
};

export const STATUS_LABEL: Record<WfStatus, string> = { draft: "Draft", active: "Active", paused: "Paused", archived: "Archived" };

export const TRIGGERS: [WfTrigger, string][] = [
  ["member_joined", "A member joins"],
  ["tag_added", "A tag is added to a member"],
  ["exhibitor_confirmed", "A business is confirmed as an exhibitor"],
  ["event_registered", "Someone registers for an event"],
  ["course_completed", "A learner completes a course"],
  ["attendance_confirmed", "Attendance at an event is confirmed"],
  ["reports_reached", "A post is reported by several members"],
  ["level_reached", "A member reaches a recognition level"],
];

export const STEP_KINDS: [WfStep["k"], string, string][] = [
  ["message", "Send a prepared message", "A direct message from the team account"],
  ["notify", "Send a notification", "The bell, and the phone app if they allow it"],
  ["email", "Send an email", "Only when email sending is switched on"],
  ["group_add", "Give group access", "Adds them to a group"],
  ["tag_add", "Add a tag", ""],
  ["tag_remove", "Remove a tag", ""],
  ["badge", "Give a badge", "Once per member"],
  ["delay", "Wait", "A number of days or hours"],
  ["delay_until", "Wait until an event or renewal", "Follows the event if its time changes"],
  ["check", "Only continue if…", "Checked at that moment"],
  ["if", "If… otherwise…", "Two short branches (no waits inside)"],
  ["flag_moderation", "Flag for a moderator", "Tells the moderators"],
  ["close_comments", "Close replies pending review", "Reversible by a moderator"],
  ["award_points", "Award points", "Member Recognition bonus, once per run"],
  ["thank_you", "Send a personal thank-you", "Shows in My rewards and the bell"],
  ["event_invite", "Invite to an exclusive event", "Shows in My rewards and the bell"],
  ["course_access", "Give free course access", "Enrols them, once"],
  ["discount", "Give a discount code", "From Admin → Member Recognition"],
];

export const CHECKS: [string, string][] = [
  ["biz_incomplete", "the business profile is still missing details"],
  ["rsvp_active", "they are still registered"],
  ["event_on", "the event is still on (not cancelled)"],
  ["attended", "they attended"],
  ["replay_available", "a replay is available"],
  ["still_inactive", "they are still inactive"],
  ["engage_ok", "they accept community updates"],
  ["still_expiring", "the paid membership still ends soon (not renewed)"],
  ["has_tag", "they have a tag"],
];

export const PLACEHOLDERS = ["first_name|there", "full_name", "business_name", "business_link", "event_title", "event_date", "event_link", "group_link", "missing", "course_title", "replay_link"];

export const DOW = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const TIMEZONES: [string, string][] = [["America/Vancouver", "Pacific"], ["America/Edmonton", "Mountain"], ["America/Winnipeg", "Central"], ["America/Toronto", "Eastern"], ["America/Halifax", "Atlantic"], ["America/St_Johns", "Newfoundland"]];
export const PROVINCES = ["AB", "BC", "MB", "NB", "NL", "NS", "NT", "NU", "ON", "PE", "QC", "SK", "YT"];
export const ROLES: [string, string][] = [["owner", "Business owner"], ["advisor", "SMB Circle Advisor"], ["maker", "Canadian maker"], ["provider", "Service provider"], ["free", "Free plan"], ["plus", "Plus plan"], ["staff", "SMB Circle team"]];

const checkText = (test: string, s?: { days?: number; tag?: string }) => {
  const t = CHECKS.find(([k]) => k === test)?.[1] ?? test;
  return test === "has_tag" ? `they have the tag “${s?.tag ?? ""}”` : test === "still_inactive" ? `they are still inactive after ${s?.days ?? 30} days` : t;
};

/** One line per step, as it reads in the summary. */
export function stepText(s: WfStep, groups: Record<string, string> = {}): string {
  switch (s.k) {
    case "delay": return `wait ${s.days ? `${s.days} day${s.days === 1 ? "" : "s"}` : ""}${s.days && s.hours ? " and " : ""}${s.hours ? `${s.hours} hour${s.hours === 1 ? "" : "s"}` : ""}${!s.days && !s.hours ? "a moment" : ""}, then check they still qualify`;
    case "delay_until": { const h = s.hours ?? 0; const ref = s.ref === "event_end" ? "the event ends" : s.ref === "renewal" ? "the membership renews" : "the event starts"; return `wait until ${h ? `${Math.abs(h)} hour${Math.abs(h) === 1 ? "" : "s"} ${h < 0 ? "before" : "after"} ` : ""}${ref}`; }
    case "check": return `only continue if ${checkText(s.test, s)}`;
    case "if": return `if ${checkText(s.test, s)}: ${s.then.map((x) => stepText(x, groups)).join(", then ") || "nothing"}; otherwise: ${s.else.map((x) => stepText(x, groups)).join(", then ") || "nothing"}`;
    case "message": return "send a prepared message from the team account";
    case "notify": return "send a notification";
    case "email": return `email “${s.subject || "(no subject)"}”`;
    case "tag_add": return `add the tag “${s.tag}”`;
    case "tag_remove": return `remove the tag “${s.tag}”`;
    case "group_add": return s.group === "show_group" ? "give access to the show’s exhibitor group" : `give access to “${groups[s.group] ?? "a group"}”`;
    case "badge": return s.from === "course" ? "give the course’s badge (once)" : `give the “${s.badge ?? ""}” badge (once)`;
    case "flag_moderation": return "flag it for a moderator";
    case "close_comments": return "close replies until a moderator reviews it";
    case "award_points": return `award ${s.points} point${Math.abs(s.points) === 1 ? "" : "s"}${s.reason ? ` (“${s.reason}”)` : ""}`;
    case "thank_you": return "send a personal thank-you";
    case "event_invite": return s.event ? "invite them to an exclusive event" : "invite them to an exclusive event (event not chosen yet)";
    case "course_access": return "give free access to a course";
    case "discount": return `give the discount “${s.discount || "(not chosen)"}”`;
  }
}

/** The plain-English summary shown before a workflow is turned on. */
export function summary(w: Pick<Workflow, "mode" | "trigger" | "trigger_cfg" | "audience" | "schedule" | "steps" | "settings">, names: { groups?: Record<string, string>; events?: Record<string, string>; courses?: Record<string, string> } = {}): string {
  const tr = TRIGGERS.find(([k]) => k === w.trigger)?.[1]?.toLowerCase() ?? "something happens";
  const start =
    w.mode === "event"
      ? `When ${tr}${w.trigger_cfg.tag ? ` (tag “${w.trigger_cfg.tag}”)` : ""}${w.trigger_cfg.event_id ? ` for ${names.events?.[w.trigger_cfg.event_id] ?? "the chosen event"}` : ""}${w.trigger_cfg.event_type ? ` (${w.trigger_cfg.event_type.toLowerCase()}s only)` : ""}${w.trigger_cfg.course_id ? ` for ${names.courses?.[w.trigger_cfg.course_id] ?? "the chosen course"}` : ""}${w.trigger === "reports_reached" ? ` (${w.trigger_cfg.threshold ?? 3} different members)` : ""}${w.trigger === "level_reached" ? ` (level ${w.trigger_cfg.level || "any"})` : ""}`
      : w.mode === "schedule"
        ? `${schedText(w.schedule)}, for everyone in the audience${w.schedule.include_processed ? "" : " not handled before"}`
        : "When you press Run now, for everyone in the audience";
  const aud = audText(w.audience, names);
  const steps = w.steps.map((s) => stepText(s, names.groups)).join(", then ");
  const cd = w.settings.cooldown_days ? ` Nobody gets it more than once every ${w.settings.cooldown_days} days.` : "";
  return `${start}${aud ? `, if ${aud}` : ""}: ${steps || "(no steps yet)"}.${cd}`;
}

export function schedText(s: Schedule): string {
  const tz = TIMEZONES.find(([k]) => k === s.tz)?.[1] ?? "Eastern";
  const at = `at ${s.time || "09:00"} ${tz} time`;
  if (s.kind === "once") return `Once on ${s.date || "(date not set)"} ${at}`;
  if (s.kind === "daily") return `Every day ${at}`;
  if (s.kind === "weekly") return `Every ${DOW[s.dow ?? 1]} ${at}`;
  if (s.kind === "monthly") return `On day ${s.day ?? 1} of each month ${at}`;
  return "On a schedule (not set)";
}

export function audText(a: Audience, names: { groups?: Record<string, string>; events?: Record<string, string>; courses?: Record<string, string> } = {}): string {
  const p: string[] = [];
  if (a.exhibitors_of) p.push(`they are the contact of a confirmed exhibitor at ${names.events?.[a.exhibitors_of] ?? "the chosen show"}`);
  if (a.province) p.push(`they are in ${a.province}`);
  if (a.industry) p.push(`their business is in ${a.industry}`);
  if (a.role) p.push(`they are: ${ROLES.find(([k]) => k === a.role)?.[1] ?? a.role}`);
  if (a.tag) p.push(`they have the tag “${a.tag}”`);
  if (a.inactive_days) p.push(`they haven’t been active for ${a.inactive_days} days`);
  if (a.active_days) p.push(`they were active in the last ${a.active_days} days`);
  if (a.group_id) p.push(`they are in ${names.groups?.[a.group_id] ?? "the chosen group"}`);
  if (a.event_id) p.push(`they registered for ${names.events?.[a.event_id] ?? "the chosen event"}`);
  if (a.course_id) p.push(`they ${a.course === "completed" ? "completed" : a.course === "not_completed" ? "are enrolled in but haven’t finished" : "are enrolled in"} ${names.courses?.[a.course_id] ?? "the chosen course"}`);
  if (a.expiring_days) p.push(`their paid membership ends within ${a.expiring_days} days`);
  if (a.min_level) p.push(`they are at recognition level ${a.min_level} or higher`);
  if (a.max_level) p.push(`they are at recognition level ${a.max_level} or lower`);
  if (a.per_company) p.push("one designated contact per business");
  return p.join(" and ");
}

/** What a workflow step log status looks like. */
export const LOG_TONE: Record<string, string> = { done: "text-emerald-700", skipped: "text-zinc-500", stopped: "text-amber-700", failed: "text-rose-700", waiting: "text-blue-700" };
