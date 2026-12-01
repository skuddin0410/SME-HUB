import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { serviceClient } from "@/lib/supabase/service";
import { mail, people } from "@/lib/apps/mail";
import { siteUrl } from "@/lib/courses-mail";
import { awsReady, imageCheck, textToxicity } from "@/lib/content-safety/aws";
import { CLEAN, decideImage, decideText, warningLine, whyText, worst, type CsRules, type Verdict } from "@/lib/content-safety/decide";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Update 76: content safety, layer 2. The database wakes this the moment something is posted (cs_jobs), and every
 * minute for anything left waiting. It (1) asks AWS AI to check new posts, comments, messages and stories, text and
 * pictures, removing clear harm with a strike and sending unsure cases to the team, and (2) emails each warning or
 * suspension. Called with: Authorization: Bearer <CRON_SECRET>.
 */
type Job = { id: number; kind: "scan" | "notify"; ref_table: string | null; ref_id: string | null; violation_id: number | null };
type Item = { user: string; surface: string; text: string; images: { bucket: string; path: string }[] };

const PUBLIC = () => `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/`;
function storageRef(url: string | null | undefined): { bucket: string; path: string } | null {
  if (!url || !url.startsWith(PUBLIC())) return null;
  const rest = url.slice(PUBLIC().length).split("?")[0];
  const i = rest.indexOf("/");
  return i > 0 ? { bucket: rest.slice(0, i), path: decodeURIComponent(rest.slice(i + 1)) } : null;
}

async function loadItem(db: SupabaseClient, table: string, id: string): Promise<Item | null> {
  if (table === "posts") {
    const { data } = await db.from("posts").select("author_id, title, body, images, image_url, video_poster, hidden_at").eq("id", id).maybeSingle();
    const p = data as { author_id: string; title: string | null; body: string; images: string[] | null; image_url: string | null; video_poster: string | null; hidden_at: string | null } | null;
    if (!p || p.hidden_at) return null;
    const images = [...(p.images ?? []), p.image_url, p.video_poster].map(storageRef).filter((x): x is { bucket: string; path: string } => !!x);
    return { user: p.author_id, surface: "post", text: `${p.title ?? ""} ${p.body ?? ""}`.trim(), images };
  }
  if (table === "comments") {
    const { data } = await db.from("comments").select("author_id, body").eq("id", id).maybeSingle();
    return data ? { user: data.author_id, surface: "comment", text: data.body ?? "", images: [] } : null;
  }
  if (table === "messages") {
    const { data } = await db.from("messages").select("sender_id, body").eq("id", id).maybeSingle();
    return data ? { user: data.sender_id, surface: "message", text: data.body ?? "", images: [] } : null;
  }
  if (table === "stories") {
    const [{ data: s }, { data: items }] = await Promise.all([
      db.from("stories").select("author_id, caption, status").eq("id", id).maybeSingle(),
      db.from("story_items").select("kind, path, poster_path").eq("story_id", id).order("position"),
    ]);
    if (!s || (s.status !== "published" && s.status !== "pending")) return null;
    const images = ((items ?? []) as { kind: string; path: string; poster_path: string | null }[])
      .map((it) => (it.kind === "image" ? it.path : it.poster_path))
      .filter((p): p is string => !!p)
      .map((path) => ({ bucket: "stories", path }));
    return { user: s.author_id, surface: "story", text: s.caption ?? "", images };
  }
  return null;
}

async function scan(db: SupabaseClient, rules: CsRules, job: Job): Promise<string> {
  if (!job.ref_table || !job.ref_id) return "nothing to check";
  const item = await loadItem(db, job.ref_table, job.ref_id);
  if (!item) return "already gone";
  let v: Verdict = CLEAN;
  let source = "ai_text";
  let image: string | null = null;
  if (rules.text_ai && item.text.trim().length >= 3) {
    const t = await textToxicity(item.text);
    v = decideText(rules, t.labels, t.toxicity);
  }
  if (rules.image_ai && v.level !== "strike") {
    for (const ref of item.images.slice(0, 10)) {
      const { data: blob } = await db.storage.from(ref.bucket).download(ref.path);
      if (!blob) continue;
      const r = await imageCheck(new Uint8Array(await blob.arrayBuffer()));
      let iv = decideImage(rules, r.labels);
      let isrc = "ai_image";
      if (iv.level !== "strike" && r.words) {
        // words written on the picture ("f*** you" on a story) get the same word rules as typed text
        const { data: w } = await db.rpc("cs_check", { p_text: r.words });
        const wl = (w as { level: string | null; hit?: string } | null)?.level;
        if (wl === "strike" || (wl === "review" && iv.level !== "review")) {
          iv = { level: wl as "strike" | "review", hit: `“${(w as { hit?: string }).hit ?? ""}” written on a picture`, labels: [] };
          isrc = "image_words";
        }
      }
      const before = v;
      v = worst(v, iv);
      if (v !== before) { source = isrc; image = `${ref.bucket}/${ref.path}`; }
      if (v.level === "strike") break;
    }
  }
  if (v.level === "strike") {
    const { error } = await db.rpc("cs_remove", { p_table: job.ref_table, p_id: job.ref_id, p_source: source, p_hit: v.hit, p_labels: v.labels, p_image: image });
    if (error) throw new Error(error.message);
    return `removed: ${v.hit}`;
  }
  if (v.level === "review") {
    await db.from("cs_reviews").insert({ user_id: item.user, surface: item.surface, ref_table: job.ref_table, ref_id: job.ref_id, excerpt: item.text.slice(0, 600), hit: v.hit.slice(0, 200), labels: v.labels, image_path: image });
    return `for review: ${v.hit}`;
  }
  return "fine";
}

async function notify(db: SupabaseClient, rules: CsRules, job: Job): Promise<string> {
  const { data } = await db.from("cs_violations").select("id, user_id, surface, source, excerpt, hit, outcome, strike_no, emailed_at, reversed_at").eq("id", job.violation_id ?? 0).maybeSingle();
  const v = data as { id: number; user_id: string; surface: string; source: string; excerpt: string; hit: string; outcome: string; strike_no: number; emailed_at: string | null; reversed_at: string | null } | null;
  if (!v || v.emailed_at || v.reversed_at || v.outcome === "blocked") return "no email needed";
  const p = (await people([v.user_id])).get(v.user_id);
  if (!p) return "no address";
  const site = siteUrl();
  const what = { post: "post", comment: "comment", message: "message", story: "story", blog: "blog post", review: "review" }[v.surface] ?? "post";
  const quote = v.source === "ai_image" ? "a picture" : v.excerpt.length > 140 ? `“${v.excerpt.slice(0, 140)}…”` : `“${v.excerpt}”`;
  const links = { guidelines_url: `${site}/policies/community-guidelines`, appeal_url: "mailto:support@smehub.ca?subject=Please%20review%20my%20warning" };
  const why = whyText(v.source, v.hit);
  const sent = v.outcome === "suspended"
    ? await mail("account-suspended", p, { ...links, suspend_until: "our team reviews your account", suspend_reason: `Your ${what} ${quote} broke SME Hub’s community rules: ${why}. You had already been warned.` }, { once: `cs-${v.id}` })
    : await mail("content-removed", p, { ...links, removed_item: `your ${what}: ${quote}`, removed_reason: `It broke SME Hub’s community rules: ${why}. ${warningLine(v.outcome, v.strike_no, rules.strikes)}` }, { once: `cs-${v.id}` });
  if (sent) await db.from("cs_violations").update({ emailed_at: new Date().toISOString() }).eq("id", v.id);
  return sent ? "emailed" : "email not sent";
}

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Not allowed" }, { status: 401 });
  const db = serviceClient();
  if (!db) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY is not set" }, { status: 503 });
  const { data: r } = await db.from("cs_rules").select("strikes, text_ai, image_ai, ai_text_strike, ai_text_review, ai_image_strike, ai_image_review, image_strike_labels, image_review_labels").eq("id", 1).maybeSingle();
  const rules = r as CsRules | null;
  if (!rules) return NextResponse.json({ error: "Run migration 0104 first" }, { status: 503 });
  const ai = awsReady();
  if (!ai) { rules.text_ai = false; rules.image_ai = false; }

  const until = Date.now() + 45_000;
  const done: string[] = [];
  while (Date.now() < until) {
    const { data: jobs, error } = await db.rpc("cs_take_jobs", { p_n: 10 });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!jobs?.length) break;
    await Promise.all((jobs as Job[]).map(async (job) => {
      try {
        const out = job.kind === "notify" ? await notify(db, rules, job) : rules.text_ai || rules.image_ai ? await scan(db, rules, job) : "AI check is off";
        await db.rpc("cs_job_done", { p_id: job.id, p_error: null });
        done.push(`${job.kind}:${out}`);
      } catch (e) {
        await db.rpc("cs_job_done", { p_id: job.id, p_error: (e as Error).message.slice(0, 300) });
        done.push(`${job.kind}:error`);
      }
    }));
  }
  return NextResponse.json({ ai, done: done.length, results: done.slice(0, 50) });
}
