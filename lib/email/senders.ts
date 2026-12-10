/**
 * The addresses SMB Circle sends from (Update 1). Each has its own job, so a burst of notifications
 * can never hurt delivery of sign-in and password emails. Set up SPF, DKIM and DMARC for the domain first.
 *
 * - hello: welcome, community, network, digests, events
 * - security: password reset, password changed, new sign-in, email changed
 * - billing: receipts, failed payments, renewals, cancellations
 * - business: business page reviews, approvals, quote requests
 * - community: group and blog approvals, report outcomes, content removal, Hub team alerts
 */
export type Sender = "hello" | "security" | "billing" | "business" | "community";

export const BRAND = "SMB Circle";

const DISPLAY: Record<Sender, string> = {
  hello: "SMB Circle",
  security: "SMB Circle Security",
  billing: "SMB Circle Billing",
  business: "SMB Circle Business",
  community: "SMB Circle Community Team",
};

export const SENDERS = Object.keys(DISPLAY) as Sender[];

/** The sending domain. Override with EMAIL_DOMAIN (for a staging domain, say). */
export function emailDomain() {
  return (process.env.EMAIL_DOMAIN ?? "smbcircle.com").trim().toLowerCase();
}

/**
 * Three addresses (Dec 10, SMB Circle on smbcircle.com):
 * - billing@: receipts, failed payments, renewals, cancellations; replies come back to billing@
 * - support@: sign-up, passwords, codes, notifications and every other email members get
 * - notifications@: the inbox the team reads, where replies, contact messages and team alerts land
 */
export function senderAddress(sender: Sender) {
  return `${sender === "billing" ? "billing" : "support"}@${emailDomain()}`;
}

/** "SMB Circle Security <support@smbcircle.com>" */
export function fromHeader(sender: Sender) {
  return `${DISPLAY[sender]} <${senderAddress(sender)}>`;
}

/** Where a reply should land: billing@ for billing emails, otherwise notifications@, the inbox the team reads. */
export function replyTo(sender?: Sender) {
  return `${sender === "billing" ? "billing" : "notifications"}@${emailDomain()}`;
}

/** The sender key for a catalogue line such as "SMB Circle Security <support@smbcircle.com>". */
export function senderFromCatalogue(line: string): Sender {
  // the display name decides ("SMB Circle Billing <billing@…>"); the address no longer names the sender
  const name = line.replace(/\s*<[^>]*>\s*$/, "").trim();
  const found = (Object.keys(DISPLAY) as Sender[]).find((k) => DISPLAY[k] === name);
  if (!found) throw new Error(`Unknown sender in catalogue: ${line}`);
  return found;
}
