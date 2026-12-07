/**
 * Update 62 (review item 9): when SMB Circle is redeployed while a page is open, the page's server actions no longer
 * exist and Next.js throws "Server Action … was not found on the server". Members never see that text.
 */
export function isStaleAction(e: unknown): boolean {
  const m = e instanceof Error ? e.message : String(e ?? "");
  return /Server Action .* was not found|failed-to-find-server-action|UnrecognizedActionError/i.test(m);
}
export const STALE_TEXT = "SMB Circle was updated while this page was open.";
/** A member-friendly message for any thrown error (never technical text). */
export function friendlyError(e: unknown, fallback: string): string {
  return isStaleAction(e) ? `${STALE_TEXT} Please refresh the page.` : fallback;
}
