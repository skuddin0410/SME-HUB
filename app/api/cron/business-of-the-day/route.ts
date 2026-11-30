import { NextResponse } from "next/server";
import { serviceClient } from "@/lib/supabase/service";
import { courseMail, memberEmail, siteUrl } from "@/lib/courses-mail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Update 72: once a day, settles today's Business of the Day and emails its owner ("Your business is today's
 * Business of the Day"), so they can share it. Run it each morning after Entrepreneur of the Day (that one goes first, so
 * the two are never the same person) with: Authorization: Bearer <CRON_SECRET>. Sent once per day.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  const db = serviceClient();
  if (!db) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY is not set" }, { status: 503 });
  await db.rpc("member_of_the_day"); // settles today's member first
  const { data: b } = await db.rpc("business_of_the_day");
  const botd = b as { id: string; slug: string; name: string; owner_id: string; day: string } | null;
  if (!botd) return NextResponse.json({ sent: 0, note: "No business is ready to be featured yet" });
  const { data: claimed } = await db.rpc("botd_claim_email", { p_day: botd.day });
  if (!claimed) return NextResponse.json({ sent: 0, note: "Already emailed today" });
  const site = siteUrl();
  const date = new Date(`${botd.day}T12:00:00Z`).toLocaleDateString("en-CA", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
  await courseMail(
    "business-of-the-day",
    await memberEmail(botd.owner_id),
    { botd_date: date, business_name: botd.name, business_url: `${site}/businesses/${botd.slug}`, manage_url: `${site}/businesses/mine` },
    `botd-${botd.day}`,
  );
  return NextResponse.json({ sent: 1 });
}
