"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { requireCms, isUuid, cleanSearch } from "@/lib/cms";
import { flashPath, flashUrl, friendlyDbError } from "@/lib/cms-flash";
import { eventSlug, readEventForm } from "@/lib/cms-events";

/**
 * CMS Phase 5a (Dec 9, SK): events made and run in the CMS. Every change goes through the admin's own session (the
 * database's rules apply) and is written to the activity log.
 */

export type EventState = { error?: string; fields?: Record<string, string> };
type Db = Awaited<ReturnType<typeof requireCms>>["supabase"];

const mediaPrefix = () => `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/media/`;
const editPath = (id: string, tab?: string) => `/cms/content/events/${id}${tab ? `?tab=${tab}` : ""}`;

async function log(supabase: Db, action: string, eventId: string, data: Record<string, unknown> = {}) {
  await supabase.rpc("cms_log", { p_action: action, p_entity: "hub_events", p_entity_id: eventId, p_data: data });
  revalidatePath("/", "layout");
}

/** Back to the page the admin was on, with a message in the banner. */
async function back(message: string, tone: "error" | "ok" = "error"): Promise<never> {
  const h = await headers();
  redirect(flashUrl(h.get("referer"), h.get("host"), message, tone));
}

/** Saves the Details tab (or creates the event, as a draft). */
export async function cmsSaveEvent(eventId: string | null, _prev: EventState, form: FormData): Promise<EventState> {
  if (eventId !== null && !isUuid(eventId)) return { error: "That event could not be found. Reload the page." };
  const read = readEventForm(form, mediaPrefix());
  if ("fields" in read) return { error: "Check the highlighted fields.", fields: read.fields };
  const { row, link, speakers } = read.ok;
  const { supabase } = await requireCms("content");

  let id = eventId;
  if (id === null) {
    const res = await supabase.from("hub_events")
      .insert({ ...row, slug: eventSlug(String(row.title)), status: "draft", host_kind: row.host_kind ?? "csme" })
      .select("id").single();
    if (res.error) return { error: friendlyDbError(res.error) };
    id = (res.data as { id: string }).id;
  } else {
    const res = await supabase.from("hub_events").update(row).eq("id", id).select("id");
    if (res.error) return { error: friendlyDbError(res.error) };
    if (!res.data?.length) return { error: "That event no longer exists, or you can't change it." };
  }

  // the meeting link (only registered members see it) and the speakers, in order
  const linkRes = await supabase.from("hub_event_private").upsert({ event_id: id, meeting_link: link }, { onConflict: "event_id" });
  if (linkRes.error) return { error: `The event was saved, but not the meeting link: ${friendlyDbError(linkRes.error)}` };
  const del = await supabase.from("event_speakers").delete().eq("event_id", id);
  if (del.error) return { error: `The event was saved, but not the speakers: ${friendlyDbError(del.error)}` };
  if (speakers.length) {
    const ins = await supabase.from("event_speakers").insert(speakers.map((s, i) => ({ ...s, event_id: id, position: i })));
    if (ins.error) return { error: `The event was saved, but not the speakers: ${friendlyDbError(ins.error)}` };
  }

  await log(supabase, eventId === null ? "event.create" : "event.update", id, { title: row.title });
  redirect(flashPath(editPath(id), eventId === null ? "Event created as a draft. Publish it on the Status tab when it's ready." : "Saved. Members see the change now."));
}

/** People to pick as speakers: members whose name matches. */
export async function cmsFindMembers(q: string): Promise<{ id: string; full_name: string; headline: string; avatar_url: string | null }[]> {
  const term = cleanSearch(q);
  if (term.length < 2) return [];
  const { supabase } = await requireCms("content");
  const { data } = await supabase.from("profiles").select("id, full_name, headline, avatar_url").eq("status", "active").ilike("full_name", `%${term}%`).order("full_name").limit(8);
  return ((data ?? []) as { id: string; full_name: string; headline: string | null; avatar_url: string | null }[]).map((p) => ({ ...p, headline: p.headline ?? "" }));
}

/** "Duplicate for next month": a draft copy one month later, with the same speakers. */
export async function cmsDuplicateEvent(eventId: string) {
  if (!isUuid(eventId)) return back("That event could not be found. Reload the page.");
  const { supabase } = await requireCms("content");
  const { data, error } = await supabase.rpc("cms_duplicate_event", { p_event: eventId });
  if (error || !data) return back(error ? friendlyDbError(error) : "The copy couldn't be made. Try again.");
  await log(supabase, "event.duplicate", String(data), { from: eventId });
  redirect(flashPath(editPath(String(data)), "Copy made for next month, as a draft. Check the details, then publish it."));
}

const STATUS_MOVES = {
  publish: { update: { status: "published" }, done: "Published. Members can see and register for it now." },
  draft: { update: { status: "draft" }, done: "Moved back to draft. Members no longer see it." },
  cancel: { update: null, done: "Event cancelled. It shows as cancelled on the hub." },
  restore: { update: { cancelled_at: null }, done: "The event is on again." },
} as const;
export type EventMove = keyof typeof STATUS_MOVES;

/** Publish, back to draft, cancel or restore. */
export async function cmsSetEventStatus(eventId: string, move: EventMove) {
  if (!isUuid(eventId) || !(move in STATUS_MOVES)) return back("That event could not be found. Reload the page.");
  const { supabase } = await requireCms("content");
  const m = STATUS_MOVES[move];
  const update = m.update ?? { cancelled_at: new Date().toISOString() }; // cancelling stamps the time
  const { data, error } = await supabase.from("hub_events").update(update).eq("id", eventId).select("id");
  if (error) return back(friendlyDbError(error));
  if (!data?.length) return back("Nothing changed. The event may already be gone.");
  await log(supabase, `event.${move}`, eventId);
  return back(m.done, "ok");
}

/** A CanadianSME flagship event is featured at the top of the Events page. */
export async function cmsSetEventFlagship(eventId: string, on: boolean) {
  if (!isUuid(eventId)) return back("That event could not be found. Reload the page.");
  const { supabase } = await requireCms("content");
  const { data, error } = await supabase.from("hub_events").update({ flagship: on }).eq("id", eventId).select("id");
  if (error) return back(friendlyDbError(error));
  if (!data?.length) return back("Nothing changed. The event may already be gone.");
  await log(supabase, on ? "event.flagship" : "event.unflagship", eventId);
  return back(on ? "Marked as a flagship event." : "No longer a flagship event.", "ok");
}

/** Deletes the event with its registrations. Can't be undone (the Status tab asks for the title first). */
export async function cmsDeleteEvent(eventId: string) {
  if (!isUuid(eventId)) return back("That event could not be found. Reload the page.");
  const { supabase } = await requireCms("content");
  const { data, error } = await supabase.from("hub_events").delete().eq("id", eventId).select("id, title");
  if (error) return back(friendlyDbError(error));
  if (!data?.length) return back("Nothing changed. The event may already be gone.");
  await log(supabase, "event.delete", eventId, { title: (data[0] as { title: string }).title });
  redirect(flashPath("/cms/content/events", "Event deleted."));
}

/** Takes one member off the list (and their check-in with it). */
export async function cmsCancelRegistration(eventId: string, userId: string) {
  if (!isUuid(eventId) || !isUuid(userId)) return back("That registration could not be found. Reload the page.");
  const { supabase } = await requireCms("content");
  await supabase.from("event_attendance").delete().eq("event_id", eventId).eq("user_id", userId);
  const { data, error } = await supabase.from("event_rsvps").delete().eq("event_id", eventId).eq("user_id", userId).select("user_id");
  if (error) return back(friendlyDbError(error));
  if (!data?.length) return back("Nothing changed. The registration may already be cancelled.");
  await log(supabase, "event.registration_cancel", eventId, { member: userId });
  return back("Registration cancelled.", "ok");
}
