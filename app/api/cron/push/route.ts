import { NextResponse } from "next/server";
import { serviceClient } from "@/lib/supabase/service";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Update 49: sends queued phone notifications through Expo's push service (which delivers to Apple and Google).
 * Called the moment a push is queued (the database calls it, migration 0084) and every 10 minutes as a safety net
 * (cron_targets), always with Authorization: Bearer <CRON_SECRET>. Only the queue's title, short line and website
 * path are sent; the app opens the path and the database checks access again before showing anything private.
 */
const EXPO = "https://exp.host/--/api/v2/push/send";
type Row = { id: number; kind: string; title: string; body: string; path: string; tokens: string[] };

async function run(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new NextResponse("no", { status: 401 });
  const admin = serviceClient();
  if (!admin) return NextResponse.json({ error: "not configured" }, { status: 503 });

  const { data, error } = await admin.rpc("push_claim", { p_limit: 300 });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const rows = (data ?? []) as Row[];
  if (!rows.length) return NextResponse.json({ claimed: 0, sent: 0, removed: 0 }, { headers: { "cache-control": "no-store" } });
  const sent: number[] = [];
  const dead = new Set<string>();
  const token = process.env.EXPO_ACCESS_TOKEN;

  const messages = rows.flatMap((r) =>
    r.tokens.map((to) => ({
      to, title: r.title, body: r.body, sound: "default",
      channelId: r.kind,                    // Android channels match the four choices in the app
      data: { path: r.path, kind: r.kind }, // the app routes this path, after a fresh launch too
      _row: r.id,
    })),
  );
  for (let i = 0; i < messages.length; i += 100) {
    const chunk = messages.slice(i, i + 100);
    try {
      const res = await fetch(EXPO, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(chunk.map(({ _row, ...m }) => (void _row, m))),
      });
      if (!res.ok) continue; // left unsent; push_claim retries up to three times
      const out = (await res.json()) as { data?: { status: string; details?: { error?: string } }[] };
      (out.data ?? []).forEach((ticket, j) => {
        if (ticket.status === "ok") sent.push(chunk[j]._row);
        else if (ticket.details?.error === "DeviceNotRegistered") {
          dead.add(chunk[j].to);
          sent.push(chunk[j]._row);
        }
      });
    } catch {
      /* network trouble: retried on the next call */
    }
  }
  // rows with no phones left are done too
  rows.filter((r) => r.tokens.length === 0).forEach((r) => sent.push(r.id));
  await admin.rpc("push_done", { p_ids: [...new Set(sent)], p_dead_tokens: [...dead] });
  return NextResponse.json({ claimed: rows.length, sent: new Set(sent).size, removed: dead.size }, { headers: { "cache-control": "no-store" } });
}

export const GET = run;
export const POST = run;
