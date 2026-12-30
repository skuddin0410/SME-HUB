/** AI helpers (demo). The rules here stand in for the AI, so the screens can be tried without a server or any running cost. */
export type HelperId = "quotes" | "inbox" | "calls" | "billing" | "suppliers" | "savings" | "reviews" | "followups";
export const HELPERS: { id: HelperId; name: string; short: string; line: string; ic: string; tone: string; plan: string }[] = [
  { id: "quotes", name: "Ask once, get three quotes", short: "Get 3 quotes", line: "Say what you need. Three Canadian sellers reply.", ic: "send", tone: "red", plan: "Free for buyers" },
  { id: "inbox", name: "Lead inbox", short: "Lead inbox", line: "Every customer in one list, with a reply ready.", ic: "msg", tone: "blue", plan: "Basic free, full in Plus" },
  { id: "followups", name: "Follow-ups", short: "Follow-ups", line: "Reminds you on days 2, 5 and 10.", ic: "cal2", tone: "violet", plan: "Plus" },
  { id: "calls", name: "Missed-call text", short: "Missed calls", line: "Texts the caller when you can’t answer.", ic: "phone", tone: "yellow", plan: "Plus, with limits" },
  { id: "billing", name: "Quotes and payment reminders", short: "Quote and bill", line: "A quote in one minute, and polite reminders.", ic: "coin", tone: "green", plan: "Plus" },
  { id: "suppliers", name: "Buy Canadian match", short: "Buy Canadian", line: "Find who makes it in Canada.", ic: "flag", tone: "red", plan: "Free search" },
  { id: "savings", name: "Member savings", short: "Savings", line: "See what discounts could save you in a year.", ic: "pie", tone: "orange", plan: "Plus" },
  { id: "reviews", name: "Review helper", short: "Reviews", line: "Ask every customer, and reply well.", ic: "spark", tone: "teal", plan: "Plus" },
];

const CATS: [RegExp, string, number][] = [
  [/box|packag|label|bag/i, "Packaging", 1.9], [/print|banner|flyer|card|sign/i, "Printing", 0.6], [/cater|lunch|food|tray/i, "Catering", 22],
  [/book ?keep|account|tax|payroll/i, "Bookkeeping", 380], [/web|site|app|logo|design/i, "Design and web", 1400], [/ship|deliver|freight|truck/i, "Shipping", 240], [/shirt|uniform|apparel|hat/i, "Clothing", 14],
];
export type Brief = { what: string; cat: string; qty: number | null; by: string | null; where: string | null; unit: number };
/** Turns one plain sentence into a clear request. */
export function readNeed(text: string): Brief {
  const t = text.trim().replace(/\s+/g, " ");
  const c = CATS.find(([r]) => r.test(t));
  const by = /\b(?:by|before)\s+((?:next\s+)?[A-Za-z]+(?:\s+\d{1,2})?)/i.exec(t)?.[1] ?? null;
  const where = /\b(?:in|to|near)\s+([A-Z][A-Za-zé.]+(?:\s[A-Z][a-z]+)?)/.exec(t)?.[1] ?? null;
  const q = /(?:^|\s)(\d[\d,]{0,8})(?=\s+[a-z])/i.exec(t)?.[1];
  return { what: t, cat: c?.[1] ?? "General", qty: q ? Number(q.replace(/,/g, "")) : null, by, where, unit: c?.[2] ?? 100 };
}
export const missing = (b: Brief) => [!b.qty && "How many do you need?", !b.by && "When do you need it?", !b.where && "Which city should it go to?"].filter((x): x is string => !!x);

export type Tone = "friendly" | "short" | "formal";
export function draftReply(name: string, need: string, tone: Tone) {
  const n = need.charAt(0).toLowerCase() + need.slice(1);
  if (tone === "short") return `Hi ${name}, yes, we can help with ${n}. When is a good time for a quick call?`;
  if (tone === "formal") return `Hello ${name},\n\nThank you for contacting us about ${n}. We would be pleased to prepare a quote. Could you please confirm the date and delivery address?\n\nKind regards`;
  return `Hi ${name}, thanks for getting in touch about ${n}. We’d love to help. What date do you need it for, and where should it go? I’ll send you a price as soon as I know.`;
}
/** The wording gets firmer as the invoice gets older, and is never rude. */
export function payReminder(name: string, total: string, days: number) {
  if (days <= 7) return `Hi ${name}, a quick reminder that your invoice for ${total} was due ${days === 1 ? "yesterday" : `${days} days ago`}. If you’ve already paid, thank you, and please ignore this.`;
  if (days <= 30) return `Hi ${name}, your invoice for ${total} is now ${days} days late. Could you tell me when we can expect payment? If something is wrong with it, let me know and I’ll fix it.`;
  return `Hello ${name}, your invoice for ${total} is ${days} days late. Please pay it this week, or call me so we can agree on a payment plan.`;
}
