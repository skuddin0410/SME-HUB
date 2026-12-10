"use server";

import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/hub";
import { serviceClient } from "@/lib/supabase/service";
import { siteOrigin } from "@/lib/auth/site";
import { spaced } from "@/lib/auth/device-gate";
import { sendEmail } from "@/lib/email/send";
import { commonVars, renderEmail } from "@/lib/email/render";
import { workDomain } from "@/lib/work-email";

/** Update 61: Settings › Verifications. A member proves a work email; the profile then shows "Verified · domain". */
type R = { ok: true; verified?: { domain: string; at: string }; sent?: string } | { ok: false; error: string };
const NOT_READY: R = { ok: false, error: "Verifications are almost ready. Please try again soon." };
const sha = (member: string, code: string) => createHash("sha256").update(`${member}:${code}`).digest("hex");

async function grant(member: string, domain: string): Promise<R> {
  const admin = serviceClient();
  if (!admin) return NOT_READY;
  const at = new Date().toISOString();
  const { error } = await admin.from("work_verifications").upsert({ member_id: member, domain, verified_at: at }, { onConflict: "member_id" });
  if (error) return NOT_READY;
  await admin.from("work_email_codes").delete().eq("member_id", member);
  revalidatePath(`/members/${member}`);
  revalidatePath("/settings");
  return { ok: true, verified: { domain, at } };
}

/** Sends a 6-digit code to the work email, or verifies at once when it's the member's own confirmed sign-in email. */
export async function startWorkVerification(email: string): Promise<R> {
  const { supabase, userId } = await requireUser();
  const e = email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) || e.length > 254) return { ok: false, error: "Please enter a full email address." };
  const domain = workDomain(e);
  if (!domain) return { ok: false, error: "Use your business email (for example you@yourbusiness.ca). Gmail, Outlook and other personal email can’t show where you work." };
  const { data: auth } = await supabase.auth.getUser();
  const u = auth.user;
  if (u?.email?.toLowerCase() === e && u.email_confirmed_at) return grant(userId, domain);

  const admin = serviceClient();
  if (!admin) return NOT_READY;
  const { data: allowed } = await supabase.rpc("rate_hit", { p_key: `workverify:${userId}`, p_max: 5, p_window: "1 hour" });
  if (allowed === false) return { ok: false, error: "That’s a lot of codes in a short time. Please wait an hour and try again." };
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const { error } = await admin.from("work_email_codes").upsert(
    { member_id: userId, email: e, code_hash: sha(userId, code), expires_at: new Date(Date.now() + 15 * 60_000).toISOString(), tries: 0 },
    { onConflict: "member_id" },
  );
  if (error) return NOT_READY;
  const h = await headers();
  const site = siteOrigin(h, `https://${h.get("host") ?? "smbcircle.com"}/`);
  try {
    const first = String((u?.user_metadata as Record<string, unknown> | undefined)?.first_name ?? "") || null;
    const message = await renderEmail("verify-work-email", { ...commonVars(site, first), email: e, verify_code: spaced(code), work_email: e, work_domain: domain });
    await sendEmail({ to: e, ...message });
  } catch (err) {
    console.error("verify-work-email:", (err as Error).message);
    return { ok: false, error: "We couldn’t send the code. Check the address and try again." };
  }
  return { ok: true, sent: e };
}

export async function confirmWorkVerification(code: string): Promise<R> {
  const { userId } = await requireUser();
  const admin = serviceClient();
  if (!admin) return NOT_READY;
  const c = code.replace(/\D/g, "");
  if (c.length !== 6) return { ok: false, error: "Enter the 6-digit code from the email." };
  const { data } = await admin.from("work_email_codes").select("email, code_hash, expires_at, tries").eq("member_id", userId).maybeSingle();
  const row = data as { email: string; code_hash: string; expires_at: string; tries: number } | null;
  if (!row) return { ok: false, error: "Send yourself a new code first." };
  if (Date.parse(row.expires_at) < Date.now() || row.tries >= 5) {
    await admin.from("work_email_codes").delete().eq("member_id", userId);
    return { ok: false, error: "That code has expired. Send a new one." };
  }
  const a = Buffer.from(sha(userId, c));
  const b = Buffer.from(row.code_hash);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    await admin.from("work_email_codes").update({ tries: row.tries + 1 }).eq("member_id", userId);
    return { ok: false, error: `That code isn’t right. ${Math.max(0, 4 - row.tries)} tries left.` };
  }
  const domain = workDomain(row.email);
  return domain ? grant(userId, domain) : { ok: false, error: "Use your business email." };
}

export async function removeWorkVerification(): Promise<R> {
  const { userId } = await requireUser();
  const admin = serviceClient();
  if (!admin) return NOT_READY;
  const { error } = await admin.from("work_verifications").delete().eq("member_id", userId);
  if (error) return NOT_READY;
  revalidatePath(`/members/${userId}`);
  return { ok: true };
}
