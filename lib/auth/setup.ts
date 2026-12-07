import "server-only";
import { finishFor } from "@/lib/auth/finish";
import { isBreached, MAX_PASSWORD, passwordOk } from "@/lib/auth/password";
import { PROVINCES, provinceName } from "@/lib/auth/provinces";
import { hashSetupToken } from "@/lib/import/setup-token";
import { serviceClient } from "@/lib/supabase/service";

/**
 * Owners added by a bulk import set up their account from a one-time link (/auth/setup?t=…): they choose their own
 * password and accept the Terms (and, if they want, the newsletter). The link works once, within 14 days; only its
 * SHA-256 is in the database. Everything is checked before the link is used, and the link is released again if saving
 * fails, so a mistake never costs the owner their link. The token itself never reaches the database or a log.
 */
export const SETUP_EXPIRED = "This link has expired or was already used. Ask the SMB Circle team for a new one.";
const STRONGER = "Choose a stronger password. Follow the tips below.";
const BREACHED = "That password has appeared in a data breach. Choose another one.";
const SAVE_FAILED = "We couldn’t save your password. Try again in a minute.";

/** `province`: asked on the page only when the team added the business without one (CMS "Add a business"). */
export type SetupInput = { token: string; password: string; confirm: string; terms: boolean; newsletter: boolean; province?: string };
export type SetupResult = { ok: true; email: string } | { ok: false; error: string; field?: "password" | "confirm" | "terms" | "province" };
type Peeked = { user_id: string; email: string; full_name: string; ok: boolean; province: string };

async function peek(hash: string): Promise<Peeked | null> {
  const admin = serviceClient();
  if (!admin) return null;
  const { data } = await admin.rpc("setup_link_peek", { p_hash: hash });
  const row = (Array.isArray(data) ? data[0] : data) as Peeked | undefined;
  if (!row?.ok) return null;
  // an owner who has logged in another way (a password reset, or Google) already has their account: the link would
  // only let whoever holds it replace their password
  const { data: got } = await admin.auth.admin.getUserById(row.user_id);
  if (!got?.user || got.user.last_sign_in_at) return null;
  return { ...row, province: provinceName(String(got.user.user_metadata?.province ?? "")) };
}

/** For the page: who the link is for, or the expired message. */
export async function peekSetup(token: string): Promise<{ ok: true; first: string; email: string; needsProvince: boolean } | { ok: false; error: string }> {
  const hash = hashSetupToken(String(token ?? ""));
  const row = hash ? await peek(hash) : null;
  if (!row) return { ok: false, error: SETUP_EXPIRED };
  return { ok: true, first: row.full_name.split(" ")[0] ?? "", email: row.email, needsProvince: !PROVINCES.includes(row.province) };
}

/** `rate(key, max)` counts one try per call and says whether it's still allowed (rate_hit, one-hour window). */
export async function setUpFor(input: SetupInput, ip: string, rate: (key: string, max: number) => Promise<boolean>): Promise<SetupResult> {
  if (!(await rate(`setup:${ip}`, 20))) return { ok: false, error: "Too many tries. Wait an hour, then try again." };
  const hash = hashSetupToken(String(input.token ?? ""));
  if (!hash) return { ok: false, error: SETUP_EXPIRED };
  const admin = serviceClient();
  if (!admin) return { ok: false, error: "Account set-up isn’t available right now. Try again later." };
  const row = await peek(hash);
  if (!row) return { ok: false, error: SETUP_EXPIRED };

  const pw = String(input.password ?? "");
  if (!pw) return { ok: false, error: "Choose a password.", field: "password" };
  if (!passwordOk(pw, row.email) || pw.length > MAX_PASSWORD) return { ok: false, error: STRONGER, field: "password" };
  if (pw !== String(input.confirm ?? "")) return { ok: false, error: input.confirm ? "The passwords don’t match." : "Type your password again.", field: "confirm" };
  // the team may have added the business without a province: the owner chooses it here (finishFor needs one)
  const province = PROVINCES.includes(row.province) ? row.province : provinceName(String(input.province ?? ""));
  if (!PROVINCES.includes(province)) return { ok: false, error: "Choose your province or territory.", field: "province" };
  if (!input.terms) return { ok: false, error: "Please tick the box to agree to the Terms and Community guidelines.", field: "terms" };
  if (await isBreached(pw)) return { ok: false, error: BREACHED, field: "password" };

  // the one atomic step: from here the link is spent, unless we release it below
  const { data: used } = await admin.rpc("setup_link_use", { p_hash: hash });
  const userId = typeof used === "string" ? used : null;
  if (!userId) return { ok: false, error: SETUP_EXPIRED };
  const release = () => admin.rpc("setup_link_unuse", { p_hash: hash });

  const { data: got } = await admin.auth.admin.getUserById(userId);
  let meta = { ...((got?.user?.user_metadata ?? {}) as Record<string, unknown>) };
  const str = (k: string) => String(meta[k] ?? "");
  const finished = await finishFor(
    admin,
    userId,
    { first: str("first_name"), last: str("last_name"), business: str("business_name"), website: str("website"), province, terms: true, newsletter: !!input.newsletter },
    async (data) => {
      meta = { ...meta, ...data };
      return !(await admin.auth.admin.updateUserById(userId, { user_metadata: meta })).error;
    },
  );
  if (!finished.ok) {
    await release();
    console.error("setup: profile not finished", { user: userId });
    // say what's wrong when finishFor said it (for example a protected name), otherwise the general message
    const why = Object.values(finished.fields ?? {})[0] ?? finished.form;
    return { ok: false, error: why ? `${why} Ask the SMB Circle team for help.` : "We couldn’t finish setting up your account. Ask the SMB Circle team for help." };
  }

  const { error } = await admin.auth.admin.updateUserById(userId, { password: pw });
  if (error) {
    await release();
    if (/weak|pwned|leaked/i.test(error.message)) return { ok: false, error: BREACHED, field: "password" };
    return { ok: false, error: SAVE_FAILED, field: "password" };
  }
  return { ok: true, email: got?.user?.email ?? row.email };
}
