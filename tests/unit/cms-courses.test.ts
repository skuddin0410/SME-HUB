import { describe, expect, it } from "vitest";
import { enrolmentStats, readCourseForm, readLessonForm, readList, readQuestions, type Enrolment } from "@/lib/cms-courses";

const C = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const L = "11111111-1111-4111-8111-111111111111";
const MEDIA = "https://x.supabase.co/storage/v1/object/public/media/";

function fd(o: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
}
const course = (o: Record<string, string> = {}) => fd({
  title: "Cash flow for small business", topic: "Cash flow & finance", level: "Beginner", language: "English", summary: "Know your money.",
  description: "First paragraph.\n\nSecond paragraph.", outcomes: '["Build a forecast"]', suits: "[]", prereq: "[]", materials: "[]",
  access: "free", order_rule: "seq", asg_rule: "submit", group_id: "", cover_url: "", preview_video: "", preview_captions: "", ...o,
});

describe("CMS course details", () => {
  it("reads a course and splits the description into paragraphs", () => {
    const r = readCourseForm(course(), C, MEDIA);
    expect("ok" in r && r.ok.description).toEqual(["First paragraph.", "Second paragraph."]);
    expect("ok" in r && r.ok.outcomes).toEqual(["Build a forecast"]);
    expect("ok" in r && r.ok.access).toBe("free");
  });
  it("needs a price for a paid course", () => {
    const r = readCourseForm(course({ access: "paid", price: "" }), C, MEDIA);
    expect("fields" in r && r.fields.price).toBeTruthy();
    const ok = readCourseForm(course({ access: "paid", price: "49" }), C, MEDIA);
    expect("ok" in ok && ok.ok.price).toBe(49);
  });
  it("accepts only our own cover pictures and this course's preview video", () => {
    expect("fields" in readCourseForm(course({ cover_url: "https://evil.example/x.jpg" }), C, MEDIA)).toBe(true);
    expect("ok" in readCourseForm(course({ cover_url: `${MEDIA}u/course-cover-1.jpg` }), C, MEDIA)).toBe(true);
    expect("ok" in readCourseForm(course({ cover_url: "/sample/courses/a.jpg" }), C, MEDIA)).toBe(true);
    expect("fields" in readCourseForm(course({ preview_video: "other/preview/a.mp4" }), C, MEDIA)).toBe(true);
    const r = readCourseForm(course({ preview_video: "", preview_captions: `${C}/preview/a.vtt` }), C, MEDIA);
    expect("ok" in r && r.ok.preview_captions).toBe("");
  });
  it("caps lists at 12 and refuses a broken list", () => {
    expect(readList(JSON.stringify(Array(13).fill("x")), "Who it suits")).toMatch(/at most 12/);
    expect(readList("[oops", "Who it suits")).toMatch(/couldn't be read/);
    expect(readList(JSON.stringify([" a ", "", "b"]), "x")).toEqual(["a", "b"]);
  });
  it("needs a title and a known topic", () => {
    const r = readCourseForm(course({ title: " ", topic: "Cooking" }), C, MEDIA);
    expect("fields" in r && Object.keys(r.fields).sort()).toEqual(["title", "topic"]);
  });
});

describe("CMS lessons", () => {
  const base = { title: "Why profit isn't cash", minutes: "6", drip_days: "0", body: "Notes." };
  it("reads a video lesson; files must be in the lesson's own folder", () => {
    const r = readLessonForm(fd({ ...base, free_preview: "on", video_path: `${C}/${L}/v/a.mp4`, captions_path: `${C}/${L}/v/a.vtt` }), "video", C, L);
    expect("ok" in r && r.ok.lesson.free_preview).toBe(true);
    expect("ok" in r && r.ok.content.video_path).toBe(`${C}/${L}/v/a.mp4`);
    expect("fields" in readLessonForm(fd({ ...base, video_path: `${C}/other/v/a.mp4` }), "video", C, L)).toBe(true);
  });
  it("checks minutes and days", () => {
    const r = readLessonForm(fd({ ...base, minutes: "601", drip_days: "-1" }), "text", C, L);
    expect("fields" in r && Object.keys(r.fields).sort()).toEqual(["drip_days", "minutes"]);
  });
  it("reads a task and keeps the pass mark within the marks", () => {
    const t = { ...base, brief: "Do it.", due_days: "7", due_time: "23:59", time_zone: "America/Toronto", marks: "10", pass_mark: "6", submission_type: "both", rubric: '["All weeks"]' };
    const r = readLessonForm(fd(t), "assignment", C, L);
    expect("ok" in r && r.ok.assignment).toMatchObject({ marks: 10, pass_mark: 6, rubric: ["All weeks"] });
    const bad = readLessonForm(fd({ ...t, pass_mark: "11" }), "assignment", C, L);
    expect("fields" in bad && bad.fields.pass_mark).toMatch(/more than the marks/);
  });
  it("reads a quiz with its questions", () => {
    const qs = JSON.stringify([{ q: "Profit is cash?", o: ["Yes", "No"], a: 1 }]);
    const r = readLessonForm(fd({ ...base, pass_pct: "80", time_limit_min: "0", attempts: "3", questions: qs }), "quiz", C, L);
    expect("ok" in r && r.ok.questions).toEqual([{ q: "Profit is cash?", o: ["Yes", "No"], a: 1 }]);
    expect("ok" in r && r.ok.quiz).toEqual({ pass_pct: 80, time_limit_min: 0, attempts: 3 });
  });
  it("explains what is wrong with a question", () => {
    expect(readQuestions("[]")).toMatch(/at least one/);
    expect(readQuestions(JSON.stringify([{ q: "", o: ["a", "b"], a: 0 }]))).toMatch(/Question 1 needs its text/);
    expect(readQuestions(JSON.stringify([{ q: "Q", o: ["a"], a: 0 }]))).toMatch(/2 to 6/);
    expect(readQuestions(JSON.stringify([{ q: "Q", o: ["a", " "], a: 0 }]))).toMatch(/empty answer/);
    expect(readQuestions(JSON.stringify([{ q: "Q", o: ["a", "b"], a: 2 }]))).toMatch(/tick the right answer/);
  });
});

describe("CMS enrolment counts", () => {
  const e = (o: Partial<Enrolment>): Enrolment => ({ member_id: "m", full_name: "A", email: "", headline: "", enrolled_at: "", completed_at: null, last_opened_at: null, last_lesson_n: null, done: 0, quizzes_passed: 0, ...o });
  it("counts finishers and finds where most people stop", () => {
    const s = enrolmentStats([e({ completed_at: "x", last_lesson_n: 11 }), e({ last_lesson_n: 5 }), e({ last_lesson_n: 5 }), e({ last_lesson_n: 2 }), e({})]);
    expect(s).toEqual({ enrolled: 5, finished: 1, finishedPct: 20, stop: 5 });
  });
  it("on a tie picks the earlier lesson, and nothing when nobody started", () => {
    expect(enrolmentStats([e({ last_lesson_n: 7 }), e({ last_lesson_n: 3 })]).stop).toBe(3);
    expect(enrolmentStats([]).stop).toBeNull();
  });
});
