/** Update 61: Verifications. Free and personal email services can't prove where someone works. */
const FREE = new Set([
  "gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "hotmail.ca", "live.com", "live.ca", "msn.com", "yahoo.com", "yahoo.ca",
  "icloud.com", "me.com", "mac.com", "aol.com", "proton.me", "protonmail.com", "gmx.com", "gmx.net", "mail.com", "zoho.com", "yandex.com",
  "rogers.com", "bell.net", "sympatico.ca", "shaw.ca", "telus.net", "videotron.ca", "cogeco.ca", "sasktel.net", "eastlink.ca", "hushmail.com", "fastmail.com",
]);

export function workDomain(email: string): string | null {
  const m = /^[^@\s]+@([a-z0-9.-]+\.[a-z]{2,})$/i.exec(email.trim());
  if (!m) return null;
  const d = m[1].toLowerCase();
  return FREE.has(d) ? null : d;
}
export const isFreeEmail = (email: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim()) && workDomain(email) === null;
