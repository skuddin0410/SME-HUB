import { requireCms, isUuid } from "@/lib/cms";
import { toCsv } from "@/lib/cms-members";
import type { Enrolment } from "@/lib/cms-courses";

const toronto = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-CA", { timeZone: "America/Toronto", dateStyle: "short", timeStyle: "short" }) : "");

/** CMS Phase 5b (Dec 9, SK): a course's enrolments as a spreadsheet (Export CSV on the Enrolments tab). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return new Response("That course could not be found.", { status: 404 });
  const { supabase } = await requireCms("content");
  const [{ data: c }, { count: total }, { data, error }] = await Promise.all([
    supabase.from("courses").select("slug").eq("id", id).maybeSingle(),
    supabase.from("lessons").select("id", { count: "exact", head: true }).eq("course_id", id),
    supabase.rpc("cms_course_enrolments", { p_course: id }),
  ]);
  if (!c) return new Response("That course could not be found.", { status: 404 });
  if (error) return new Response("The export couldn't be made. Try again.", { status: 500 });
  const rows = (data ?? []) as Enrolment[];
  const csv = toCsv(
    ["Name", "Email", "Headline", "Enrolled (Toronto time)", "Lessons done", "Lessons in the course", "Quizzes passed", "Finished", "Finished at (Toronto time)", "Last active (Toronto time)"],
    rows.map((r) => [r.full_name, r.email, r.headline, toronto(r.enrolled_at), r.done, total ?? 0, r.quizzes_passed, r.completed_at ? "Yes" : "No", toronto(r.completed_at), toronto(r.last_opened_at)]),
  );
  await supabase.rpc("cms_log", { p_action: "course.export", p_entity: "courses", p_entity_id: id, p_data: { count: rows.length } });
  return new Response("﻿" + csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="enrolments-${(c as { slug: string }).slug}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
