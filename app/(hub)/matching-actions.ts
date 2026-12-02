"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/hub";
import { CONNECT_BY, REQUEST_CATEGORIES, STAGES, WAYS } from "@/lib/matching";

type R = { ok?: true; error?: string };
const s = (v: FormDataEntryValue | null, max: number) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);
const NOT_READY = "This part of your profile is almost ready. Please try again soon.";

/** Update 65 (review item 1): How you can help, who you want to meet, service area, languages and how to connect. */
export async function saveMatching(_prev: R, form: FormData): Promise<R> {
  const { supabase, userId } = await requireUser();
  const ways = form.getAll("ways").map(String).filter((w) => WAYS.some(([k]) => k === w));
  const languages = [...new Set(s(form.get("languages"), 200).split(",").map((x) => x.trim().slice(0, 30)).filter(Boolean))].slice(0, 6);
  const stage = s(form.get("stage"), 20);
  const connect = s(form.get("connect_by"), 20);
  const row = {
    member_id: userId,
    who_i_help: s(form.get("who_i_help"), 200),
    ways,
    want_to_meet: s(form.get("want_to_meet"), 200),
    service_area: s(form.get("service_area"), 120),
    languages,
    connect_by: CONNECT_BY.some(([k]) => k === connect) ? connect : "message",
    stage: STAGES.some(([k]) => k === stage) ? stage : null,
    open_referrals: form.get("open_referrals") === "on",
    updated_at: new Date().toISOString(),
  };
  const { error } = await supabase.from("member_matching").upsert(row, { onConflict: "member_id" });
  if (error) return { error: NOT_READY };
  revalidatePath(`/members/${userId}`);
  return { ok: true };
}

/** "I am looking for" as an active request: category, location, needed-by date. At most 3 open at a time. */
export async function addRequest(input: { title: string; category: string; location: string; neededBy: string }): Promise<R & { id?: string }> {
  const { supabase, userId } = await requireUser();
  const title = input.title.trim().slice(0, 120);
  if (title.length < 3) return { error: "Say what you’re looking for." };
  if (!REQUEST_CATEGORIES.some(([k]) => k === input.category)) return { error: "Pick a category." };
  const needed = /^\d{4}-\d{2}-\d{2}$/.test(input.neededBy) && Date.parse(input.neededBy) >= Date.now() - 86_400_000 ? input.neededBy : null;
  const { data, error } = await supabase
    .from("member_requests")
    .insert({ member_id: userId, title, category: input.category, location: input.location.trim().slice(0, 80), needed_by: needed })
    .select("id")
    .single();
  if (error) return { error: error.message.includes("requests_limit") ? "You can have 3 open requests at a time. Mark one as fulfilled first." : NOT_READY };
  revalidatePath(`/members/${userId}`);
  return { ok: true, id: (data as { id: string }).id };
}

export async function fulfilRequest(id: string): Promise<R> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { error: "Unknown request." };
  const { supabase, userId } = await requireUser();
  const { error } = await supabase.from("member_requests").update({ status: "fulfilled" }).eq("id", id).eq("member_id", userId);
  if (error) return { error: NOT_READY };
  revalidatePath(`/members/${userId}`);
  return { ok: true };
}

export async function removeRequest(id: string): Promise<R> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { error: "Unknown request." };
  const { supabase, userId } = await requireUser();
  const { error } = await supabase.from("member_requests").delete().eq("id", id).eq("member_id", userId);
  if (error) return { error: NOT_READY };
  revalidatePath(`/members/${userId}`);
  return { ok: true };
}

/** Update 65 (review item 20): "I can vouch for this" on a recommendation. */
export async function vouch(recId: string, relationship: string, note: string): Promise<R> {
  if (!/^[0-9a-f-]{36}$/i.test(recId)) return { error: "Unknown recommendation." };
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("vouch_recommendation", { p_rec: recId, p_rel: relationship, p_note: note.slice(0, 200) });
  if (error) return { error: "Vouching is almost ready. Please try again soon." };
  if (data === "ok") { revalidatePath("/members/[id]", "page"); return { ok: true }; }
  return { error: data === "self" ? "You can’t vouch for your own recommendation." : data === "not_allowed" ? "Only their connections or verified members can vouch." : "That recommendation is no longer there." };
}
export async function unvouch(recId: string): Promise<R> {
  if (!/^[0-9a-f-]{36}$/i.test(recId)) return { error: "Unknown recommendation." };
  const { supabase, userId } = await requireUser();
  await supabase.from("recommendation_vouches").delete().eq("recommendation_id", recId).eq("voucher_id", userId);
  revalidatePath("/members/[id]", "page");
  return { ok: true };
}
export async function pinRecommendation(recId: string, pin: boolean): Promise<R> {
  if (!/^[0-9a-f-]{36}$/i.test(recId)) return { error: "Unknown recommendation." };
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("pin_recommendation", { p_rec: recId, p_pin: pin });
  if (error || data !== "ok") return { error: "Could not pin it. Try again." };
  revalidatePath("/members/[id]", "page");
  return { ok: true };
}

/** Round 3 (item 2): Maple's short "Who do you want to meet?" window. Reads and saves only "Who I want to meet". */
export async function getWantToMeet(): Promise<string> {
  const { supabase, userId } = await requireUser();
  const { data } = await supabase.from("member_matching").select("want_to_meet").eq("member_id", userId).maybeSingle();
  return String((data as { want_to_meet?: string } | null)?.want_to_meet ?? "");
}

export async function saveWantToMeet(text: string): Promise<R> {
  const { supabase, userId } = await requireUser();
  const want = String(text ?? "").replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
  if (want.length < 3) return { error: "Say who you’d like to meet." };
  const { error } = await supabase.from("member_matching").upsert({ member_id: userId, want_to_meet: want, updated_at: new Date().toISOString() }, { onConflict: "member_id" });
  if (error) return { error: NOT_READY };
  revalidatePath(`/members/${userId}`);
  revalidatePath("/matches");
  return { ok: true };
}
