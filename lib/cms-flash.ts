/**
 * Errors from the CMS's older actions (members, posts, groups, businesses…). A server action that throws has its message
 * hidden in production, and the whole page is swapped for an error box. Instead the action sends the admin back to the
 * page they were on with the message in `?cmserr=`, and a banner at the top of the CMS shows it.
 */
export const FLASH_PARAM = "cmserr";
/** Dec 9 (SK): a done message ("3 members suspended.") goes in ?cmsok= and shows in green. */
export const FLASH_OK_PARAM = "cmsok";
/** Dec 9 (SK): the trash batch the "Undo" button puts back. */
export const UNDO_PARAM = "cmsundo";

/** A CMS path (/cms/…) with a done message: for actions that send the admin to another page. */
export function flashPath(path: string, message: string): string {
  const u = new URL(path.startsWith("/") ? path : "/cms", "http://cms.local");
  u.searchParams.set(FLASH_OK_PARAM, message.replace(/\s+/g, " ").trim().slice(0, FLASH_MAX));
  return u.pathname + u.search;
}
export const FLASH_MAX = 240;

/** The page to go back to, with the message added: only the path and query of the referer, and only if it is on this host. */
export function flashUrl(referer: string | null | undefined, host: string | null | undefined, message: string, tone: "error" | "ok" = "error"): string {
  let path = "/cms";
  try {
    if (referer) {
      const u = new URL(referer);
      if (!host || u.host === host) path = u.pathname + u.search;
    }
  } catch {
    /* no usable referer: go to the CMS home */
  }
  const u = new URL(path, "http://cms.local");
  u.searchParams.delete(FLASH_PARAM);
  u.searchParams.delete(FLASH_OK_PARAM);
  u.searchParams.delete(UNDO_PARAM);
  u.searchParams.set(tone === "ok" ? FLASH_OK_PARAM : FLASH_PARAM, message.replace(/\s+/g, " ").trim().slice(0, FLASH_MAX));
  return u.pathname + u.search;
}

/** A database refusal, in words the team can act on. */
export function friendlyDbError(error: { code?: string; message: string }): string {
  if (error.code === "42501" || /row-level security|permission denied/i.test(error.message)) return "Only the SMB Circle team can do this.";
  if (error.code === "23503") return "This is still used elsewhere, so it can't be removed.";
  if (error.code === "23505") return "That already exists.";
  if (error.code === "23514") return "One of the values isn't allowed here. Check the lengths and choices.";
  // messages written on purpose inside the database (raise exception) are safe to show
  if (error.code === "P0001" && error.message.length <= FLASH_MAX) return error.message;
  return "Couldn't save. Try again in a moment.";
}
