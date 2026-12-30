/**
 * True until a member who joined with Google, LinkedIn or Apple has given what the sign-up form asks for
 * (business name, province, the Terms). Pure, so the server pages, the hub shell and tests share one rule.
 * Works on a Supabase user or on the claims of its access token (both carry app_metadata and user_metadata).
 */
const SOCIAL = ["google", "linkedin_oidc", "apple"];

type Meta = Record<string, unknown> | null | undefined;

export function needsFinishMeta(app: Meta, user: Meta): boolean {
  const providers = (app?.providers as string[] | undefined) ?? [app?.provider as string];
  if (!providers.some((p) => SOCIAL.includes(p))) return false;
  const m = user ?? {};
  return !(m.business_name && m.province && m.terms_at);
}
