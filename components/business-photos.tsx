"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "@/components/toast";
import { uploadImage } from "@/lib/upload";
import { addBusinessPhoto, featurePhoto, orderPhotos, removeBusinessPhoto, setPhotoCaption } from "@/app/(hub)/business-actions";

/**
 * Update 83 (product feedback round 4): adding business photos is a clear, step-by-step flow.
 * Choose a file (or drop it) → see the preview → write a caption → "Upload photo" (disabled until a file is chosen)
 * → a progress bar → "Photo uploaded". Below, every photo as a thumbnail with its caption to edit, arrows to reorder,
 * "Make featured", and Remove, which asks first.
 */
export type BizPhoto = { id: string; url: string; caption: string; featured?: boolean };

const TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];
const MAX_MB = 25;
const MAX_PHOTOS = 30;

type Phase = "idle" | "ready" | "uploading" | "done" | "error";

export function PhotoManager({ companyId, photos: init }: { companyId: string; photos: BizPhoto[] }) {
  const router = useRouter();
  const [photos, setPhotos] = useState(init);
  useEffect(() => setPhotos(init), [init]);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [phase, setPhase] = useState<Phase>("idle");
  const [progress, setProgress] = useState(0);
  const [err, setErr] = useState("");
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const full = photos.length >= MAX_PHOTOS;

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const choose = (f: File | undefined | null) => {
    setErr("");
    if (!f) return;
    if (!f.type.startsWith("image/") || (f.type && !TYPES.includes(f.type))) { setErr("That file isn’t a photo we can use. Choose a JPG, PNG or WebP."); setPhase("error"); return; }
    if (f.size > MAX_MB * 1024 * 1024) { setErr(`That photo is ${(f.size / 1048576).toFixed(1)} MB. Choose one under ${MAX_MB} MB.`); setPhase("error"); return; }
    setFile(f);
    setPreview(URL.createObjectURL(f));
    setPhase("ready");
  };
  const reset = () => {
    setFile(null); setPreview(null); setCaption(""); setProgress(0); setErr(""); setPhase("idle");
    if (input.current) input.current.value = "";
  };
  const upload = async () => {
    if (!file) return;
    setPhase("uploading"); setErr(""); setProgress(12);
    // the picture is shrunk in the browser, then sent; the bar moves with each step
    const tick = setInterval(() => setProgress((p) => (p < 85 ? p + 6 : p)), 250);
    try {
      const url = await uploadImage(file, "post");
      setProgress(90);
      const r = await addBusinessPhoto(companyId, url, caption);
      if (r.error) throw new Error(r.error);
      setProgress(100);
      setPhase("done");
      toast("Photo uploaded", "ok");
      setFile(null); setPreview(null); setCaption("");
      if (input.current) input.current.value = "";
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "The photo didn’t upload. Try again.");
      setPhase("error");
      toast("The photo didn’t upload", "error");
    } finally {
      clearInterval(tick);
    }
  };

  const move = (i: number, by: -1 | 1) => {
    const j = i + by;
    if (j < 0 || j >= photos.length) return;
    const next = [...photos];
    [next[i], next[j]] = [next[j], next[i]];
    setPhotos(next);
    orderPhotos(companyId, next.map((p) => p.id)).then((r) => { if (r.error) { toast(r.error, "error"); setPhotos(photos); } else router.refresh(); });
  };
  const feature = (id: string) => {
    const prev = photos;
    const next = [...photos.filter((p) => p.id === id).map((p) => ({ ...p, featured: true })), ...photos.filter((p) => p.id !== id).map((p) => ({ ...p, featured: false }))];
    setPhotos(next);
    featurePhoto(companyId, id, prev.map((p) => p.id)).then((r) => { if (r.error) { toast(r.error, "error"); setPhotos(prev); } else { toast("Featured photo updated", "ok"); router.refresh(); } });
  };

  return (
    <div className="bzph">
      <section className="bzphadd" aria-labelledby="bzphaddh">
        <h3 id="bzphaddh">Add a photo</h3>
        {phase !== "ready" && phase !== "uploading" && (
          <label
            className={`bzdrop${drag ? " drag" : ""}${full ? " off" : ""}`}
            onDragOver={(e) => { e.preventDefault(); if (!full) setDrag(true); }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); if (!full) choose(e.dataTransfer.files?.[0]); }}
          >
            <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/heic" className="sr-only" disabled={full} onChange={(e) => choose(e.target.files?.[0])} aria-describedby="bzphrules" />
            <span className="bzdropic" aria-hidden="true">＋</span>
            <span><b>Choose a photo</b> or drag it here</span>
            <small id="bzphrules">JPG, PNG or WebP · up to {MAX_MB} MB · landscape photos at least 1200 px wide look best · {photos.length} of {MAX_PHOTOS} used</small>
          </label>
        )}
        {(phase === "ready" || phase === "uploading") && preview && (
          <div className="bzphprev">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={preview} alt="Preview of the photo you chose" />
            <div className="bzphform">
              <p className="small muted" style={{ margin: 0 }}>{file?.name} · {file ? `${(file.size / 1048576).toFixed(1)} MB` : ""}</p>
              <label className="bzphcap">
                Caption (optional)
                <input className="field" maxLength={140} value={caption} disabled={phase === "uploading"} onChange={(e) => setCaption(e.target.value)} placeholder="For example: Our new patio, open May to September" />
                <small className="muted">{caption.length}/140 · helps people (and screen readers) know what they’re seeing</small>
              </label>
              {phase === "uploading" && (
                <div className="bzprog" role="progressbar" aria-label="Uploading the photo" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
                  <span style={{ width: `${progress}%` }} />
                </div>
              )}
              <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                <button type="button" className="btn" disabled={!file || phase === "uploading"} aria-busy={phase === "uploading" || undefined} onClick={upload}>{phase === "uploading" ? "Uploading…" : "Upload photo"}</button>
                <button type="button" className="btn ghost" disabled={phase === "uploading"} onClick={reset}>Choose another</button>
              </div>
            </div>
          </div>
        )}
        {phase === "idle" && <button type="button" className="btn" disabled aria-disabled="true" title="Choose a photo first">Upload photo</button>}
        {phase === "done" && <p className="bzphok" role="status"><span aria-hidden="true">✓</span> Photo uploaded. It’s on your page now. <button type="button" className="linkbtn" onClick={reset}>Add another</button></p>}
        {phase === "error" && err && <p className="bzpherr" role="alert">{err} {file && <button type="button" className="linkbtn" onClick={upload}>Try again</button>}</p>}
      </section>

      <section aria-labelledby="bzphlisth">
        <h3 id="bzphlisth">Your photos ({photos.length})</h3>
        {photos.length === 0 ? (
          <p className="small muted">No photos yet. The first photo you add is shown first on your page.</p>
        ) : (
          <ol className="bzphgrid">
            {photos.map((p, i) => <Thumb key={p.id} p={p} i={i} n={photos.length} featured={p.featured || (!photos.some((x) => x.featured) && i === 0)} move={move} feature={feature} gone={() => { setPhotos((x) => x.filter((y) => y.id !== p.id)); router.refresh(); }} />)}
          </ol>
        )}
      </section>
    </div>
  );
}

function Thumb({ p, i, n, featured, move, feature, gone }: { p: BizPhoto; i: number; n: number; featured: boolean; move: (i: number, by: -1 | 1) => void; feature: (id: string) => void; gone: () => void }) {
  const [cap, setCap] = useState(p.caption);
  const [state, setState] = useState<"" | "saving" | "saved">("");
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const dirty = cap.trim() !== (p.caption ?? "").trim();
  const save = () => {
    if (!dirty) return;
    setState("saving");
    setPhotoCaption(p.id, cap).then((r) => {
      if (r.error) { setState(""); toast(r.error, "error"); return; }
      setState("saved");
      toast("Caption saved", "ok");
      setTimeout(() => setState(""), 2000);
    });
  };
  const remove = () => {
    setBusy(true);
    removeBusinessPhoto(p.id).then((r) => {
      setBusy(false);
      if (r.error) { toast(r.error, "error"); return; }
      toast("Photo removed", "ok");
      gone();
    });
  };
  const label = p.caption || `Photo ${i + 1}`;
  return (
    <li className={`bzphthumb${featured ? " featured" : ""}`}>
      <span className="bzphimg">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={p.url} alt={p.caption || ""} loading="lazy" />
        {featured && <span className="bzphfeat">★ Featured</span>}
      </span>
      <label className="sr-only" htmlFor={`cap-${p.id}`}>Caption for {label}</label>
      <span className="bzphcaprow">
        <input id={`cap-${p.id}`} className="field" maxLength={140} value={cap} placeholder="Add a caption" onChange={(e) => setCap(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); save(); } }} />
        {dirty && state !== "saving" && <button type="button" className="btn sm" onClick={save}>Save</button>}
        {state === "saving" && <small className="muted">Saving…</small>}
        {state === "saved" && <small className="bzphsaved">Saved ✓</small>}
      </span>
      <span className="bzphacts">
        <button type="button" className="btn sm ghost" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${label} earlier`}>←</button>
        <button type="button" className="btn sm ghost" disabled={i === n - 1} onClick={() => move(i, 1)} aria-label={`Move ${label} later`}>→</button>
        {!featured && <button type="button" className="btn sm ghost" onClick={() => feature(p.id)}>Make featured</button>}
        {!confirm ? (
          <button type="button" className="btn sm ghost bzphdel" onClick={() => setConfirm(true)}>Remove</button>
        ) : (
          <span className="bzphconfirm" role="group" aria-label={`Remove ${label}?`}>
            <span className="small">Remove this photo?</span>
            <button type="button" className="btn sm bzphdelyes" disabled={busy} onClick={remove} autoFocus>{busy ? "Removing…" : "Yes, remove"}</button>
            <button type="button" className="btn sm ghost" disabled={busy} onClick={() => setConfirm(false)}>Keep it</button>
          </span>
        )}
      </span>
    </li>
  );
}
