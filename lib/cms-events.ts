import { EV_TOPICS, EV_TYPES, EV_TZ, evParts, evWhen, zonedToUtc } from "@/lib/events";

/**
 * CMS Phase 5a (Dec 9, SK): reading and checking the CMS event editor. Pure, so it is tested without a database.
 * Times are typed in the event's own time zone (a date, a start time, an end time) and stored in UTC; the line the
 * hub shows ("Thu, Jan 15 · 12:00 pm–1:00 pm ET") is made from them, so there is no separate "When (as shown)" box.
 */

export const EV_PROVS = ["AB", "BC", "MB", "NB", "NL", "NS", "NT", "NU", "ON", "PE", "QC", "SK", "YT"] as const;
export const MAX_SPEAKERS = 12;

export type Speaker = { user_id: string | null; name: string; title: string };
export type PriceMode = "free" | "paid" | "tba";

/** The date and clock time an instant shows in the event's time zone, as form values ("2027-01-15", "12:00"). */
export function localInputs(iso: string | null, tz: string): { date: string; time: string } {
  if (!iso) return { date: "", time: "" };
  const p = evParts(iso, tz);
  const two = (n: number) => String(n).padStart(2, "0");
  return { date: `${p.y}-${two(p.mo)}-${two(p.d)}`, time: `${two(p.h)}:${two(p.mi)}` };
}

/** What the hub will show for these form values, or null while the date or start time is missing. */
export function whenPreview(date: string, start: string, end: string, tz: string): { shown: string; pacific: string | null } | null {
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || !/^\d\d:\d\d$/.test(start) || !EV_TZ[tz]) return null;
  const starts_at = zonedToUtc(date, start, tz).toISOString();
  const endOk = /^\d\d:\d\d$/.test(end) && end > start;
  const ends_at = endOk ? zonedToUtc(date, end, tz).toISOString() : null;
  const shown = evWhen({ starts_at, ends_at, tz }, true);
  // members in British Columbia see the same event three hours earlier: say so when it is not already Pacific time
  const pacific = tz === "PT" ? null : evWhen({ starts_at, ends_at, tz: "PT" });
  return { shown, pacific };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str = (form: FormData, k: string) => String(form.get(k) ?? "").trim();

/** The speakers list the editor sends as JSON: members (by id) and guests (by name), in order. */
export function readSpeakers(raw: string): Speaker[] | string {
  if (!raw) return [];
  let list: unknown;
  try {
    list = JSON.parse(raw);
  } catch {
    return "The speakers list couldn't be read. Reload the page and try again.";
  }
  if (!Array.isArray(list)) return "The speakers list couldn't be read. Reload the page and try again.";
  if (list.length > MAX_SPEAKERS) return `Add at most ${MAX_SPEAKERS} speakers.`;
  const out: Speaker[] = [];
  for (const s of list) {
    const o = (s ?? {}) as Record<string, unknown>;
    const name = String(o.name ?? "").replace(/\s+/g, " ").trim();
    const title = String(o.title ?? "").replace(/\s+/g, " ").trim();
    const user_id = typeof o.user_id === "string" && UUID.test(o.user_id) ? o.user_id : null;
    if (!name) return "Each speaker needs a name.";
    if (name.length > 100) return "A speaker's name can be at most 100 characters.";
    if (title.length > 120) return "A speaker's title can be at most 120 characters.";
    out.push({ user_id, name, title });
  }
  return out;
}

export type EventForm = {
  row: Record<string, unknown>;
  link: string;
  speakers: Speaker[];
};

/**
 * Reads the editor's form. Returns the database row, the meeting link and the speakers, or the fields to fix
 * (keyed by the form field's name) with a plain message for each.
 */
export function readEventForm(form: FormData, mediaPrefix: string): { ok: EventForm } | { fields: Record<string, string> } {
  const fields: Record<string, string> = {};
  const title = str(form, "title").replace(/\s+/g, " ");
  if (!title) fields.title = "Add a title.";
  else if (title.length > 200) fields.title = "The title can be at most 200 characters.";

  const type = str(form, "type");
  if (!(EV_TYPES as readonly string[]).includes(type)) fields.type = "Choose a type.";
  const topic = str(form, "topic");
  if (!(EV_TOPICS as readonly string[]).includes(topic)) fields.topic = "Choose a topic.";
  const description = str(form, "description");
  if (description.length > 2000) fields.description = "The description can be at most 2,000 characters.";

  const tz = str(form, "tz");
  if (!EV_TZ[tz]) fields.tz = "Choose a time zone.";
  const date = str(form, "date");
  const start = str(form, "start");
  const end = str(form, "end");
  let starts_at: string | null = null;
  let ends_at: string | null = null;
  if (date || start || end) {
    if (!/^\d{4}-\d\d-\d\d$/.test(date)) fields.date = "Choose the date, or leave the date and times empty for “Date to be announced”.";
    if (!/^\d\d:\d\d$/.test(start)) fields.start = "Add the start time.";
    if (end && !/^\d\d:\d\d$/.test(end)) fields.end = "Check the end time.";
    else if (end && /^\d\d:\d\d$/.test(start) && end <= start) fields.end = "The end must be after the start (same day).";
    if (!fields.date && !fields.start && !fields.end && !fields.tz) {
      starts_at = zonedToUtc(date, start, tz).toISOString();
      ends_at = end ? zonedToUtc(date, end, tz).toISOString() : null;
    }
  }

  const fmt = str(form, "fmt") === "inperson" ? "inperson" : "online";
  const venue = str(form, "venue");
  const city = str(form, "city");
  const prov = str(form, "prov");
  if (venue.length > 160) fields.venue = "The venue can be at most 160 characters.";
  if (city.length > 80) fields.city = "The city can be at most 80 characters.";
  if (prov && !(EV_PROVS as readonly string[]).includes(prov)) fields.prov = "Choose a province or territory.";
  const link = fmt === "online" ? str(form, "meeting_link") : "";
  if (link && (!/^https:\/\/[^\s<>"]+$/.test(link) || link.length > 300)) fields.meeting_link = "The meeting link must start with https:// (for example a Zoom or Teams link).";

  const mode = str(form, "price_mode") as PriceMode;
  let price: number | null = 0;
  if (mode === "tba") price = null;
  else if (mode === "paid") {
    const n = Number(str(form, "price"));
    if (!Number.isInteger(n) || n < 1 || n > 10000) fields.price = "Enter the price in whole dollars, from 1 to 10,000.";
    else price = n;
  }
  const capRaw = str(form, "cap");
  let cap: number | null = null;
  if (capRaw) {
    const n = Number(capRaw);
    if (!Number.isInteger(n) || n < 1 || n > 100000) fields.cap = "Capacity must be a whole number from 1 to 100,000, or empty for no limit.";
    else cap = n;
  }

  const cover = str(form, "cover_url");
  if (cover && !(cover.startsWith(mediaPrefix) && /^[0-9a-f-]{36}\/cover-[0-9a-f-]{36}\.jpg$/.test(cover.slice(mediaPrefix.length)))) {
    fields.cover_url = "That picture can't be used. Upload it again.";
  }

  const speakers = readSpeakers(str(form, "speakers"));
  if (typeof speakers === "string") fields.speakers = speakers;

  const host = str(form, "host_kind");
  if (host && !["hub", "csme", "member"].includes(host)) fields.host_kind = "Choose who hosts it.";

  if (Object.keys(fields).length) return { fields };
  const row: Record<string, unknown> = {
    title, type, topic, description, tz, starts_at, ends_at, when_label: "", fmt,
    venue: fmt === "inperson" ? venue : "", city: fmt === "inperson" ? city : "", prov: fmt === "inperson" ? prov : "",
    price, cap, cover_url: cover,
  };
  // a member-hosted event keeps its host; the team picks between itself and CanadianSME
  if (host === "hub" || host === "csme") row.host_kind = host;
  return { ok: { row, link, speakers: speakers as Speaker[] } };
}

/** A web address for a new event: words from the title and five random letters or digits. */
export function eventSlug(title: string, rand: () => number = Math.random): string {
  const base = title.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "event";
  let tail = "";
  for (let i = 0; i < 5; i++) tail += "abcdefghijklmnopqrstuvwxyz0123456789"[Math.floor(rand() * 36)];
  return `${base}-${tail}`;
}

export type Registration = { user_id: string; full_name: string; email: string; headline: string; registered_at: string; checked_in_at: string | null };

/** Counts for the top of the Registrations tab. */
export function registrationStats(regs: Registration[], cap: number | null) {
  const checked = regs.filter((r) => r.checked_in_at).length;
  return {
    registered: regs.length,
    checked,
    checkedPct: regs.length ? Math.round((checked / regs.length) * 100) : 0,
    left: cap === null ? null : Math.max(0, cap - regs.length),
  };
}
