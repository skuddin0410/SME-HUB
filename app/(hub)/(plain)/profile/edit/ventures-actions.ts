"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/hub";
import { readSite } from "@/lib/ready-reader";
import { CITY_CHOICES, nameFromDomain } from "@/lib/ready-shared";

/** Update 56: "Businesses I run". Saving, removing and ordering a member's businesses, and reading a business website. */

export type VentureResult = { ok: true } | { error: string };
export type SiteFill = { ok: true; name: string; blurb: string; city: string; website: string } | { error: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const str = (f: FormData, k: string, max: number) => String(f.get(k) ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const year = (v: string) => {
  if (!v) return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 1900 && n <= new Date().getFullYear() + 1 ? n : NaN;
};

/** A logo the member uploaded to their own picture folder (same rule as the profile photo). */
function ownLogo(url: string, userId: string) {
  if (!url) return null;
  const prefix = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/media/${userId}/`;
  return url.startsWith(prefix) && /^[a-z]+-[0-9a-f-]{36}\.(jpg|png)$/.test(url.slice(prefix.length)) ? url : null;
}

function plainMessage(message: string) {
  if (/up to 12/i.test(message)) return "You can list up to 12 businesses.";
  if (/only link a business page/i.test(message)) return "You can only link a business page you own or manage.";
  if (/profile_ventures_one_main/i.test(message)) return "Only one business can be your main business.";
  return "That could not be saved. Check the details and try again.";
}

export async function saveVenture(form: FormData): Promise<VentureResult> {
  const { supabase, userId } = await requireUser();
  const id = str(form, "id", 36);
  const name = str(form, "name", 120);
  const role = str(form, "role", 60);
  const city = str(form, "city", 80);
  const start = year(str(form, "start_year", 4));
  const current = form.get("current") === "on";
  const end = current ? null : year(str(form, "end_year", 4));
  let website = str(form, "website", 200);
  const blurb = str(form, "blurb", 120);
  const main = form.get("is_main") === "on";
  const companyId = str(form, "company_id", 36);
  const logo = ownLogo(str(form, "logo_url", 500), userId);

  if (!name) return { error: "Add the business name." };
  if (!role) return { error: "Add your role, for example Founder or Owner." };
  if (Number.isNaN(start) || Number.isNaN(end)) return { error: "Use a 4-digit year, for example 2018." };
  if (start && end && end < start) return { error: "The end year is before the start year." };
  if (website && !/^https?:\/\//i.test(website)) website = `https://${website}`;
  if (website && !/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(website)) return { error: "That website address does not look right." };
  if (companyId && !UUID.test(companyId)) return { error: "That business page cannot be linked." };
  if (id && !UUID.test(id)) return { error: "That business could not be found." };

  // a new main business takes over from the old one
  if (main) {
    const clear = supabase.from("profile_ventures").update({ is_main: false }).eq("user_id", userId).eq("is_main", true);
    const { error } = id ? await clear.neq("id", id) : await clear;
    if (error) return { error: plainMessage(error.message) };
  }

  const row = {
    name, role, city: city || null, start_year: start, end_year: end, website: website || null, blurb: blurb || null,
    is_main: main, company_id: companyId || null, ...(logo ? { logo_url: logo } : {}),
  };
  const { error } = id
    ? await supabase.from("profile_ventures").update(row).eq("id", id).eq("user_id", userId)
    : await supabase.from("profile_ventures").insert({ ...row, user_id: userId });
  if (error) return { error: plainMessage(error.message) };
  revalidatePath(`/members/${userId}`);
  revalidatePath("/profile/edit");
  return { ok: true };
}

export async function removeVenture(id: string): Promise<VentureResult> {
  const { supabase, userId } = await requireUser();
  if (!UUID.test(id)) return { error: "That business could not be found." };
  const { error } = await supabase.from("profile_ventures").delete().eq("id", id).eq("user_id", userId);
  if (error) return { error: plainMessage(error.message) };
  revalidatePath(`/members/${userId}`);
  revalidatePath("/profile/edit");
  return { ok: true };
}

/** The order the member set by moving businesses up and down: the first id shows first. */
export async function orderVentures(ids: string[]): Promise<VentureResult> {
  const { supabase, userId } = await requireUser();
  if (!Array.isArray(ids) || ids.length > 12 || !ids.every((x) => UUID.test(x))) return { error: "That order could not be saved." };
  for (let i = 0; i < ids.length; i++) {
    const { error } = await supabase.from("profile_ventures").update({ sort: i }).eq("id", ids[i]).eq("user_id", userId);
    if (error) return { error: plainMessage(error.message) };
  }
  revalidatePath(`/members/${userId}`);
  return { ok: true };
}

/**
 * "Fill from my website": reads the business's public home page (the same safe reader the getting-started
 * card uses: public addresses only, size and time limits) and suggests a name, one line about it and a city.
 * No AI is used, so it costs nothing. The member checks the suggestions before saving.
 */
export async function fillFromWebsite(raw: string): Promise<SiteFill> {
  await requireUser();
  const address = String(raw ?? "").trim().slice(0, 200);
  if (!address) return { error: "Type the website address first." };
  try {
    const site = await readSite(address);
    const name = (site.name || nameFromDomain(site.dom)).replace(/\s+(home|welcome)$/i, "").slice(0, 120);
    const firstSentence = (site.description.match(/^[^.!?]{10,}[.!?]/) ?? [site.description])[0].trim();
    const blurb = firstSentence.length > 120 ? `${firstSentence.slice(0, 117).replace(/\s+\S*$/, "")}…` : firstSentence;
    const words = `${site.description} ${site.text}`;
    const city = CITY_CHOICES.find((c) => new RegExp(`\\b${c.split(",")[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(words)) ?? "";
    const website = /^https?:\/\//i.test(address) ? address : `https://${address}`;
    return { ok: true, name, blurb, city, website };
  } catch {
    return { error: "We could not read that website. Check the address, or fill the details in yourself." };
  }
}
