import { CLANGS, CLEVELS, CTOPICS, CTZS, type LessonType } from "@/lib/courses-shared";

/**
 * CMS Phase 5b (Dec 9, SK): reading and checking the CMS course editor (Details tab and one lesson at a time).
 * Pure, so it is tested without a database. The limits are the database's own (migration 0048).
 */

export const MAX_LIST = 12;
export const MAX_QUESTIONS = 50;
export type Question = { q: string; o: string[]; a: number };
type Fields = Record<string, string>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str = (form: FormData, k: string) => String(form.get(k) ?? "").trim();
const one = (s: string) => s.replace(/\s+/g, " ").trim();

/** A list sent as JSON (outcomes, who it suits…): trimmed, empty lines dropped, at most 12. */
export function readList(raw: string, label: string, max = MAX_LIST, len = 200): string[] | string {
  let v: unknown;
  try {
    v = raw ? JSON.parse(raw) : [];
  } catch {
    return `${label}: the list couldn't be read. Reload the page and try again.`;
  }
  if (!Array.isArray(v)) return `${label}: the list couldn't be read. Reload the page and try again.`;
  const out = v.map((x) => one(String(x ?? ""))).filter(Boolean);
  if (out.length > max) return `${label}: at most ${max} items.`;
  if (out.some((x) => x.length > len)) return `${label}: each item can be at most ${len} characters.`;
  return out;
}

/** Paragraphs: split on blank lines. */
export const paragraphs = (v: string) => v.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);

/** The Details tab. Returns the database changes, or the fields to fix. */
export function readCourseForm(form: FormData, courseId: string, mediaPrefix: string): { ok: Record<string, unknown> } | { fields: Fields } {
  const fields: Fields = {};
  const patch: Record<string, unknown> = {};

  const title = one(str(form, "title"));
  if (!title) fields.title = "Add a title.";
  else if (title.length > 80) fields.title = "The title can be at most 80 characters.";
  patch.title = title;

  const topic = str(form, "topic");
  if (!(CTOPICS as readonly string[]).includes(topic)) fields.topic = "Choose a topic.";
  patch.topic = topic;
  const level = str(form, "level");
  if (!(CLEVELS as readonly string[]).includes(level)) fields.level = "Choose a level.";
  patch.level = level;
  const language = str(form, "language");
  if (!(CLANGS as readonly string[]).includes(language)) fields.language = "Choose a language.";
  patch.language = language;

  const summary = one(str(form, "summary"));
  if (summary.length > 300) fields.summary = "The summary can be at most 300 characters.";
  patch.summary = summary;
  const desc = paragraphs(String(form.get("description") ?? ""));
  if (desc.join(" ").length > 6000) fields.description = "The description can be at most 6,000 characters.";
  patch.description = desc;

  for (const [key, label] of [["outcomes", "You will be able to"], ["suits", "Who it suits"], ["prereq", "Before you start"], ["materials", "What you need"]] as const) {
    const list = readList(str(form, key), label);
    if (typeof list === "string") fields[key] = list;
    else patch[key] = list;
  }

  const access = str(form, "access") === "paid" ? "paid" : "free";
  patch.access = access;
  if (access === "paid") {
    const n = Number(str(form, "price"));
    if (!Number.isInteger(n) || n < 1 || n > 10000) fields.price = "Enter the price in whole dollars, from 1 to 10,000.";
    else patch.price = n;
  }
  patch.order_rule = str(form, "order_rule") === "any" ? "any" : "seq";
  patch.asg_rule = str(form, "asg_rule") === "pass" ? "pass" : "submit";

  const group = str(form, "group_id");
  if (group && !UUID.test(group)) fields.group_id = "Choose a group.";
  patch.group_id = group || null;

  const cover = str(form, "cover_url");
  if (cover && !cover.startsWith("/sample/courses/") && !cover.startsWith(mediaPrefix)) fields.cover_url = "That picture can't be used. Upload it again.";
  patch.cover_url = cover;

  const video = str(form, "preview_video");
  const vtt = str(form, "preview_captions");
  if (video && !video.startsWith(`${courseId}/preview/`)) fields.preview_video = "That video can't be used. Upload it again.";
  if (vtt && !vtt.startsWith(`${courseId}/preview/`)) fields.preview_video = "Those captions can't be used. Upload them again.";
  patch.preview_video = video;
  patch.preview_captions = video ? vtt : "";
  if (!video) patch.preview_poster = "";

  return Object.keys(fields).length ? { fields } : { ok: patch };
}

/** A quiz's questions, sent as JSON: 1–50 questions, 2–6 answers each, one marked right. */
export function readQuestions(raw: string): Question[] | string {
  let v: unknown;
  try {
    v = JSON.parse(raw || "[]");
  } catch {
    return "The questions couldn't be read. Reload the page and try again.";
  }
  if (!Array.isArray(v)) return "The questions couldn't be read. Reload the page and try again.";
  if (!v.length) return "A quiz needs at least one question.";
  if (v.length > MAX_QUESTIONS) return `A quiz can have at most ${MAX_QUESTIONS} questions.`;
  const out: Question[] = [];
  for (const [i, x] of v.entries()) {
    const o = (x ?? {}) as Record<string, unknown>;
    const q = one(String(o.q ?? ""));
    const opts = (Array.isArray(o.o) ? o.o : []).map((s) => one(String(s ?? "")));
    const a = Number(o.a);
    if (!q) return `Question ${i + 1} needs its text.`;
    if (q.length > 500) return `Question ${i + 1} can be at most 500 characters.`;
    if (opts.length < 2 || opts.length > 6) return `Question ${i + 1} needs 2 to 6 answers.`;
    if (opts.some((s) => !s)) return `Question ${i + 1} has an empty answer. Fill it in or remove it.`;
    if (opts.some((s) => s.length > 300)) return `Question ${i + 1}: each answer can be at most 300 characters.`;
    if (!Number.isInteger(a) || a < 0 || a >= opts.length) return `Question ${i + 1}: tick the right answer.`;
    out.push({ q, o: opts, a });
  }
  return out;
}

export type LessonChanges = {
  lesson: Record<string, unknown>;
  content: Record<string, unknown>;
  assignment?: Record<string, unknown>;
  quiz?: Record<string, unknown>;
  questions?: Question[];
};

const whole = (form: FormData, k: string, min: number, max: number): number | null => {
  const raw = str(form, k);
  const n = Number(raw === "" ? NaN : raw);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
};

/** One lesson's form. Video and caption files must be in this lesson's own folder. */
export function readLessonForm(form: FormData, type: LessonType, courseId: string, lessonId: string): { ok: LessonChanges } | { fields: Fields } {
  const fields: Fields = {};
  const title = one(str(form, "title"));
  if (!title) fields.title = "Add a title.";
  else if (title.length > 120) fields.title = "The title can be at most 120 characters.";
  const minutes = whole(form, "minutes", 0, 600);
  if (minutes === null) fields.minutes = "Minutes must be a whole number from 0 to 600.";
  const drip = whole(form, "drip_days", 0, 365);
  if (drip === null) fields.drip_days = "Days must be a whole number from 0 to 365.";
  const body = paragraphs(String(form.get("body") ?? ""));
  if (body.join(" ").length > 40000) fields.body = "The text can be at most 40,000 characters.";

  const out: LessonChanges = {
    lesson: { title, minutes, drip_days: drip, free_preview: form.get("free_preview") === "on" },
    content: { body },
  };
  if (type === "video") {
    const video = str(form, "video_path");
    const vtt = str(form, "captions_path");
    const folder = `${courseId}/${lessonId}/v/`;
    if (video && !video.startsWith(folder)) fields.video_path = "That video can't be used. Upload it again.";
    if (vtt && !vtt.startsWith(folder)) fields.captions_path = "Those captions can't be used. Upload them again.";
    out.content.video_path = video;
    out.content.captions_path = video ? vtt : "";
  }
  if (type === "assignment") {
    const brief = str(form, "brief");
    if (brief.length > 4000) fields.brief = "The instructions can be at most 4,000 characters.";
    const due = whole(form, "due_days", 0, 365);
    if (due === null) fields.due_days = "Due days must be a whole number from 0 to 365.";
    const time = str(form, "due_time");
    if (!/^\d\d:\d\d$/.test(time)) fields.due_time = "Choose the time it's due.";
    const tz = str(form, "time_zone");
    if (!CTZS.some((z) => z[0] === tz)) fields.time_zone = "Choose a time zone.";
    const marks = whole(form, "marks", 1, 1000);
    if (marks === null) fields.marks = "Marks must be a whole number from 1 to 1,000.";
    const pass = whole(form, "pass_mark", 0, 1000);
    if (pass === null) fields.pass_mark = "The pass mark must be a whole number.";
    else if (marks !== null && pass > marks) fields.pass_mark = "The pass mark can't be more than the marks.";
    const sub = str(form, "submission_type");
    if (!["both", "file", "text"].includes(sub)) fields.submission_type = "Choose what members hand in.";
    const rubric = readList(str(form, "rubric"), "What the marker checks", 20, 300);
    if (typeof rubric === "string") fields.rubric = rubric;
    out.assignment = { brief, due_days: due, due_time: time, time_zone: tz, marks, pass_mark: pass, submission_type: sub, rubric };
  }
  if (type === "quiz") {
    const pass = whole(form, "pass_pct", 0, 100);
    if (pass === null) fields.pass_pct = "The pass mark must be from 0 to 100%.";
    const limit = whole(form, "time_limit_min", 0, 600);
    if (limit === null) fields.time_limit_min = "The time limit must be from 0 (none) to 600 minutes.";
    const attempts = whole(form, "attempts", 1, 50);
    if (attempts === null) fields.attempts = "Tries must be a whole number from 1 to 50.";
    const qs = readQuestions(str(form, "questions"));
    if (typeof qs === "string") fields.questions = qs;
    else out.questions = qs;
    out.quiz = { pass_pct: pass, time_limit_min: limit, attempts };
  }
  return Object.keys(fields).length ? { fields } : { ok: out };
}

export type Enrolment = {
  member_id: string; full_name: string; email: string; headline: string; enrolled_at: string; completed_at: string | null;
  last_opened_at: string | null; last_lesson_n: number | null; done: number; quizzes_passed: number;
};

/** Counts for the top of the Enrolments tab. "Stops" is the lesson most unfinished members last opened. */
export function enrolmentStats(rows: Enrolment[]) {
  const finished = rows.filter((r) => r.completed_at).length;
  const tally = new Map<number, number>();
  for (const r of rows) if (!r.completed_at && r.last_lesson_n) tally.set(r.last_lesson_n, (tally.get(r.last_lesson_n) ?? 0) + 1);
  let stop: number | null = null;
  for (const [n, c] of tally) if (stop === null || c > tally.get(stop)! || (c === tally.get(stop) && n < stop)) stop = n;
  return { enrolled: rows.length, finished, finishedPct: rows.length ? Math.round((finished / rows.length) * 100) : 0, stop };
}
