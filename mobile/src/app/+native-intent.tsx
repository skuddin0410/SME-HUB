import { toAppTarget } from "@/lib/links";

/**
 * Links that open the app (smbcircle.com links, QR codes, notifications) go through the same list as everything else
 * (lib/links.ts): a website page the app has opens that screen; the website card's "Save contact" link opens the
 * card and offers to save it. Anything else is left as it was.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    const target = toAppTarget(path);
    if (!target) return path;
    const q = new URLSearchParams(target.params).toString();
    return q ? `${target.pathname}?${q}` : target.pathname;
  } catch {
    return path;
  }
}
