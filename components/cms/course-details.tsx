"use client";

import { useActionState, useMemo, useState } from "react";
import { ImageIcon, Video } from "lucide-react";
import { cmsSaveCourse, type CourseState } from "@/app/cms/course-actions";
import { CLANGS, CLEVELS, CTOPICS } from "@/lib/courses-shared";
import { uploadCover, uploadPrivate } from "@/lib/course-upload";
import { SaveBar } from "@/components/cms/editor-kit";
import { ListEditor } from "@/components/cms/list-editor";
import { BTN_OUTLINE, Card, INPUT, SELECT } from "@/components/cms/ui";

export type CourseValues = {
  title: string; topic: string; level: string; language: string; summary: string; description: string;
  outcomes: string[]; suits: string[]; prereq: string[]; materials: string[];
  access: "free" | "paid"; price: number; order_rule: "seq" | "any"; asg_rule: "submit" | "pass"; group_id: string;
  cover_url: string; preview_video: string; preview_captions: string;
};

const LABEL = "grid gap-1 text-[0.8125rem] font-semibold text-zinc-700";
const AREA = "rounded-lg border border-zinc-300 bg-white px-3 py-2 text-[0.875rem] font-normal text-zinc-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15";
const fileName = (p: string) => p.split("/").pop()?.replace(/^[0-9a-f]{8}-/, "") ?? p;

function Err({ text }: { text?: string }) {
  return text ? <p className="text-[0.8125rem] font-normal text-rose-700">{text}</p> : null;
}

/** CMS Phase 5b (Dec 9, SK): a course's Details tab. One form, one Save bar. */
export function CourseDetails({ courseId, start, groups }: { courseId: string; start: CourseValues; groups: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState<CourseState, FormData>(cmsSaveCourse.bind(null, courseId), {});
  const [v, setV] = useState(start);
  const set = <K extends keyof CourseValues>(k: K, val: CourseValues[K]) => setV((x) => ({ ...x, [k]: val }));
  const f = state.fields ?? {};
  const [busy, setBusy] = useState<"" | "cover" | "video" | "vtt">("");
  const [upErr, setUpErr] = useState("");
  const upload = async (kind: "cover" | "video" | "vtt", file?: File) => {
    if (!file) return;
    setUpErr("");
    setBusy(kind);
    try {
      if (kind === "cover") set("cover_url", await uploadCover(file));
      else {
        const p = await uploadPrivate(`${courseId}/preview`, file);
        set(kind === "video" ? "preview_video" : "preview_captions", p);
      }
    } catch (e) {
      setUpErr((e as Error).message || "Upload failed. Try again.");
    } finally {
      setBusy("");
    }
  };
  const also = useMemo(() => {
    const a: string[] = [];
    if (v.cover_url !== start.cover_url) a.push("Cover image");
    if (v.preview_video !== start.preview_video || v.preview_captions !== start.preview_captions) a.push("Preview video");
    for (const [k, l] of [["outcomes", "Outcomes"], ["suits", "Who it suits"], ["prereq", "Before you start"], ["materials", "What you need"]] as const) {
      if (JSON.stringify(v[k]) !== JSON.stringify(start[k])) a.push(l);
    }
    if (v.access !== start.access) a.push("Price and access");
    if (v.order_rule !== start.order_rule) a.push("How lessons open");
    return a;
  }, [v, start]);

  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="cover_url" value={v.cover_url} />
      <input type="hidden" name="preview_video" value={v.preview_video} />
      <input type="hidden" name="preview_captions" value={v.preview_captions} />
      <input type="hidden" name="access" value={v.access} />
      <input type="hidden" name="order_rule" value={v.order_rule} />
      {state.error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[0.875rem] text-rose-800">{state.error}</p>}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="grid gap-4">
          <Card title="Basics">
            <div className="grid gap-3">
              <label className={LABEL}>Title
                <input name="title" value={v.title} onChange={(e) => set("title", e.target.value)} maxLength={80} required className={`${INPUT} font-normal`} />
                <Err text={f.title} />
              </label>
              <div className="grid gap-3 sm:grid-cols-3">
                <label className={LABEL}>Topic
                  <select name="topic" value={v.topic} onChange={(e) => set("topic", e.target.value)} className={`${SELECT} font-normal`}>{CTOPICS.map((t) => <option key={t}>{t}</option>)}</select>
                </label>
                <label className={LABEL}>Level
                  <select name="level" value={v.level} onChange={(e) => set("level", e.target.value)} className={`${SELECT} font-normal`}>{CLEVELS.map((t) => <option key={t}>{t}</option>)}</select>
                </label>
                <label className={LABEL}>Language
                  <select name="language" value={v.language} onChange={(e) => set("language", e.target.value)} className={`${SELECT} font-normal`}>{CLANGS.map((t) => <option key={t}>{t}</option>)}</select>
                </label>
              </div>
              <label className={LABEL}>Summary (shown on the course card)
                <input name="summary" value={v.summary} onChange={(e) => set("summary", e.target.value)} maxLength={300} className={`${INPUT} font-normal`} />
                <Err text={f.summary} />
              </label>
              <label className={LABEL}>Description
                <textarea name="description" value={v.description} onChange={(e) => set("description", e.target.value)} rows={7} className={AREA} />
                <span className="text-[0.75rem] font-normal text-zinc-500">Leave an empty line between paragraphs.</span>
                <Err text={f.description} />
              </label>
            </div>
          </Card>
          <Card title="What members get">
            <div className="grid gap-4">
              <ListEditor name="outcomes" label="You will be able to" items={v.outcomes} onChange={(x) => set("outcomes", x)} placeholder="For example: Build a 13-week cash flow forecast" error={f.outcomes} />
              <ListEditor name="suits" label="Who it suits" items={v.suits} onChange={(x) => set("suits", x)} placeholder="For example: Owners with 1–20 staff" error={f.suits} />
              <ListEditor name="prereq" label="Before you start" items={v.prereq} onChange={(x) => set("prereq", x)} placeholder="For example: Last year's bank statements" error={f.prereq} />
              <ListEditor name="materials" label="What you need" items={v.materials} onChange={(x) => set("materials", x)} placeholder="For example: A spreadsheet app" error={f.materials} />
            </div>
          </Card>
        </div>

        <div className="grid gap-4">
          <Card title="Cover and preview video">
            <div className="grid gap-3">
              <div className="relative grid h-36 place-items-center overflow-hidden rounded-xl border border-zinc-200 bg-gradient-to-br from-emerald-700 to-emerald-950 text-white">
                {v.cover_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={v.cover_url} alt="" className="absolute inset-0 h-full w-full object-cover" />
                ) : (
                  <span className="flex items-center gap-2 text-[0.875rem] font-semibold"><ImageIcon className="h-4 w-4" /> No cover yet (needed to publish)</span>
                )}
                {busy === "cover" && <span className="absolute inset-x-0 bottom-0 bg-black/60 px-3 py-1 text-[0.8125rem]">Uploading…</span>}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className={`${BTN_OUTLINE} cursor-pointer`}>{v.cover_url ? "Change cover" : "Upload a cover"}
                  <input type="file" accept="image/*" className="sr-only" onChange={(e) => { void upload("cover", e.target.files?.[0]); e.target.value = ""; }} />
                </label>
                <span className="text-[0.8125rem] text-zinc-500">Cropped to 1280 × 640.</span>
              </div>
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-zinc-300 p-3">
                <span className="grid h-12 w-20 place-items-center rounded-lg bg-zinc-900 text-white"><Video className="h-5 w-5" /></span>
                <div className="grid min-w-0 flex-1 gap-0.5 text-[0.8438rem]">
                  <b className="font-semibold">Preview video</b>
                  <span className="truncate text-zinc-500">
                    {busy === "video" ? "Uploading…" : v.preview_video ? fileName(v.preview_video) : "None. Visitors see the cover instead."}
                    {v.preview_video && (busy === "vtt" ? " · uploading captions…" : v.preview_captions ? " · captions added" : " · no captions yet")}
                  </span>
                </div>
                <label className={`${BTN_OUTLINE} cursor-pointer`}>{v.preview_video ? "Replace" : "Upload video"}
                  <input type="file" accept="video/*" className="sr-only" onChange={(e) => { void upload("video", e.target.files?.[0]); e.target.value = ""; }} />
                </label>
                {v.preview_video && (
                  <>
                    <label className={`${BTN_OUTLINE} cursor-pointer`}>Captions (.vtt)
                      <input type="file" accept=".vtt,text/vtt" className="sr-only" onChange={(e) => { void upload("vtt", e.target.files?.[0]); e.target.value = ""; }} />
                    </label>
                    <button type="button" className={BTN_OUTLINE} onClick={() => setV((x) => ({ ...x, preview_video: "", preview_captions: "" }))}>Remove</button>
                  </>
                )}
              </div>
              <Err text={upErr || f.cover_url || f.preview_video} />
            </div>
          </Card>

          <Card title="Price and access">
            <div className="grid gap-3">
              <div role="radiogroup" aria-label="Access" className="inline-flex w-fit overflow-hidden rounded-lg border border-zinc-300">
                {(["free", "paid"] as const).map((m) => (
                  <button key={m} type="button" role="radio" aria-checked={v.access === m} onClick={() => setV((x) => ({ ...x, access: m, price: m === "paid" && !x.price ? 29 : x.price }))}
                    className={`px-3 py-1.5 text-[0.8438rem] font-semibold ${v.access === m ? "bg-zinc-900 text-white" : "bg-white text-zinc-600 hover:bg-zinc-50"}`}>{m === "free" ? "Free" : "Paid"}</button>
                ))}
              </div>
              {v.access === "paid" && (
                <label className={`${LABEL} max-w-xs`}>Price (CAD, before HST)
                  <input name="price" type="number" min={1} max={10000} step={1} value={v.price || ""} onChange={(e) => set("price", Number(e.target.value))} className={`${INPUT} font-normal`} />
                  <Err text={f.price} />
                </label>
              )}
              <p className="text-[0.8125rem] text-zinc-500">{v.access === "paid" ? "Members pay before they enrol. HST is added at checkout." : "Any member can enrol."}</p>
            </div>
          </Card>

          <Card title="How lessons open">
            <div className="grid gap-3">
              <div role="radiogroup" aria-label="Lesson order" className="grid gap-1.5 text-[0.875rem]">
                {([["seq", "In order: a lesson opens when the one before it is done"], ["any", "Any order"]] as const).map(([k, l]) => (
                  <label key={k} className="flex items-center gap-2"><input type="radio" checked={v.order_rule === k} onChange={() => set("order_rule", k)} />{l}</label>
                ))}
              </div>
              <label className={LABEL}>Tasks count as done when
                <select name="asg_rule" value={v.asg_rule} onChange={(e) => set("asg_rule", e.target.value as "submit" | "pass")} className={`${SELECT} font-normal`}>
                  <option value="submit">The member hands them in</option>
                  <option value="pass">They pass the marking</option>
                </select>
              </label>
            </div>
          </Card>

          <Card title="Members' group">
            <label className={LABEL}>Group for questions
              <select name="group_id" value={v.group_id} onChange={(e) => set("group_id", e.target.value)} className={`${SELECT} font-normal`}>
                <option value="">No group</option>
                {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
              <span className="text-[0.75rem] font-normal text-zinc-500">The course page links to this group so members can ask questions.</span>
            </label>
          </Card>
        </div>
      </div>

      <SaveBar label="Save" pending={pending || !!busy} also={also} />
    </form>
  );
}
