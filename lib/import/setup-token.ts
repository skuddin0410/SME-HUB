import { createHash, randomBytes } from "node:crypto";

/**
 * One-time set-up links for imported owners. The token is 32 random bytes (43 base64url characters) and is only ever
 * shown in the link; the database keeps its SHA-256, so a database read never yields a working link.
 */
export const SETUP_DAYS = 14;

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export function newSetupToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: sha256(token) };
}

/** The stored hash for a token from a link, or null when it can't be one of ours (wrong length or characters). */
export function hashSetupToken(token: string): string | null {
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? sha256(token) : null;
}

export function setupUrl(site: string, token: string): string {
  return `${site.replace(/\/+$/, "")}/auth/setup?t=${encodeURIComponent(token)}`;
}
