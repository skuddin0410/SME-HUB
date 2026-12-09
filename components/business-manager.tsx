import Link from "next/link";
import { PAUSED } from "@/lib/paused";
import { notFound } from "next/navigation";
import { SaveBar, TypedDelete } from "@/components/cms/editor-kit";
import { CmsBusinessDetails, EditorSection } from "@/components/cms/business-editor";
import { cmsDeleteCompanyAndLeave, cmsSetCompanyStatus } from "@/app/cms/actions";
import { requireUser } from "@/lib/hub";
import { Ic } from "@/components/zip/ic";
import { ZipSubmit } from "@/components/zip/submit";
import "@/styles/zip.css";
import "@/styles/zip-extra.css";
import "@/styles/bizgroup.css";
import { SubmitButton } from "@/components/hub-client";
import { BusinessForm } from "@/components/business-form";
import { getTaxo } from "@/lib/categories-server";
import { DetailsForm, EventForm, JobForm, ProductForm, ServiceForm, type DetailsValues } from "@/components/business-manage";
import { PhotoManager, type BizPhoto } from "@/components/business-photos";
import { TeamEditor, type TeamRow } from "@/components/business-team";
import { deleteBusiness, deleteEvent, deleteJob, deleteProduct, deleteService, submitBusiness } from "@/app/(hub)/business-actions";
import { ROLES, ROLE_CAN, STATUS_LABEL, money } from "@/lib/business";
import { getBusinessSettings } from "@/lib/business-server";

/**
 * The business page editor: one editor for the owner (/businesses/mine/<slug>) and for the SMB Circle team in the CMS
 * (/cms/businesses/<id>), so everything an owner can change the team can change too, and a field added for owners
 * appears in the CMS by itself. In the CMS the tabs and saves stay in the CMS, the team's controls (status, owner,
 * delete) take the place of "Publish and share", and the business's private inbox is left out.
 */
export async function BusinessManager({ by, tab: rawTab, cms = false }: { by: { slug: string } | { id: string }; tab?: string; cms?: boolean }) {
  const { supabase, userId, isStaff } = await requireUser();
  if (cms && !isStaff) notFound();
  const { data } = "slug" in by
    ? await supabase.from("companies").select("*").eq("slug", by.slug).maybeSingle()
    : await supabase.from("companies").select("*").eq("id", by.id).maybeSingle();
  if (!data || (cms && data.status === "deleted")) notFound();
  const c = data as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

  const [{ data: roleRow }, { data: priv }, { data: services }, { data: team }, { count: unread }] = await Promise.all([
    supabase.from("business_team").select("role").eq("company_id", c.id).eq("user_id", userId).maybeSingle(),
    supabase.from("business_private").select("street, postal, email, phone, whatsapp").eq("company_id", c.id).maybeSingle(),
    supabase.from("business_services").select("id, name, description, price_type, price").eq("company_id", c.id).order("position").order("name"),
    // Update 79: job title and "shown on page" (falls back below if the database isn't updated yet)
    supabase.from("business_team").select("user_id, role, title, shown, member:profiles!business_team_user_id_fkey(full_name, avatar_url, headline)").eq("company_id", c.id).order("added_at")
      .then(async (r) => (r.error ? await supabase.from("business_team").select("user_id, role, member:profiles!business_team_user_id_fkey(full_name, avatar_url, headline)").eq("company_id", c.id).order("added_at") : r)),
    supabase.from("business_inquiries").select("id", { count: "exact", head: true }).eq("company_id", c.id).eq("status", "open"),
  ]);
  const role = (roleRow as { role: string } | null)?.role ?? null;
  const canEdit = isStaff || role === "owner" || role === "manager";
  if (!canEdit) notFound();
  const isOwner = isStaff || role === "owner";
  const settings = await getBusinessSettings();
  const [photos, products, jobs, events] = await Promise.all([
    // Update 83: with migration 0118 each photo also says whether it is the featured one (without it, the first is)
    settings.tabs.photos
      ? supabase.from("business_photos").select("id, url, caption, featured").eq("company_id", c.id).order("position").order("created_at")
          .then((r) => (r.error ? supabase.from("business_photos").select("id, url, caption").eq("company_id", c.id).order("position").order("created_at") : r))
      : { data: [] },
    settings.tabs.shop ? supabase.from("business_products").select("id, name, price, available").eq("company_id", c.id).order("position").order("created_at") : { data: [] },
    (settings.tabs.jobs && !PAUSED.jobs) ? supabase.from("business_jobs").select("id, title, job_type, open").eq("company_id", c.id).order("created_at", { ascending: false }) : { data: [] },
    settings.tabs.events ? supabase.from("business_events").select("id, title, starts_at").eq("company_id", c.id).order("starts_at") : { data: [] },
  ]);
  const Row = ({ label, remove }: { label: React.ReactNode; remove: () => Promise<void> }) => (
    <li className="flex items-center justify-between gap-3 py-2 text-sm">
      <span className="min-w-0 truncate">{label}</span>
      <form action={remove}>
        <SubmitButton tone="danger" className="!px-3 !py-1">Remove</SubmitButton>
      </form>
    </li>
  );


  const details: DetailsValues = {
    id: c.id, about: c.about, tz: c.tz, service_area: c.service_area, show_address: c.show_address, show_email: c.show_email,
    show_phone: c.show_phone, show_whatsapp: c.show_whatsapp, contact_vis: c.contact_vis ?? {}, booking_url: c.booking_url, primary_action: c.primary_action,
    appointments: c.appointments, hours: c.hours ?? {}, closures: c.closures ?? [], social: c.social ?? {},
    street: priv?.street ?? "", postal: priv?.postal ?? "", email: priv?.email ?? "", phone: priv?.phone ?? "", whatsapp: priv?.whatsapp ?? "",
  };
  const canSubmit = ["draft", "rejected"].includes(c.status);

  const base = cms ? `/cms/businesses/${c.id}` : `/businesses/mine/${c.slug}`;
  const hub = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
  const owner = cms ? (await supabase.from("profiles").select("id, full_name, headline").eq("id", c.owner_id).maybeSingle()).data : null;
  const TABS = [
    { key: "details", label: "Details" },
    { key: "services", label: "Services" },
    ...(settings.tabs.photos ? [{ key: "photos", label: "Photos" }] : []),
    // the business's own inbox stays private to its team (not shown in the CMS)
    ...(cms ? [] : [{ key: "inbox", label: `Inbox${unread ? ` (${unread})` : ""}`, href: `/businesses/mine/${c.slug}/inbox` }]),
    { key: "team", label: "Team" },
    ...(settings.tabs.shop || (settings.tabs.jobs && !PAUSED.jobs) || settings.tabs.events ? [{ key: "modules", label: PAUSED.jobs ? "Shop and events" : "Shop, events and jobs" }] : []),
    { key: "publish", label: cms ? "Status and owner" : "Publish and share" },
  ];
  const tab = TABS.some((t) => t.key === rawTab && !("href" in t)) ? rawTab! : "details";
  return (
    <div className="zip">
      <div className="wrap" style={{ paddingTop: 20, paddingBottom: 40 }}>
        <div className="card bzmhead" style={{ marginBottom: 16 }}>
          <p className="eyebrow">{cms ? "Editing as the SMB Circle team" : "You are acting for"}</p>
          <div className="row" style={{ flexWrap: "wrap" }}>
            <span className="av l bzav" aria-hidden="true" style={{ borderRadius: 14 }}>
              {c.logo_url ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={c.logo_url} alt="" /> : String(c.name).charAt(0).toUpperCase()}
            </span>
            <div className="stack grow" style={{ gap: 2 }}>
              <h1 style={{ font: "800 22px var(--display)" }}>{c.name}</h1>
              <span className="muted small">{cms ? <>Status: <b>{STATUS_LABEL[c.status] ?? c.status}</b>{owner ? <> · Owner: {owner.full_name}</> : null}</> : <>Your role: {isStaff && !role ? "SMB Circle team" : ROLES[role as keyof typeof ROLES]}</>}</span>
            </div>
            {cms ? <a href={`${hub}/businesses/${c.slug}`} target="_blank" rel="noreferrer" className="btn ghost sm">View on hub</a> : <Link href={`/businesses/${c.slug}`} className="btn ghost sm">View page</Link>}
          </div>
          <nav className="bztabs" aria-label="Manage sections">
            {TABS.map((t) => (
              <Link key={t.key} href={"href" in t && t.href ? t.href : `${base}?tab=${t.key}`} aria-current={t.key === tab ? "page" : undefined}>{t.label}</Link>
            ))}
          </nav>
        </div>

        <div className="bzmbody">
{tab === "details" && cms && (
      <CmsBusinessDetails key={c.updated_at} id={c.id} back={base}>
        <EditorSection title="Basics" hint="Name, category, location, website, logo and cover.">
          <BusinessForm bare categories={settings.categories} specs={Object.fromEntries((await getTaxo()).map((t) => [t[0], t[2]]))} values={{ id: c.id, name: c.name, kind: c.kind, category: c.category, sub: c.sub, city: c.city, province: c.province, description: c.description, website: c.website, logo_url: c.logo_url, cover_url: c.cover_url, cover_fade: (c as { cover_fade?: string | null }).cover_fade ?? "medium" }} />
        </EditorSection>
        <EditorSection title="Contact and opening hours" hint="About, hours, contact details and who sees each, the main button and links.">
          <DetailsForm bare v={details} />
        </EditorSection>
      </CmsBusinessDetails>
)}
{tab === "details" && !cms && (
<>
      <>
        <h2 style={{ font: "700 16px var(--display)" }}>Basics</h2>
        <BusinessForm key={c.updated_at} categories={settings.categories} specs={Object.fromEntries((await getTaxo()).map((t) => [t[0], t[2]]))} values={{ id: c.id, name: c.name, kind: c.kind, category: c.category, sub: c.sub, city: c.city, province: c.province, description: c.description, website: c.website, logo_url: c.logo_url, cover_url: c.cover_url, cover_fade: (c as { cover_fade?: string | null }).cover_fade ?? "medium" }} back={cms ? base : undefined} />
      </>

      <div className="card">
        <h2>Hours, contacts and buttons</h2>
        <DetailsForm key={c.updated_at} v={details} />
      </div>
</>
)}
{tab === "services" && (
<>
      <div className="card">
        <h2>Services</h2>
        <ul className="mb-4 divide-y">
          {((services ?? []) as { id: string; name: string; price_type: string; price: number | null }[]).map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span>
                {s.name} · <span className="text-muted-foreground">{s.price_type === "quote" ? "Ask for a quote" : `${s.price_type === "from" ? "From " : ""}${money(s.price)}`}</span>
              </span>
              <form action={deleteService.bind(null, s.id)}>
                <SubmitButton tone="danger" className="!px-3 !py-1">Remove</SubmitButton>
              </form>
            </li>
          ))}
        </ul>
        <ServiceForm companyId={c.id} />
      </div>

</>
)}
{tab === "photos" && (
<>
      {settings.tabs.photos && (
        <div className="card">
          <h2>Photos</h2>
          <PhotoManager companyId={c.id} photos={(photos.data ?? []) as BizPhoto[]} />
        </div>
      )}

</>
)}
{tab === "modules" && (
<>
      {settings.tabs.shop && (
        <div className="card">
          <h2>Shop</h2>
          <ul className="mb-4 divide-y">
            {((products.data ?? []) as { id: string; name: string; price: number; available: boolean }[]).map((x) => <Row key={x.id} label={`${x.name} · ${money(x.price)}${x.available ? "" : " · sold out"}`} remove={deleteProduct.bind(null, x.id)} />)}
          </ul>
          <ProductForm companyId={c.id} />
        </div>
      )}

      {(settings.tabs.jobs && !PAUSED.jobs) && (
        <div className="card">
          <h2>Jobs</h2>
          <ul className="mb-4 divide-y">
            {((jobs.data ?? []) as { id: string; title: string; job_type: string }[]).map((x) => <Row key={x.id} label={`${x.title} · ${x.job_type}`} remove={deleteJob.bind(null, x.id)} />)}
          </ul>
          <JobForm companyId={c.id} />
        </div>
      )}

      {settings.tabs.events && (
        <div className="card">
          <h2>Events</h2>
          <ul className="mb-4 divide-y">
            {((events.data ?? []) as { id: string; title: string; starts_at: string }[]).map((x) => <Row key={x.id} label={`${x.title} · ${new Date(x.starts_at).toLocaleDateString("en-CA", { timeZone: c.tz })}`} remove={deleteEvent.bind(null, x.id)} />)}
          </ul>
          <EventForm companyId={c.id} />
        </div>
      )}

</>
)}
{tab === "team" && (
<>
      <div className="card">
        <h2>Team</h2>
        <TeamEditor companyId={c.id} slug={c.slug} isOwner={isOwner} meId={userId}
          team={((team ?? []) as unknown as TeamRow[]).map((t) => ({ ...t, title: t.title ?? null, shown: t.shown ?? true }))} />
      </div>
</>
)}
{tab === "publish" && cms && (
<>
      <div className="card">
        <h2>Status</h2>
        <p className="muted small">Now: <strong>{STATUS_LABEL[c.status] ?? c.status}</strong>. Published pages show in the business directory; drafts and pages waiting for approval are only seen by their team and the SMB Circle team.</p>
        <form action={cmsSetCompanyStatus.bind(null, c.id)} className="row" style={{ flexWrap: "wrap", gap: 8 }}>
          <select name="status" defaultValue={c.status} className="field" style={{ maxWidth: 260 }} aria-label="Status">
            <option value="draft">Draft</option>
            <option value="pending">Waiting for approval</option>
            <option value="published">Published</option>
            <option value="rejected">Not approved</option>
          </select>
          <input name="note" maxLength={300} className="field grow" placeholder="Note for the log (optional)" aria-label="Note for the log" />
          <div style={{ flexBasis: "100%" }}><SaveBar label="Save status" /></div>
        </form>
      </div>
      <div className="card">
        <h2>Owner</h2>
        {owner ? (
          <p className="small">{owner.full_name}{owner.headline ? <span className="muted"> · {owner.headline}</span> : null} · <Link href={`/cms/members/${owner.id}`} style={{ color: "var(--link)", fontWeight: 600 }}>Open in Members</Link></p>
        ) : <p className="muted small">The owner&apos;s account was not found.</p>}
        <p className="muted small">Page address: <strong>/businesses/{c.slug}</strong></p>
      </div>
      <div className="card" style={{ borderColor: "#FECDD3" }}>
        <h2 style={{ color: "#BE123C" }}>Danger zone</h2>
        <p className="muted small">Deleting removes the page, its updates and its inquiries from SMB Circle. Right after deleting you get 10 seconds to undo it.</p>
        <TypedDelete action={cmsDeleteCompanyAndLeave.bind(null, c.id)} name={c.name} what="business name" button="Delete this page" />
      </div>
</>
)}
{tab === "publish" && !cms && (
<>
      <div className="card">
        <div className="row" style={{ flexWrap: "wrap" }}>
          <div className="stack grow" style={{ gap: 2 }}>
            <strong>Status: {STATUS_LABEL[c.status] ?? c.status}</strong>
            <span className="muted small">
              {c.status === "draft" && (settings.pub_approval ? "Send your page to the team for approval when it is ready." : "Publish your page when it is ready.")}
              {c.status === "pending" && "The team is reviewing your page."}
              {c.status === "published" && "Your page is live in the directory."}
              {c.status === "rejected" && "The team did not approve this page. Update it and send it again."}
            </span>
          </div>
          {canSubmit && (
            <form action={submitBusiness.bind(null, c.id)}>
              <ZipSubmit>{settings.pub_approval ? "Send for approval" : "Publish page"}</ZipSubmit>
            </form>
          )}
        </div>
      </div>
<div className="card">
          <h2>Share your page</h2>
          <p className="muted small">Your page address stays the same: <strong>/businesses/{c.slug}</strong></p>
          <div className="row"><Link href={`/businesses/${c.slug}`} className="btn sm ghost">Preview the page</Link></div>
        </div>
      {/* Update 40: deleting a page moved here from My businesses (owners only) */}
      {isOwner && c.owner_id === userId && (
        <div className="card">
          <h2>Delete this page</h2>
          <p className="muted small">The page, its updates and its inquiries are removed from SMB Circle. This can’t be undone.</p>
          <form action={deleteBusiness.bind(null, c.id)}><ZipSubmit className="btn ghost sm">Delete this page</ZipSubmit></form>
        </div>
      )}
</>
)}
        </div>
      </div>
    </div>
  );
}
