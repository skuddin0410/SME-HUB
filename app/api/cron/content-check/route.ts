import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { serviceClient } from "@/lib/supabase/service";
import { mail, people } from "@/lib/apps/mail";
import { siteUrl } from "@/lib/courses-mail";
import { warningLine, whyText } from "@/lib/content-safety/decide";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Update 76: content safety. Sends the warning and suspension emails. The database wakes this the moment a strike is
 * recorded (cs_jobs), and every minute for anything left waiting. The checking itself happens in the database.
 * Called with: Authorization: Bearer <CRON_SECRET>.
 */
type Job = { id: number; violation_id: number | null };

async function notify(db: SupabaseClient, strikes: number, job: Job): Promise<string> {
  const { data } = await db.from("cs_violations").select("id, user_id, surface, source, excerpt, hit, outcome, strike_no, emailed_at, reversed_at").eq("id", job.violation_id ?? 0).maybeSingle();
  const v = data as { id: number; user_id: string; surface: string; source: string; excerpt: string; hit: string; outcome: string; strike_no: number; emailed_at: string | null; reversed_at: string | null } | null;
  if (!v || v.emailed_at || v.reversed_at || v.outcome === "blocked") return "no email needed";
  const p = (await people([v.user_id])).get(v.user_id);
  if (!p) return "no address";
  const site = siteUrl();
  const what = ({ post: "post", comment: "comment", message: "message", story: "story", blog: "blog post", review: "review", thread: "reply" } as Record<string, string>)[v.surface] ?? "post";
  const quote = v.excerpt.length > 140 ? `“${v.excerpt.slice(0, 140)}…”` : `“${v.excerpt}”`;
  const links = { guidelines_url: `${site}/policies/community-guidelines`, appeal_url: "mailto:notifications@smbcircle.com?subject=Please%20review%20my%20warning" };
  const why = whyText(v.source, v.hit);
  const sent = v.outcome === "suspended"
    ? await mail("account-suspended", p, { ...links, suspend_until: "our team reviews your account", suspend_reason: `Your ${what} ${quote} broke SMB Circle’s community rules: ${why}. You had already been warned.` }, { once: `cs-${v.id}` })
    : await mail("content-removed", p, { ...links, removed_item: `your ${what}: ${quote}`, removed_reason: `It broke SMB Circle’s community rules: ${why}. ${warningLine(v.outcome, v.strike_no, strikes)}` }, { once: `cs-${v.id}` });
  if (sent) await db.from("cs_violations").update({ emailed_at: new Date().toISOString() }).eq("id", v.id);
  return sent ? "emailed" : "email not sent";
}

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  const db = serviceClient();
  if (!db) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY is not set" }, { status: 503 });
  const { data: r } = await db.from("cs_rules").select("strikes").eq("id", 1).maybeSingle();
  if (!r) return NextResponse.json({ error: "Run migration 0104 first" }, { status: 503 });
  const strikes = Number((r as { strikes: number }).strikes) || 3;

  const until = Date.now() + 45_000;
  let done = 0;
  while (Date.now() < until) {
    const { data: jobs, error } = await db.rpc("cs_take_jobs", { p_n: 10 });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!jobs?.length) break;
    await Promise.all((jobs as Job[]).map(async (job) => {
      try {
        await notify(db, strikes, job);
        await db.rpc("cs_job_done", { p_id: job.id, p_error: null });
      } catch (e) {
        await db.rpc("cs_job_done", { p_id: job.id, p_error: (e as Error).message.slice(0, 300) });
      }
      done += 1;
    }));
  }
  return NextResponse.json({ done });
}
