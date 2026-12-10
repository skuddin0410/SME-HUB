/**
 * The app's screens use the website's own paths, so a link, a push or a shared URL opens the same place in either.
 * This keeps a website path safe to open in the app: our own host only, known screens only.
 */
const SCREENS: RegExp[] = [
  /^\/$/, /^\/feed$/, /^\/posts\/[0-9a-f-]{36}$/, /^\/businesses\/[a-z0-9-]{1,80}$/, /^\/businesses\/messages$/,
  /^\/members\/[0-9a-f-]{36}$/, /^\/groups\/[a-z0-9-]{1,80}$/, /^\/events$/, /^\/events\/[a-z0-9-]{1,100}$/,
  /^\/courses\/[a-z0-9-]{1,80}$/, /^\/courses\/[a-z0-9-]{1,80}\/learn\/[0-9a-f-]{36}$/, /^\/courses\/my-learning$/,
  /^\/messages$/, /^\/messages\/[0-9a-f-]{36}$/, /^\/notifications$/, /^\/network(\/connections)?$/, /^\/jobs$/, /^\/leads$/, /^\/leads\/[0-9a-z-]{1,64}$/, /^\/profile\/edit$/, /^\/c\/[a-z0-9][a-z0-9-]{1,59}$/, /^\/c\/[a-z0-9][a-z0-9-]{1,59}\/contact\.vcf$/, /^\/mycard$/,
];
const TAB: Record<string, string> = { "/": "/", "/feed": "/", "/courses/my-learning": "/learn", "/network/connections": "/network", "/mycard": "/card", "/leads": "/leads" };

export type AppTarget = { pathname: string; params: Record<string, string> };

/** A website path or URL -> the app screen to open, or null to open it in the browser instead. */
export function toAppTarget(input: string, host = "smbcircle.com"): AppTarget | null {
  let path = input.trim();
  const m = /^https?:\/\/([^/?#]+)(.*)$/i.exec(path);
  if (m) {
    const h = m[1].toLowerCase();
    if (h !== host && h !== `www.${host}`) return null;
    path = m[2] || "/";
  } else if (/^smehub:\/\//i.test(path)) {
    path = "/" + path.replace(/^smehub:\/\//i, "");
  }
  if (!path.startsWith("/")) return null;
  const [rawPath, query = ""] = path.split("#")[0].split("?");
  const pathname = rawPath.length > 1 ? rawPath.replace(/\/+$/, "") : rawPath;
  if (!SCREENS.some((r) => r.test(pathname))) return null;
  const params: Record<string, string> = {};
  for (const part of query.split("&")) {
    if (!part) continue;
    const [k, v = ""] = part.split("=");
    if (/^(with|i|tab)$/.test(k) && /^[0-9a-zA-Z-]{1,64}$/.test(decodeURIComponent(v))) params[k] = decodeURIComponent(v);
  }
  // the website card's "Save contact" link opens the card in the app and offers to save it
  const vcf = /^\/c\/([a-z0-9][a-z0-9-]{1,59})\/contact\.vcf$/.exec(pathname);
  if (vcf) return { pathname: `/c/${vcf[1]}`, params: { save: "1" } };
  // /messages?with=<member> opens that conversation
  if (pathname === "/messages" && params.with && /^[0-9a-f-]{36}$/.test(params.with)) return { pathname: `/messages/${params.with}`, params: {} };
  return { pathname: TAB[pathname] ?? pathname, params };
}

/** The website address of an app screen, for Share and "Open on the website". */
export function toWebUrl(pathname: string, site = "https://smbcircle.com") {
  return site.replace(/\/$/, "") + (pathname.startsWith("/") ? pathname : `/${pathname}`);
}
