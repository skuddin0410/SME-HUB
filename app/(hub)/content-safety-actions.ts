"use server";

import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/hub";
import { siteUrl } from "@/lib/courses-mail";

/** Update 76: the Hub team's Content safety actions. The database checks again that the caller is on the team. */
type Done = { ok?: boolean; error?: string; note?: string };

async function team() {
  const v = await getViewer();
  return v.userId && v.isStaff ? v : null;
}
const done = () => {
  revalidatePath("/contentsafety");
  revalidatePath("/cms/settings/content-safety");
};

/** Undo a strike (a mistake). A member suspended by these strikes gets their account back. */
export async function undoStrike(id: number, note: string): Promise<Done> {
  const v = await team();
  if (!v || !Number.isInteger(id)) return { error: "Not allowed." };
  const { error } = await v.supabase.rpc("cs_reverse", { p_id: id, p_note: note.trim().slice(0, 300) });
  if (error) return { error: error.message.includes("already undone") ? "That strike was already undone." : "That didn’t save. Try again." };
  done();
  return { ok: true };
}

/** The AI wasn't sure: keep it, or remove it (the member gets a strike and is told). */
export async function decideReview(id: number, decision: "keep" | "remove"): Promise<Done> {
  const v = await team();
  if (!v || !Number.isInteger(id) || !["keep", "remove"].includes(decision)) return { error: "Not allowed." };
  const { error } = await v.supabase.rpc("cs_review_decide", { p_id: id, p_decision: decision });
  if (error) return { error: error.message.includes("already decided") ? "Someone on the team already decided this one." : "That didn’t save. Try again." };
  done();
  return { ok: true };
}

const list = (a: unknown, max: number) =>
  [...new Set((Array.isArray(a) ? a : []).map((x) => String(x).toLowerCase().replace(/[^a-z0-9 '*@&.-]/g, "").replace(/\s+/g, " ").trim()).filter((x) => x.length >= 2 && x.length <= 60))].slice(0, max);
const labels = (a: unknown) => [...new Set((Array.isArray(a) ? a : []).map((x) => String(x).replace(/[^A-Za-z0-9 &'-]/g, "").trim()).filter(Boolean))].slice(0, 80);
const num = (v: unknown, lo: number, hi: number, d: number) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Number(v))) : d);

/** The word lists, the strike limit, the AI switches and how sure the AI must be. */
export async function saveRules(json: string): Promise<Done> {
  const v = await team();
  if (!v) return { error: "Not allowed." };
  let r: Record<string, unknown>;
  try { r = JSON.parse(json); } catch { return { error: "Those settings could not be read." }; }
  const surfaces = Object.fromEntries(["post", "comment", "message", "story", "blog", "review"].map((k) => [k, (r.surfaces as Record<string, unknown> | undefined)?.[k] !== false]));
  const row = {
    strike_terms: list(r.strike_terms, 500),
    review_terms: list(r.review_terms, 300),
    insult_terms: list(r.insult_terms, 200),
    allow_terms: list(r.allow_terms, 300),
    strikes: Math.round(num(r.strikes, 1, 10, 3)),
    grace_secs: Math.round(num(r.grace_secs, 0, 3600, 120)),
    text_ai: r.text_ai !== false,
    image_ai: r.image_ai !== false,
    ai_text_strike: num(r.ai_text_strike, 0.5, 1, 0.85),
    ai_text_review: num(r.ai_text_review, 0.3, 1, 0.6),
    ai_image_strike: num(r.ai_image_strike, 50, 100, 85),
    ai_image_review: num(r.ai_image_review, 40, 100, 60),
    image_strike_labels: labels(r.image_strike_labels),
    image_review_labels: labels(r.image_review_labels),
    surfaces,
    updated_by: v.userId,
  };
  if (row.ai_text_review > row.ai_text_strike || row.ai_image_review > row.ai_image_strike) return { error: "The “ask the team” level must be lower than the “remove” level." };
  const { error } = await v.supabase.from("cs_rules").update(row).eq("id", 1);
  if (error) return { error: "Could not save. Try again." };
  await v.supabase.rpc("safety_log", { p_action: "change", p_kind: "content rules", p_target: "content safety", p_label: "Rules saved" }).then(() => undefined, () => undefined);
  done();
  return { ok: true };
}

/** Try a sentence against the word rules, without posting anything. */
export async function testText(text: string): Promise<{ level: string | null; hit?: string } | { error: string }> {
  const v = await team();
  if (!v) return { error: "Not allowed." };
  const { data, error } = await v.supabase.rpc("cs_check", { p_text: text.slice(0, 2000) });
  if (error) return { error: "Run migration 0104 first." };
  return data as { level: string | null; hit?: string };
}

/** Runs the AI check and the emails now, instead of waiting for the next minute. */
export async function runNow(): Promise<Done> {
  const v = await team();
  const secret = process.env.CRON_SECRET;
  if (!v || !secret) return { error: "Not set up yet (CRON_SECRET)." };
  try {
    const r = await fetch(`${siteUrl()}/api/cron/content-check`, { headers: { authorization: `Bearer ${secret}` }, cache: "no-store", signal: AbortSignal.timeout(55_000) });
    const j = (await r.json().catch(() => ({}))) as { done?: number; ai?: boolean; error?: string };
    if (!r.ok) return { error: j.error ?? "The check didn’t run. Try again." };
    done();
    return { ok: true, note: `${j.done ?? 0} done${j.ai === false ? " (AI keys not set yet: emails only)" : ""}` };
  } catch {
    return { error: "The check didn’t run. Try again." };
  }
}
