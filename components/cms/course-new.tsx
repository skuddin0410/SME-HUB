"use client";

import { useActionState } from "react";
import { cmsNewCourse, type CourseState } from "@/app/cms/course-actions";
import { SaveBar } from "@/components/cms/editor-kit";
import { Card, INPUT } from "@/components/cms/ui";

/** CMS Phase 5b (Dec 9, SK): start a course with its title; everything else is added in its editor. */
export function NewCourseForm() {
  const [state, action, pending] = useActionState<CourseState, FormData>(cmsNewCourse, {});
  return (
    <form action={action} className="grid max-w-2xl gap-3">
      <Card>
        <label className="grid gap-1 text-[0.8125rem] font-semibold text-zinc-700">Course title
          <input name="title" maxLength={80} required autoFocus placeholder="For example: Cash flow for small business" className={`${INPUT} font-normal`} />
          {state.fields?.title && <span className="font-normal text-rose-700">{state.fields.title}</span>}
        </label>
        <p className="mt-2 text-[0.8125rem] text-zinc-500">It starts as a draft with one section and a welcome lesson. Only the team sees it until you publish it.</p>
      </Card>
      {state.error && !state.fields && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[0.875rem] text-rose-800">{state.error}</p>}
      <SaveBar label="Create draft" pending={pending} />
    </form>
  );
}
