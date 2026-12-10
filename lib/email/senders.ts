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
  return (process.env.EMAIL_DOMAIN || "smbcircle.com").trim().toLowerCase();
}

/**
 * One address for now (Dec 10): support@ sends every email and receives every reply. Each sender keeps its own
 * display name, so billing@ or another address can come back later by changing these two functions.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- callers still say which sender
export function senderAddress(_sender: Sender) {
  return `support@${emailDomain()}`;
}

/** "SMB Circle Security <support@smbcircle.com>" */
export function fromHeader(sender: Sender) {
  return `${DISPLAY[sender]} <${senderAddress(sender)}>`;
}

/** Where a reply should land: support@, the inbox the team reads. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- kept so a sender can have its own reply address later
export function replyTo(_sender?: Sender) {
  return `support@${emailDomain()}`;
}

/** The sender key for a catalogue line such as "SMB Circle Security <support@smbcircle.com>". */
export function senderFromCatalogue(line: string): Sender {
  // the display name decides ("SMB Circle Billing <billing@…>"); the address no longer names the sender
  const name = line.replace(/\s*<[^>]*>\s*$/, "").trim();
  const found = (Object.keys(DISPLAY) as Sender[]).find((k) => DISPLAY[k] === name);
  if (!found) throw new Error(`Unknown sender in catalogue: ${line}`);
  return found;
}
