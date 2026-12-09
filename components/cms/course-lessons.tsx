"use client";

import Link from "next/link";
import { startTransition, useActionState, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, FileText, Plus, Trash2, Video, X } from "lucide-react";
import { cmsSaveLesson, type CourseState } from "@/app/cms/course-actions";
import { addLessonFile, editLesson, editSection, removeLessonFile, saveLessonField } from "@/app/(hub)/course-actions";
import { CTYPES, CTZS, dur, size, type Asg, type EdLesson, type LessonType, type QuizInfo } from "@/lib/courses-shared";
import { MAX_QUESTIONS, type Question } from "@/lib/cms-courses";
import { uploadPrivate } from "@/lib/course-upload";
import { askConfirm } from "@/components/cms/confirm";
import { SaveBar } from "@/components/cms/editor-kit";
import { ListEditor } from "@/components/cms/list-editor";
import { BTN_OUTLINE, INPUT, SELECT } from "@/components/cms/ui";

export type CmsSection = { id: string; title: string; lessons: EdLesson[] };

const KIND: Record<LessonType, string> = {
  video: "bg-sky-50 text-sky-900", text: "bg-zinc-100 text-zinc-700", quiz: "bg-amber-50 text-amber-900", assignment: "bg-violet-50 text-violet-800",
};
const LABEL = "grid gap-1 text-[0.8125rem] font-semibold text-zinc-700";
const AREA = "rounded-lg border border-zinc-300 bg-white px-3 py-2 text-[0.875rem] font-normal text-zinc-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15";
const ICON = "grid h-7 w-7 place-items-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-30";
const fileName = (p: string) => p.split("/").pop()?.replace(/^[0-9a-f]{8}-/, "") ?? p;

function Err({ text }: { text?: string }) {
  return text ? <p className="text-[0.8125rem] font-normal text-rose-700">{text}</p> : null;
}

/**
 * CMS Phase 5b (Dec 9, SK): sections and lessons on the left (changes to the outline save at once, as on the hub),
 * the chosen lesson on the right with its own Save bar.
 */
export function CourseLessons({ courseId, sections, selected }: { courseId: string; sections: CmsSection[]; selected: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState("");
  const all = sections.flatMap((s) => s.lessons);
  const current = all.find((l) => l.id === selected) ?? all[0] ?? null;
  const href = (id: string) => `/cms/content/courses/${courseId}?tab=lessons&lesson=${id}`;
  const act = (fn: () => Promise<{ error?: string; id?: string }>, then?: (r: { id?: string }) => void) =>
    start(async () => {
      setErr("");
      const r = await fn();
      if (r?.error) setErr(r.error);
      else then?.(r);
      router.refresh();
    });

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <section className="grid gap-3 rounded-2xl border border-zinc-200 bg-white p-4" aria-busy={pending}>
        {err && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[0.8438rem] text-rose-800">{err}</p>}
        {sections.map((s, si) => (
          <div key={s.id} className="grid gap-1.5">
            <div className="flex items-center gap-1">
              <span className="text-[0.875rem] font-bold text-zinc-500">{si + 1}.</span>
              <input defaultValue={s.title} aria-label={`Section ${si + 1} title`} maxLength={120}
                onBlur={(e) => { if (e.target.value.trim() !== s.title) act(() => editSection(courseId, "title", s.id, e.target.value.trim())); }}
                className="h-8 min-w-0 flex-1 rounded-md border border-transparent px-1.5 font-jakarta text-[0.9375rem] font-bold hover:border-zinc-200 focus:border-blue-600 focus:outline-none" />
              <span className="whitespace-nowrap text-[0.75rem] text-zinc-500">{s.lessons.length} · {dur(s.lessons.reduce((n, l) => n + (+l.mins || 0), 0))}</span>
              <button type="button" className={ICON} aria-label="Move section up" disabled={si === 0 || pending} onClick={() => act(() => editSection(courseId, "move", s.id, "-1"))}><ArrowUp className="h-3.5 w-3.5" /></button>
              <button type="button" className={ICON} aria-label="Move section down" disabled={si === sections.length - 1 || pending} onClick={() => act(() => editSection(courseId, "move", s.id, "1"))}><ArrowDown className="h-3.5 w-3.5" /></button>
              <button type="button" className={ICON} aria-label="Remove section" disabled={pending}
                onClick={async () => { if (await askConfirm(`Remove the section “${s.title}”? It must have no lessons left.`, { ok: "Remove" })) act(() => editSection(courseId, "remove", s.id)); }}>
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
            <ul className="grid gap-1.5">
              {s.lessons.map((l, li) => {
                const on = current?.id === l.id;
                const first = si === 0 && li === 0;
                const last = si === sections.length - 1 && li === s.lessons.length - 1;
                return (
                  <li key={l.id} className={`flex items-center gap-2 rounded-xl border px-2.5 py-1.5 ${on ? "border-sky-600 bg-sky-50" : "border-zinc-200 bg-white"}`}>
                    <span className={`rounded-md px-1.5 py-0.5 text-[0.6875rem] font-bold ${KIND[l.type]}`}>{CTYPES[l.type][0]}</span>
                    <Link href={href(l.id)} scroll={false} aria-current={on ? "true" : undefined} className="min-w-0 flex-1 truncate text-[0.875rem] hover:underline">{l.title || "Untitled lesson"}</Link>
                    {l.free && <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[0.6875rem] font-semibold text-sky-900">Free preview</span>}
                    <span className="whitespace-nowrap text-[0.75rem] text-zinc-500">{l.type === "quiz" ? `${l.qs.length} q` : `${l.mins} min`}</span>
                    <button type="button" className={ICON} aria-label={`Move ${l.title || "lesson"} up`} disabled={first || pending} onClick={() => act(() => editLesson(courseId, "move", l.id, -1))}><ArrowUp className="h-3.5 w-3.5" /></button>
                    <button type="button" className={ICON} aria-label={`Move ${l.title || "lesson"} down`} disabled={last || pending} onClick={() => act(() => editLesson(courseId, "move", l.id, 1))}><ArrowDown className="h-3.5 w-3.5" /></button>
                  </li>
                );
              })}
            </ul>
            <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-dashed border-zinc-300 px-2.5 py-1.5 text-[0.8125rem] text-zinc-600">
              <Plus className="h-3.5 w-3.5" /> Add lesson:
              {(Object.keys(CTYPES) as LessonType[]).map((t) => (
                <button key={t} type="button" disabled={pending} className="rounded-md px-2 py-0.5 font-semibold text-zinc-800 hover:bg-zinc-100"
                  onClick={() => act(() => editLesson(courseId, "add", `${s.id}|${t}`), (r) => r.id && router.push(href(r.id), { scroll: false }))}>
                  {CTYPES[t][0]}
                </button>
              ))}
            </div>
          </div>
        ))}
        <button type="button" disabled={pending} className={`${BTN_OUTLINE} w-fit`} onClick={() => act(() => editSection(courseId, "add"))}><Plus className="h-4 w-4" /> Add section</button>
        <p className="text-[0.75rem] text-zinc-500">Changes to the outline (adding, moving, renaming) save at once. Lesson content saves with the Save bar.</p>
      </section>

      {current ? (
        <LessonEditor key={`${current.id}-${current.type}`} courseId={courseId} lesson={current}
          onType={(t) => act(() => saveLessonField(current.id, "type", t))}
          onDelete={async () => {
            if (await askConfirm(`Delete the lesson “${current.title || "Untitled lesson"}”? Members' progress on it goes too. This can't be undone.`, { ok: "Delete lesson" })) {
              act(() => editLesson(courseId, "remove", current.id), () => router.push(`/cms/content/courses/${courseId}?tab=lessons`, { scroll: false }));
            }
          }}
          onFiles={() => router.refresh()} />
      ) : (
        <section className="rounded-2xl border border-zinc-200 bg-white p-6 text-[0.875rem] text-zinc-500">No lessons yet. Add one on the left.</section>
      )}
    </div>
  );
}

const ASG_DEFAULT: Asg = { brief: "", dueDays: 7, time: "23:59", tz: "America/Toronto", marks: 10, pass: 6, sub: "both", rubric: [] };
const QUIZ_DEFAULT: QuizInfo = { pass: 80, limit: 0, attempts: 3, n: 0 };

function LessonEditor({ courseId, lesson: l, onType, onDelete, onFiles }: {
  courseId: string; lesson: EdLesson; onType: (t: LessonType) => void; onDelete: () => void; onFiles: () => void;
}) {
  const [state, action, pending] = useActionState<CourseState, FormData>(cmsSaveLesson.bind(null, courseId, l.id, l.type), {});
  const f = state.fields ?? {};
  const [video, setVideo] = useState(l.video);
  const [vtt, setVtt] = useState(l.vtt);
  const a = l.asg ?? ASG_DEFAULT;
  const q = l.quiz ?? QUIZ_DEFAULT;
  const [rubric, setRubric] = useState(a.rubric);
  const [qs, setQs] = useState<Question[]>(l.qs.length ? l.qs : [{ q: "", o: ["", ""], a: 0 }]);
  const [busy, setBusy] = useState<"" | "video" | "vtt" | "file">("");
  const [upErr, setUpErr] = useState("");
  const upload = async (kind: "video" | "vtt" | "file", file?: File) => {
    if (!file) return;
    setUpErr("");
    setBusy(kind);
    try {
      const p = await uploadPrivate(`${courseId}/${l.id}/${kind === "file" ? "f" : "v"}`, file);
      if (kind === "video") setVideo(p);
      else if (kind === "vtt") setVtt(p);
      else {
        const r = await addLessonFile(l.id, file.name, p, file.size);
        if (r.error) setUpErr(r.error);
        else onFiles();
      }
    } catch (e) {
      setUpErr((e as Error).message || "Upload failed. Try again.");
    } finally {
      setBusy("");
    }
  };
  const also = useMemo(() => {
    const x: string[] = [];
    if (video !== l.video || vtt !== l.vtt) x.push("Video");
    if (JSON.stringify(rubric) !== JSON.stringify(a.rubric)) x.push("Marking points");
    if (l.type === "quiz" && JSON.stringify(qs) !== JSON.stringify(l.qs)) x.push("Questions");
    return x;
  }, [video, vtt, rubric, qs, l, a.rubric]);
  const setQ = (i: number, patch: Partial<Question>) => setQs((xs) => xs.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  // submitted by hand (not <form action>), so React doesn't clear the fields when the server sends back a message
  return (
    <form onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget); startTransition(() => action(fd)); }} className="grid gap-3">
      <section className="grid gap-3 rounded-2xl border border-zinc-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-jakarta text-[1rem] font-bold">{CTYPES[l.type][0]} lesson</h2>
          <span className="flex-1" />
          <label className="flex items-center gap-1.5 text-[0.8125rem] text-zinc-600">Type
            <select value={l.type} aria-label="Lesson type" onChange={async (e) => {
              const t = e.target.value as LessonType;
              if (await askConfirm(`Change this lesson to ${CTYPES[t][0].toLowerCase()}? Save your changes first; unsaved ones are lost.`, { ok: "Change type" })) onType(t);
              else e.target.value = l.type;
            }} className={`${SELECT} h-8`}>
              {(Object.keys(CTYPES) as LessonType[]).map((t) => <option key={t} value={t}>{CTYPES[t][0]}</option>)}
            </select>
          </label>
        </div>
        {state.error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[0.875rem] text-rose-800">{state.error}</p>}
        <div className="grid gap-3 sm:grid-cols-[1fr_7rem]">
          <label className={LABEL}>Title
            <input name="title" defaultValue={l.title} maxLength={120} className={`${INPUT} font-normal`} />
            <Err text={f.title} />
          </label>
          <label className={LABEL}>Minutes
            <input name="minutes" type="number" min={0} max={600} defaultValue={l.mins} className={`${INPUT} font-normal`} />
            <Err text={f.minutes} />
          </label>
        </div>

        {l.type === "video" && (
          <div className="grid gap-2">
            <input type="hidden" name="video_path" value={video} />
            <input type="hidden" name="captions_path" value={vtt} />
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-zinc-300 p-3">
              <span className="grid h-12 w-20 place-items-center rounded-lg bg-zinc-900 text-white"><Video className="h-5 w-5" /></span>
              <div className="grid min-w-0 flex-1 gap-0.5 text-[0.8438rem]">
                <b className="truncate font-semibold">{busy === "video" ? "Uploading…" : video ? fileName(video) : "No video yet"}</b>
                <span className="text-zinc-500">{busy === "vtt" ? "Uploading captions…" : vtt ? "Captions added" : "No captions yet (needed to publish)"}</span>
              </div>
              <label className={`${BTN_OUTLINE} cursor-pointer`}>{video ? "Replace video" : "Upload video"}
                <input type="file" accept="video/*" className="sr-only" onChange={(e) => { void upload("video", e.target.files?.[0]); e.target.value = ""; }} />
              </label>
              {video && (
                <label className={`${BTN_OUTLINE} cursor-pointer`}>Captions (.vtt)
                  <input type="file" accept=".vtt,text/vtt" className="sr-only" onChange={(e) => { void upload("vtt", e.target.files?.[0]); e.target.value = ""; }} />
                </label>
              )}
            </div>
            <Err text={f.video_path ?? f.captions_path} />
          </div>
        )}

        <label className={LABEL}>{l.type === "video" ? "Notes under the video" : l.type === "text" ? "The reading" : "Introduction (optional)"}
          <textarea name="body" defaultValue={l.body.join("\n\n")} rows={l.type === "text" ? 10 : 4} className={AREA} />
          <span className="text-[0.75rem] font-normal text-zinc-500">Leave an empty line between paragraphs.</span>
          <Err text={f.body} />
        </label>

        {l.type === "assignment" && (
          <div className="grid gap-3 rounded-xl border border-zinc-200 p-3">
            <label className={LABEL}>What to do
              <textarea name="brief" defaultValue={a.brief} rows={4} maxLength={4000} className={AREA} />
              <Err text={f.brief} />
            </label>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className={LABEL}>Due (days after it opens)
                <input name="due_days" type="number" min={0} max={365} defaultValue={a.dueDays} className={`${INPUT} font-normal`} />
              </label>
              <label className={LABEL}>At
                <input name="due_time" type="time" defaultValue={a.time} className={`${INPUT} font-normal`} />
              </label>
              <label className={LABEL}>Time zone
                <select name="time_zone" defaultValue={a.tz} className={`${SELECT} font-normal`}>{CTZS.map(([z, n]) => <option key={z} value={z}>{n}</option>)}</select>
              </label>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <label className={LABEL}>Members hand in
                <select name="submission_type" defaultValue={a.sub} className={`${SELECT} font-normal`}>
                  <option value="both">A file or text</option><option value="file">A file</option><option value="text">Text</option>
                </select>
              </label>
              <label className={LABEL}>Marks
                <input name="marks" type="number" min={1} max={1000} defaultValue={a.marks} className={`${INPUT} font-normal`} />
              </label>
              <label className={LABEL}>Pass at
                <input name="pass_mark" type="number" min={0} max={1000} defaultValue={a.pass} className={`${INPUT} font-normal`} />
              </label>
            </div>
            <Err text={f.due_days ?? f.due_time ?? f.time_zone ?? f.marks ?? f.pass_mark ?? f.submission_type} />
            <ListEditor name="rubric" label="What the marker checks" items={rubric} onChange={setRubric} max={20} placeholder="For example: All 13 weeks filled in" error={f.rubric} />
          </div>
        )}

        {l.type === "quiz" && (
          <div className="grid gap-3 rounded-xl border border-zinc-200 p-3">
            <input type="hidden" name="questions" value={JSON.stringify(qs)} />
            {qs.map((x, i) => (
              <fieldset key={i} className="grid gap-1.5 rounded-xl border border-zinc-200 p-3">
                <legend className="px-1 text-[0.75rem] font-semibold text-zinc-500">Question {i + 1}</legend>
                <div className="flex gap-2">
                  <input value={x.q} onChange={(e) => setQ(i, { q: e.target.value })} maxLength={500} placeholder="The question" aria-label={`Question ${i + 1}`} className={`${INPUT} min-w-0 flex-1 font-semibold`} />
                  <button type="button" className={ICON} aria-label={`Remove question ${i + 1}`} disabled={qs.length < 2} onClick={() => setQs((xs) => xs.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></button>
                </div>
                {x.o.map((opt, k) => (
                  <div key={k} className="flex items-center gap-2">
                    <input type="radio" name={`right-${i}`} checked={x.a === k} onChange={() => setQ(i, { a: k })} aria-label={`Answer ${k + 1} is right`} />
                    <input value={opt} onChange={(e) => setQ(i, { o: x.o.map((s, j) => (j === k ? e.target.value : s)) })} maxLength={300} placeholder={`Answer ${k + 1}`} aria-label={`Question ${i + 1}, answer ${k + 1}`}
                      className="h-8 min-w-0 flex-1 rounded-md border border-zinc-200 px-2 text-[0.8438rem]" />
                    {x.a === k && <span className="text-[0.75rem] font-semibold text-emerald-700">Right answer</span>}
                    <button type="button" className={ICON} aria-label={`Remove answer ${k + 1}`} disabled={x.o.length <= 2}
                      onClick={() => setQ(i, { o: x.o.filter((_, j) => j !== k), a: x.a === k ? 0 : x.a > k ? x.a - 1 : x.a })}><X className="h-3.5 w-3.5" /></button>
                  </div>
                ))}
                {x.o.length < 6 && <button type="button" className="w-fit text-[0.8125rem] font-semibold text-zinc-600 hover:text-zinc-900" onClick={() => setQ(i, { o: [...x.o, ""] })}>+ Add an answer</button>}
              </fieldset>
            ))}
            {qs.length < MAX_QUESTIONS && <button type="button" className={`${BTN_OUTLINE} w-fit`} onClick={() => setQs((xs) => [...xs, { q: "", o: ["", ""], a: 0 }])}><Plus className="h-4 w-4" /> Add question</button>}
            <Err text={f.questions} />
            <div className="grid gap-3 sm:grid-cols-3">
              <label className={LABEL}>Pass mark (%)
                <input name="pass_pct" type="number" min={0} max={100} defaultValue={q.pass} className={`${INPUT} font-normal`} />
              </label>
              <label className={LABEL}>Time limit (minutes, 0 = none)
                <input name="time_limit_min" type="number" min={0} max={600} defaultValue={q.limit} className={`${INPUT} font-normal`} />
              </label>
              <label className={LABEL}>Tries allowed
                <input name="attempts" type="number" min={1} max={50} defaultValue={q.attempts} className={`${INPUT} font-normal`} />
              </label>
            </div>
            <Err text={f.pass_pct ?? f.time_limit_min ?? f.attempts} />
          </div>
        )}

        <div className="grid gap-1.5">
          <span className="text-[0.8125rem] font-semibold text-zinc-700">Downloads</span>
          {l.res.map((r) => (
            <div key={r.id} className="flex items-center gap-2 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-[0.8438rem]">
              <FileText className="h-4 w-4 text-zinc-500" /><span className="min-w-0 flex-1 truncate">{r.name}</span><span className="text-zinc-500">{size(r.size)}</span>
              <button type="button" className={ICON} aria-label={`Remove ${r.name}`} onClick={async () => {
                if (await askConfirm(`Remove ${r.name} from this lesson?`, { ok: "Remove" })) { const x = await removeLessonFile(r.id); if (x.error) setUpErr(x.error); onFiles(); }
              }}><X className="h-3.5 w-3.5" /></button>
            </div>
          ))}
          <label className={`${BTN_OUTLINE} w-fit cursor-pointer`}>{busy === "file" ? "Uploading…" : "+ Add a file"}
            <input type="file" className="sr-only" onChange={(e) => { void upload("file", e.target.files?.[0]); e.target.value = ""; }} />
          </label>
          <span className="text-[0.75rem] text-zinc-500">Files are added at once. Only enrolled members can download them.</span>
          <Err text={upErr} />
        </div>

        <div className="flex flex-wrap items-center gap-4 text-[0.875rem]">
          <label className="flex items-center gap-2"><input type="checkbox" name="free_preview" defaultChecked={l.free} /> Free preview (anyone can open it)</label>
          <label className="flex items-center gap-2">Opens
            <input name="drip_days" type="number" min={0} max={365} defaultValue={l.drip} aria-label="Days after enrolling" className="h-8 w-16 rounded-md border border-zinc-300 px-2" />
            days after enrolling
          </label>
          <Err text={f.drip_days} />
          <span className="flex-1" />
          <button type="button" onClick={onDelete} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 text-[0.875rem] font-semibold text-rose-700 hover:bg-rose-50">
            <Trash2 className="h-4 w-4" /> Delete lesson
          </button>
        </div>
      </section>
      <SaveBar label="Save lesson" pending={pending || !!busy} also={also} />
    </form>
  );
}
