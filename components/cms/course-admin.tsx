import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, ChevronLeft, Circle, Download, ExternalLink } from "lucide-react";
import { requireCms } from "@/lib/cms";
import { loadCourses } from "@/lib/courses";
import { lessonsOf, publishCheck, type EdLesson } from "@/lib/courses-shared";
import { enrolmentStats, type Enrolment } from "@/lib/cms-courses";
import { plural } from "@/lib/cms-words";
import { cmsDeleteCourse, cmsPublishCourse, cmsUnpublishCourse } from "@/app/cms/course-actions";
import { CourseDetails, type CourseValues } from "@/components/cms/course-details";
import { CourseLessons, type CmsSection } from "@/components/cms/course-lessons";
import { CourseEnrolments, CourseInstructors } from "@/components/cms/course-people";
import { NewCourseForm } from "@/components/cms/course-new";
import { TypedDelete } from "@/components/cms/editor-kit";
import { ConfirmSubmit } from "@/components/cms/client";
import { Badge, BTN_OUTLINE, BTN_PRIMARY, Card } from "@/components/cms/ui";

const TABS = [["details", "Details"], ["lessons", "Lessons"], ["instructors", "Instructors"], ["enrolments", "Enrolments"], ["status", "Status"]] as const;
type Tab = (typeof TABS)[number][0];

function Back() {
  return <Link href="/cms/content/courses" className="flex w-fit items-center gap-1 text-[0.8438rem] text-zinc-500 hover:text-zinc-900"><ChevronLeft className="h-4 w-4" /> Courses</Link>;
}

/** CMS Phase 5b (Dec 9, SK): "New course" in the CMS. */
export function NewCoursePage() {
  return (
    <>
      <Back />
      <h1 className="font-jakarta text-[1.4688rem] font-extrabold tracking-tight text-zinc-950">New course</h1>
      <NewCourseForm />
    </>
  );
}

/** CMS Phase 5b (Dec 9, SK): one course, with Details, Lessons, Instructors, Enrolments and Status tabs. */
export async function CourseAdminPage({ id, tab: rawTab, lesson }: { id: string; tab?: string; lesson?: string }) {
  const tab: Tab = TABS.some(([k]) => k === rawTab) ? (rawTab as Tab) : "details";
  const { supabase } = await requireCms("content");
  const c = (await loadCourses()).find((x) => x.id === id);
  if (!c) notFound();
  const [extra, content, qs, groups, enrolled, waiting, reviews, enrolRes] = await Promise.all([
    supabase.from("courses").select("preview_video, preview_captions, group_id").eq("id", id).maybeSingle(),
    supabase.from("lesson_content").select("lesson_id, body, video_path, captions_path, poster_url").eq("course_id", id),
    supabase.from("quiz_questions").select("lesson_id, question, options, correct_index, position").eq("course_id", id).order("position").order("id"),
    supabase.from("groups").select("id, name").eq("is_private", false).order("name"),
    supabase.from("enrolments").select("member_id", { count: "exact", head: true }).eq("course_id", id),
    supabase.from("submissions").select("id", { count: "exact", head: true }).eq("course_id", id).is("graded_at", null),
    supabase.from("course_reviews").select("stars").eq("course_id", id).is("hidden_at", null),
    tab === "enrolments" ? supabase.rpc("cms_course_enrolments", { p_course: id }) : Promise.resolve({ data: [], error: null }),
  ]);
  const x = (extra.data ?? { preview_video: "", preview_captions: "", group_id: null }) as { preview_video: string; preview_captions: string; group_id: string | null };
  const ct = new Map(((content.data ?? []) as { lesson_id: string; body: string[]; video_path: string; captions_path: string; poster_url: string }[]).map((r) => [r.lesson_id, r]));
  const qBy = new Map<string, EdLesson["qs"]>();
  for (const q of (qs.data ?? []) as { lesson_id: string; question: string; options: string[]; correct_index: number }[]) qBy.set(q.lesson_id, [...(qBy.get(q.lesson_id) ?? []), { q: q.question, o: q.options, a: q.correct_index }]);
  const sections: CmsSection[] = c.sections.map((s) => ({
    id: s.id, title: s.title,
    lessons: s.lessons.map((l) => {
      const r = ct.get(l.id);
      return { ...l, body: r?.body ?? [], video: r?.video_path ?? "", vtt: r?.captions_path ?? "", poster: r?.poster_url ?? "", qs: qBy.get(l.id) ?? [] };
    }),
  }));
  const eds = sections.flatMap((s) => s.lessons);
  const checks = publishCheck(c, eds);
  const ready = checks.every(([ok, , optional]) => ok || optional);
  const stars = ((reviews.data ?? []) as { stars: number }[]).map((r) => r.stars);
  const rating = stars.length ? (stars.reduce((a, b) => a + b, 0) / stars.length).toFixed(1) : null;
  const nEnrolled = enrolled.count ?? 0;
  const hub = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
  const draft = c.status === "draft";

  const start: CourseValues = {
    title: c.title, topic: c.topic, level: c.level, language: c.lang, summary: c.summary, description: c.desc.join("\n\n"),
    outcomes: c.outcomes, suits: c.suits, prereq: c.prereq, materials: c.materials, access: c.access, price: c.price,
    order_rule: c.rules.order, asg_rule: c.rules.asg, group_id: x.group_id ?? "", cover_url: c.cover, preview_video: x.preview_video ?? "", preview_captions: x.preview_captions ?? "",
  };

  return (
    <>
      <Back />
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-jakarta text-[1.4688rem] font-extrabold tracking-tight text-zinc-950">{c.title || "Untitled course"}</h1>
            {draft ? <Badge tone="amber">Draft</Badge> : <Badge tone="green">Published</Badge>}
            {draft && c.askPub && <Badge tone="blue">Instructor asked to publish</Badge>}
          </div>
          <p className="text-[0.875rem] text-zinc-500">
            {c.level} · {c.lang} · {c.access === "paid" ? `$${c.price}` : "Free"} · {plural(sections.length, "section")}, {plural(eds.length, "lesson")} · {nEnrolled.toLocaleString("en-CA")} enrolled
          </p>
        </div>
        <span className="flex-1" />
        {!draft && <a href={`${hub}/courses/${c.slug}`} target="_blank" rel="noreferrer" className={BTN_OUTLINE}>View on hub <ExternalLink className="h-3.5 w-3.5" /></a>}
      </div>

      <nav className="flex gap-1 overflow-x-auto border-b border-zinc-200" aria-label="Course sections">
        {TABS.map(([k, label]) => {
          const n = k === "lessons" ? eds.length : k === "instructors" ? c.instructors.length : k === "enrolments" ? nEnrolled : null;
          return (
            <Link key={k} href={`/cms/content/courses/${id}${k === "details" ? "" : `?tab=${k}`}`} aria-current={tab === k ? "page" : undefined}
              className={`-mb-px whitespace-nowrap border-b-2 px-3.5 py-2 text-[0.875rem] font-semibold ${tab === k ? "border-zinc-900 text-zinc-900" : "border-transparent text-zinc-500 hover:text-zinc-800"}`}>
              {label}{n !== null ? ` (${n.toLocaleString("en-CA")})` : ""}
            </Link>
          );
        })}
      </nav>

      {tab === "details" && <CourseDetails key={c.title + c.summary + c.cover} courseId={id} start={start} groups={(groups.data ?? []) as { id: string; name: string }[]} />}

      {tab === "lessons" && (
        <>
          {(waiting.count ?? 0) > 0 && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[0.875rem] text-amber-900">
              {plural(waiting.count ?? 0, "hand-in")} {waiting.count === 1 ? "is" : "are"} waiting to be marked.{" "}
              <a href={`${hub}/courses/teaching`} target="_blank" rel="noreferrer" className="font-semibold underline">Open marking on the hub</a>
            </p>
          )}
          <CourseLessons courseId={id} sections={sections} selected={lesson ?? null} />
        </>
      )}

      {tab === "instructors" && <CourseInstructors courseId={id} people={c.instructors} />}

      {tab === "enrolments" && (() => {
        const rows = (enrolRes.data ?? []) as Enrolment[];
        const s = enrolmentStats(rows);
        const order = lessonsOf(c);
        const stopTitle = s.stop ? order[s.stop - 1]?.title || `Lesson ${s.stop}` : null;
        return (
          <div className="grid gap-4">
            {enrolRes.error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[0.875rem] text-rose-800">The list couldn’t be loaded. Reload the page.</p>}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Stat n={s.enrolled.toLocaleString("en-CA")} label="Enrolled" />
              <Stat n={`${s.finishedPct}%`} label={`Finished (${s.finished.toLocaleString("en-CA")})`} />
              <Stat n={s.stop ? `Lesson ${s.stop}` : "—"} label={stopTitle ? `Where most people stop: ${stopTitle}` : "Where most people stop"} />
              <Stat n={rating ? `${rating} ★` : "—"} label={stars.length ? `From ${plural(stars.length, "review")}` : "No reviews yet"} />
            </div>
            <div className="flex justify-end"><a href={`/cms/course-export/${id}`} className={BTN_OUTLINE}><Download className="h-4 w-4" /> Export CSV</a></div>
            <CourseEnrolments courseId={id} rows={rows} total={eds.length} quizzes={eds.filter((l) => l.type === "quiz").length} paid={c.access === "paid"} />
          </div>
        );
      })()}

      {tab === "status" && (
        <div className="grid gap-4 lg:max-w-3xl">
          <Card title="Status">
            <div className="grid gap-3">
              <p className="text-[0.875rem] text-zinc-600">
                {draft ? "This course is a draft. Only the team and its instructors can see it." : "This course is published. Members can find it and enrol."}
              </p>
              {draft && (
                <ul className="grid gap-1.5 text-[0.875rem]">
                  {checks.map(([ok, label, optional]) => (
                    <li key={label} className={`flex items-center gap-2 ${ok ? "text-zinc-700" : optional ? "text-zinc-500" : "text-rose-700"}`}>
                      {ok ? <Check className="h-4 w-4 text-emerald-600" /> : <Circle className="h-4 w-4" />}{label}
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex flex-wrap items-center gap-2">
                {draft ? (
                  <form action={cmsPublishCourse.bind(null, id)}>
                    <ConfirmSubmit className={BTN_PRIMARY} confirm={ready ? `Publish ${c.title}? Members can find it and enrol, and its instructors get an email.` : undefined}>Publish</ConfirmSubmit>
                  </form>
                ) : (
                  <form action={cmsUnpublishCourse.bind(null, id)}>
                    <ConfirmSubmit className={BTN_OUTLINE} confirm={`Move ${c.title} back to draft? Members stop seeing it.`}>Move back to draft</ConfirmSubmit>
                  </form>
                )}
                {draft && !ready && <span className="text-[0.8125rem] text-zinc-500">Finish the items in red first.</span>}
              </div>
            </div>
          </Card>
          <section className="rounded-2xl border border-rose-200 bg-white p-4">
            <h2 className="text-[0.9062rem] font-bold text-rose-700">Danger zone</h2>
            {draft && nEnrolled === 0 ? (
              <>
                <p className="mb-3 mt-1 text-[0.8438rem] text-zinc-600">Deleting removes the course, its lessons, quizzes and files for good. This cannot be undone.</p>
                <TypedDelete action={cmsDeleteCourse.bind(null, id)} name={c.title || "Untitled course"} what="course title" button="Delete course" />
              </>
            ) : (
              <p className="mt-1 text-[0.8438rem] text-zinc-600">
                Only drafts with nobody enrolled can be deleted. {draft ? `This one has ${plural(nEnrolled, "member")} enrolled.` : "To stop new enrolments, move it back to draft instead."}
              </p>
            )}
          </section>
        </div>
      )}
    </>
  );
}

function Stat({ n, label }: { n: string; label: string }) {
  return (
    <div className="rounded-2xl border border-zinc-200 bg-white px-4 py-3">
      <b className="block font-jakarta text-[1.375rem] font-extrabold tabular-nums">{n}</b>
      <span className="text-[0.8125rem] text-zinc-500">{label}</span>
    </div>
  );
}
