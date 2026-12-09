"use server";

import { revalidatePath } from "next/cache";
import { requireCms, isUuid } from "@/lib/cms";
import type { WfStatus } from "@/lib/workflows";

// Admin → Workflows. Each action runs with the admin's own session; the database functions (migration 0124) check
// that the caller is on the team and validate every workflow before saving it. Each returns { error } instead of
// throwing, so the editor can show the message beside the button that was pressed.

type R<T = unknown> = { ok: true; data: T } | { ok: false; error: string };
const fail = (e: { message: string } | null | undefined): R<never> => ({ ok: false, error: (e?.message ?? "Something went wrong").replace(/^.*?: /, "") });

async function log(action: string, id: string, data: Record<string, unknown> = {}) {
  const { supabase } = await requireCms();
  await supabase.rpc("cms_log", { p_action: action, p_entity: "workflows", p_entity_id: id, p_data: data });
}

export async function wfSave(id: string | null, payload: Record<string, unknown>): Promise<R<string>> {
  if (id && !isUuid(id)) return { ok: false, error: "That workflow could not be found." };
  const { supabase } = await requireCms();
  const { data, error } = await supabase.rpc("wf_save", { p_id: id, p: payload });
  if (error) return fail(error);
  await log(id ? "workflow.update" : "workflow.create", data as string, { name: payload.name });
  revalidatePath("/cms/workflows", "layout");
  return { ok: true, data: data as string };
}

export async function wfSetStatus(id: string, status: WfStatus): Promise<R<null>> {
  if (!isUuid(id) || !["draft", "active", "paused", "archived"].includes(status)) return { ok: false, error: "Not allowed." };
  const { supabase } = await requireCms();
  const { error } = await supabase.rpc("wf_set_status", { p_id: id, p_status: status });
  if (error) return fail(error);
  await log(`workflow.${status}`, id);
  revalidatePath("/cms/workflows", "layout");
  return { ok: true, data: null };
}

export async function wfDuplicate(id: string): Promise<R<string>> {
  if (!isUuid(id)) return { ok: false, error: "Not found." };
  const { supabase } = await requireCms();
  const { data, error } = await supabase.rpc("wf_duplicate", { p_id: id });
  if (error) return fail(error);
  await log("workflow.duplicate", data as string, { from: id });
  revalidatePath("/cms/workflows", "layout");
  return { ok: true, data: data as string };
}

export async function wfAudiencePreview(audience: Record<string, unknown>): Promise<R<{ count: number; sample: { id: string; name: string; business: string | null }[] }>> {
  const { supabase } = await requireCms();
  const { data, error } = await supabase.rpc("wf_audience_preview", { f: audience });
  return error ? fail(error) : { ok: true, data: data as { count: number; sample: { id: string; name: string; business: string | null }[] } };
}

export type TestLine = { label: string; status: string; reason: string };
export async function wfTest(id: string, memberId: string, companyId: string | null, eventId: string | null, courseId: string | null): Promise<R<TestLine[]>> {
  if (!isUuid(id) || !isUuid(memberId)) return { ok: false, error: "Choose a member to test with." };
  const { supabase } = await requireCms();
  const { data, error } = await supabase.rpc("wf_test", {
    p_id: id, p_member: memberId, p_company: isUuid(companyId) ? companyId : null, p_event: isUuid(eventId) ? eventId : null, p_course: isUuid(courseId) ? courseId : null,
  });
  return error ? fail(error) : { ok: true, data: data as TestLine[] };
}

export type BulkPreview = { count: number; sample: string[]; messages: { label: string; text: string | null; subject: string | null }[]; access: string[]; started: number };
export async function wfRunNow(id: string, go: boolean): Promise<R<BulkPreview>> {
  if (!isUuid(id)) return { ok: false, error: "Not found." };
  const { supabase } = await requireCms();
  const { data, error } = await supabase.rpc("wf_run_now", { p_id: id, p_go: go });
  if (error) return fail(error);
  if (go) { await log("workflow.run_now", id, { started: (data as BulkPreview).started }); revalidatePath("/cms/workflows", "layout"); }
  return { ok: true, data: data as BulkPreview };
}

export async function wfRetry(runId: string): Promise<R<null>> {
  if (!isUuid(runId)) return { ok: false, error: "Not found." };
  const { supabase } = await requireCms();
  const { error } = await supabase.rpc("wf_retry", { p_run: runId });
  if (error) return fail(error);
  await log("workflow.retry", runId);
  revalidatePath("/cms/workflows", "layout");
  return { ok: true, data: null };
}

/** People search for "Test with…" and the sender account. */
export async function wfFindMembers(q: string): Promise<{ id: string; name: string; email: string }[]> {
  const { supabase } = await requireCms("content");
  const { data } = await supabase.rpc("cms_users", { p_search: q.trim().slice(0, 80), p_limit: 8 });
  return ((data ?? []) as { id: string; full_name: string; email: string }[]).map((u) => ({ id: u.id, name: u.full_name || "Member", email: u.email }));
}

export async function wfSaveSettings(form: { senderEmail: string; email_on: boolean; push_on: boolean }): Promise<R<null>> {
  const { supabase, userId } = await requireCms();
  let sender: string | null = null;
  if (form.senderEmail.trim()) {
    const people = await wfFindMembers(form.senderEmail);
    const hit = people.find((p) => p.email.toLowerCase() === form.senderEmail.trim().toLowerCase());
    if (!hit) return { ok: false, error: "No SMB Circle account uses that email." };
    sender = hit.id;
  }
  const { error } = await supabase.from("wf_settings").update({ sender_id: sender, email_on: form.email_on, push_on: form.push_on, updated_by: userId, updated_at: new Date().toISOString() }).eq("id", 1).select("id").single();
  if (error) return fail(error);
  await log("workflow.settings", "00000000-0000-0000-0000-000000000000", { email_on: form.email_on, push_on: form.push_on, sender: !!sender });
  revalidatePath("/cms/workflows", "layout");
  return { ok: true, data: null };
}

// ---------- the events team: exhibitors and attendance ----------
export async function wfConfirmExhibitor(eventId: string, companyId: string, contactEmail: string): Promise<R<null>> {
  if (!isUuid(eventId) || !isUuid(companyId)) return { ok: false, error: "Choose a show and a business." };
  const { supabase } = await requireCms("content");
  let contact: string | null = null;
  if (contactEmail.trim()) {
    const people = await wfFindMembers(contactEmail);
    const hit = people.find((p) => p.email.toLowerCase() === contactEmail.trim().toLowerCase());
    if (!hit) return { ok: false, error: "No SMB Circle account uses that contact email." };
    contact = hit.id;
  }
  const { error } = await supabase.rpc("wf_confirm_exhibitor", { p_event: eventId, p_company: companyId, p_contact: contact });
  if (error) return fail(error);
  await log("exhibitor.confirm", companyId, { event: eventId });
  revalidatePath("/cms/exhibitors");
  return { ok: true, data: null };
}

export async function wfSetExhibitorStatus(eventId: string, companyId: string, status: "pending" | "cancelled"): Promise<R<null>> {
  if (!isUuid(eventId) || !isUuid(companyId)) return { ok: false, error: "Not found." };
  const { supabase } = await requireCms("content");
  const { error } = await supabase.from("show_exhibitors").update({ status }).eq("event_id", eventId).eq("company_id", companyId).select("company_id").single();
  if (error) return fail(error);
  await log(`exhibitor.${status}`, companyId, { event: eventId });
  revalidatePath("/cms/exhibitors");
  return { ok: true, data: null };
}

export async function wfReplayExhibitor(eventId: string, companyId: string): Promise<R<string>> {
  if (!isUuid(eventId) || !isUuid(companyId)) return { ok: false, error: "Not found." };
  const { supabase } = await requireCms("content");
  const { data, error } = await supabase.rpc("wf_replay_exhibitor", { p_event: eventId, p_company: companyId });
  if (error) return fail(error);
  revalidatePath("/cms/exhibitors");
  return { ok: true, data: (data as string) || "Recorded" };
}

export async function wfSetShowGroup(eventId: string, groupId: string | null): Promise<R<null>> {
  if (!isUuid(eventId) || (groupId && !isUuid(groupId))) return { ok: false, error: "Not found." };
  const { supabase } = await requireCms("content");
  const { error } = await supabase.from("hub_events").update({ exhibitor_group_id: groupId }).eq("id", eventId).select("id").single();
  if (error) return fail(error);
  await log("exhibitor.group", eventId, { group: groupId });
  revalidatePath("/cms/exhibitors");
  return { ok: true, data: null };
}

export async function wfFindBusinesses(q: string): Promise<{ id: string; name: string; owner: string | null }[]> {
  const { supabase } = await requireCms("content");
  const term = q.trim().replace(/[%_,()]/g, " ").slice(0, 60);
  if (term.length < 2) return [];
  const { data } = await supabase.from("companies").select("id, name, owner:profiles!companies_owner_id_fkey(full_name)").ilike("name", `%${term}%`).limit(8);
  return ((data ?? []) as unknown as { id: string; name: string; owner: { full_name: string } | null }[]).map((c) => ({ id: c.id, name: c.name, owner: c.owner?.full_name ?? null }));
}

export async function wfSetAttendance(eventId: string, userId: string, attended: boolean): Promise<R<null>> {
  if (!isUuid(eventId) || !isUuid(userId)) return { ok: false, error: "Not found." };
  const { supabase, userId: me } = await requireCms("content");
  const { error } = attended
    ? await supabase.from("event_attendance").upsert({ event_id: eventId, user_id: userId, confirmed_by: me }, { onConflict: "event_id,user_id", ignoreDuplicates: true })
    : await supabase.from("event_attendance").delete().eq("event_id", eventId).eq("user_id", userId);
  if (error) return fail(error);
  revalidatePath("/cms/attendance");
  return { ok: true, data: null };
}
