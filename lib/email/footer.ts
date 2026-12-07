/**
 * The footer every email shares (Nov 29, Update 60): who it was sent to, why, help and privacy links, the app store buttons, the
 * logo and CanadianSME's address. The templates hold markers that are filled in here, right before sending, so every
 * email gets them whichever code sent it. Pure function: no server imports, so it can be tested directly.
 */
export type FooterInput = { to?: string | null; year?: number; appStore?: string | null; playStore?: string | null };

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const httpsOnly = (u: string | null | undefined) => (u && /^https:\/\/[^\s"'<>]+$/i.test(u) ? u : null);

export function finishFooter(html: string, text: string, f: FooterInput): { html: string; text: string } {
  const year = String(f.year ?? new Date().getFullYear());
  const to = f.to && /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(f.to) ? f.to : null;
  const app = httpsOnly(f.appStore);
  const play = httpsOnly(f.playStore);
  const apps = !!(app && play); // both stores, or neither (only the older footer has the buttons)

  // Update 60 footer: "This email was intended for <name>"; with no name, the address it was sent to
  let h = html.replace(/__RECIPIENT__/g, to ? esc(to) : "you").replace(/%%YEAR%%/g, year);
  h = to ? h.replace(/<!--TO-->|<!--\/TO-->/g, "").replace(/%%RECIPIENT%%/g, esc(to)) : h.replace(/<!--TO-->[\s\S]*?<!--\/TO-->\n?/g, "");
  h = apps
    ? h.replace(/<!--APPS-->|<!--\/APPS-->/g, "").replace(/__APP_STORE_URL__/g, esc(app!)).replace(/__PLAY_STORE_URL__/g, esc(play!))
    : h.replace(/<!--APPS-->[\s\S]*?<!--\/APPS-->\n?/g, "");

  const t = text
    .replace(/__RECIPIENT__/g, to ?? "you")
    .replace(/%%YEAR%%/g, year)
    .replace(/%%TO_TEXT%%/g, to ? `This email was sent to ${to}.\n` : "")
    .replace(/%%APPS_TEXT%%/g, apps ? `Get the SMB Circle app: App Store ${app} · Google Play ${play}\n` : "");
  return { html: h, text: t };
}
