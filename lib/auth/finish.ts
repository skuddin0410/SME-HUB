import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PROVINCES } from "@/lib/auth/provinces";
import { POL_UPDATED } from "@/lib/policies";
import { protectedName } from "@/lib/safety/server";
import { serviceClient } from "@/lib/supabase/service";
import { isTeamEmail } from "@/lib/auth/team-domains";

/**
 * "Finish your profile" for members who joined with Google, LinkedIn or Apple: the sign-up form's details, minus
 * email and password, asked once. Shared by the website form (app/auth/actions.ts) and the mobile app
 * (app/api/mobile/auth/finish), so both check and save exactly the same way.
 */
export const NEWSLETTER_WORDING = "Email me the SMB Circle newsletter. Optional. Unsubscribe any time.";
// Update 45: the agreement is kept with its date and the version of the Terms
export const TERMS_WORDING = "I agree to the Terms and Community guidelines, and I’ve reached the age of majority where I live.";

export type FinishInput = { first: string; last: string; business: string; website: string; province: string; terms: boolean; newsletter: boolean };
export type FinishFields = Record<string, string>;
export type FinishResult = { ok: true } | { ok: false; fields?: FinishFields; form?: string };

/**
 * Checks the details and saves them for this member. `saveMeta` writes the account's own details (user metadata)
 * as the member, so the website and the app can each pass the way their session does that.
 */
export async function finishFor(
  supabase: SupabaseClient,
  userId: string,
  input: FinishInput,
  saveMeta: (data: Record<string, string>) => Promise<boolean>,
): Promise<FinishResult> {
  const first = String(input.first ?? "").trim().slice(0, 40);
  const last = String(input.last ?? "").trim().slice(0, 40);
  const business = String(input.business ?? "").trim().slice(0, 120);
  let website = String(input.website ?? "").trim().slice(0, 200);
  const province = String(input.province ?? "");
  const fields: FinishFields = {};
  if (!first) fields.fn = "Enter your first name.";
  if (!last) fields.ln = "Enter your last name.";
  if (!business) fields.bn = "Enter your business name.";
  if (!PROVINCES.includes(province)) fields.pr = "Choose your province or territory.";
  if (!input.terms) fields.tm = "Please tick the box to agree to the Terms and Community guidelines.";
  if (website && !/^(https?:\/\/)?[^\s/$.?#][^\s]*\.[^\s]{2,}$/i.test(website)) fields.ws = "Check the website address. It should look like yourbusiness.ca.";
  if (Object.keys(fields).length) return { ok: false, fields };
  if (website && !/^https?:\/\//i.test(website)) website = `https://${website}`;
  // Update 41: nobody can pretend to be the SMB Circle team (Google, LinkedIn and Apple sign-ups too)
  const [nameTaken, bizTaken] = await Promise.all([protectedName(`${first} ${last}`), protectedName(business)]);
  if (nameTaken) return { ok: false, fields: { fn: `Names can’t include “${nameTaken}”, so nobody can pretend to be the SMB Circle team.` } };
  // Update 78: the team's own (verified) email addresses may use the protected names in a business name
  const teamOk = bizTaken ? await serviceClient()?.auth.admin.getUserById(userId).then((r) => !!r.data.user?.email_confirmed_at && isTeamEmail(r.data.user?.email)).catch(() => false) : false;
  if (bizTaken && !teamOk) return { ok: false, fields: { bn: `Business names can’t include “${bizTaken}”, so nobody can pretend to be the SMB Circle team. Part of the team? Join with your @canadiansme.ca email.` } };

  const saved = await saveMeta({
    first_name: first,
    last_name: last,
    full_name: `${first} ${last}`,
    business_name: business,
    website,
    province,
    terms_at: new Date().toISOString(),
    terms_version: POL_UPDATED,
    terms_wording: TERMS_WORDING,
    ...(input.newsletter ? { newsletter: "true", newsletter_wording: NEWSLETTER_WORDING } : {}),
  });
  if (!saved) return { ok: false, form: "We couldn’t save that. Try again in a moment." };
  await supabase.from("profiles").update({ full_name: `${first} ${last}`.slice(0, 80), ...(website ? { website } : {}) }).eq("id", userId);
  // the province fills the profile's location only when the member hasn't set one (new profiles store an empty location)
  await supabase.from("profiles").update({ location: province }).eq("id", userId).or("location.is.null,location.eq.");

  // the newsletter list is written only by the server, as at sign-up
  if (input.newsletter) {
    const admin = serviceClient();
    if (admin) {
      const { data: had } = await admin.from("newsletter_consents").select("user_id").eq("user_id", userId).maybeSingle();
      if (!had) await admin.from("newsletter_consents").insert({ user_id: userId, wording: NEWSLETTER_WORDING });
    }
    // Update 45: the newsletter switch in Settings starts on only for members who ticked the box
    await supabase.from("member_settings").upsert({ member_id: userId, alert_news: true }, { onConflict: "member_id" });
  }
  return { ok: true };
}
