import type { User } from "@supabase/supabase-js";
import * as AppleAuthentication from "expo-apple-authentication";
import * as Crypto from "expo-crypto";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { Platform } from "react-native";
import { SITE_URL, SUPABASE_KEY, SUPABASE_URL } from "./config";
import { supabase } from "./supabase";

/**
 * Google, LinkedIn and Apple sign-in, on the same Supabase account as smbcircle.com.
 * - Google and LinkedIn open in the phone's secure sign-in sheet and come back to smehub://auth/callback with a
 *   one-time code (PKCE), which is traded for a session here. No secret is ever in the app.
 * - Apple uses the iPhone's own Sign in with Apple, then Supabase checks Apple's signed token (with a one-time nonce).
 * Afterwards the website runs the same steps as its own sign-in (real name and photo, the welcome email once).
 */
export type Provider = "google" | "linkedin_oidc" | "apple";
export type SocialResult = { ok: true; user: User } | { ok: false; cancelled?: boolean; error?: string };

/** Where Google and LinkedIn send the member back (add it to Supabase → Authentication → URL Configuration). */
export const AUTH_RETURN = Linking.createURL("auth/callback");

/** Which sign-in providers are switched on in Supabase (the same check as the website's buttons). */
export async function enabledProviders(): Promise<Record<Provider, boolean>> {
  const none = { google: false, linkedin_oidc: false, apple: false };
  if (!SUPABASE_URL || !SUPABASE_KEY) return none;
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_KEY } });
    const s = (await res.json()) as { external?: Record<string, boolean> };
    const apple = Platform.OS === "ios" && !!s.external?.apple && (await AppleAuthentication.isAvailableAsync().catch(() => false));
    // Apple's rule (App Review 4.8): an iPhone app that offers Google or LinkedIn must offer Sign in with Apple too
    const others = Platform.OS !== "ios" || apple;
    return { google: others && !!s.external?.google, linkedin_oidc: others && !!s.external?.linkedin_oidc, apple };
  } catch {
    return none;
  }
}

// a code can arrive twice on Android (the sign-in sheet and the app link); it is traded only once
const trading = new Map<string, Promise<SocialResult>>();

/** Trades the code in a smehub://auth/callback link for a session. Safe to call more than once for the same link. */
export function completeFromUrl(url: string): Promise<SocialResult> {
  const { queryParams } = Linking.parse(url);
  const code = typeof queryParams?.code === "string" ? queryParams.code : "";
  if (!code) {
    const desc = typeof queryParams?.error_description === "string" ? queryParams.error_description : "";
    return Promise.resolve({ ok: false, cancelled: !desc, error: desc || undefined });
  }
  let p = trading.get(code);
  if (!p) {
    p = supabase.auth.exchangeCodeForSession(code).then(async ({ data, error }) => {
      if (error || !data.user) {
        // the other copy of the link may already have signed in
        const { data: s } = await supabase.auth.getSession();
        return s.session ? ({ ok: true, user: s.session.user } as const) : ({ ok: false, error: error?.message } as const);
      }
      return { ok: true, user: data.user } as const;
    });
    trading.set(code, p);
  }
  return p;
}

/** Google or LinkedIn, in the secure sign-in sheet. */
export async function signInWithBrowser(provider: "google" | "linkedin_oidc"): Promise<SocialResult> {
  const { data, error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: AUTH_RETURN, skipBrowserRedirect: true } });
  if (error || !data.url) return { ok: false, error: error?.message };
  const res = await WebBrowser.openAuthSessionAsync(data.url, AUTH_RETURN);
  if (res.type !== "success") return { ok: false, cancelled: true };
  return completeFromUrl(res.url);
}

/** Sign in with Apple (iPhone). Apple gives the name only the first time, so it is saved to the account then. */
export async function signInWithApple(): Promise<SocialResult> {
  const raw = Crypto.randomUUID() + Crypto.randomUUID();
  const hashed = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, raw);
  let cred: AppleAuthentication.AppleAuthenticationCredential;
  try {
    cred = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
      nonce: hashed,
    });
  } catch (e) {
    return (e as { code?: string }).code === "ERR_REQUEST_CANCELED" ? { ok: false, cancelled: true } : { ok: false, error: (e as Error).message };
  }
  if (!cred.identityToken) return { ok: false, error: "no token" };
  const { data, error } = await supabase.auth.signInWithIdToken({ provider: "apple", token: cred.identityToken, nonce: raw });
  if (error || !data.user) return { ok: false, error: error?.message };
  const given = cred.fullName?.givenName?.trim() ?? "";
  const family = cred.fullName?.familyName?.trim() ?? "";
  if (given || family) {
    const { data: up } = await supabase.auth.updateUser({ data: { given_name: given, family_name: family, full_name: `${given} ${family}`.trim() } });
    if (up.user) return { ok: true, user: up.user };
  }
  return { ok: true, user: data.user };
}

const SOCIAL = ["google", "linkedin_oidc", "apple"];
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** The same rule as the website (lib/auth/oauth-profile.ts): social members give the sign-up form's details once. */
export function needsFinish(user: User | null | undefined): boolean {
  if (!user) return false;
  const providers = (user.app_metadata?.providers as string[] | undefined) ?? [user.app_metadata?.provider as string];
  const m = user.user_metadata ?? {};
  return providers.some((p) => SOCIAL.includes(p)) && !(m.business_name && m.province && m.terms_at);
}

/** What "Finish your profile" starts with: the provider's name and the member's email. */
export function finishStart(user: User) {
  const m = user.user_metadata ?? {};
  const name = (str(m.full_name) || str(m.name) || `${str(m.given_name)} ${str(m.family_name)}`.trim()).slice(0, 80);
  const providers = (user.app_metadata?.providers as string[] | undefined) ?? [user.app_metadata?.provider as string];
  return {
    via: providers.includes("linkedin_oidc") ? "LinkedIn" : providers.includes("apple") ? "Apple" : "Google",
    email: user.email ?? "",
    first: String(m.first_name || m.given_name || name.split(" ")[0] || "").slice(0, 40),
    last: String(m.last_name || m.family_name || name.split(" ").slice(1).join(" ") || "").slice(0, 40),
    website: str(m.website).slice(0, 200),
  };
}

async function token() {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? "";
}

/** The website's after-sign-in steps (real name and photo, the welcome email once). Never blocks sign-in. */
export async function afterSignIn(): Promise<void> {
  try {
    const t = await token();
    if (t) await fetch(`${SITE_URL}/api/mobile/auth/after`, { method: "POST", headers: { Authorization: `Bearer ${t}` } });
  } catch {
    // the member is signed in either way; the website repeats these steps the next time they sign in there
  }
}

export type FinishInput = { first: string; last: string; business: string; website: string; province: string; terms: boolean; newsletter: boolean };
export type FinishReply = { ok: true } | { ok: false; fields?: Record<string, string>; form?: string };

/** Saves "Finish your profile" on the website's server (the same checks as the website form). */
export async function finishProfile(input: FinishInput): Promise<FinishReply> {
  try {
    const res = await fetch(`${SITE_URL}/api/mobile/auth/finish`, {
      method: "POST",
      headers: { Authorization: `Bearer ${await token()}`, "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    const reply = (await res.json()) as FinishReply;
    // the new details are in the account, so fetch a fresh session that carries them
    if (reply.ok) await supabase.auth.refreshSession();
    return reply;
  } catch {
    return { ok: false };
  }
}

export const PROVINCES = ["Alberta", "British Columbia", "Manitoba", "New Brunswick", "Newfoundland and Labrador", "Northwest Territories", "Nova Scotia", "Nunavut", "Ontario", "Prince Edward Island", "Quebec", "Saskatchewan", "Yukon"];
