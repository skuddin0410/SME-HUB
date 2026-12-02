/**
 * Speed phase 3: which links may be loaded before the click (on hover, focus or touch).
 * A page loaded early runs its server code once and that copy is shown on the click, so a page that changes
 * something when it opens must never be loaded early: it would happen without a visit, and not on the real one.
 *   /notifications   marks every notification read
 *   /members/<id>    records a profile view
 *   /mycard          makes the member's card the first time
 *   /c/<handle>      counts a business-card open
 */
const NEVER = /^\/(notifications|mycard|members\/[^/]+|c\/[^/]+)(\/|$)/;
const OUTSIDE = /^\/(api|auth|cms|admin|_next)(\/|$)/;

/** The path (with its query) to load early, or null to leave the link alone. */
export function prefetchable(href: string, current: string): string | null {
  let url: URL;
  let here: URL;
  try {
    here = new URL(current);
    url = new URL(href, here);
  } catch {
    return null;
  }
  if (url.origin !== here.origin) return null;
  if (url.pathname === here.pathname && url.search === here.search) return null; // same page or a #section
  if (OUTSIDE.test(url.pathname) || NEVER.test(url.pathname)) return null;
  if (/\.[a-z0-9]{2,5}$/i.test(url.pathname)) return null; // files: .xml, .ics, .vcf, .pdf
  return url.pathname + url.search;
}
