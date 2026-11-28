// Update 49: sends queued pushes through Expo's push service (which delivers to Apple and Google).
// Run every minute by Supabase Cron (see README). Only the queue's title, short line and website path are sent;
// the app opens the path and the database checks access again before showing anything private.
import { createClient } from "npm:@supabase/supabase-js@2";

const EXPO = "https://exp.host/--/api/v2/push/send";
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

type Row = { id: number; kind: string; title: string; body: string; path: string; tokens: string[] };

Deno.serve(async (req) => {
  // only the scheduler (or the team, by hand) may run this
  const secret = Deno.env.get("CRON_SECRET");
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return new Response("no", { status: 401 });

  const { data, error } = await admin.rpc("push_claim", { p_limit: 300 });
  if (error) return Response.json({ error: error.message }, { status: 500 });
  const rows = (data ?? []) as Row[];
  const sent: number[] = [];
  const dead = new Set<string>();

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
    const res = await fetch(EXPO, {
      method: "POST",
      headers: {
        "content-type": "application/json", accept: "application/json",
        ...(Deno.env.get("EXPO_ACCESS_TOKEN") ? { authorization: `Bearer ${Deno.env.get("EXPO_ACCESS_TOKEN")}` } : {}),
      },
      body: JSON.stringify(chunk.map(({ _row, ...m }) => m)),
    });
    if (!res.ok) continue; // left unsent; push_claim retries up to three times
    const out = await res.json() as { data?: { status: string; details?: { error?: string } }[] };
    (out.data ?? []).forEach((ticket, j) => {
      if (ticket.status === "ok") sent.push(chunk[j]._row);
      else if (ticket.details?.error === "DeviceNotRegistered") { dead.add(chunk[j].to); sent.push(chunk[j]._row); }
    });
  }
  // rows with no phones left are done too
  rows.filter((r) => r.tokens.length === 0).forEach((r) => sent.push(r.id));
  await admin.rpc("push_done", { p_ids: [...new Set(sent)], p_dead_tokens: [...dead] });
  return Response.json({ claimed: rows.length, sent: new Set(sent).size, removed: dead.size });
});
