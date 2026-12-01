/**
 * Errors a member should never see as "That did not work", because reloading fixes them: a new version was
 * deployed while the tab was open, so an old page calls a server action or loads a page piece the new version
 * no longer has. A dropped connection is NOT fixed quietly: the save really failed, and the member must know
 * ("Nothing was saved. Try again").
 * Pure helpers, no React, so they can be unit-tested.
 */
const SKEW = /was not found on the server|Server action not found|failed-to-find-server-action|UnrecognizedActionError|ChunkLoadError|Loading chunk|Loading CSS chunk|Failed to fetch dynamically imported module|An unexpected response was received from the server/i;
export type Recovery = "reload" | null;

/** What to do with an error caught by an error page: reload to the new version, or show it. */
export function recoveryFor(e: { name?: string; message?: string; digest?: string } | null | undefined): Recovery {
  if (!e) return null;
  const text = `${e.name ?? ""} ${e.message ?? ""}`;
  return SKEW.test(text) ? "reload" : null;
}

/** At most one automatic reload per page per 30 seconds, so a real fault can never loop. */
export const RELOAD_KEY = "smehub.autoReload";
export function mayReload(path: string, now: number, last: string | null): boolean {
  if (!last) return true;
  const [p, t] = last.split("|");
  return p !== path || now - Number(t) > 30_000;
}
