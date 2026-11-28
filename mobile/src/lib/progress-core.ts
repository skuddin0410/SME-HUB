/**
 * Offline lesson progress, kept on the phone until it can be sent. Pure functions, so the rules are tested on their own.
 * The same rules run in the database (sync_lesson_progress), so the phone and the server always agree:
 *   - done stays done, and the earliest completion time is kept
 *   - a video position only replaces another one saved earlier
 */
export type Progress = { lesson_id: string; done_at: string | null; video_pos: number; updated_at: string; opened?: boolean };
export type ProgressMap = Record<string, Progress>;

const t = (s: string | null | undefined) => (s ? Date.parse(s) : NaN);

export function mergeOne(a: Progress | undefined, b: Progress): Progress {
  if (!a) return { ...b };
  const done = a.done_at && b.done_at ? (t(a.done_at) <= t(b.done_at) ? a.done_at : b.done_at) : a.done_at ?? b.done_at;
  const newer = t(b.updated_at) >= t(a.updated_at) ? b : a;
  return {
    lesson_id: a.lesson_id,
    done_at: done,
    video_pos: done ? 0 : newer.video_pos,
    updated_at: t(a.updated_at) >= t(b.updated_at) ? a.updated_at : b.updated_at,
    opened: Boolean(a.opened || b.opened),
  };
}

/** Record something the learner did on this phone (online or not). */
export function record(map: ProgressMap, change: Omit<Progress, "updated_at"> & { updated_at?: string }, now = new Date()): ProgressMap {
  const item: Progress = { ...change, updated_at: change.updated_at ?? now.toISOString() };
  return { ...map, [item.lesson_id]: mergeOne(map[item.lesson_id], item) };
}

/** Lessons waiting to be sent, oldest first, at most 200 (the server's limit per call). */
export function pending(map: ProgressMap): Progress[] {
  return Object.values(map).sort((a, b) => t(a.updated_at) - t(b.updated_at)).slice(0, 200);
}

export type ServerRow = { lesson_id: string; done_at: string | null; video_pos: number | null; skipped: string | null };

/**
 * After a sync: what the phone shows is the server's merged answer. Items sent are removed from the queue unless
 * something newer was recorded while the sync was in flight.
 */
export function afterSync(queue: ProgressMap, sent: Progress[], rows: ServerRow[], cache: ProgressMap): { queue: ProgressMap; cache: ProgressMap } {
  const q = { ...queue };
  for (const s of sent) {
    const cur = q[s.lesson_id];
    if (cur && t(cur.updated_at) <= t(s.updated_at) && Boolean(cur.done_at) === Boolean(s.done_at)) delete q[s.lesson_id];
  }
  const c = { ...cache };
  for (const r of rows) {
    if (r.skipped) { delete q[r.lesson_id]; continue; }          // locked or gone: nothing more to send
    c[r.lesson_id] = mergeOne(c[r.lesson_id], { lesson_id: r.lesson_id, done_at: r.done_at, video_pos: Number(r.video_pos ?? 0), updated_at: new Date(0).toISOString() });
  }
  return { queue: q, cache: c };
}

/** What the phone shows for a lesson: the server's last answer plus anything not yet sent. */
export function view(cache: ProgressMap, queue: ProgressMap, lessonId: string): Progress | undefined {
  const a = cache[lessonId], b = queue[lessonId];
  return a && b ? mergeOne(a, b) : a ?? b;
}
