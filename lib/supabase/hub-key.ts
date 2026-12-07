import "server-only";

/**
 * The SMB Circle website server's pass for the database (migration 0100). The database stores only its SHA-256, and
 * accepts posts, comments, reactions, reviews and stories, and business contact details, only from requests
 * that carry it. The key lives only in AWS Amplify (HUB_SERVER_KEY), never in the code or the browser.
 * Not used for the mobile API (lib/auth/bearer.ts): those requests act as the app, with the member's own token.
 */
export function hubServerHeaders(): Record<string, string> {
  const key = process.env.HUB_SERVER_KEY;
  return key && key.length >= 32 ? { "x-hub-server": key } : {};
}
