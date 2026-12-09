"use client";

import "@/styles/smb-circle.css";
import "@/styles/zip.css";
import "@/styles/help.css";
import "@/styles/help-extra.css";
import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { EditorContent, NodeViewWrapper, ReactNodeViewRenderer, useEditor, type Editor, type NodeViewProps } from "@tiptap/react";
import { Loader2 } from "lucide-react";
import { askConfirm } from "@/components/cms/confirm";
import { cmsRenameHelpArticle, cmsSaveContent, type RowState } from "@/app/cms/content-actions";
import { BTN_OUTLINE, BTN_PRIMARY, INPUT, SELECT } from "@/components/cms/ui";
import { escapeHtml, fromEditorHtml, helpExtensions, ShotBlock, toEditorHtml, unescapeHtml, type Shot } from "@/lib/help-editor";
import { articleHtml } from "@/lib/help";
import { uploadImage } from "@/lib/upload";

/**
 * CMS Phase 3 (Dec 9, SK): the help article editor. Buttons instead of an HTML box, a live preview as members see it,
 * Draft or Published, and one Save bar. It saves the same HTML as before (see lib/help-editor.ts), so the Help Centre
 * doesn't change. "Edit HTML" stays for developers.
 */
type Row = { id?: string; title?: string; topic?: string; summary?: string; tags?: string; popular?: boolean; position?: number; status?: string; html?: string };

const decShot = (v: string): Shot => JSON.parse(decodeURIComponent(v));
const encShot = (s: Shot) => encodeURIComponent(JSON.stringify(s));

function ShotView({ node, updateAttributes, deleteNode, selected }: NodeViewProps) {
  const s = decShot(String(node.attrs.shot));
  const [editing, setEditing] = useState(!s.caption && !s.alt);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const set = (p: Partial<Shot>) => updateAttributes({ shot: encShot({ ...s, ...p }) });
  const src = s.src.startsWith("media/") ? `/help-media/${s.src.slice(6)}` : s.src;
  return (
    <NodeViewWrapper className={`my-3 flex gap-3 rounded-xl border border-dashed p-2 ${selected ? "border-blue-500 bg-blue-50/40" : "border-zinc-300"}`} data-drag-handle contentEditable={false}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {s.src ? <img src={src} alt="" className="h-20 w-36 flex-none rounded-md border border-zinc-200 object-cover" /> : <span className="grid h-20 w-36 flex-none place-items-center rounded-md bg-zinc-100 text-[0.75rem] text-zinc-500">No picture yet</span>}
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 text-[0.8125rem]">
        <span className="font-semibold text-zinc-800">Screenshot</span>
        {editing ? (
          <>
            <input className={`${INPUT} h-8`} defaultValue={unescapeHtml(s.caption.replace(/<[^>]+>/g, ""))} placeholder="Caption, e.g. The SMB Circle welcome page"
              onChange={(e) => { const t = escapeHtml(e.target.value); set({ caption: t, alt: t, label: "" }); }} aria-label="Caption" />
            <span className="text-[0.75rem] text-zinc-500">The caption is also read aloud to people who can’t see the picture.</span>
          </>
        ) : (
          <span className="truncate text-zinc-600">{unescapeHtml(s.caption.replace(/<[^>]+>/g, "")) || "No caption"}</span>
        )}
        <span className="flex flex-wrap gap-2">
          <button type="button" className="font-semibold text-[#0079C4] hover:underline" onClick={() => setEditing((v) => !v)}>{editing ? "Done" : "Edit caption"}</button>
          <button type="button" className="font-semibold text-[#0079C4] hover:underline" onClick={() => file.current?.click()} disabled={busy}>{busy ? "Uploading…" : "Change picture"}</button>
          <button type="button" className="font-semibold text-rose-700 hover:underline" onClick={() => deleteNode()}>Remove</button>
        </span>
        {err && <span role="alert" className="text-rose-700">{err}</span>}
        <input ref={file} type="file" accept="image/*" hidden onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          setBusy(true); setErr("");
          try { const url = await uploadImage(f, "post"); set({ src: url, zoom: url, loading: "lazy" }); }
          catch (x) { setErr((x as Error).message); }
          finally { setBusy(false); e.target.value = ""; }
        }} />
      </div>
    </NodeViewWrapper>
  );
}

function RawView({ node, selected }: NodeViewProps) {
  const raw = decodeURIComponent(String(node.attrs.raw));
  const kind = raw.startsWith("<figure") ? "Video" : "Table";
  return (
    <NodeViewWrapper contentEditable={false} data-drag-handle className={`my-3 rounded-xl border p-2 ${selected ? "border-blue-500" : "border-zinc-200"} bg-zinc-50`}>
      <span className="mb-1 block text-[0.75rem] font-semibold text-zinc-500">{kind} · kept exactly as it is (change it with Edit HTML)</span>
      <div className="zip pointer-events-none max-h-48 overflow-hidden opacity-80"><div className="hcbody" dangerouslySetInnerHTML={{ __html: articleHtml(raw) }} /></div>
    </NodeViewWrapper>
  );
}

function Tool({ on, label, onClick, children, wide }: { on?: boolean; label: string; onClick: () => void; children: React.ReactNode; wide?: boolean }) {
  return (
    <button type="button" aria-label={label} title={label} aria-pressed={on} onMouseDown={(e) => e.preventDefault()} onClick={onClick}
      className={`grid h-8 ${wide ? "px-2.5" : "w-8"} place-items-center rounded-md text-[0.8125rem] font-semibold ${on ? "bg-zinc-200 text-zinc-950" : "text-zinc-700 hover:bg-zinc-100"}`}>
      {children}
    </button>
  );
}

function Toolbar({ ed, onHtml, onPicture }: { ed: Editor; onHtml: () => void; onPicture: () => void }) {
  const [link, setLink] = useState<string | null>(null);
  const [, force] = useState(0);
  useEffect(() => {
    const f = () => force((n) => n + 1);
    ed.on("selectionUpdate", f); ed.on("transaction", f);
    return () => { ed.off("selectionUpdate", f); ed.off("transaction", f); };
  }, [ed]);
  const c = () => ed.chain().focus();
  return (
    <div className="border-b border-zinc-200 bg-zinc-50">
      <div className="flex flex-wrap items-center gap-0.5 px-2 py-1.5" role="toolbar" aria-label="Formatting">
        <Tool label="Heading" on={ed.isActive("heading")} onClick={() => c().toggleHeading({ level: 3 }).run()}>H</Tool>
        <Tool label="Bold" on={ed.isActive("bold")} onClick={() => c().toggleMark("bold").run()}><b>B</b></Tool>
        <Tool label="Italic" on={ed.isActive("italic")} onClick={() => c().toggleItalic().run()}><i>I</i></Tool>
        <span className="mx-1 h-5 w-px bg-zinc-200" />
        <Tool wide label="Bulleted list" on={ed.isActive("bulletList")} onClick={() => c().toggleBulletList().run()}>• List</Tool>
        <Tool wide label="Numbered steps" on={ed.isActive("orderedList")} onClick={() => {
          if (ed.isActive("orderedList")) c().toggleOrderedList().run();
          else c().toggleOrderedList().updateAttributes("orderedList", { class: "steps" }).run();
        }}>1. List</Tool>
        <span className="mx-1 h-5 w-px bg-zinc-200" />
        <Tool wide label="Link" on={ed.isActive("link")} onClick={() => setLink(ed.getAttributes("link").href ?? "")}>Link</Tool>
        <Tool wide label="Image" onClick={onPicture}>Image</Tool>
        <span className="mx-1 h-5 w-px bg-zinc-200" />
        <Tool wide label="Tip box" onClick={() => c().insertContent({ type: "callout", attrs: { kind: "tip", label: "Tip" }, content: [{ type: "text", text: "Write the tip here." }] }).run()}>
          <span className="text-[#04316D]">Tip box</span>
        </Tool>
        <Tool wide label="Note box" onClick={() => c().insertContent({ type: "callout", attrs: { kind: "note", label: "Note" }, content: [{ type: "text", text: "Write the note here." }] }).run()}>
          <span className="text-[#04316D]">Note box</span>
        </Tool>
        <Tool wide label="Screenshot" onClick={onPicture}><span className="text-[#04316D]">Screenshot</span></Tool>
        <button type="button" onClick={onHtml} className="ml-auto px-2 text-[0.8125rem] text-zinc-500 hover:text-zinc-900 hover:underline">Edit HTML</button>
      </div>
      {link !== null && (
        <div className="flex flex-wrap items-center gap-2 border-t border-zinc-200 px-3 py-2 text-[0.8125rem]">
          <label htmlFor="help-link" className="font-semibold">Link to</label>
          <input id="help-link" autoFocus className={`${INPUT} h-8 min-w-[16rem] flex-1`} defaultValue={link} placeholder="https://… or /help/another-article"
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); (e.currentTarget.nextElementSibling as HTMLButtonElement)?.click(); } if (e.key === "Escape") setLink(null); }} />
          <button type="button" className={`${BTN_PRIMARY} h-8`} onClick={(e) => {
            const v = ((e.currentTarget.previousElementSibling as HTMLInputElement).value || "").trim();
            if (!v) c().extendMarkRange("link").unsetLink().run();
            else if (/^(https:\/\/|mailto:|\/help\/|#\/a\/)/.test(v)) c().extendMarkRange("link").setLink({ href: v }).run();
            else return;
            setLink(null);
          }}>Apply</button>
          {ed.isActive("link") && <button type="button" className="text-rose-700 hover:underline" onClick={() => { c().extendMarkRange("link").unsetLink().run(); setLink(null); }}>Remove link</button>}
          <button type="button" className="text-zinc-500 hover:underline" onClick={() => setLink(null)}>Cancel</button>
          <span className="basis-full text-[0.75rem] text-zinc-500">Links must start with https://, mailto: or /help/.</span>
        </div>
      )}
    </div>
  );
}

export function HelpArticleEditor({ id, row, topics }: { id: string | null; row: Row; topics: [string, string][] }) {
  const router = useRouter();
  const [state, action, pending] = useActionState<RowState, FormData>(cmsSaveContent.bind(null, "help-articles", id), {});
  const [html, setHtml] = useState(row.html ?? "");
  const [dirty, setDirty] = useState(false);
  const [title, setTitle] = useState(row.title ?? "");
  const [summary, setSummary] = useState(row.summary ?? "");
  const [topic, setTopic] = useState(row.topic ?? topics[0]?.[0] ?? "");
  const [showHtml, setShowHtml] = useState(false);
  const [rawDraft, setRawDraft] = useState("");
  const [renaming, setRenaming] = useState(false);
  const picture = useRef<HTMLInputElement>(null);
  const extensions = useMemo(() => helpExtensions().map((e) => (e.name === "shot" ? ShotBlock.extend({ addNodeView: () => ReactNodeViewRenderer(ShotView) }) : e.name === "rawBlock" ? e.extend({ addNodeView: () => ReactNodeViewRenderer(RawView) }) : e)), []);
  const ed = useEditor({
    extensions,
    content: toEditorHtml(row.html ?? "<p></p>"),
    immediatelyRender: false,
    editorProps: { attributes: { class: "hcbody min-h-[26rem] px-5 py-4 focus:outline-none", "aria-label": "Article text" } },
    onUpdate: ({ editor }) => { setHtml(fromEditorHtml(editor.getHTML())); setDirty(true); },
  });

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (dirty && !pending) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, pending]);

  const status = row.status === "draft" ? "draft" : "published";
  const topicTitle = topics.find(([v]) => v === topic)?.[1] ?? "";
  const err = (k: string) => state.fields?.[k] && <p className="text-[0.8125rem] text-rose-700">{state.fields[k]}</p>;

  return (
    <>
    <form action={action} onChange={() => setDirty(true)} className="flex flex-col gap-4">
      {state.error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[0.875rem] text-rose-800">{state.error}</p>}
      <input type="hidden" name="html" value={html} />

      <div className="grid gap-3 rounded-2xl border border-zinc-200 bg-white p-4 md:grid-cols-[2fr_1fr_1.4fr]">
        <label className="grid gap-1 text-[0.8125rem] font-semibold text-zinc-700">Title
          <input name="title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} required className={INPUT} />{err("title")}
        </label>
        <label className="grid gap-1 text-[0.8125rem] font-semibold text-zinc-700">Topic
          <select name="topic" value={topic} onChange={(e) => setTopic(e.target.value)} className={SELECT}>{topics.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>{err("topic")}
        </label>
        <div className="grid gap-1 text-[0.8125rem] font-semibold text-zinc-700">
          <label htmlFor="help-id">Web address</label>
          {id === null ? (
            <span className="flex items-center rounded-lg border border-zinc-300 bg-white pl-3 focus-within:border-blue-600"><span className="font-normal text-zinc-400">/help/</span>
              <input id="help-id" name="id" required maxLength={80} pattern="[a-z0-9]+(-[a-z0-9]+)*" className="h-9 min-w-0 flex-1 bg-transparent pr-3 font-normal outline-none" placeholder="how-to-do-something" /></span>
          ) : (
            <span className="flex h-9 items-center rounded-lg border border-zinc-300 bg-white px-3 font-normal"><span className="text-zinc-400">/help/</span><span className="truncate">{id}</span>
              <button type="button" className="ml-auto text-[0.8125rem] font-semibold text-[#0079C4] hover:underline" onClick={async () => {
                if (dirty && !(await askConfirm("Save your changes first? Changing the address reloads the page, and unsaved changes are lost.", { ok: "Change anyway" }))) return;
                setRenaming(true);
              }}>Change</button></span>
          )}
          {err("id")}
        </div>
        <label className="grid gap-1 text-[0.8125rem] font-semibold text-zinc-700 md:col-span-2">Summary <span className="font-normal text-zinc-500">(shown under the title and in search)</span>
          <textarea name="summary" value={summary} onChange={(e) => setSummary(e.target.value)} maxLength={400} rows={2} required className={`${INPUT} h-auto py-2 font-normal`} />{err("summary")}
        </label>
        <div className="grid gap-2">
          <label className="grid gap-1 text-[0.8125rem] font-semibold text-zinc-700">Search words
            <input name="tags" defaultValue={row.tags ?? ""} maxLength={300} className={`${INPUT} font-normal`} /></label>
          <span className="flex items-center gap-3">
            <label className="flex items-center gap-1.5 text-[0.8125rem]"><input type="checkbox" name="popular" defaultChecked={row.popular === true} className="h-4 w-4" /> Popular</label>
            <label className="flex items-center gap-1.5 text-[0.8125rem]">Order <input name="position" type="number" min={0} max={100000} defaultValue={row.position ?? 0} className={`${INPUT} h-8 w-20`} /></label>
          </span>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white">
          {ed && <Toolbar ed={ed} onHtml={() => { setRawDraft(html); setShowHtml(true); }} onPicture={() => picture.current?.click()} />}
          {showHtml ? (
            <div className="flex flex-col gap-2 p-3">
              <textarea value={rawDraft} onChange={(e) => setRawDraft(e.target.value)} rows={22} aria-label="Article HTML" className={`${INPUT} h-auto py-2 font-mono text-[0.8125rem]`} />
              <span className="flex gap-2">
                <button type="button" className={BTN_PRIMARY} onClick={() => { ed?.commands.setContent(toEditorHtml(rawDraft)); setHtml(rawDraft); setDirty(true); setShowHtml(false); }}>Use this HTML</button>
                <button type="button" className={BTN_OUTLINE} onClick={() => setShowHtml(false)}>Back to the editor</button>
              </span>
            </div>
          ) : (
            <div className="zip help-editor !bg-white [&_.call>b]:select-none [&_li>p]:m-0"><EditorContent editor={ed} /></div>
          )}
          {err("html")}
          <input ref={picture} type="file" accept="image/*" hidden onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f || !ed) return;
            try {
              const url = await uploadImage(f, "post");
              ed.chain().focus().insertContent({ type: "shot", attrs: { shot: encShot({ src: url, zoom: url, alt: "", label: "", caption: "", loading: "lazy" }) } }).run();
            } catch (x) { await askConfirm(`The picture couldn't be added. ${(x as Error).message}`, { ok: "OK" }); }
            e.target.value = "";
          }} />
        </div>

        <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white">
          <div className="flex justify-between border-b border-zinc-200 bg-zinc-50 px-4 py-2 text-[0.8125rem] text-zinc-500"><span>Preview, as members see it</span><span>Updates as you type</span></div>
          <div className="zip max-h-[44rem] overflow-auto p-4">
            <article className="card hcart" aria-label="Preview">
              <nav className="hccrumb small">Help Centre › {topicTitle}</nav>
              <h1>{title || "Untitled article"}</h1>
              <p className="hcsum">{summary}</p>
              <div className="hcbody" dangerouslySetInnerHTML={{ __html: articleHtml(html) }} />
            </article>
          </div>
        </div>
      </div>

      <div className="sticky bottom-0 z-10 -mx-5 flex flex-wrap items-center gap-2 border-t border-zinc-200 bg-white/95 px-5 py-3 shadow-[0_-6px_18px_rgba(0,0,0,0.05)] backdrop-blur lg:-mx-8 lg:px-8">
        <span className="flex items-center gap-2 text-[0.875rem] font-semibold">
          {dirty ? <><span className="h-2 w-2 rounded-full bg-amber-500" />Unsaved changes</> : <span className="font-normal text-zinc-500">{status === "draft" ? "Draft · hidden from members" : "Published · members can read it"}</span>}
        </span>
        <span className="flex-1" />
        <button type="button" className={BTN_OUTLINE} disabled={!dirty || pending} onClick={async () => { if (await askConfirm("Discard your changes? The article goes back to its last saved version.", { ok: "Discard" })) { setDirty(false); router.refresh(); window.location.reload(); } }}>Discard</button>
        <button type="submit" name="status" value="draft" className={BTN_OUTLINE} disabled={pending}>{status === "published" && id ? "Unpublish and save as draft" : "Save as draft"}</button>
        <button type="submit" name="status" value="published" className={BTN_PRIMARY} disabled={pending}>
          {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {status === "published" && id ? "Save" : "Save and publish"}
        </button>
      </div>
    </form>
    {renaming && id && <RenameDialog id={id} onClose={() => setRenaming(false)} />}
    </>
  );
}

function RenameDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const [state, action, pending] = useActionState<RowState, FormData>(cmsRenameHelpArticle.bind(null, id), {});
  const [v, setV] = useState(id);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  const clean = v.trim().toLowerCase();
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="rename-t" className="w-[30rem] max-w-[calc(100vw-2rem)] rounded-2xl border border-zinc-200 p-5 text-zinc-900 shadow-2xl backdrop:bg-zinc-950/40">
      <h2 id="rename-t" className="font-jakarta text-[1.0625rem] font-bold">Change the web address?</h2>
      <p className="mt-1 text-[0.875rem] text-zinc-600">Links to the old address keep working: visitors are sent to the new one.</p>
      <div className="mt-3 grid gap-3">
        <label className="grid gap-1 text-[0.8125rem] font-semibold">New address
          <span className="flex items-center rounded-lg border border-zinc-300 pl-3 focus-within:border-blue-600"><span className="font-normal text-zinc-400">/help/</span>
            <input name="new_id" form="rename-form" value={v} onChange={(e) => setV(e.target.value)} autoFocus maxLength={80} className="h-9 min-w-0 flex-1 bg-transparent pr-3 font-normal outline-none" /></span>
        </label>
        {clean && clean !== id && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(clean) && (
          <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[0.8125rem] text-emerald-900">/help/{id} will redirect to /help/{clean}. Links inside other articles are updated too.</p>
        )}
        {state.error && <p role="alert" className="text-[0.8125rem] text-rose-700">{state.error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className={BTN_OUTLINE} onClick={() => ref.current?.close()}>Cancel</button>
          <form id="rename-form" action={action}>
            <button type="submit" className={BTN_PRIMARY} disabled={pending || !clean || clean === id}>{pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Change address</button>
          </form>
        </div>
      </div>
    </dialog>
  );
}
