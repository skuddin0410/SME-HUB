"use server";

import { revalidatePath } from "next/cache";
import { requireCms, isUuid } from "@/lib/cms";

// Admin → Member Recognition. The database functions (migration 0125) check the caller is on the team.
type R<T = unknown> = { ok: true; data: T } | { ok: false; error: string };
const fail = (e: { message: string } | null | undefined): R<never> => ({ ok: false, error: (e?.message ?? "Something went wrong").replace(/^.*?: /, "") });
export type LevelIn = { level: number; name: string; min_points: number };
export type LevelsPreview = { up: number; down: number; levels: { level: number; name: string; before: number; after: number }[] };
export type MemberPoints = { id: string; name: string; email: string; total: number; level: number; events: { id: string; points: number; source: string; reason: string; earned_at: string; reversed: boolean }[] };

export async function recSaveSettings(form: { enabled: boolean; leaderboard_on: boolean; exclude_staff: boolean }): Promise<R<null>> {
  const { supabase, userId } = await requireCms();
  const { error } = await supabase.from("recognition_settings").update({ ...form, updated_at: new Date().toISOString(), updated_by: userId }).eq("id", 1);
  if (error) return fail(error);
  await supabase.rpc("cms_log", { p_action: "recognition.settings", p_entity: "recognition_settings", p_entity_id: "1", p_data: form });
  revalidatePath("/cms/recognition"); revalidatePath("/leaderboard");
  return { ok: true, data: null };
}

export async function recPreviewLevels(levels: LevelIn[]): Promise<R<LevelsPreview>> {
  const { supabase } = await requireCms();
  const { data, error } = await supabase.rpc("rec_levels_preview", { p: levels });
  return error ? fail(error) : { ok: true, data: data as LevelsPreview };
}

export async function recSaveLevels(levels: LevelIn[]): Promise<R<null>> {
  const { supabase } = await requireCms();
  const { error } = await supabase.rpc("rec_levels_save", { p: levels });
  if (error) return fail(error);
  revalidatePath("/cms/recognition");
  return { ok: true, data: null };
}

export async function recFindMember(q: string): Promise<R<MemberPoints[]>> {
  const { supabase } = await requireCms();
  if (q.trim().length < 2) return { ok: true, data: [] };
  const { data: users, error } = await supabase.rpc("cms_users", { p_search: q.trim().slice(0, 80), p_limit: 5 });
  if (error) return fail(error);
  const list = (users ?? []) as { id: string; full_name: string; email: string }[];
  if (!list.length) return { ok: true, data: [] };
  const ids = list.map((u) => u.id);
  const [{ data: rec }, { data: ev }] = await Promise.all([
    supabase.from("member_recognition").select("member_id, total, level").in("member_id", ids),
    supabase.from("point_events").select("id, member_id, points, source, reason, earned_at, reverses").in("member_id", ids).order("earned_at", { ascending: false }).limit(200),
  ]);
  const events = (ev ?? []) as { id: string; member_id: string; points: number; source: string; reason: string; earned_at: string; reverses: string | null }[];
  const reversed = new Set(events.map((e) => e.reverses).filter(Boolean));
  const recBy = new Map(((rec ?? []) as { member_id: string; total: number; level: number }[]).map((r) => [r.member_id, r]));
  return { ok: true, data: list.map((u) => ({
    id: u.id, name: u.full_name || "Member", email: u.email, total: recBy.get(u.id)?.total ?? 0, level: recBy.get(u.id)?.level ?? 1,
    events: events.filter((e) => e.member_id === u.id).slice(0, 25).map((e) => ({ id: e.id, points: e.points, source: e.source, reason: e.reason, earned_at: e.earned_at, reversed: reversed.has(e.id) })),
  })) };
}

export async function recAdjust(memberId: string, points: number, reason: string): Promise<R<null>> {
  if (!isUuid(memberId)) return { ok: false, error: "Pick a member first." };
  const { supabase } = await requireCms();
  const { error } = await supabase.rpc("rec_adjust", { p_member: memberId, p_points: Math.trunc(points), p_reason: reason });
  return error ? fail(error) : { ok: true, data: null };
}

export async function recReverse(eventId: string, reason: string): Promise<R<null>> {
  if (!isUuid(eventId)) return { ok: false, error: "That award is gone." };
  const { supabase } = await requireCms();
  const { error } = await supabase.rpc("rec_reverse", { p_event: eventId, p_reason: reason });
  return error ? fail(error) : { ok: true, data: null };
}

export async function recImportPreview(): Promise<R<{ likes: number; members: number; oldest: string | null }>> {
  const { supabase } = await requireCms();
  const { data, error } = await supabase.rpc("rec_import_preview");
  return error ? fail(error) : { ok: true, data: data as { likes: number; members: number; oldest: string | null } };
}

export async function recImportRun(): Promise<R<{ imported: number }>> {
  const { supabase } = await requireCms();
  const { data, error } = await supabase.rpc("rec_import_run");
  if (error) return fail(error);
  revalidatePath("/cms/recognition");
  return { ok: true, data: data as { imported: number } };
}

export async function recSaveDiscount(d: { key: string; label: string; code: string; active: boolean }): Promise<R<null>> {
  const { supabase } = await requireCms();
  const key = d.key.trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-").slice(0, 40);
  const { error } = await supabase.from("recognition_discounts").upsert({ key, label: d.label.trim(), code: d.code.trim(), active: d.active }, { onConflict: "key" });
  if (error) return fail(error);
  revalidatePath("/cms/recognition");
  return { ok: true, data: null };
}
