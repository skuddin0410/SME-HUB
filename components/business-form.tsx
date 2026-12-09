"use client";
import { toast } from "@/components/toast";

import { useActionState, useEffect, useRef, useState } from "react";
import { saveBusiness, type BizState } from "@/app/(hub)/business-actions";
import { ZipSubmit } from "@/components/zip/submit";
import { Ic } from "@/components/zip/ic";
import "@/styles/bizpics.css";
import { useImageUpload } from "@/lib/upload";
import { BizImageCrop, fileFromUrl, type BizImageKind } from "@/components/zip/biz-image-crop";
import { KINDS } from "@/lib/business";
import { PROVINCES } from "@/lib/profile-extra";

export type BusinessValues = {
  id?: string;
  name?: string;
  kind?: string;
  category?: string;
  sub?: string;
  city?: string;
  province?: string;
  description?: string;
  website?: string;
  /** the current pictures, shown as previews (and re-adjustable) on the edit screen */
  logo_url?: string | null;
  cover_url?: string | null;
  cover_fade?: string | null;
};

/**
 * What a business form says after saving. Update 83: a success also shows a toast in the top-right corner
 * ("Details saved successfully"), an error a red one, and the save button reads the result from data-save.
 */
export function Notice({ state, saved = "Details saved successfully" }: { state: BizState; saved?: string }) {
  useEffect(() => {
    if (state.error) toast(state.error, "error");
    else if (state.ok) toast(saved, "ok");
  }, [state, saved]);
  if (state.error) return <p role="alert" data-save="error" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{state.error}</p>;
  if (state.ok) return <p role="status" data-save="ok" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700"><span aria-hidden="true">✓ </span>Saved</p>;
  return null;
}

/** Five quick details to start a page; everything else lives on the manage screen. */
export function BusinessForm({ values = {}, categories, specs = {}, back, bare = false }: { values?: BusinessValues; categories: string[]; specs?: Record<string, string[]>; back?: string; bare?: boolean }) {
  const [state, action] = useActionState<BizState, FormData>(saveBusiness, {});
  const [cat, setCat] = useState(values.category ?? "");
  const subs = specs[cat] ?? [];
  const logo = useImageUpload("logo", values.logo_url ?? null);
  const cover = useImageUpload("cover", values.cover_url ?? null);
  const [crop, setCrop] = useState<{ kind: BizImageKind; file: File } | null>(null);
  const [name, setName] = useState(values.name ?? "");
  // CMS Phase 4b: "bare" gives just the fields, for the CMS editor's one form and one Save bar
  const Shell = bare ? "div" : "form";
  return (
    <Shell {...(bare ? {} : { action })} className={bare ? "bzform" : "card bzform"}>
      {values.id && !bare && <input type="hidden" name="id" value={values.id} />}
      {/* the CMS edit page: saving stays there */}
      {back && <input type="hidden" name="back" value={back} />}
      <label>
        Business name
        <input name="name" required maxLength={100} defaultValue={values.name} onChange={(e) => setName(e.target.value)} className="field" placeholder="For example: Golden Crust Bakery" />
      </label>
      <div className="bz2col">
        <label>
          Category
          <select name="category" required value={cat} onChange={(e) => setCat(e.target.value)} className="field">
            <option value="">Choose a category</option>
            {categories.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </label>
        {/* Update 15: the speciality, from the master list */}
        <label>
          Speciality
          <select key={cat} name="sub" defaultValue={cat === values.category ? (values.sub ?? "") : ""} disabled={!subs.length} className="field">
            <option value="">{subs.length ? "Choose what fits best" : "Choose a category first"}</option>
            {subs.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
        </label>
        <label>
          How customers reach you
          <select name="kind" defaultValue={values.kind ?? "storefront"} className="field">
            {Object.entries(KINDS).map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
          </select>
        </label>
      </div>
      <label>
        What the business does
        <textarea name="description" rows={3} maxLength={1000} defaultValue={values.description} className="field" placeholder="What you do and for whom" />
      </label>
      <div className="bz2col">
        <label>
          City
          <input name="city" required maxLength={80} defaultValue={values.city} className="field" placeholder="Mississauga" />
        </label>
        <label>
          Province or territory
          <select name="province" required defaultValue={values.province ?? ""} className="field">
            <option value="">Choose</option>
            {PROVINCES.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
        </label>
      </div>
      <label>
        Website
        <input name="website" maxLength={200} placeholder="yourbusiness.ca" defaultValue={values.website} className="field" />
      </label>
      <div className="bzpics">
        <PictureField
          kind="logo" label="Logo" hint="Square works best. You can zoom out to fit a wide logo."
          preview={logo.preview} busy={logo.busy}
          onFile={(file) => setCrop({ kind: "logo", file })}
          onError={(m) => logo.fail(m)}
        />
        <PictureField
          kind="cover" label="Cover photo" hint="A wide banner across the top of your page (2000 × 440). Keep faces and text in the middle; the left side sits behind your logo and name."
          preview={cover.preview} busy={cover.busy} logo={logo.preview} name={name}
          onFile={(file) => setCrop({ kind: "cover", file })}
          onError={(m) => cover.fail(m)}
        />
      </div>
      {crop && (
        <BizImageCrop
          file={crop.file} kind={crop.kind} name={name} logo={logo.preview}
          onCancel={() => setCrop(null)}
          onDone={(blob) => { const k = crop.kind; setCrop(null); (k === "logo" ? logo : cover).pickBlob(blob); }}
        />
      )}
      <input type="hidden" name="logo_url" value={logo.url} />
      <input type="hidden" name="cover_url" value={cover.url} />
      {cover.preview && (
        <label className="stf bzfade">
          <span>Fade behind your logo and name</span>
          <select name="cover_fade" defaultValue={values.cover_fade ?? "medium"}>
            <option value="light">Light: more of the photo shows</option>
            <option value="medium">Medium (recommended)</option>
            <option value="strong">Strong: easiest to read</option>
          </select>
          <small className="muted">Your logo and name sit on the left of the banner. On phones the middle of the photo is shown.</small>
        </label>
      )}
      <input type="hidden" name="cover_fade_was" value={values.cover_fade ?? "medium"} />
      {(logo.error || cover.error) && <p className="small sterr" role="alert">{logo.error || cover.error}</p>}
      {!bare && state.error && <p role="alert" className="small sterr">{state.error}</p>}
      {!bare && state.ok && <p role="status" className="small" style={{ color: "#15803D" }}>Saved.</p>}
      {!bare && <p className="muted small">{values.id ? "" : "You choose later whether your street address is shown."}</p>}
      {!bare && <div className="row" style={{ flexWrap: "wrap" }}>
        {values.id ? (
          <ZipSubmit disabled={logo.busy || cover.busy}>Save changes</ZipSubmit>
        ) : (
          <>
            {!back && <ZipSubmit className="btn ghost" name="then" value="preview" disabled={logo.busy || cover.busy}>Save draft and preview</ZipSubmit>}
            <ZipSubmit disabled={logo.busy || cover.busy}>Save draft and add more details</ZipSubmit>
          </>
        )}
      </div>}
    </Shell>
  );
}

/** One picture: its preview (the cover as it will look in the page header), then Adjust and Change. */
function PictureField({ kind, label, hint, preview, busy, logo, name, onFile, onError }: {
  kind: BizImageKind; label: string; hint: string; preview: string | null; busy: boolean; logo?: string | null; name?: string;
  onFile: (f: File) => void; onError: (m: string) => void;
}) {
  const [loading, setLoading] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const id = `bzpic-${kind}`;
  const adjust = async () => {
    if (!preview) return;
    setLoading(true);
    try {
      onFile(preview.startsWith("blob:") ? new File([await (await fetch(preview)).blob()], `${kind}.png`) : await fileFromUrl(preview, `${kind}.jpg`));
    } catch {
      onError("This picture couldn’t be opened for adjusting. Choose the file again with Change.");
    } finally {
      setLoading(false);
    }
  };
  return (
    <div className={`bzpic bzpic-${kind}`}>
      <span className="bzpiclabel">{label}</span>
      {kind === "logo" ? (
        <span className="bzpicprev bzpicprev-logo">{preview ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={preview} alt="Logo preview" /> : <span className="muted small">No logo yet</span>}</span>
      ) : (
        <span className="bzpicprev bzpicprev-cover">
          {preview ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={preview} alt="Cover photo preview" /> : <span className="muted small bzpicnone">No cover photo yet</span>}
          {preview && (
            <span className="bzcfade" aria-hidden="true">
              <span className="bzcmock">
                <span className="bzcmlogo">{logo ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={logo} alt="" /> : (name || "B").charAt(0).toUpperCase()}</span>
                <span className="bzcmname">{name || "Your business name"}</span>
              </span>
            </span>
          )}
        </span>
      )}
      <span className="small muted">{busy ? "Uploading…" : hint}</span>
      <span className="row" style={{ gap: 8, flexWrap: "wrap" }}>
        {preview && <button type="button" className="btn sm ghost" onClick={adjust} disabled={busy || loading}><Ic n="edit" s={14} />{loading ? "Opening…" : "Adjust"}</button>}
        <button type="button" className="btn sm ghost" onClick={() => input.current?.click()} disabled={busy}><Ic n="img" s={14} />{preview ? "Change" : "Choose a picture"}</button>
        <input ref={input} id={id} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onFile(f); }} />
      </span>
    </div>
  );
}
