"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { requireCms, isUuid } from "@/lib/cms";
import { flashPath, flashUrl, friendlyDbError } from "@/lib/cms-flash";
import { readCourseForm, readLessonForm } from "@/lib/cms-courses";
import type { LessonType } from "@/lib/courses-shared";
import { deleteCourse, newCourse, publishCourse, saveCourseField, saveQuestions, unpublishCourse } from "@/app/(hub)/course-actions";

/**
 * CMS Phase 5b (Dec 9, SK): courses run in the CMS. The course rules are the hub's own (the same actions where they
 * exist), so a course edited here and one edited by its instructor on the hub behave the same. Logged in the activity log.
 */

export type CourseState = { error?: string; fields?: Record<string, string> };
type Db = Awaited<ReturnType<typeof requireCms>>["supabase"];

const mediaPrefix = () => `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/media/`;
const editPath = (id: string, q = "") => `/cms/content/courses/${id}${q}`;

async function log(supabase: Db, action: string, courseId: string, data: Record<string, unknown> = {}) {
  await supabase.rpc("cms_log", { p_action: action, p_entity: "courses", p_entity_id: courseId, p_data: data });
  revalidatePath("/", "layout");
}
async function back(message: string, tone: "error" | "ok" = "error"): Promise<never> {
  const h = await headers();
  redirect(flashUrl(h.get("referer"), h.get("host"), message, tone));
}

/** "New course": a draft with one section and a welcome lesson (as on the hub), then its editor. */
export async function cmsNewCourse(_prev: CourseState, form: FormData): Promise<CourseState> {
  const title = String(form.get("title") ?? "").replace(/\s+/g, " ").trim();
  if (!title) return { error: "Add a title.", fields: { title: "Add a title." } };
  if (title.length > 80) return { error: "The title can be at most 80 characters.", fields: { title: "The title can be at most 80 characters." } };
  const { supabase } = await requireCms("content");
  const made = await newCourse();
  if (made.error || !made.id) return { error: made.error ?? "The course couldn't be made. Try again." };
  const named = await saveCourseField(made.id, "title", title);
  if (named.error) return { error: named.error };
  await log(supabase, "course.create", made.id, { title });
  redirect(flashPath(editPath(made.id), "Course created as a draft. Add its details and lessons, then publish it on the Status tab."));
}

/** Saves the Details tab. */
export async function cmsSaveCourse(courseId: string, _prev: CourseState, form: FormData): Promise<CourseState> {
  if (!isUuid(courseId)) return { error: "That course could not be found. Reload the page." };
  const read = readCourseForm(form, courseId, mediaPrefix());
  if ("fields" in read) return { error: "Check the highlighted fields.", fields: read.fields };
  const { supabase } = await requireCms("content");
  const { title, ...rest } = read.ok;
  // the title goes through the hub's own save, which keeps a draft's web address in step with it
  const t = await saveCourseField(courseId, "title", String(title));
  if (t.error) return { error: t.error };
  const { data, error } = await supabase.from("courses").update(rest).eq("id", courseId).select("id");
  if (error) return { error: friendlyDbError(error) };
  if (!data?.length) return { error: "That course no longer exists, or you can't change it." };
  await log(supabase, "course.update", courseId, { title });
  redirect(flashPath(editPath(courseId), "Saved. Members see the change now."));
}

/** Saves one lesson (outline, content, task or quiz settings and questions). */
export async function cmsSaveLesson(courseId: string, lessonId: string, type: LessonType, _prev: CourseState, form: FormData): Promise<CourseState> {
  if (!isUuid(courseId) || !isUuid(lessonId)) return { error: "That lesson could not be found. Reload the page." };
  const read = readLessonForm(form, type, courseId, lessonId);
  if ("fields" in read) return { error: "Check the highlighted fields.", fields: read.fields };
  const { supabase } = await requireCms("content");
  const { lesson, content, assignment, quiz, questions } = read.ok;
  const l = await supabase.from("lessons").update(lesson).eq("id", lessonId).eq("course_id", courseId).eq("type", type).select("id");
  if (l.error) return { error: friendlyDbError(l.error) };
  if (!l.data?.length) return { error: "That lesson changed or no longer exists. Reload the page." };
  const c = await supabase.from("lesson_content").upsert({ lesson_id: lessonId, course_id: courseId, ...content }, { onConflict: "lesson_id" });
  if (c.error) return { error: friendlyDbError(c.error) };
  if (assignment) {
    const a = await supabase.from("assignments").upsert({ lesson_id: lessonId, course_id: courseId, ...assignment }, { onConflict: "lesson_id" });
    if (a.error) return { error: friendlyDbError(a.error) };
  }
  if (quiz) {
    const q = await supabase.from("quizzes").upsert({ lesson_id: lessonId, course_id: courseId, ...quiz }, { onConflict: "lesson_id" });
    if (q.error) return { error: friendlyDbError(q.error) };
  }
  if (questions) {
    const s = await saveQuestions(lessonId, questions);
    if (s.error) return { error: s.error };
  }
  await log(supabase, "course.lesson_update", courseId, { lesson: lessonId, title: lesson.title });
  redirect(flashPath(editPath(courseId, `?tab=lessons&lesson=${lessonId}`), "Lesson saved."));
}

/** Moves an instructor up or down (the first one is shown as the lead). */
export async function cmsMoveInstructor(courseId: string, memberId: string, dir: -1 | 1): Promise<{ error?: string }> {
  if (!isUuid(courseId) || !isUuid(memberId)) return { error: "Not found." };
  const { supabase } = await requireCms("content");
  const { data } = await supabase.from("course_instructors").select("member_id").eq("course_id", courseId).order("position");
  const ids = ((data ?? []) as { member_id: string }[]).map((r) => r.member_id);
  const i = ids.indexOf(memberId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= ids.length) return {};
  [ids[i], ids[j]] = [ids[j], ids[i]];
  for (let k = 0; k < ids.length; k++) {
    const { error } = await supabase.from("course_instructors").update({ position: k }).eq("course_id", courseId).eq("member_id", ids[k]);
    if (error) return { error: friendlyDbError(error) };
  }
  await log(supabase, "course.instructor_order", courseId);
  return {};
}

/** Takes a member off a course (their progress goes with it). */
export async function cmsRemoveEnrolment(courseId: string, memberId: string) {
  if (!isUuid(courseId) || !isUuid(memberId)) return back("That enrolment could not be found. Reload the page.");
  const { supabase } = await requireCms("content");
  const { data, error } = await supabase.from("enrolments").delete().eq("course_id", courseId).eq("member_id", memberId).select("member_id");
  if (error) return back(friendlyDbError(error));
  if (!data?.length) return back("Nothing changed. The member may already be off the course.");
  await log(supabase, "course.enrolment_remove", courseId, { member: memberId });
  return back("Removed from the course.", "ok");
}

export async function cmsPublishCourse(courseId: string) {
  if (!isUuid(courseId)) return back("That course could not be found. Reload the page.");
  const { supabase } = await requireCms("content");
  const r = await publishCourse(courseId);
  if (r.error) return back(r.error);
  await log(supabase, "course.publish", courseId);
  return back("Published. Members can find and enrol in it now.", "ok");
}
export async function cmsUnpublishCourse(courseId: string) {
  if (!isUuid(courseId)) return back("That course could not be found. Reload the page.");
  const { supabase } = await requireCms("content");
  const r = await unpublishCourse(courseId);
  if (r.error) return back(r.error);
  await log(supabase, "course.unpublish", courseId);
  return back("Moved back to draft. Members no longer see it.", "ok");
}
export async function cmsDeleteCourse(courseId: string) {
  if (!isUuid(courseId)) return back("That course could not be found. Reload the page.");
  const { supabase } = await requireCms("content");
  const r = await deleteCourse(courseId);
  if (r.error) return back(r.error);
  await log(supabase, "course.delete", courseId);
  redirect(flashPath("/cms/content/courses", "Course deleted."));
}
