"use client";

import { askConfirm } from "@/components/cms/confirm";
import { startTransition, useActionState, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, ExternalLink, Pencil, Plus, Sparkles } from "lucide-react";
import { addBusiness, readWebsite, type AddState } from "@/app/cms/(console)/businesses/new/actions";
import { SiteAssistant, useSiteAssistant } from "@/components/cms/site-assistant";
import { CopyButton, ownerMessage } from "@/components/cms/import-client";
import { BTN_OUTLINE, BTN_PRIMARY, Card, INPUT, SELECT } from "@/components/cms/ui";
import type { ColumnKey } from "@/lib/import/template";

const HUB = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
const PROVINCES: [string, string][] = [
  ["AB", "Alberta"], ["BC", "British Columbia"], ["MB", "Manitoba"], ["NB", "New Brunswick"], ["NL", "Newfoundland and Labrador"],
  ["NT", "Northwest Territories"], ["NS", "Nova Scotia"], ["NU", "Nunavut"], ["ON", "Ontario"], ["PE", "Prince Edward Island"],
  ["QC", "Quebec"], ["SK", "Saskatchewan"], ["YT", "Yukon"],
];
const LABEL = "flex flex-col gap-1.5 text-[0.8125rem] font-semibold text-zinc-800";
const HINT = "text-[0.75rem] font-normal text-zinc-500";
const ERR = "text-[0.75rem] font-medium text-rose-700";
const BAD = "border-rose-400 focus:border-rose-500 focus:ring-rose-500/15";
const CHECK = "flex items-center gap-2 text-[0.8125rem] font-medium text-zinc-700";

/** CMS → Add a business: the form, then the result with the owner's one-time set-up link. */
export function AddBusiness({ categories, specialities, read = readWebsite }: { categories: string[]; specialities: Record<string, string[]>; read?: typeof readWebsite }) {
  const [round, setRound] = useState(0);
  return <AddForm key={round} categories={categories} specialities={specialities} read={read} onAnother={() => setRound((n) => n + 1)} />;
}

function AddForm({ categories, specialities, read, onAnother }: { categories: string[]; specialities: Record<string, string[]>; read: typeof readWebsite; onAnother: () => void }) {
  const [state, action, pending] = useActionState<AddState, FormData>(addBusiness, {});
  const v = (!state.done && state.values) || {};
  const errors = (!state.done && state.errors) || {};
  const [cat, setCat] = useState(v.category ?? "");
  const formRef = useRef<HTMLFormElement>(null);
  // Dec 3 (SK): the website assistant fills empty fields from the business's site (components/cms/site-assistant.tsx)
  const [autoSub, setAutoSub] = useState<{ cat: string; sub: string } | null>(null);
  const kindTouched = useRef(false);
  const assistant = useSiteAssistant(read, (fields) => {
    const form = formRef.current;
    if (!form) return [];
    const done: string[] = [];
    const put = (key: string, value: string) => {
      const el = form.elements.namedItem(key) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null;
      if (!el || !("value" in el) || el.value.trim()) return;
      el.value = value;
      el.dataset.ai = "1";
      done.push(key);
    };
    for (const [key, value] of Object.entries(fields)) {
      if (!value || key === "category" || key === "sub" || key === "kind") continue;
      put(key, value);
    }
    if (fields.kind && !kindTouched.current) {
      const el = form.elements.namedItem("kind") as HTMLSelectElement | null;
      if (el && el.value !== fields.kind) { el.value = fields.kind; el.dataset.ai = "1"; done.push("kind"); }
    }
    const current = (form.elements.namedItem("category") as HTMLSelectElement | null)?.value ?? "";
    if (fields.category && !current) {
      setCat(fields.category);
      if (fields.sub) setAutoSub({ cat: fields.category, sub: fields.sub });
      done.push("category");
      if (fields.sub) done.push("sub");
      requestAnimationFrame(() => {
        for (const k of ["category", "sub"]) { const el = form.elements.namedItem(k) as HTMLSelectElement | null; if (el?.value) el.dataset.ai = "1"; }
      });
    } else if (fields.sub && fields.category === current) put("sub", fields.sub);
    return done;
  });
  if (state.done) return <Done s={state} onAnother={onAnother} />;

  const field = (key: ColumnKey, label: string, o: { required?: boolean; hint?: string; type?: string; placeholder?: string; max?: number; wide?: boolean } = {}) => (
    <label className={`${LABEL} ${o.wide ? "sm:col-span-2" : ""}`}>
      <span>{label}{o.required && <span className="text-rose-600"> *</span>}</span>
      <input
        name={key} type={o.type ?? "text"} required={o.required} maxLength={o.max} defaultValue={v[key] ?? ""} placeholder={o.placeholder}
        aria-invalid={!!errors[key]} className={`${INPUT} w-full font-normal ${errors[key] ? BAD : ""}`}
      />
      {errors[key] ? <span className={ERR} role="alert">{errors[key]}</span> : o.hint ? <span className={HINT}>{o.hint}</span> : null}
    </label>
  );
  const check = (key: ColumnKey, label: string) => (
    <label className={CHECK}>
      <input type="checkbox" name={key} value="Yes" defaultChecked={v[key] === "Yes"} className="h-4 w-4" /> {label}
    </label>
  );
  const subs = specialities[cat] ?? [];

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
    <form
      ref={formRef}
      className="flex min-w-0 flex-col gap-4"
      onInput={(e) => (e.target as HTMLElement).removeAttribute?.("data-ai")}
      onSubmit={(e) => {
        // submitted by hand, not with the form's action prop: React resets a form after an action, which would clear
        // everything typed (province, category…) whenever a field needs fixing
        e.preventDefault();
        const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
        const data = new FormData(e.currentTarget, submitter);
        startTransition(() => action(data));
      }}
    >
      {state.formError && (
        <p role="alert" className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[0.875rem] text-rose-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {state.formError}
        </p>
      )}
      {Object.keys(errors).length > 0 && (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-[0.875rem] text-rose-800">
          Fix the {Object.keys(errors).length === 1 ? "field" : `${Object.keys(errors).length} fields`} marked in red, then add the business again.
        </p>
      )}

      <Card title="Business">
        <div className="grid gap-4 sm:grid-cols-2">
          {field("name", "Business name", { required: true, max: 100, placeholder: "For example: Maple Bakery", wide: true })}
          <label className={LABEL}>
            <span>Category</span>
            <select name="category" value={cat} onChange={(e) => setCat(e.target.value)} aria-invalid={!!errors.category} className={`${SELECT} w-full font-normal ${errors.category ? BAD : ""}`}>
              <option value="">Choose a category (optional)</option>
              {categories.map((c) => <option key={c}>{c}</option>)}
            </select>
            {errors.category && <span className={ERR} role="alert">{errors.category}</span>}
          </label>
          <label className={LABEL}>
            <span>Subcategory</span>
            <select key={cat} name="sub" defaultValue={autoSub?.cat === cat ? autoSub.sub : cat === v.category ? (v.sub ?? "") : ""} disabled={!subs.length} className={`${SELECT} w-full font-normal disabled:bg-zinc-50 disabled:text-zinc-400 ${errors.sub ? BAD : ""}`}>
              <option value="">{subs.length ? "Choose (optional)" : cat ? "None for this category" : "Choose a category first"}</option>
              {subs.map((s) => <option key={s}>{s}</option>)}
            </select>
            {errors.sub && <span className={ERR} role="alert">{errors.sub}</span>}
          </label>
          <label className={LABEL}>
            <span>Business type</span>
            <select name="kind" defaultValue={v.kind || "Storefront"} onChange={() => { kindTouched.current = true; }} className={`${SELECT} w-full font-normal`}>
              <option>Storefront</option><option>Service</option><option>Online</option>
            </select>
          </label>
          <label className={LABEL}>
            <span>Website</span>
            <span className="flex gap-2">
              <input
                name="website" type="text" defaultValue={v.website ?? ""} placeholder="maplebakery.ca" aria-invalid={!!errors.website}
                className={`${INPUT} min-w-0 flex-1 font-normal ${errors.website ? BAD : ""}`}
                onBlur={(e) => assistant.read(e.currentTarget.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); assistant.read(e.currentTarget.value, true); } }}
              />
              <button type="button" className={`${BTN_OUTLINE} shrink-0 px-3`} disabled={assistant.busy}
                onClick={(e) => assistant.read(((e.currentTarget.form?.elements.namedItem("website") as HTMLInputElement | null)?.value ?? ""), true)}
                title="Fill the empty fields from the website">
                <Sparkles className="h-4 w-4" /> Fill
              </button>
            </span>
            {errors.website ? <span className={ERR} role="alert">{errors.website}</span> : <span className={HINT}>The assistant reads the site and fills the empty fields.</span>}
          </label>
          <label className={`${LABEL} sm:col-span-2`}>
            <span>Short description</span>
            <textarea name="description" maxLength={1000} rows={3} defaultValue={v.description ?? ""} placeholder="What the business does and for whom" aria-invalid={!!errors.description} className={`${INPUT} h-auto w-full py-2 font-normal ${errors.description ? BAD : ""}`} />
            {errors.description ? <span className={ERR} role="alert">{errors.description}</span> : <span className={HINT}>Optional. 1,000 characters at most. Shown in the directory.</span>}
          </label>
          <label className={`${LABEL} sm:col-span-2`}>
            <span>About</span>
            <textarea name="about" maxLength={2000} rows={4} defaultValue={v.about ?? ""} className={`${INPUT} h-auto w-full py-2 font-normal ${errors.about ? BAD : ""}`} />
            {errors.about ? <span className={ERR} role="alert">{errors.about}</span> : <span className={HINT}>Optional. 2,000 characters at most.</span>}
          </label>
        </div>
      </Card>

      <Card title="Location and contact">
        <div className="grid gap-4 sm:grid-cols-2">
          {field("city", "City", { max: 80, placeholder: "Toronto" })}
          <label className={LABEL}>
            <span>Province</span>
            <select name="province" defaultValue={v.province ?? ""} aria-invalid={!!errors.province} className={`${SELECT} w-full font-normal ${errors.province ? BAD : ""}`}>
              <option value="">Choose a province (optional)</option>
              {PROVINCES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
            </select>
            {errors.province ? <span className={ERR} role="alert">{errors.province}</span> : <span className={HINT}>If left empty, the owner chooses it when they set up their account.</span>}
          </label>
          {field("street", "Street address", { max: 120 })}
          {field("postal", "Postal code", { max: 7, placeholder: "A1A 1A1" })}
          {field("bizEmail", "Business email", { type: "email", max: 120 })}
          {field("phone", "Business phone", { type: "tel", placeholder: "416-555-0134", hint: "10 digits." })}
          {field("bookingUrl", "Booking link", { placeholder: "https://" })}
          {field("serviceArea", "Area served", { max: 120, placeholder: "Greater Toronto Area" })}
          <div className="flex flex-wrap gap-x-6 gap-y-2 sm:col-span-2">
            {check("showAddress", "Show the address on the page")}
            {check("showEmail", "Show the email on the page")}
            {check("showPhone", "Show the phone on the page")}
          </div>
        </div>
      </Card>

      <Card title="Links and pictures">
        <div className="grid gap-4 sm:grid-cols-3">
          {field("instagram", "Instagram", { placeholder: "https://instagram.com/…" })}
          {field("facebook", "Facebook", { placeholder: "https://facebook.com/…" })}
          {field("linkedin", "LinkedIn", { placeholder: "https://linkedin.com/company/…" })}
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {field("logoUrl", "Logo link", { placeholder: "https://", hint: "Optional. A public JPG, PNG or WebP link. You can also upload one in the editor afterwards." })}
          {field("coverUrl", "Cover image link", { placeholder: "https://", hint: "Optional, as for the logo." })}
        </div>
      </Card>

      <Card title="Owner">
        <p className="mb-4 text-[0.8125rem] text-zinc-500">An account is made for the owner with no password and no email sent. You get a one-time set-up link to share with them yourself.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          {field("ownerFirst", "First name", { required: true, max: 60 })}
          {field("ownerLast", "Last name", { required: true, max: 60 })}
          {field("ownerEmail", "Email", { required: true, type: "email", max: 120, hint: "They sign in with this. It must be new to SMB Circle." })}
          {field("ownerTitle", "Job title", { max: 80, placeholder: "Founder" })}
        </div>
      </Card>

      <Card title="Status">
        <div className="flex flex-col gap-2">
          <label className={CHECK}><input type="radio" name="status" value="draft" defaultChecked={v.status !== "published"} className="h-4 w-4" /> Draft: only the team and the owner can see it</label>
          <label className={CHECK}><input type="radio" name="status" value="published" defaultChecked={v.status === "published"} className="h-4 w-4" /> Published: shows in the business directory now</label>
        </div>
      </Card>

      {!!state.warnings?.length && (
        <div role="alert" className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[0.875rem] text-amber-900">
          <p className="flex items-start gap-2 font-semibold"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> Check before adding</p>
          <ul className="list-disc pl-6">{state.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" name="ack" value={state.warnings?.length ? "1" : ""} disabled={pending} className={BTN_PRIMARY}>
          <Plus className="h-4 w-4" /> {pending ? "Adding…" : state.warnings?.length ? "Add anyway" : "Add business"}
        </button>
        <Link href="/cms/businesses" className={BTN_OUTLINE}>Cancel</Link>
        <span className="text-[0.8125rem] text-zinc-500">Only the fields marked * are needed. Everything else can be added now or later in the editor.</span>
      </div>
    </form>
    <SiteAssistant a={assistant} />
    </div>
  );
}

function Done({ s, onAnother }: { s: Extract<AddState, { done: true }>; onAnother: () => void }) {
  const signIn = { rowNo: 1, userId: "", company: s.name, companySlug: s.slug, owner: s.owner, email: s.email, link: s.link, expiresAt: s.expiresAt };
  return (
    <Card title={<span className="inline-flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-600" /> {s.name} added{s.draft ? " as a draft" : " and published"}</span>}>
      <div className="flex flex-col gap-4">
        <p className="text-[0.875rem] text-zinc-700">Owner: <b>{s.owner}</b> ({s.email}). No email was sent.</p>
        {s.link ? (
          <div className="flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50/60 p-3">
            <p className="text-[0.8125rem] font-semibold text-amber-900">The owner&apos;s set-up link is shown only now. Copy it before you leave this page. It works once, within 14 days.</p>
            <code className="block break-all rounded-lg bg-white px-3 py-2 text-[0.8125rem] text-zinc-800">{s.link}</code>
            <div className="flex flex-wrap gap-2">
              <CopyButton text={s.link} label="Copy link" />
              <CopyButton text={ownerMessage(signIn, s.draft)} label="Copy message for the owner" />
            </div>
          </div>
        ) : (
          <p className="text-[0.875rem] text-rose-700">The set-up link couldn&apos;t be made. Open the owner from Members and use Create new link.</p>
        )}
        <div className="flex flex-wrap gap-2">
          {s.companyId && <Link href={`/cms/businesses/${s.companyId}`} className={BTN_PRIMARY}><Pencil className="h-3.5 w-3.5" /> Open the editor</Link>}
          {s.slug && <a href={`${HUB}/businesses/${s.slug}`} target="_blank" rel="noreferrer" className={BTN_OUTLINE}><ExternalLink className="h-3.5 w-3.5" /> View on SMB Circle</a>}
          <button type="button" className={BTN_OUTLINE} onClick={async () => { if (!s.link || (await askConfirm("Have you copied the set-up link? It can't be shown again.", { ok: "Yes, I copied it" }))) onAnother(); }}><Plus className="h-3.5 w-3.5" /> Add another</button>
        </div>
      </div>
    </Card>
  );
}
