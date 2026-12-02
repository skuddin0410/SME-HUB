/**
 * What a click on a Hub link does while the next page loads (components/nav-pending.tsx).
 *   "page"  another page: its loading shape is drawn at once (as before)
 *   "same"  a tab or filter on the page already open (only the query changes): the page stays on screen and only the
 *           tapped link reacts, so switching a tab no longer swaps the whole page out and back (speed card, 2 Dec)
 *   null    the same address, a #section, another site, or an area with its own loading (api, auth, admin, cms)
 */
export function navKind(href: string, current: string): "page" | "same" | null {
  let url: URL;
  let here: URL;
  try {
    here = new URL(current);
    url = new URL(href, here);
  } catch {
    return null;
  }
  if (url.origin !== here.origin) return null;
  if (url.pathname === here.pathname && url.search === here.search) return null;
  if (/^\/(api|auth|admin|cms)\b/.test(url.pathname)) return null;
  return url.pathname === here.pathname ? "same" : "page";
}
