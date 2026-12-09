import type { requireCms } from "@/lib/cms";

type DB = Awaited<ReturnType<typeof requireCms>>["supabase"];

/** One queue that needs a person: how many items wait and when the oldest arrived. */
export type Queue = { n: number; oldest: string | null };

const DAY = 24 * 60 * 60 * 1000;

/** Count plus the oldest date, in one request: the count rides on a one-row, oldest-first select. */
async function queue(q: PromiseLike<{ data: unknown; count: number | null }>, col = "created_at"): Promise<Queue> {
  const { data, count } = await q;
  const row = ((data ?? []) as Record<string, string>[])[0];
  return { n: count ?? 0, oldest: row?.[col] ?? null };
}

function merge(...qs: Queue[]): Queue {
  const dates = qs.map((q) => q.oldest).filter(Boolean) as string[];
  return { n: qs.reduce((a, q) => a + q.n, 0), oldest: dates.sort()[0] ?? null };
}

/** Held posts and comments not yet decided. */
export const heldQueue = (db: DB) =>
  queue(db.from("held_items").select("created_at", { count: "exact" }).is("decision", null).order("created_at").limit(1));

/** Contact-us messages nobody has marked as handled. */
export const contactQueue = (db: DB) =>
  queue(db.from("contact_messages").select("created_at", { count: "exact" }).is("handled_at", null).order("created_at").limit(1));

/** Open reports on posts and members. */
export const reportsQueue = (db: DB) =>
  queue(db.from("reports").select("created_at", { count: "exact" }).eq("status", "open").order("created_at").limit(1));

/** Everything in the business directory's Queues tab: new pages, claims, reviews and reports. */
export async function businessQueue(db: DB): Promise<Queue> {
  const parts = await Promise.all([
    queue(db.from("companies").select("updated_at", { count: "exact" }).eq("status", "pending").order("updated_at").limit(1), "updated_at"),
    queue(db.from("business_claims").select("created_at", { count: "exact" }).eq("status", "pending").order("created_at").limit(1)),
    queue(db.from("company_reviews").select("created_at", { count: "exact" }).eq("status", "pending").order("created_at").limit(1)),
    queue(db.from("business_reports").select("created_at", { count: "exact" }).eq("status", "open").order("created_at").limit(1)),
  ]);
  return merge(...parts);
}

/**
 * Questions older than 48 hours that nobody but the asker has replied to.
 * Returns the ids too, so the Posts list can show exactly these.
 */
export async function unansweredQuestions(db: DB): Promise<Queue & { ids: string[] }> {
  const before = new Date(Date.now() - 2 * DAY).toISOString();
  const { data: qs } = await db
    .from("posts")
    .select("id, author_id, created_at, author:profiles!posts_author_id_fkey(is_sample)")
    .eq("kind", "question")
    .eq("is_sample", false)
    .is("hidden_at", null)
    .lt("created_at", before)
    .order("created_at")
    .limit(500);
  // demo questions (from demo accounts) don't wait for anyone (Dec 9, SK)
  const posts = ((qs ?? []) as unknown as { id: string; author_id: string; created_at: string; author: { is_sample: boolean } | null }[]).filter((p) => !p.author?.is_sample);
  if (!posts.length) return { n: 0, oldest: null, ids: [] };
  const { data: cs } = await db.from("comments").select("post_id, author_id").in("post_id", posts.map((p) => p.id)).limit(5000);
  const answered = new Set<string>();
  const asker = new Map(posts.map((p) => [p.id, p.author_id]));
  for (const c of (cs ?? []) as { post_id: string; author_id: string }[]) if (c.author_id !== asker.get(c.post_id)) answered.add(c.post_id);
  const open = posts.filter((p) => !answered.has(p.id));
  return { n: open.length, oldest: open[0]?.created_at ?? null, ids: open.map((p) => p.id) };
}

/** "9 days", "5 hours", "20 minutes": how long the oldest item has waited. */
export function waited(oldest: string | null, now = Date.now()): string {
  if (!oldest) return "";
  const ms = Math.max(0, now - new Date(oldest).getTime());
  const d = Math.floor(ms / DAY);
  if (d >= 1) return `${d} ${d === 1 ? "day" : "days"}`;
  const h = Math.floor(ms / 3_600_000);
  if (h >= 1) return `${h} ${h === 1 ? "hour" : "hours"}`;
  const m = Math.max(1, Math.floor(ms / 60_000));
  return `${m} ${m === 1 ? "minute" : "minutes"}`;
}

/** A queue is overdue once its oldest item has waited more than a day. */
export const overdue = (oldest: string | null, now = Date.now()) => !!oldest && now - new Date(oldest).getTime() > DAY;
