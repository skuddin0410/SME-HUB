/**
 * CMS Phase 6b (Dec 9, SK): Inbox teamwork helpers. Pure, so they are tested without a database.
 */

export type Who = "open" | "mine" | "unassigned" | "handled" | "all";
export const WHO: [Who, string][] = [["open", "All open"], ["mine", "Mine"], ["unassigned", "Unassigned"], ["handled", "Handled"], ["all", "All"]];
export const whoOf = (v: unknown): Who => (WHO.some(([k]) => k === v) ? (v as Who) : "open");

export const firstName = (full: string | null | undefined) => (full ?? "").trim().split(/\s+/)[0] || "there";

/** A saved reply with {first name} and {my first name} filled in. Unknown braces are left as typed. */
export function fillReply(body: string, sender: string, me: string): string {
  return body.replace(/\{first name\}/gi, firstName(sender)).replace(/\{my first name\}/gi, firstName(me));
}

/** How long something has waited, in words: "5 hours", "2 days". */
export function waited(iso: string, now = Date.now()): string {
  const h = Math.max(0, Math.floor((now - Date.parse(iso)) / 3_600_000));
  if (h < 1) return "Just now";
  if (h < 24) return `${h} ${h === 1 ? "hour" : "hours"}`;
  const d = Math.floor(h / 24);
  return `${d} ${d === 1 ? "day" : "days"}`;
}
export const overdue = (iso: string, now = Date.now()) => now - Date.parse(iso) > 24 * 3_600_000;

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]);

/** A reply as an email: the text, and simple HTML with the same paragraphs and the original message quoted below. */
export function replyEmail(body: string, original: { name: string; message: string; topicLabel: string }) {
  const text = `${body.trim()}\n\n---\n${original.name} wrote:\n${original.message}`;
  const paras = body.trim().split(/\n\s*\n/).map((p) => `<p style="margin:0 0 14px">${esc(p).replace(/\n/g, "<br>")}</p>`).join("");
  const quote = `<div style="border-left:3px solid #d4d4d8;padding-left:12px;color:#52525b;margin-top:18px"><p style="margin:0 0 6px;font-size:13px">${esc(original.name)} wrote:</p><p style="margin:0;white-space:pre-wrap">${esc(original.message)}</p></div>`;
  return {
    subject: `Re: your message to SMB Circle (${original.topicLabel})`,
    text,
    html: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.55;color:#18181b">${paras}${quote}</div>`,
  };
}
