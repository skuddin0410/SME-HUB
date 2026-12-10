/**
 * The SMB Circle business card, copied from the website (lib/business-card.ts) so the app shows exactly the same card:
 * four styles, the same fields, and a QR code that holds only the card's link (never a phone number or email).
 */
import QRCode from "qrcode";

export type CardStyle = "classic" | "midnight" | "maple" | "minimal";
export type CardTheme = { n: string; bg: string; g: string; ink: string; sub: string; acc: string; stripe?: boolean; qrbg: string; dark: boolean; ring: string };
export const CARD_STYLES: Record<CardStyle, CardTheme> = {
  classic: { n: "Classic", bg: "#FFFFFF", g: "", ink: "#0F172A", sub: "#475569", acc: "#B3241A", stripe: true, qrbg: "#FFFFFF", dark: false, ring: "#E2E8F0" },
  midnight: { n: "Midnight", bg: "#0F172A", g: "#1E3A5F", ink: "#FFFFFF", sub: "#CBD5E1", acc: "#FCA5A5", qrbg: "#FFFFFF", dark: true, ring: "rgba(255,255,255,.85)" },
  maple: { n: "Maple", bg: "#B3241A", g: "#7F1D1D", ink: "#FFFFFF", sub: "#FDE2DF", acc: "#FDE68A", qrbg: "#FFFFFF", dark: true, ring: "rgba(255,255,255,.85)" },
  minimal: { n: "Minimal", bg: "#F4F1EC", g: "", ink: "#111111", sub: "#555555", acc: "#111111", qrbg: "#F4F1EC", dark: false, ring: "#FFFFFF" },
};
export const STYLE_KEYS = Object.keys(CARD_STYLES) as CardStyle[];
export const CARD_FIELDS = ["title", "business", "city", "phone", "email", "website"] as const;
export type CardField = (typeof CARD_FIELDS)[number];

/** What a card shows: only the fields that are switched on are present. */
export type CardData = { handle: string; name: string; avatar?: string | null; style: CardStyle; title?: string; business?: string; city?: string; phone?: string; email?: string; website?: string };

const host = (site: string) => site.replace(/^https?:\/\//, "").replace(/\/$/, "");
export const cardLink = (handle: string, site: string) => `${host(site)}/c/${handle}`;
export const cardUrl = (handle: string, site: string, src?: "qr" | "link") => `https://${cardLink(handle, site)}${src ? `?s=${src}` : ""}`;
export const contactUrl = (handle: string, site: string) => `https://${cardLink(handle, site)}/contact.vcf`;
export const bizLine = (d: Pick<CardData, "business" | "city">) => [d.business, d.city].filter(Boolean).join(" · ");
export const initials = (n: string) => n.split(/\s+/).map((w) => w[0] ?? "").join("").slice(0, 2).toUpperCase();

/** The QR squares for the card link (error correction M, the same as the website's card). */
export function qrModules(url: string): boolean[][] {
  const q = QRCode.create(url, { errorCorrectionLevel: "M" });
  const n = q.modules.size;
  return Array.from({ length: n }, (_, y) => Array.from({ length: n }, (_, x) => Boolean(q.modules.get(y, x))));
}
/** The QR as one SVG path, `quiet` squares of light border around it. */
export function qrPath(m: boolean[][], quiet = 2) {
  let d = "";
  for (let y = 0; y < m.length; y++) {
    let x = 0;
    while (x < m.length) {
      if (m[y][x]) { const s = x; while (x < m.length && m[y][x]) x++; d += `M${s + quiet} ${y + quiet}h${x - s}v1h-${x - s}z`; } else x++;
    }
  }
  return { d, size: m.length + quiet * 2 };
}

/**
 * Reads a scanned QR code. Only SMB Circle card links are opened inside the app (smbcircle.com or this build's own site,
 * any www. or test. in front), so a code that points somewhere else is never followed blindly.
 */
export function handleFromScan(text: string, site: string): string | null {
  const s = text.trim();
  const own = host(site).replace(/^(www|test)\./, "").replace(/\./g, "\\.");
  const m = new RegExp(`^https?://(?:(?:www|test)\\.)?(?:smehub\\.ca|${own})/c/([a-z0-9][a-z0-9-]{1,59})/?(?:[?#].*)?$`, "i").exec(s);
  return m ? m[1].toLowerCase() : null;
}

/** The card row the member edits (same columns and checks as the website's saveCard). */
export type CardSettings = {
  style: CardStyle; show_title: boolean; show_business: boolean; show_city: boolean; show_phone: boolean; show_email: boolean; show_website: boolean;
  title: string | null; phone: string | null; email: string | null; website: string | null; searchable: boolean; active: boolean;
};
export function checkCardPatch(p: Partial<CardSettings>): string | null {
  if (p.style !== undefined && !STYLE_KEYS.includes(p.style)) return "Choose one of the styles.";
  if (p.phone && !/^[0-9+()\-. ]{7,25}$/.test(p.phone.trim())) return "That phone number doesn’t look right.";
  if (p.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(p.email.trim())) return "That email doesn’t look right.";
  if (p.website && /[\s<>"]/.test(p.website.trim())) return "That website doesn’t look right.";
  return null;
}
