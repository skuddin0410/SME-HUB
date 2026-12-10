/**
 * Private preview (Dec 10): while SITE_ACCESS_CODE is set (Amplify only, never in the repo), every page asks for
 * the code first. The right code leaves a 30-day cookie on that device. Delete the setting and redeploy to open the site.
 * Runs in the middleware (Web Crypto only).
 */
export const GATE_COOKIE = "smbc_access";
export const GATE_PATH = "/gate";
export const GATE_DAYS = 30;

export function gateCode(): string {
  return (process.env.SITE_ACCESS_CODE ?? "").trim();
}

/** The cookie holds a keyed hash of the code, never the code, so a new code signs everyone out of the preview. */
export async function gateToken(code: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(code), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode("smbc-access-v1"));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Same length and every character compared, so the time taken says nothing about how close a guess was. */
export function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * Left open: the code page itself; the CMS (cms.* has its own admin sign-in); everything under /api (Supabase's email
 * hook, scheduled jobs, Stripe, the mobile app); robots.txt (says "keep out" while the gate is on); and
 * /.well-known (the mobile app's link files).
 */
export function gateOpen(host: string | null, path: string): boolean {
  if ((host ?? "").toLowerCase().startsWith("cms.")) return true;
  if (path === GATE_PATH || path.startsWith("/api/") || path === "/robots.txt" || path.startsWith("/.well-known/")) return true;
  if (path === "/cms" || path.startsWith("/cms/")) return true;
  return false;
}

/** Only a path on this site: "/feed?x=1" yes, "//evil.example" or "https://…" no. */
export function safeNext(raw: string | null | undefined): string {
  const n = (raw ?? "").trim();
  if (!n.startsWith("/") || n.startsWith("//") || n.startsWith("/\\") || n.startsWith(GATE_PATH)) return "/";
  return n.slice(0, 2000);
}

/** null = let the request through; otherwise the gate address to send it to. */
export async function gateCheck(host: string | null, path: string, search: string, cookie: string | undefined): Promise<string | null> {
  const code = gateCode();
  if (!code || gateOpen(host, path)) return null;
  if (cookie && sameText(cookie, await gateToken(code))) return null;
  return `${GATE_PATH}?next=${encodeURIComponent(safeNext(path + search))}`;
}
