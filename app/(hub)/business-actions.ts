"use server";

import { safetyPlain } from "@/lib/safety/client";
import { requireStaff, requireUser, slugify } from "@/lib/hub";
import { parseHours, websiteUrl, SOCIALS, type Role } from "@/lib/business";
import { getBusinessSettings } from "@/lib/business-server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { humanPostOk, NOT_HUMAN_POST } from "@/lib/safety/server";
import { isMessageFilePath, messageFileError } from "@/lib/message-files";

export type BizState = { error?: string; ok?: boolean };

const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
const flag = (form: FormData, key: string) => form.get(key) === "on" || form.get(key) === "1";

function uuid(value: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) throw new Error("Invalid id");
  return value;
}

/** A picture the browser already uploaded, accepted only from this member's own storage folder. */
function ownUpload(form: FormData, field: string, userId: string): string | null {
  const url = text(form, field);
  if (!url) return null;
  const prefix = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/media/${userId}/`;
  if (!url.startsWith(prefix) || !/^[a-z]+-[0-9a-f-]{36}\.(jpg|png)$/.test(url.slice(prefix.length))) throw new Error("That picture cannot be used.");
  return url;
}

const refresh = () => revalidatePath("/", "layout");
const wrap = (message: string) => safetyPlain(message) ?? (message.length < 160 ? message : "Something went wrong. Please try again.");

// ---------- the page itself ----------
export async function saveBusiness(_prev: BizState, form: FormData): Promise<BizState> {
  const { supabase, userId, profile } = await requireUser();
  if (!profile) return { error: "Finish your profile first." };
  const id = text(form, "id") ? uuid(text(form, "id")) : "";
  const name = text(form, "name").slice(0, 100);
  if (!name) return { error: "Add the business name." };
  const kind = ["storefront", "service", "online"].includes(text(form, "kind")) ? text(form, "kind") : "storefront";
  const fields: Record<string, unknown> = {
    name,
    kind,
    category: text(form, "category"),
    city: text(form, "city").slice(0, 80),
    province: text(form, "province").toUpperCase().slice(0, 2),
    description: text(form, "description").slice(0, 1000),
    website: websiteUrl(text(form, "website")).slice(0, 200),
  };
  // Update 15: the speciality (only sent when the form has the picker)
  if (form.has("sub")) fields.sub = text(form, "sub").slice(0, 80);
  const logo = ownUpload(form, "logo_url", userId);
  if (logo) fields.logo_url = logo;
  const cover = ownUpload(form, "cover_url", userId);
  if (cover) fields.cover_url = cover;
  // Update 83 (migration 0118): how strongly the cover fades behind the logo and name. "medium" is the column's
  // default, so it is only sent when the owner picked another strength (pages keep saving before the migration runs).
  const fade = text(form, "cover_fade");
  if (form.has("cover_fade") && ["light", "medium", "strong"].includes(fade) && (fade !== "medium" || form.get("cover_fade_was") !== "medium")) fields.cover_fade = fade;

  let slug: string;
  if (id) {
    const { data, error } = await supabase.from("companies").update(fields).eq("id", id).select("slug").maybeSingle();
    if (error) return { error: wrap(error.message) };
    if (!data) return { error: "You cannot edit this page." };
    slug = data.slug as string;
  } else {
    slug = `${slugify(name)}-${crypto.randomUUID().slice(0, 4)}`;
    const { error } = await supabase.from("companies").insert({ ...fields, slug, owner_id: userId });
    if (error) return { error: wrap(error.message) };
  }
  refresh();
  // saved from the CMS edit page (team only): stay there
  const back = text(form, "back");
  if (id && profile.role !== "member" && /^\/cms\/businesses\/[0-9a-f-]{36}$/.test(back)) redirect(`${back}?tab=details&saved=1`);
  redirect(text(form, "then") === "preview" ? `/businesses/${slug}` : `/businesses/mine/${slug}`);
}

/** Update 75: the "who sees it" choice for each contact detail (older forms send show_* tick boxes). */
function contactVisibility(form: FormData) {
  const out: Record<string, boolean | Record<string, string>> = {};
  const vis: Record<string, string> = {};
  for (const k of ["address", "email", "phone", "whatsapp"]) {
    const v = form.get(`vis_${k}`);
    if (typeof v === "string") {
      out[`show_${k}`] = v === "public" || v === "connections";
      if (v === "connections") vis[k] = "connections";
    } else out[`show_${k}`] = flag(form, `show_${k}`);
  }
  if (["address", "email", "phone", "whatsapp"].some((k) => typeof form.get(`vis_${k}`) === "string")) out.contact_vis = vis;
  return out;
}

/**
 * CMS Phase 4b (Dec 9, SK): the CMS editor saves the whole Details tab with one button. Hours, contacts and links
 * first, then the basics, which go back to the CMS page (saveBusiness redirects to "back").
 */
export async function saveBusinessAll(prev: BizState, form: FormData): Promise<BizState> {
  const details = await saveBusinessDetails(prev, form);
  if (details.error) return details;
  return saveBusiness(prev, form);
}

export async function saveBusinessDetails(_prev: BizState, form: FormData): Promise<BizState> {
  const { supabase } = await requireUser();
  const id = uuid(text(form, "id"));
  const social: Record<string, string> = {};
  for (const s of SOCIALS) {
    const v = text(form, `social_${s}`).slice(0, 200);
    if (v) social[s] = websiteUrl(v);
  }
  const closures = text(form, "closures")
    .split(/[\s,]+/)
    .filter((d) => /^\d{4}-\d\d-\d\d$/.test(d))
    .slice(0, 60)
    .map((date) => ({ date }));
  const action = ["message", "call", "web", "book"].includes(text(form, "primary_action")) ? text(form, "primary_action") : "message";
  const fields = {
      about: text(form, "about").slice(0, 2000),
      tz: text(form, "tz").slice(0, 40) || "America/Toronto",
      service_area: text(form, "service_area").slice(0, 120),
      // Update 75: "Only me and my team", "Everyone" or "My connections only" for each detail
      ...contactVisibility(form),
      booking_url: websiteUrl(text(form, "booking_url")).slice(0, 200),
      primary_action: action,
      appointments: flag(form, "appointments"),
      hours: parseHours(form),
      closures,
      social,
  };
  let { error } = await supabase.from("companies").update(fields).eq("id", id);
  // before migration 0105 there is no contact_vis column: save the rest
  if (error && /contact_vis/.test(error.message)) {
    const { contact_vis: _skip, ...rest } = fields as typeof fields & { contact_vis?: unknown };
    void _skip;
    ({ error } = await supabase.from("companies").update(rest).eq("id", id));
  }
  if (error) return { error: wrap(error.message) };
  const { error: privateError } = await supabase.from("business_private").upsert({
    company_id: id,
    street: text(form, "street").slice(0, 120),
    postal: text(form, "postal").slice(0, 10),
    email: text(form, "email").slice(0, 120),
    phone: text(form, "phone").slice(0, 30),
    whatsapp: text(form, "whatsapp").slice(0, 30),
  });
  if (privateError) return { error: wrap(privateError.message) };
  refresh();
  return { ok: true };
}

/** Draft or not approved -> waiting for approval (or live straight away when staff turned approval off). */
export async function submitBusiness(companyId: string) {
  uuid(companyId);
  const { supabase } = await requireUser();
  const settings = await getBusinessSettings();
  const { error } = await supabase.from("companies").update({ status: settings.pub_approval ? "pending" : "published" }).eq("id", companyId);
  if (error) throw new Error(wrap(error.message));
  refresh();
}

export async function deleteBusiness(companyId: string) {
  uuid(companyId);
  const { supabase } = await requireUser();
  const { error } = await supabase.from("companies").delete().eq("id", companyId);
  if (error) throw new Error(wrap(error.message));
  refresh();
  redirect("/businesses/mine");
}

// ---------- services ----------
export async function saveService(_prev: BizState, form: FormData): Promise<BizState> {
  const { supabase, userId } = await requireUser();
  const companyId = uuid(text(form, "company_id"));
  const id = text(form, "id") ? uuid(text(form, "id")) : "";
  const name = text(form, "name").slice(0, 80);
  if (!name) return { error: "Name the service." };
  const type = ["fixed", "from", "quote"].includes(text(form, "price_type")) ? text(form, "price_type") : "quote";
  const price = text(form, "price") === "" ? null : Number(text(form, "price"));
  if (type !== "quote" && (price == null || Number.isNaN(price) || price < 0)) return { error: "Add a price, or choose Ask for a quote." };
  const row: Record<string, unknown> = { company_id: companyId, name, description: text(form, "description").slice(0, 300), price_type: type, price: type === "quote" ? null : price };
  const photo = ownUpload(form, "photo_url", userId);
  if (photo) row.photo_url = photo;
  const { error } = id ? await supabase.from("business_services").update(row).eq("id", id) : await supabase.from("business_services").insert(row);
  if (error) return { error: wrap(error.message) };
  refresh();
  return { ok: true };
}

export async function deleteService(serviceId: string) {
  uuid(serviceId);
  const { supabase } = await requireUser();
  const { error } = await supabase.from("business_services").delete().eq("id", serviceId);
  if (error) throw new Error(wrap(error.message));
  refresh();
}

// ---------- photos, shop, jobs and events ----------
async function saveRow(table: string, form: FormData, row: Record<string, unknown>): Promise<BizState> {
  const { supabase } = await requireUser();
  const id = text(form, "id") ? uuid(text(form, "id")) : "";
  const { error } = id ? await supabase.from(table).update(row).eq("id", id) : await supabase.from(table).insert({ ...row, company_id: uuid(text(form, "company_id")) });
  if (error) return { error: wrap(error.message) };
  refresh();
  return { ok: true };
}

async function removeRow(table: string, id: string) {
  uuid(id);
  const { supabase } = await requireUser();
  const { error } = await supabase.from(table).delete().eq("id", id);
  if (error) throw new Error(wrap(error.message));
  refresh();
}

export async function savePhoto(_prev: BizState, form: FormData): Promise<BizState> {
  const { userId } = await requireUser();
  const url = ownUpload(form, "url", userId);
  if (!url) return { error: "Choose a photo to upload." };
  return saveRow("business_photos", form, { url, caption: text(form, "caption").slice(0, 140) });
}
export const deletePhoto = async (id: string) => removeRow("business_photos", id);

/* ---------- Update 83 (feedback round 4): the photo manager ---------- */
type PhotoR = { ok?: boolean; error?: string; id?: string };

/** "Upload photo": the picture is already in the member's storage folder; this adds it to the page with its caption. */
export async function addBusinessPhoto(companyId: string, url: string, caption: string): Promise<PhotoR> {
  try {
    const { supabase, userId } = await requireUser();
    const fd = new FormData();
    fd.set("url", url);
    const clean = ownUpload(fd, "url", userId);
    if (!clean) return { error: "Choose a photo to upload." };
    const cid = uuid(companyId);
    const { count } = await supabase.from("business_photos").select("id", { count: "exact", head: true }).eq("company_id", cid);
    const { data, error } = await supabase.from("business_photos").insert({ company_id: cid, url: clean, caption: String(caption ?? "").trim().slice(0, 140), position: count ?? 0 }).select("id").maybeSingle();
    if (error) return { error: wrap(error.message) };
    refresh();
    return { ok: true, id: (data as { id: string } | null)?.id };
  } catch (e) {
    return { error: e instanceof Error ? wrap(e.message) : "The photo didn’t upload. Try again." };
  }
}

export async function setPhotoCaption(id: string, caption: string): Promise<PhotoR> {
  try {
    const { supabase } = await requireUser();
    const { data, error } = await supabase.from("business_photos").update({ caption: String(caption ?? "").trim().slice(0, 140) }).eq("id", uuid(id)).select("id").maybeSingle();
    if (error) return { error: wrap(error.message) };
    if (!data) return { error: "You cannot edit this photo." };
    refresh();
    return { ok: true };
  } catch {
    return { error: "The caption didn’t save. Try again." };
  }
}

/** New order of the page's photos (the first is shown first on the page). */
export async function orderPhotos(companyId: string, ids: string[]): Promise<PhotoR> {
  try {
    const { supabase } = await requireUser();
    const cid = uuid(companyId);
    const list = ids.slice(0, 30).map((x) => uuid(x));
    const res = await Promise.all(list.map((id, i) => supabase.from("business_photos").update({ position: i }).eq("id", id).eq("company_id", cid)));
    if (res.some((r) => r.error)) return { error: "The new order didn’t save. Try again." };
    refresh();
    return { ok: true };
  } catch {
    return { error: "The new order didn’t save. Try again." };
  }
}

/**
 * The featured photo: shown first on the page and used where the page needs one picture. It moves to the front;
 * with migration 0118 it is also marked (one per page).
 */
export async function featurePhoto(companyId: string, id: string, ids: string[]): Promise<PhotoR> {
  const order = [id, ...ids.filter((x) => x !== id)];
  const r = await orderPhotos(companyId, order);
  if (r.error) return r;
  try {
    const { supabase } = await requireUser();
    const cid = uuid(companyId);
    const off = await supabase.from("business_photos").update({ featured: false }).eq("company_id", cid).eq("featured", true);
    if (!off.error) await supabase.from("business_photos").update({ featured: true }).eq("id", uuid(id)).eq("company_id", cid);
  } catch {
    /* before migration 0118 the order alone shows it first */
  }
  refresh();
  return { ok: true };
}

export async function removeBusinessPhoto(id: string): Promise<PhotoR> {
  try {
    await removeRow("business_photos", id);
    return { ok: true };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "The photo wasn’t removed. Try again." };
  }
}

export async function saveProduct(_prev: BizState, form: FormData): Promise<BizState> {
  const { userId } = await requireUser();
  const name = text(form, "name").slice(0, 80);
  const price = Number(text(form, "price"));
  if (!name) return { error: "Name the product." };
  if (text(form, "price") === "" || Number.isNaN(price) || price < 0) return { error: "Add a price." };
  const row: Record<string, unknown> = { name, price, description: text(form, "description").slice(0, 300), available: !flag(form, "sold_out") };
  const photo = ownUpload(form, "photo_url", userId);
  if (photo) row.photo_url = photo;
  return saveRow("business_products", form, row);
}
export const deleteProduct = async (id: string) => removeRow("business_products", id);

export async function saveJob(_prev: BizState, form: FormData): Promise<BizState> {
  const title = text(form, "title").slice(0, 100);
  if (!title) return { error: "Add the job title." };
  const type = ["full-time", "part-time", "contract", "seasonal", "internship"].includes(text(form, "job_type")) ? text(form, "job_type") : "full-time";
  return saveRow("business_jobs", form, {
    title,
    job_type: type,
    description: text(form, "description").slice(0, 1500),
    location: text(form, "location").slice(0, 100),
    apply_url: websiteUrl(text(form, "apply_url")).slice(0, 200),
    open: !flag(form, "closed"),
  });
}
export const deleteJob = async (id: string) => removeRow("business_jobs", id);

export async function saveEvent(_prev: BizState, form: FormData): Promise<BizState> {
  const title = text(form, "title").slice(0, 100);
  if (!title) return { error: "Add the event name." };
  // a local date-time plus the browser's offset in minutes becomes one exact moment
  const offset = Number(text(form, "tz_offset")) || 0;
  const at = (key: string) => {
    if (!text(form, key)) return null;
    const when = new Date(`${text(form, key)}:00Z`);
    return Number.isNaN(when.getTime()) ? undefined : new Date(when.getTime() + offset * 60_000).toISOString();
  };
  const starts = at("starts_local");
  const ends = at("ends_local");
  if (!starts) return { error: "Choose when the event starts." };
  if (ends === undefined) return { error: "That end time does not look right." };
  if (ends && ends < starts) return { error: "The event cannot end before it starts." };
  return saveRow("business_events", form, {
    title,
    starts_at: starts,
    ends_at: ends,
    description: text(form, "description").slice(0, 1000),
    location: text(form, "location").slice(0, 120),
    url: websiteUrl(text(form, "url")).slice(0, 200),
  });
}
export const deleteEvent = async (id: string) => removeRow("business_events", id);

// ---------- team ----------
export async function addTeamMember(_prev: BizState, form: FormData): Promise<BizState> {
  const { supabase } = await requireUser();
  const role = text(form, "role") as Role;
  if (!["manager", "editor", "responder"].includes(role)) return { error: "Choose a role." };
  const member = text(form, "member");
  if (!member) return { error: "Choose a person to add." };
  // Update 79: a job title shown on the business page ("Marketing Manager"), optional
  const title = text(form, "title").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 60);
  const row: Record<string, string> = { company_id: uuid(text(form, "company_id")), user_id: uuid(member), role };
  let { error } = await supabase.from("business_team").insert(title ? { ...row, title } : row);
  if (error && /title/.test(error.message)) ({ error } = await supabase.from("business_team").insert(row)); // before migration 0113
  if (error) return { error: /duplicate|unique/i.test(error.message) ? "That person is already on the team." : wrap(error.message) };
  refresh();
  return { ok: true };
}

export async function setTeamRole(companyId: string, userId: string, role: string) {
  uuid(companyId);
  uuid(userId);
  if (!["manager", "editor", "responder"].includes(role)) throw new Error("Invalid role");
  const { supabase } = await requireUser();
  const { error } = await supabase.from("business_team").update({ role }).eq("company_id", companyId).eq("user_id", userId);
  if (error) throw new Error(wrap(error.message));
  refresh();
}

/** Update 79: a team member's job title and whether they show on the public page. */
export async function setTeamProfile(companyId: string, userId: string, title: string, shown: boolean): Promise<BizState> {
  uuid(companyId);
  uuid(userId);
  const { supabase } = await requireUser();
  const t = String(title ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 60);
  const { error } = await supabase.rpc("business_team_profile", { cid: companyId, uid: userId, p_title: t, p_shown: !!shown });
  if (error) return { error: /business_team_profile|function/.test(error.message) ? "Job titles will work once the site's database is updated." : wrap(error.message) };
  refresh();
  return { ok: true };
}

/** Update 79: find any SMB Circle member by name to add to the team (not only connections). Owners only. */
export async function findTeamCandidates(companyId: string, q: string): Promise<{ id: string; full_name: string; headline: string | null; avatar_url: string | null }[]> {
  uuid(companyId);
  const { supabase, userId } = await requireUser();
  const { data: me } = await supabase.from("business_team").select("role").eq("company_id", companyId).eq("user_id", userId).maybeSingle();
  if ((me as { role?: string } | null)?.role !== "owner") return [];
  const term = String(q ?? "").replace(/[%_,()\\*]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  if (term.length < 2) return [];
  const [{ data: people }, { data: team }] = await Promise.all([
    supabase.from("profiles").select("id, full_name, headline, avatar_url").ilike("full_name", `%${term}%`).eq("status", "active").limit(12),
    supabase.from("business_team").select("user_id").eq("company_id", companyId),
  ]);
  const on = new Set(((team ?? []) as { user_id: string }[]).map((t) => t.user_id));
  return ((people ?? []) as { id: string; full_name: string; headline: string | null; avatar_url: string | null }[]).filter((p) => !on.has(p.id)).slice(0, 8);
}

export async function removeTeamMember(companyId: string, userId: string) {
  uuid(companyId);
  uuid(userId);
  const { supabase } = await requireUser();
  const { error } = await supabase.from("business_team").delete().eq("company_id", companyId).eq("user_id", userId);
  if (error) throw new Error(wrap(error.message));
  refresh();
}

// ---------- followers ----------
export async function toggleFollow(companyId: string, follow: boolean) {
  uuid(companyId);
  const { supabase, userId } = await requireUser();
  const { error } = follow
    ? await supabase.from("business_follows").upsert({ company_id: companyId, user_id: userId }, { ignoreDuplicates: true })
    : await supabase.from("business_follows").delete().eq("company_id", companyId).eq("user_id", userId);
  if (error) throw new Error(wrap(error.message));
  revalidatePath("/businesses", "layout");
}

// ---------- reviews ----------
export async function saveReview(companyId: string, criteria: Record<string, number>, body: string, human?: string) {
  uuid(companyId);
  const { supabase, userId } = await requireUser();
  if (!(await humanPostOk(human))) throw new Error(NOT_HUMAN_POST);
  const settings = await getBusinessSettings();
  const clean: Record<string, number> = {};
  for (const c of settings.criteria) {
    const v = Math.round(Number(criteria[c]));
    if (v >= 1 && v <= 5) clean[c] = v;
  }
  const values = Object.values(clean);
  if (!values.length) throw new Error("Rate at least one thing.");
  const rating = Math.round(values.reduce((a, b) => a + b, 0) / values.length);
  const { error } = await supabase.from("company_reviews").upsert({ company_id: companyId, author_id: userId, rating, criteria: clean, body: body.trim().slice(0, 1000) });
  if (error) throw new Error(wrap(error.message));
  revalidatePath("/businesses", "layout");
}

export async function deleteReview(companyId: string, authorId: string) {
  uuid(companyId);
  uuid(authorId);
  const { supabase } = await requireUser();
  const { error } = await supabase.from("company_reviews").delete().eq("company_id", companyId).eq("author_id", authorId);
  if (error) throw new Error(wrap(error.message));
  revalidatePath("/businesses", "layout");
}

export async function replyToReview(companyId: string, reviewAuthorId: string, body: string) {
  uuid(companyId);
  uuid(reviewAuthorId);
  const { supabase, userId } = await requireUser();
  const clean = body.trim().slice(0, 1000);
  if (!clean) throw new Error("Write a reply first.");
  const { error } = await supabase.from("business_review_replies").upsert({ company_id: companyId, review_author_id: reviewAuthorId, author_id: userId, body: clean });
  if (error) throw new Error(wrap(error.message));
  revalidatePath("/businesses", "layout");
}

export async function removeReviewReply(companyId: string, reviewAuthorId: string) {
  uuid(companyId);
  uuid(reviewAuthorId);
  const { supabase } = await requireUser();
  const { error } = await supabase.from("business_review_replies").delete().eq("company_id", companyId).eq("review_author_id", reviewAuthorId);
  if (error) throw new Error(wrap(error.message));
  revalidatePath("/businesses", "layout");
}

// ---------- messages and quote requests ----------
export async function sendInquiry(_prev: BizState, form: FormData): Promise<BizState> {
  const { supabase, userId } = await requireUser();
  const companyId = uuid(text(form, "company_id"));
  const body = text(form, "body").slice(0, 2000);
  if (!body) return { error: "Write your message first." };
  const kind = text(form, "kind") === "quote" ? "quote" : "message";
  // Dec 3 (SK): one conversation per business. A second message continues the open one, and the sender goes straight to it in
  // Messages, where the business's owner and team see it too, labelled with the business.
  const { data: open } = await supabase
    .from("business_inquiries")
    .select("id")
    .eq("company_id", companyId)
    .eq("sender_id", userId)
    .neq("status", "closed")
    .order("last_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  let inquiryId = open?.id as string | undefined;
  if (!inquiryId) {
    const { data, error } = await supabase.from("business_inquiries").insert({ company_id: companyId, sender_id: userId, kind }).select("id").single();
    if (error) return { error: wrap(error.message) };
    inquiryId = data.id as string;
  }
  const { error: messageError } = await supabase
    .from("business_inquiry_messages")
    .insert({ inquiry_id: inquiryId, author_id: userId, body: kind === "quote" && open ? `Quote request: ${body}`.slice(0, 2000) : body });
  if (messageError) return { error: wrap(messageError.message) };
  refresh();
  revalidatePath("/messages");
  redirect(`/messages?biz=${inquiryId}`);
}

/** Messages: a message in a business conversation, from the customer or from the business's team. */
export async function sendBizMessage(inquiryId: string, body: string, file?: { path: string; name: string } | null): Promise<{ id: string; created_at: string; file_name?: string | null; file_size?: number | null; file_type?: string | null } | { error: string }> {
  const { supabase, userId } = await requireUser();
  const msg = String(body ?? "").trim().slice(0, 2000);
  // Dec 4: a file with or without words (the database checks the file, migration 0122)
  if (file && !isMessageFilePath(String(file.path), userId)) return { error: "That file cannot be sent. Attach it again." };
  if (!msg && !file) return { error: "Write your message first." };
  const { data, error } = await supabase
    .from("business_inquiry_messages")
    .insert({ inquiry_id: uuid(inquiryId), author_id: userId, body: msg, ...(file ? { file_path: file.path, file_name: String(file.name).slice(0, 200) } : {}) })
    .select("id, created_at, file_name, file_size, file_type")
    .single();
  if (error) return { error: /closed/i.test(error.message) ? "This conversation is closed." : file && /file|25 MB/i.test(error.message) ? messageFileError(error.message) : wrap(error.message) };
  refresh();
  const row = data as { id: string; created_at: string; file_name: string | null; file_size: number | null; file_type: string | null };
  return { id: String(row.id), created_at: String(row.created_at), file_name: row.file_name, file_size: row.file_size, file_type: row.file_type };
}

export async function replyInquiry(_prev: BizState, form: FormData): Promise<BizState> {
  const { supabase, userId } = await requireUser();
  const inquiryId = uuid(text(form, "inquiry_id"));
  const body = text(form, "body").slice(0, 2000);
  // Dec 4: a reply can carry one file (uploaded by the browser first)
  const filePath = text(form, "file_path");
  if (filePath && !isMessageFilePath(filePath, userId)) return { error: "That file cannot be sent. Attach it again." };
  if (!body && !filePath) return { error: "Write your reply first." };
  const { error } = await supabase.from("business_inquiry_messages").insert({ inquiry_id: inquiryId, author_id: userId, body, ...(filePath ? { file_path: filePath, file_name: text(form, "file_name").slice(0, 200) } : {}) });
  if (error) return { error: filePath && /file|25 MB/i.test(error.message) ? messageFileError(error.message) : wrap(error.message) };
  refresh();
  return { ok: true };
}

export async function setInquiryStatus(inquiryId: string, status: "open" | "closed") {
  uuid(inquiryId);
  const { supabase } = await requireUser();
  const { error } = await supabase.from("business_inquiries").update({ status }).eq("id", inquiryId);
  if (error) throw new Error(wrap(error.message));
  refresh();
}

// ---------- claiming a listing ----------
export async function claimBusiness(_prev: BizState, form: FormData): Promise<BizState> {
  const { supabase, userId } = await requireUser();
  const evidence = text(form, "evidence");
  if (evidence.length < 10) return { error: "Tell us how you are connected to this business (at least a sentence)." };
  const { error } = await supabase.from("business_claims").insert({ company_id: uuid(text(form, "company_id")), user_id: userId, evidence: evidence.slice(0, 1000) });
  if (error) return { error: error.code === "23505" ? "You already sent a claim for this business." : wrap(error.message) };
  refresh();
  return { ok: true };
}

// ---------- the team's review queue ----------
/** Update 40: a reason when turning a claim or a page down, so the member sees it in My businesses. */
const reasonOf = (form?: FormData) => (form instanceof FormData ? String(form.get("reason") ?? "").trim().slice(0, 500) : "");

export async function decideClaim(claimId: string, approve: boolean, form?: FormData) {
  uuid(claimId);
  const { supabase } = await requireStaff();
  const reason = approve ? "" : reasonOf(form);
  let { error } = await supabase.rpc("decide_claim", { p_claim: claimId, p_approve: approve, p_reason: reason });
  // before migration 0076 there is no reason to store: decide without it
  if (error && /decide_claim/.test(error.message)) ({ error } = await supabase.rpc("decide_claim", { p_claim: claimId, p_approve: approve }));
  if (error) throw new Error(wrap(error.message));
  refresh();
}

export async function decideBusiness(companyId: string, approve: boolean, form?: FormData) {
  uuid(companyId);
  const { supabase } = await requireStaff();
  const reason = approve ? null : reasonOf(form) || null;
  let { error } = await supabase.from("companies").update({ status: approve ? "published" : "rejected", reject_reason: reason }).eq("id", companyId);
  if (error && /reject_reason/.test(error.message)) ({ error } = await supabase.from("companies").update({ status: approve ? "published" : "rejected" }).eq("id", companyId));
  if (error) throw new Error(wrap(error.message));
  refresh();
}

export async function decideReview(companyId: string, authorId: string, show: boolean) {
  uuid(companyId);
  uuid(authorId);
  const { supabase } = await requireStaff();
  const { error } = await supabase.from("company_reviews").update({ status: show ? "published" : "hidden" }).eq("company_id", companyId).eq("author_id", authorId);
  if (error) throw new Error(wrap(error.message));
  refresh();
}

export async function saveBusinessSettings(_prev: BizState, form: FormData): Promise<BizState> {
  const { supabase } = await requireStaff();
  const lines = (key: string) => [...new Set(text(form, key).split("\n").map((l) => l.trim()).filter(Boolean))];
  const categories = lines("categories").slice(0, 40);
  const criteria = lines("criteria").slice(0, 6);
  if (!categories.length || !criteria.length) return { error: "Keep at least one category and one review criterion." };
  const { error } = await supabase
    .from("business_settings")
    .update({
      create_mode: text(form, "create_mode") === "paid" ? "paid" : "all",
      member_limit: Math.min(50, Math.max(0, Number(text(form, "member_limit")) || 0)),
      pub_approval: flag(form, "pub_approval"),
      review_approval: flag(form, "review_approval"),
      categories,
      criteria,
      tabs: { photos: flag(form, "tab_photos"), events: flag(form, "tab_events"), jobs: flag(form, "tab_jobs"), shop: flag(form, "tab_shop") },
    })
    .eq("id", true);
  if (error) return { error: wrap(error.message) };
  refresh();
  return { ok: true };
}
