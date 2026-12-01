import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { cleanSamples } from "@/lib/speed";

export const runtime = "nodejs";

/**
 * Speed phase 0: timings from members' browsers (components/speed-report.tsx), saved through the website server
 * (speed_log, migration 0110). Only the kind of page, the timing and phone/computer: no names, ids or text.
 * Small and throttled per address, and it always answers 204 so a browser never waits on it.
 */
const hits = new Map<string, { n: number; at: number }>();

export async function POST(req: Request) {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "?";
  const now = Date.now();
  const h = hits.get(ip);
  if (h && now - h.at < 60_000) {
    if (++h.n > 30) return new NextResponse(null, { status: 204 });
  } else {
    hits.set(ip, { n: 1, at: now });
    if (hits.size > 5000) hits.clear();
  }
  const raw = await req.text().catch(() => "");
  if (!raw || raw.length > 6000) return new NextResponse(null, { status: 204 });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return new NextResponse(null, { status: 204 });
  }
  const rows = cleanSamples(body);
  if (!rows.length) return new NextResponse(null, { status: 204 });
  const signed = (await cookies()).getAll().some((c) => /^sb-.+-auth-token(\.\d+)?$/.test(c.name));
  try {
    const supabase = await createClient();
    await supabase.rpc("speed_log", { p_rows: rows, p_signed: signed });
  } catch {
    // timings are best-effort: never an error for the member
  }
  return new NextResponse(null, { status: 204 });
}
