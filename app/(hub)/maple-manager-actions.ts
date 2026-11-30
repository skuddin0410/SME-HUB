"use server";

import { getViewer } from "@/lib/hub";
import { managerCfg, managerFacts } from "@/lib/maple-manager-server";
import { NUDGE_ACTS, NUDGE_KINDS, type ManagerCfg, type MgrFacts, type NudgeAct } from "@/lib/maple-manager";

/** Update 75: Maple, the hub manager. Reads only; it never changes a member's data. */

export type Briefing = { facts: MgrFacts; cfg: Pick<ManagerCfg, "on" | "perDay" | "deadlineDays" | "idleMins" | "welcome" | "kinds" | "tips"> };

/** The member's facts and the team's rules, for Maple to pick today's suggestions. Null for visitors or when switched off. */
export async function mapleBriefing(): Promise<Briefing | null> {
  const { supabase, userId, profile } = await getViewer();
  if (!userId || !profile) return null;
  const cfg = await managerCfg(supabase).catch(() => null);
  if (!cfg || !cfg.on) return null;
  const facts = await managerFacts(supabase, userId, profile as unknown as Parameters<typeof managerFacts>[2]);
  return { facts, cfg: { on: cfg.on, perDay: cfg.perDay, deadlineDays: cfg.deadlineDays, idleMins: cfg.idleMins, welcome: cfg.welcome, kinds: cfg.kinds, tips: cfg.tips } };
}

/** Counts what a member did with a suggestion, for the impact numbers in the CMS. Never fails the page. */
export async function mapleNudge(kind: string, key: string, act: NudgeAct): Promise<void> {
  if (!(NUDGE_KINDS as readonly string[]).includes(kind) || !NUDGE_ACTS.includes(act)) return;
  const k = String(key ?? "").slice(0, 80);
  const { supabase, userId } = await getViewer();
  if (!userId) return;
  await supabase.from("maple_nudges").insert({ user_id: userId, kind, nudge_key: k, act }).then(() => undefined, () => undefined);
}
