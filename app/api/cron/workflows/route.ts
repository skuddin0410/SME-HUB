import { NextResponse } from "next/server";
import { serviceClient } from "@/lib/supabase/service";
import { people } from "@/lib/apps/mail";
import { sendEmail } from "@/lib/email/send";
import { siteUrl } from "@/lib/courses-mail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/**
 * Workflows (Dec 5): called every 10 minutes like the other cron routes (Authorization: Bearer <CRON_SECRET>).
 * 1. Runs whatever is due (the database also does this every minute with pg_cron; running it twice is safe).
 * 2. Sends the emails workflows queued (wf_outbox). Each one is sent once: it is marked sent, and Resend gets an
 *    idempotency key, so a retry never sends a second copy.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  const db = serviceClient();
  if (!db) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY is not set" }, { status: 503 });
  const { data: due } = await db.rpc("wf_tick", { p_limit: 300 });

  const { data: rows } = await db.from("wf_outbox").select("id, member_id, subject, body").is("sent_at", null).is("error", null).order("created_at").limit(100);
  const list = (rows ?? []) as { id: number; member_id: string; subject: string; body: string }[];
  const who = await people(list.map((r) => r.member_id));
  const site = siteUrl();
  let sent = 0;
  for (const r of list) {
    const to = who.get(r.member_id);
    if (!to?.email) { await db.from("wf_outbox").update({ error: "No email address on file" }).eq("id", r.id); continue; }
    // site links like /events become full addresses
    const text = r.body.replace(/(^|\s)(\/[A-Za-z0-9/_-]+)/g, (_, a: string, p: string) => `${a}${site}${p}`);
    try {
      await sendEmail({ from: "community", to: to.email, subject: r.subject, text, html: `<div style="font-family:Inter,Arial,sans-serif;font-size:15px;line-height:1.6;color:#18181b">${esc(text).replace(/\n/g, "<br>")}</div>`, idempotencyKey: `wf-outbox-${r.id}` });
      await db.from("wf_outbox").update({ sent_at: new Date().toISOString() }).eq("id", r.id);
      sent++;
    } catch (e) {
      await db.from("wf_outbox").update({ error: String((e as Error).message).slice(0, 300) }).eq("id", r.id);
    }
  }
  return NextResponse.json({ ok: true, advanced: due ?? 0, sent });
}
