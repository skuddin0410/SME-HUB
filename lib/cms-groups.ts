import { GROUP_COVERS } from "@/lib/groups";

/** CMS Phase 6c (Dec 9, SK): the group editor, invitations by email and the invitation email. */

export type GroupRow = {
  name: string; category: string; description: string; rules: string;
  cover: string; cover_url: string; join_mode: "open" | "request" | "invite"; is_private: boolean;
};

const MODES = ["open", "request", "invite"] as const;
const str = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

export function readGroupForm(form: FormData, mediaPrefix: string, types: string[]): { ok: GroupRow } | { fields: Record<string, string> } {
  const fields: Record<string, string> = {};
  const name = str(form, "name");
  if (name.length < 3 || name.length > 80) fields.name = "Give the group a name of at least 3 characters.";
  const category = str(form, "category");
  if (!types.includes(category)) fields.category = "Choose one of the group types.";
  const description = str(form, "description");
  if (description.length > 600) fields.description = "Keep the description to 600 characters.";
  const rules = str(form, "rules");
  if (rules.length > 2000) fields.rules = "Keep the rules to 2,000 characters.";
  const coverPick = str(form, "cover");
  const cover = (GROUP_COVERS as readonly string[]).includes(coverPick) ? coverPick : "nodes";
  const cover_url = str(form, "cover_url");
  if (cover_url && !(cover_url.startsWith(mediaPrefix) && /^[0-9a-f-]{36}\/cover-[0-9a-f-]{36}\.jpg$/.test(cover_url.slice(mediaPrefix.length)))) {
    fields.cover_url = "That photo didn't upload properly. Upload it again.";
  }
  const mode = str(form, "join_mode");
  const join_mode = (MODES as readonly string[]).includes(mode) ? (mode as GroupRow["join_mode"]) : "open";
  const is_private = form.get("is_private") === "on";
  if (is_private && join_mode === "open") fields.join_mode = "A private group is joined by request or by invitation.";
  if (Object.keys(fields).length) return { fields };
  return { ok: { name, category, description, rules, cover, cover_url, join_mode, is_private } };
}

const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

/** A pasted list of addresses: commas, semicolons, spaces or new lines between them. */
export function parseEmails(raw: string): { ok: string[]; bad: string[] } {
  const ok: string[] = [];
  const bad: string[] = [];
  for (const part of raw.split(/[\s,;]+/)) {
    const e = part.trim().toLowerCase();
    if (!e) continue;
    if (!EMAIL.test(e) || e.length > 254) { if (!bad.includes(part.trim())) bad.push(part.trim()); continue; }
    if (!ok.includes(e)) ok.push(e);
  }
  return { ok, bad };
}

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c]);

/** The email to someone who isn't on SMB Circle yet: join, and you're in the group. */
export function groupInviteEmail(a: { group: string; description: string; inviter: string; url: string }) {
  const subject = `${a.inviter} invited you to ${a.group} on SMB Circle`;
  const desc = a.description.trim();
  const text = [
    `${a.inviter} invited you to join ${a.group}, a group on SMB Circle.`,
    desc ? `\n"${desc}"` : "",
    "\nSMB Circle is a free community from CanadianSME where small-business owners find customers, partners and answers.",
    `\nJoin free with this email address and you'll be in the group straight away:\n${a.url}`,
    "\nNot expecting this? Ignore this email and you won't be added.",
  ].join("\n");
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.55;color:#18181b">`
    + `<p style="margin:0 0 14px"><b>${esc(a.inviter)}</b> invited you to join <b>${esc(a.group)}</b>, a group on SMB Circle.</p>`
    + (desc ? `<p style="margin:0 0 14px;border-left:3px solid #d4d4d8;padding-left:12px;color:#52525b">${esc(desc)}</p>` : "")
    + `<p style="margin:0 0 14px">SMB Circle is a free community from CanadianSME where small-business owners find customers, partners and answers.</p>`
    + `<p style="margin:0 0 18px"><a href="${esc(a.url)}" style="display:inline-block;background:#0079C4;color:#fff;padding:11px 20px;text-decoration:none;font-weight:bold">Join free and enter the group</a></p>`
    + `<p style="margin:0;font-size:13px;color:#71717a">Join with this email address and you'll be in the group straight away. Not expecting this? Ignore this email and you won't be added.</p></div>`;
  return { subject, text, html };
}
