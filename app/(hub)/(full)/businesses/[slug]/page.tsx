/* eslint-disable @next/next/no-img-element */
import { PAUSED } from "@/lib/paused";
import { absolute, jsonLd, pageMeta } from "@/lib/seo";
import Link from "next/link";
import { payText } from "@/lib/jobs-shared";
import { notFound, redirect } from "next/navigation";
import { Ic } from "@/components/zip/ic";
import { ZipAv } from "@/components/zip/bits";
import { OfficialMark } from "@/components/zip/official";
import { Scene } from "@/components/zip/scene";
import { ShareBtn, ZipFollow, ZipStars } from "@/components/zip/biz-client";
import { ReportBizButton } from "@/components/zip/biz-reports";
import "@/styles/zip.css";
import "@/styles/zip-extra.css";
import "@/styles/bizgroup.css";
import { AUTHOR_FIELDS, fetchPosts, getViewer, type Author } from "@/lib/hub";
import { ACTIONS, DAYS, DAY_LABEL, KINDS, STATUS_LABEL, dayLine, money, type Hours } from "@/lib/business";

import { getBusinessSettings } from "@/lib/business-server";
import { Empty, PostCard } from "@/components/hub";
import { PostBox } from "@/components/zip/post-box";
import { getComposerRules } from "@/lib/zip/settings-load";
import { getTagRules } from "@/lib/zip/hashtags-server";
import { Reviews, type Review } from "@/components/business-client";
import { ClaimForm, InquiryForm } from "@/components/business-manage";
import { BusinessSeen } from "@/components/business-seen";
import { catHref, cityHref } from "@/lib/directory-seo";

/** Dec 3 (SK): the business type, said plainly, in Business details */
const KIND_LINE: Record<keyof typeof KINDS, string> = { storefront: "Storefront: customers visit", service: "Service business: comes to you or by appointment", online: "Online only" };

type Company = {
  id: string;
  slug: string;
  name: string;
  category: string;
  sub?: string;
  description: string;
  about: string;
  website: string;
  logo_url: string | null;
  cover_url: string | null;
  cover_fade?: string | null;
  kind: keyof typeof KINDS;
  status: string;
  city: string;
  province: string;
  tz: string;
  service_area: string;
  booking_url: string;
  primary_action: keyof typeof ACTIONS;
  appointments: boolean;
  hours: Hours;
  closures: { date: string }[];
  social: Record<string, string>;
  claimable: boolean;
  owner_id: string;
};

const ALL_TABS = ["feed", "services", "about", "reviews", "photos", "shop", "events", "jobs"] as const;
type Tab = (typeof ALL_TABS)[number];

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return { title: "Business not found" };
  const { supabase } = await getViewer();
  const { data } = await supabase.from("companies").select("name, category, description, logo_url, cover_url, city, province, status").eq("slug", slug).maybeSingle();
  if (!data) return { title: "Business not found" };
  const where = data.city ? ` in ${data.city}, ${data.province}` : "";
  return pageMeta({
    title: data.category ? `${data.name} - ${data.category}${where}` : data.name,
    description: data.description || `${data.name}${where} is listed in the SMB Circle business directory.`,
    path: `/businesses/${slug}`,
    image: data.cover_url || data.logo_url,
    // only published pages belong in search results; a draft seen by its team stays out
    index: data.status === "published",
  });
}

export default async function BusinessPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { slug } = await params;
  const { tab: rawTab } = await searchParams;
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) notFound();
  const { supabase, userId, profile, isStaff } = await getViewer();
  const settings = await getBusinessSettings();
  // photos, shop, events and jobs only show when staff keep that tab switched on
  // Dec 7 (SK): Jobs is removed, so the Jobs tab is hidden on every business page
  const TABS = ALL_TABS.filter((t) => !(t === "jobs" && PAUSED.jobs) && (!(t in settings.tabs) || settings.tabs[t as keyof typeof settings.tabs]));
  const tab: Tab = (TABS as readonly string[]).includes(rawTab ?? "") ? (rawTab as Tab) : "feed";

  const { data } = await supabase.from("companies").select("*").eq("slug", slug).maybeSingle();
  const company = data as unknown as Company | null;
  if (!company) {
    // CMS Phase 6d: a page merged into another keeps its old address
    const { data: moved } = await supabase.from("company_redirects").select("company:companies(slug)").eq("old_slug", slug).maybeSingle();
    const to = (moved as unknown as { company: { slug: string } | null } | null)?.company?.slug;
    if (to) redirect(`/businesses/${to}${rawTab ? `?tab=${encodeURIComponent(rawTab)}` : ""}`);
    notFound();
  }

  const [roleRes, contactRes, followers, openRes, servicesRes, reviewRes, replyRes, claimRes, followRes] = await Promise.all([
    userId ? supabase.from("business_team").select("role").eq("company_id", company.id).eq("user_id", userId).maybeSingle() : Promise.resolve({ data: null }),
    supabase.rpc("business_contact", { cid: company.id }),
    supabase.rpc("business_follower_count", { cid: company.id }),
    supabase.rpc("business_is_open", { p_hours: company.hours, p_closures: company.closures, p_tz: company.tz }),
    supabase.from("business_services").select("id, name, description, photo_url, price_type, price").eq("company_id", company.id).order("position").order("name"),
    supabase.from("company_reviews").select(`rating, body, created_at, criteria, status, author:profiles!company_reviews_author_id_fkey(${AUTHOR_FIELDS})`).eq("company_id", company.id).order("created_at", { ascending: false }),
    supabase.from("business_review_replies").select("review_author_id, body").eq("company_id", company.id),
    userId && company.claimable ? supabase.from("business_claims").select("id").eq("company_id", company.id).eq("user_id", userId).eq("status", "pending").maybeSingle() : Promise.resolve({ data: null }),
    userId ? supabase.from("business_follows").select("company_id").eq("company_id", company.id).eq("user_id", userId).maybeSingle() : Promise.resolve({ data: null }),
  ]);

  // Update 79: the team shown on the page (name, photo, job title) and similar businesses, like a group's side column
  const [teamRes, similarRes] = await Promise.all([
    supabase.rpc("business_team_public", { cid: company.id }),
    company.category
      ? supabase.from("companies").select("id, slug, name, logo_url, cover_url, city, province").eq("status", "published").eq("category", company.category).neq("id", company.id).limit(3)
      : Promise.resolve({ data: [] }),
  ]);
  const team = (teamRes.error ? [] : (teamRes.data ?? [])) as { user_id: string; full_name: string | null; avatar_url: string | null; headline: string | null; role: string; title: string | null }[];
  const similar = (similarRes.data ?? []) as { id: string; slug: string; name: string; logo_url: string | null; cover_url: string | null; city: string; province: string }[];
  const role = (roleRes.data as { role: string } | null)?.role ?? null;
  const canEdit = isStaff || role === "owner" || role === "manager";
  const canReply = canEdit;
  const onTeam = !!role;
  // Dec 3 (SK): the owner, managers and editors post updates as the business right here (the database checks it too)
  const canPost = !!role && ["owner", "manager", "editor"].includes(role);
  const contact = ((contactRes.data ?? []) as { street: string | null; postal: string | null; email: string | null; phone: string | null; whatsapp: string | null }[])[0] ?? null;
  const isOpen = openRes.data === true;
  const services = (servicesRes.data ?? []) as { id: string; name: string; description: string; photo_url: string | null; price_type: string; price: number | null }[];
  const replies = new Map(((replyRes.data ?? []) as { review_author_id: string; body: string }[]).map((r) => [r.review_author_id, r.body]));
  const reviews: Review[] = ((reviewRes.data ?? []) as unknown as (Omit<Review, "reply">)[]).map((r) => ({ ...r, criteria: r.criteria ?? {}, reply: replies.get(r.author.id) ?? null }));
  const visibleReviews = reviews.filter((r) => r.status === "published");
  const average = visibleReviews.length ? visibleReviews.reduce((n, r) => n + r.rating, 0) / visibleReviews.length : 0;
  const tabRows = async (table: string, select: string, order: string, asc = true) =>
    ((await supabase.from(table).select(select).eq("company_id", company.id).order(order, { ascending: asc }).limit(60)).data ?? []) as unknown as Record<string, any>[]; // eslint-disable-line @typescript-eslint/no-explicit-any
  const photos = tab === "photos" ? await tabRows("business_photos", "id, url, caption", "position") : [];
  const products = tab === "shop" ? await tabRows("business_products", "id, name, description, photo_url, price, available", "position") : [];
  const events = tab === "events" ? await tabRows("business_events", "id, title, description, starts_at, ends_at, location, url", "starts_at") : [];
  const jobs = tab === "jobs" ? await tabRows("business_jobs", "id, title, description, job_type, location, apply_url, open", "created_at", false) : [];
  // Update 43: jobs posted on SMB Circle Jobs for this business
  // Dec 3 (SK): not while SMB Circle Jobs is paused (lib/paused.ts)
  const hubJobs = tab === "jobs" && !PAUSED.jobs
    ? (((await supabase.from("jobs").select("id, title, job_type, pay_from, pay_to, pay_per, work_where").eq("company_id", company.id).eq("status", "open").gt("closes_at", new Date().toISOString()).order("created_at", { ascending: false })).data ?? []) as { id: string; title: string; job_type: string; pay_from: number | null; pay_to: number | null; pay_per: "hour" | "year" | "project"; work_where: string }[])
    : [];
  const posts = tab === "feed" ? await fetchPosts(supabase, userId, { businessId: company.id, limit: 20 }) : [];
  const site = company.website && (company.website.startsWith("http") ? company.website : `https://${company.website}`);
  const me: Author | null = profile ? { id: profile.id, full_name: profile.full_name, headline: profile.headline, avatar_url: profile.avatar_url, member_type: profile.member_type } : null;
  const published = company.status === "published";
  const where = company.city ? `${company.city}, ${company.province}` : "";
  const viewer = { userId, isStaff, profile };

  const acts: { href: string; label: string; external?: boolean }[] = [];
  const messageAct = { href: `/businesses/${slug}?tab=about#contact`, label: "Message business" };
  const callAct = contact?.phone ? { href: `tel:${contact.phone.replace(/[^\d+]/g, "")}`, label: `Call ${contact.phone}` } : null;
  const webAct = site ? { href: site, label: "Visit website", external: true } : null;
  const bookAct = company.booking_url ? { href: company.booking_url, label: "Book", external: true } : null;
  const ordered = { call: [callAct, messageAct, webAct, bookAct], web: [webAct, messageAct, callAct, bookAct], book: [bookAct, messageAct, callAct, webAct] }[company.primary_action as "call" | "web" | "book"] ?? [messageAct, callAct, webAct, bookAct];
  for (const x of ordered) if (x && !acts.some((y) => y.label === x.label)) acts.push(x);
  const SCENES = ["bakery", "laptop", "solar", "truck", "bars", "nodes", "ship", "awning"];
  const scene = SCENES[[...company.id].reduce((n, c) => n + c.charCodeAt(0), 0) % SCENES.length];

  const ld = {
    "@type": "LocalBusiness",
    name: company.name,
    description: company.description || undefined,
    url: absolute(`/businesses/${slug}`),
    image: company.cover_url ?? company.logo_url ?? undefined,
    logo: company.logo_url ?? undefined,
    sameAs: [site, ...Object.values(company.social)].filter(Boolean),
    telephone: contact?.phone ?? undefined,
    // no email for search engines: it's the address spam lists are built from (visitors use "Message business")
    address: company.city
      ? { "@type": "PostalAddress", streetAddress: contact?.street ?? undefined, postalCode: contact?.postal ?? undefined, addressLocality: company.city, addressRegion: company.province, addressCountry: "CA" }
      : undefined,
    areaServed: company.service_area || undefined,
    openingHoursSpecification: DAYS.flatMap((d) =>
      (company.hours[d] ?? []).map(([opens, closes]) => ({ "@type": "OpeningHoursSpecification", dayOfWeek: DAY_LABEL[d], opens, closes })),
    ),
    aggregateRating: visibleReviews.length ? { "@type": "AggregateRating", ratingValue: average.toFixed(1), reviewCount: visibleReviews.length } : undefined,
  };

  // Home › Business Directory › Category › Category in City › Business, for search results
  const crumbTrail: [string, string][] = [["Home", "/"], ["Business Directory", "/businesses"]];
  if (company.category) crumbTrail.push([company.category, catHref(company.category)]);
  if (company.category && company.city) crumbTrail.push([`${company.category} in ${company.city}`, catHref(company.category, { city: company.city, province: company.province })]);
  crumbTrail.push([company.name, `/businesses/${slug}`]);
  const crumbsLd = { "@type": "BreadcrumbList", itemListElement: crumbTrail.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: absolute(path) })) };

  // Update 79: "About us" under the name: the short description (or the start of About), with a link to the rest
  const aboutFull = (company.description || company.about || "").replace(/\s+/g, " ").trim();
  const aboutLine = aboutFull.length > 220 ? `${aboutFull.slice(0, 210).replace(/\s+\S*$/, "")}…` : aboutFull;
  const aboutMore = aboutFull.length > 220 || (!!company.about && company.about.trim() !== aboutFull);
  const hasHours = DAYS.some((d) => (company.hours?.[d] ?? []).length > 0);
  const today = (["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const)[new Date(new Date().toLocaleString("en-US", { timeZone: company.tz || "America/Toronto" })).getDay()];
  const owner = team.find((m) => m.role === "owner") ?? null;
  const tabHref = (t: Tab) => (t === "feed" ? `/businesses/${slug}` : `/businesses/${slug}?tab=${t}`);
  const label = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
  const actCls = (i: number) => (i === 0 ? "btn" : "btn ghost sm");
  const actEl = (a: (typeof acts)[number], i: number) => (a.external ? <a key={a.label} href={a.href} target="_blank" rel="noreferrer nofollow" className={actCls(i)}>{a.label}</a> : a.href.startsWith("tel:") ? <a key={a.label} href={a.href} className={actCls(i)}>{a.label}</a> : <Link key={a.label} href={a.href} className={actCls(i)}>{a.label}</Link>);
  const money2 = (s: { price_type: string; price: number | null }) => (s.price_type === "quote" ? "Ask for a quote" : `${s.price_type === "from" ? "From " : ""}${money(s.price)}`);

  return (
    <div className="zip">
      <div className="wrap" style={{ paddingTop: 20, paddingBottom: 40 }}>
        {published && <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(ld)} />}
        {published && <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(crumbsLd)} />}
        {published && !onTeam && <BusinessSeen id={company.id} />}
        {!published && onTeam && (
          <div className="bzbanner" role="status" style={{ maxWidth: 920, margin: "0 auto 14px" }}>
            <Ic n="eyeoff" s={16} />
            <span className="grow"><strong>{STATUS_LABEL[company.status] ?? company.status}.</strong> Only this business&rsquo;s team and the SMB Circle team can see this page. It is hidden from search engines.</span>
            <Link href={`/businesses/mine/${slug}`} className="btn sm">Manage page</Link>
          </div>
        )}
        {company.claimable && published && (
          <div className="bzbanner claimb" style={{ maxWidth: 920, margin: "0 auto 14px" }}>
            <Ic n="flag" s={16} />
            <span className="grow"><strong>Unclaimed listing.</strong> The CanadianSME team created this page from public information. Own this business?</span>
            {!userId ? <Link href="/auth/login" className="btn sm">Sign in to claim it</Link> : claimRes.data ? <span className="small">Your claim is waiting for review.</span> : <ClaimForm companyId={company.id} />}
          </div>
        )}

        <p style={{ marginBottom: 12 }}><Link href="/businesses" className="btn sm ghost">← Business Directory</Link></p>
        {/* Update 79: the same layout as a group page: a header card with the picture on the right, round tab buttons,
            the page's content in the middle and a side column (contact, hours, team, similar businesses) */}
        {/* Update 83 (feedback round 4): with a cover photo, a full-width rectangular banner across the top of the card
            (the 2000 x 440 crop the owner chose), the logo and name layered on its left, where the fade keeps them
            readable. The owner picks how strong the fade is. Phones keep a fixed-height crop with the logo inside the safe area. */}
        <section className={`card ghero bzg${company.cover_url ? ` bzgban fade-${["light", "medium", "strong"].includes(company.cover_fade ?? "") ? company.cover_fade : "medium"}` : ""}`} aria-label={company.name}>
          {company.cover_url ? (
            <div className="bzgbanner">
              <img src={company.cover_url} alt="" />
              <div className="bzgbanid">
                {company.logo_url ? <span className="bzglogo"><img src={company.logo_url} alt={`${company.name} logo`} /></span> : <span className="bzglogo" aria-hidden="true">{company.name.charAt(0).toUpperCase()}</span>}
                <h1 className="bzgname">{company.name}</h1>
                {(company as { official?: boolean }).official && <OfficialMark />}
              </div>
            </div>
          ) : (
            <div className="gcover">
              <Scene n={scene} h={190} />
            </div>
          )}
          <div className="ginfo">
            <div className="stack grow" style={{ flexBasis: 340, gap: 8, minWidth: 0 }}>
              {/* Update 80: a bigger logo first, with the name and labels beside it */}
              {!company.cover_url && (
                <div className="bzgid">
                  {company.logo_url ? <span className="bzglogo"><img src={company.logo_url} alt={`${company.name} logo`} /></span> : <span className="bzglogo" aria-hidden="true">{company.name.charAt(0).toUpperCase()}</span>}
                  <div className="stack" style={{ gap: 6, minWidth: 0 }}>
                    {/* Dec 3 (SK): the category and type moved out of the header, to "Business details" in the left column */}
                    <h1 className="bzgname">{company.name}</h1>
                {(company as { official?: boolean }).official && <OfficialMark />}
                  </div>
                </div>
              )}
              {/* About us, under the name, as on member profiles */}
              {aboutLine && (
                <p className="bzgabout">
                  {aboutLine}
                  {aboutMore && <> <Link href={tabHref("about")} className="bzgmore">More about us</Link></>}
                </p>
              )}
              <div className="gstat">
                {team.length > 0 && <span className="faces">{team.slice(0, 4).map((m) => <ZipAv key={m.user_id} name={m.full_name || "M"} src={m.avatar_url} size="s" />)}</span>}
                <span><b style={{ color: "var(--ink)" }}>{Number(followers.data ?? 0)}</b> follower{Number(followers.data ?? 0) === 1 ? "" : "s"}</span>
                {visibleReviews.length > 0 && (
                  <Link href={tabHref("reviews")} className="bzgrate">· <ZipStars value={average} /> <b style={{ color: "var(--ink)" }}>{average.toFixed(1)}</b> ({visibleReviews.length} review{visibleReviews.length === 1 ? "" : "s"})</Link>
                )}
                {isOpen ? <span>· <span className="live" />Open now</span> : company.appointments ? <span>· By appointment</span> : hasHours ? <span>· <span className="live closed" />Closed now</span> : null}
                {where && <span>· {published && company.city ? <Link href={cityHref(company.city, company.province)} style={{ color: "inherit" }}>{where}</Link> : where}</span>}
              </div>
            </div>
            <div className="row bzacts" style={{ flexWrap: "wrap" }}>
              {published && !onTeam && <ZipFollow companyId={company.id} following={!!followRes.data} signedIn={!!userId} />}
              {published && acts.map((a, i) => actEl(a, i + (onTeam ? 0 : 1)))}
              {published && <ShareBtn title={company.name} />}
              {canEdit && <Link href={`/businesses/mine/${slug}`} className="btn ghost sm"><Ic n="edit" s={14} />Manage</Link>}
              {published && userId && !onTeam && !isStaff && <ReportBizButton companyId={company.id} label="Report this page" className="btn ghost sm" />}
            </div>
          </div>
        </section>

        <div className="cols bzgcols">
          {/* Update 80: three columns, exactly like a group page: owner, contact and hours on the left (like Group host and
              Group rules), the page in the middle, the owner, team and similar businesses on the right (like Members and Related groups) */}
          <aside className="rail grleft bzgleft" aria-label={`About ${company.name}`}>
            {/* Dec 3 (SK): what kind of business this is, in its own card (option A), instead of badges in the header */}
            {(company.category || company.sub || KINDS[company.kind]) && (
              <div className="card">
                <h2>Business details</h2>
                <div className="list small bzgcontact bzgdetails">
                  {company.category && (
                    <div className="row"><Ic n="grid" s={15} /><span className="grow"><span className="muted">Category</span>{published ? <Link href={catHref(company.category)} className="bzgdlink">{company.category}</Link> : <span>{company.category}</span>}</span></div>
                  )}
                  {company.sub && <div className="row"><Ic n="tag" s={15} /><span className="grow"><span className="muted">Speciality</span><span>{company.sub}</span></span></div>}
                  {KINDS[company.kind] && <div className="row"><Ic n="store" s={15} /><span className="grow"><span className="muted">Type</span><span>{KIND_LINE[company.kind]}</span></span></div>}
                </div>
              </div>
            )}
            <div className="card">
              <h2>Contact</h2>
              <div className="list small bzgcontact">
                {contact?.phone && <div className="row"><Ic n="phone" s={15} /><span className="grow">{contact.phone}</span><a className="btn sm ghost" href={`tel:${contact.phone.replace(/[^\d+]/g, "")}`}>Call</a></div>}
                {contact?.whatsapp && <div className="row"><Ic n="msg" s={15} /><span className="grow">WhatsApp</span><a className="btn sm ghost" href={`https://wa.me/${contact.whatsapp.replace(/\D/g, "")}`} target="_blank" rel="noreferrer nofollow">Open</a></div>}
                {site && <div className="row"><Ic n="globe" s={15} /><span className="grow bzgsite">{site.replace(/^https?:\/\//, "").replace(/\/$/, "")}</span><a className="btn sm ghost" href={site} target="_blank" rel="noreferrer nofollow">Visit</a></div>}
                {userId && contact?.email && <div className="row"><Ic n="mail" s={15} /><span className="grow bzgsite">{contact.email}</span><a className="btn sm ghost" href={`mailto:${contact.email}`}>Email</a></div>}
                {(contact?.street || where) && <div className="row"><Ic n="pin" s={15} /><span className="grow">{contact?.street ? `${contact.street}, ${where}` : where}{company.service_area ? ` · serves ${company.service_area}` : ""}</span></div>}
              </div>
              {published && !onTeam && <Link href={`${tabHref("about")}#contact`} className="btn sm ghost" style={{ alignSelf: "flex-start" }}><Ic n="msg" s={14} />Message the business</Link>}
            </div>
            {(hasHours || company.appointments) && (
              <div className="card">
                <div className="row"><h2 className="grow">Hours</h2>{isOpen ? <span className="small bzgopen">Open now</span> : <span className="small bzgshut">Closed now</span>}</div>
                {company.appointments && <p className="small" style={{ margin: 0 }}><b>By appointment.</b></p>}
                <div className="list small bzghours">
                  {DAYS.map((d) => <div key={d} className="row" aria-current={d === today ? "date" : undefined}><span className="grow">{DAY_LABEL[d]}{d === today ? " (today)" : ""}</span><span>{dayLine(company.hours, d)}</span></div>)}
                </div>
              </div>
            )}
          </aside>
          <section className="mid">
            <nav className="chips" aria-label="Business page sections" style={{ marginBottom: 2 }}>
              {TABS.map((t) => (
                <Link key={t} href={tabHref(t)} className="chip" aria-current={t === tab ? "page" : undefined}>
                  {label(t === "feed" ? "updates" : t)}{t === "reviews" && visibleReviews.length > 0 ? ` (${visibleReviews.length})` : ""}
                </Link>
              ))}
            </nav>
          <div className="bztab">
            {tab === "feed" && (
              <>
                {published && canPost && profile && (
                  <PostBox
                    me={profile}
                    asBusiness={{ id: company.id, name: company.name, logo_url: company.logo_url }}
                    rules={await getComposerRules()}
                    tagRules={await (async () => { const tr = await getTagRules(); return tr.on ? { per: tr.per, min: tr.min, max: tr.max, blocked: tr.blocked, removed: tr.removed, merge: tr.merge } : null; })()}
                    free={!isStaff && !["plus", "advisor"].includes(String((profile as { plan?: string }).plan))}
                    staff={isStaff}
                  />
                )}
                {posts.length === 0 && <div className="card"><p className="muted">No updates yet. {canPost ? (published ? "Your first update shows here and in the home feed of everyone who follows this business." : "You can post updates once the page is published.") : "Follow to see new updates in your feed."}</p></div>}
                {posts.map((p) => <PostCard key={p.id} post={p} viewer={viewer} />)}
              </>
            )}

            {tab === "services" && (
              <div className="card">
                <h2>Services</h2>
                {services.length === 0 ? <p className="muted">No services listed yet.</p> : (
                  <div className="bzsvc">
                    {services.map((s) => (
                      <div key={s.id} className="bzsv">
                        {s.photo_url && <img src={s.photo_url} alt="" />}
                        <div className="stack grow" style={{ gap: 3 }}>
                          <div className="row" style={{ alignItems: "flex-start", flexWrap: "wrap" }}><strong className="grow">{s.name}</strong><span className="bzprice">{money2(s)}</span></div>
                          {s.description && <span className="muted small">{s.description}</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                <p className="muted small">Prices are in Canadian dollars (CAD) and may not include taxes.</p>
                {published && userId && !onTeam && (
                  <div className="stack" style={{ gap: 8, borderTop: "1px solid var(--line)", paddingTop: 12 }}>
                    <h3 style={{ font: "700 15px var(--display)" }}>Request a quote</h3>
                    <InquiryForm companyId={company.id} quote />
                  </div>
                )}
              </div>
            )}

            {tab === "about" && (
              <>
                <div className="card">
                  <h2>About</h2>
                  {(company.about || company.description) && <p style={{ whiteSpace: "pre-wrap" }}>{company.about || company.description}</p>}
                  <dl className="bzdl" id="contact">
                    {contact?.street && <><dt>Address</dt><dd>{contact.street}, {company.city}, {company.province} {contact.postal}</dd></>}
                    {!contact?.street && where && <><dt>Based in</dt><dd>{where}{company.service_area && ` · serves ${company.service_area}`}</dd></>}
                    {contact?.phone && <><dt>Phone</dt><dd><a href={`tel:${contact.phone.replace(/[^\d+]/g, "")}`}>{contact.phone}</a></dd></>}
                    {userId && contact?.email && <><dt>Email</dt><dd><a href={`mailto:${contact.email}`}>{contact.email}</a></dd></>}
                    {contact?.whatsapp && <><dt>WhatsApp</dt><dd>{contact.whatsapp}</dd></>}
                    {site && <><dt>Website</dt><dd><a href={site} target="_blank" rel="noreferrer nofollow">{site.replace(/^https?:\/\//, "")}</a></dd></>}
                    {Object.keys(company.social).length > 0 && (
                      <><dt>Social</dt><dd>{Object.entries(company.social).map(([k, v], i) => <span key={k}>{i > 0 && " · "}<a href={v} target="_blank" rel="noreferrer nofollow">{label(k)}</a></span>)}</dd></>
                    )}
                  </dl>
                  {published && userId && !onTeam && (
                    <div className="stack" style={{ gap: 8, borderTop: "1px solid var(--line)", paddingTop: 12 }}>
                      <h3 style={{ font: "700 15px var(--display)" }}>Send a message</h3>
                      <InquiryForm companyId={company.id} />
                    </div>
                  )}
                  {published && !userId && <p className="small"><Link href="/auth/login" style={{ color: "var(--link)", fontWeight: 600 }}>Sign in</Link> to message this business.</p>}
                </div>
              </>
            )}

            {tab === "photos" && (
              <div className="card">
                <h2>Photos</h2>
                {photos.length === 0 ? <p className="muted">No photos yet.</p> : (
                  <div className="bzgal">
                    {photos.map((x) => <figure key={x.id} style={{ margin: 0 }}><img src={x.url} alt={x.caption || `Photo from ${company.name}`} loading="lazy" />{x.caption && <figcaption className="muted small" style={{ marginTop: 4 }}>{x.caption}</figcaption>}</figure>)}
                  </div>
                )}
              </div>
            )}

            {tab === "shop" && (
              <div className="card">
                <h2>Shop</h2>
                {products.length === 0 ? <p className="muted">Nothing in the shop yet.</p> : (
                  <div className="bzgrid">
                    {products.map((x) => (
                      <div key={x.id} className="card bzprod">
                        {x.photo_url && <img src={x.photo_url} alt="" />}
                        <strong>{x.name}</strong>
                        {x.description && <span className="muted small">{x.description}</span>}
                        <div className="row"><span className="bzprice grow">{money(x.price)}</span>{!x.available && <span className="pill">Sold out</span>}</div>
                      </div>
                    ))}
                  </div>
                )}
                {published && userId && !onTeam && (
                  <div className="stack" style={{ gap: 8, borderTop: "1px solid var(--line)", paddingTop: 12 }}>
                    <h3 style={{ font: "700 15px var(--display)" }}>Want to order?</h3>
                    <p className="muted small">Message the business to place an order or ask about delivery.</p>
                    <InquiryForm companyId={company.id} />
                  </div>
                )}
              </div>
            )}

            {tab === "events" && (
              <div className="card">
                <h2>Upcoming events</h2>
                {events.length === 0 && <p className="muted">No events yet.</p>}
                <div className="list">
                  {events.map((x) => {
                    const when = new Date(x.starts_at as string);
                    const past = when.getTime() < Date.now();
                    return (
                      <div key={x.id} className="row" style={{ flexWrap: "wrap", opacity: past ? 0.7 : 1 }}>
                        <div className="stack grow" style={{ gap: 2, flexBasis: 240 }}>
                          <span className="eyebrow">{when.toLocaleString("en-CA", { dateStyle: "full", timeStyle: "short", timeZone: company.tz })}</span>
                          <strong>{x.title}{past && <span className="muted small"> · Past event</span>}</strong>
                          {x.location && <span className="muted small">{x.location}</span>}
                          {x.description && <span className="small" style={{ whiteSpace: "pre-wrap" }}>{x.description}</span>}
                        </div>
                        {x.url && <a href={x.url} target="_blank" rel="noreferrer nofollow" className="btn sm ghost">More details</a>}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {tab === "jobs" && (
              <div className="card">
                <h2>Open roles</h2>
                {jobs.filter((x) => x.open).length === 0 && hubJobs.length === 0 && <p className="muted">No open jobs right now.</p>}
                <div className="list">
                  {hubJobs.map((x) => (
                    <div key={x.id} className="stack" style={{ gap: 4 }}>
                      <div className="row" style={{ flexWrap: "wrap" }}><Link href={`/jobs/${x.id}`} className="namebtn grow"><strong>{x.title}</strong></Link><span className="tag">{x.job_type}</span></div>
                      <span className="small">{payText({ from: x.pay_from === null ? null : Number(x.pay_from), to: x.pay_to === null ? null : Number(x.pay_to), per: x.pay_per })}{x.work_where === "remote" ? " · Remote" : x.work_where === "hybrid" ? " · Hybrid" : ""}</span>
                      <Link href={`/jobs/${x.id}`} className="btn sm ghost" style={{ alignSelf: "flex-start" }}>See the job</Link>
                    </div>
                  ))}
                  {jobs.filter((x) => x.open).map((x) => (
                    <div key={x.id} className="stack" style={{ gap: 4 }}>
                      <div className="row" style={{ flexWrap: "wrap" }}><strong className="grow">{x.title}</strong><span className="tag">{x.job_type}</span></div>
                      {x.location && <span className="small">{x.location}</span>}
                      {x.description && <span className="muted small" style={{ whiteSpace: "pre-wrap" }}>{x.description}</span>}
                      {x.apply_url && <a href={x.apply_url} target="_blank" rel="noreferrer nofollow" className="btn sm ghost" style={{ alignSelf: "flex-start" }}>How to apply</a>}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === "reviews" && <Reviews companyId={company.id} criteria={settings.criteria} initial={reviews} me={me} canReview={published && !onTeam} canReply={canReply} isStaff={isStaff} />}
          </div>
          </section>

          <aside className="rail bzgrail" aria-label={`People and businesses related to ${company.name}`}>
            {/* Update 80: the owner at the top of the right column, above the team */}
            {owner && (
              <div className="card">
                <h2>Owner</h2>
                <div className="row">
                  <ZipAv name={owner.full_name || "Owner"} src={owner.avatar_url} />
                  <div className="stack grow" style={{ minWidth: 0 }}>
                    <Link href={`/members/${owner.user_id}`} className="namebtn">{owner.full_name || "Owner"}</Link>
                    <span className="muted small">{owner.title || owner.headline || `Owner, ${company.name}`}</span>
                  </div>
                </div>
                {userId && owner.user_id !== userId && <Link href={`/messages?to=${owner.user_id}`} className="btn sm ghost" style={{ alignSelf: "flex-start" }}>Message the owner</Link>}
              </div>
            )}
            {team.length > 0 && (
              <div className="card">
                <h2>Team</h2>
                <div className="list">
                  {team.slice(0, 8).map((m) => (
                    <div key={m.user_id} className="row">
                      <ZipAv name={m.full_name || "Member"} src={m.avatar_url} size="s" />
                      <div className="stack grow" style={{ minWidth: 0 }}>
                        <Link href={`/members/${m.user_id}`} className="namebtn">{m.full_name || "Member"}</Link>
                        <span className="muted small">{m.title || (m.role === "owner" ? "Owner" : m.headline) || ""}</span>
                      </div>
                    </div>
                  ))}
                </div>
                {team.length > 8 && <span className="muted small">and {team.length - 8} more</span>}
                {canEdit && <Link href={`/businesses/mine/${slug}?tab=team`} className="linkbtn small" style={{ alignSelf: "flex-start" }}>Add or edit team members</Link>}
              </div>
            )}
            {team.length === 0 && canEdit && (
              <div className="card">
                <h2>Team</h2>
                <p className="muted small" style={{ margin: 0 }}>Show the people behind the business: your marketing manager, sales lead or partners.</p>
                <Link href={`/businesses/mine/${slug}?tab=team`} className="btn sm ghost" style={{ alignSelf: "flex-start" }}>Add team members</Link>
              </div>
            )}

            {similar.length > 0 && (
              <div className="card">
                <h2>Similar businesses</h2>
                <div className="list">
                  {similar.map((b) => (
                    <Link key={b.id} href={`/businesses/${b.slug}`} className="row bzgsim">
                      <span className="gthumb">{b.logo_url || b.cover_url ? <img src={(b.logo_url || b.cover_url)!} alt="" /> : <span className="bzgini" aria-hidden="true">{b.name.charAt(0)}</span>}</span>
                      <span className="stack grow" style={{ gap: 0, minWidth: 0 }}><b className="small">{b.name}</b><span className="muted small">{b.city}{b.province ? `, ${b.province}` : ""}</span></span>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
