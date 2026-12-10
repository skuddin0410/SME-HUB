/** Settings that differ per environment. Set them in .env (see .env.example) or in EAS environment variables. */
export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_KEY = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
/** The website, for pages the app hands over to it (sign-up, password reset, checkout of paid events). */
export const SITE_URL = (process.env.EXPO_PUBLIC_SITE_URL || "https://smbcircle.com").replace(/\/$/, "");
export const CONFIGURED = Boolean(SUPABASE_URL && SUPABASE_KEY);
