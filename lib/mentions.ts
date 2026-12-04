/**
 * Dec 4: @mentions in posts and comments. The text keeps the plain "@Full Name"; the post or comment also keeps
 * a short list of who was picked ({ id, name }), so names link to the right member even when two share a name.
 * The database checks the list again (migration 0121) and sends the "mentioned you" notification.
 */
export type Mention = { id: string; name: string };

export const MENTION_MAX = 10;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** a letter or digit in any language: the name must end before one of these */
const WORD = /[\p{L}\p{N}_]/u;

/** The "@query" being typed just before the caret, or null. Up to 40 characters and 3 words, on one line. */
export function mentionQuery(text: string, caret: number): { start: number; q: string } | null {
  const before = text.slice(0, caret);
  const at = before.lastIndexOf("@");
  if (at < 0) return null;
  if (at > 0 && WORD.test(before[at - 1])) return null; // an email address or a word with @ in it
  const q = before.slice(at + 1);
  if (q.length > 40 || /[\n\r]/.test(q) || /\s\s/.test(q) || /[^\p{L}\p{M}\p{N}_ .'’-]/u.test(q)) return null;
  if (q.trim().split(/\s+/).length > 3) return null;
  return { start: at, q };
}

function hasAt(text: string, name: string): boolean {
  const needle = `@${name}`;
  let i = text.indexOf(needle);
  while (i >= 0) {
    const next = text[i + needle.length];
    if (next === undefined || !WORD.test(next)) return true;
    i = text.indexOf(needle, i + 1);
  }
  return false;
}

/** The picked people whose @name is still in the text: once each, in the order picked, at most 10. */
export function keepMentions(text: string, list: Mention[]): Mention[] {
  const seen = new Set<string>();
  const out: Mention[] = [];
  for (const m of list) {
    if (out.length >= MENTION_MAX) break;
    if (seen.has(m.id) || !m.name || !hasAt(text, m.name)) continue;
    seen.add(m.id);
    out.push({ id: m.id, name: m.name });
  }
  return out;
}

/** The list as it arrives from the browser (JSON text or an array). Anything malformed is dropped. */
export function parseMentions(raw: unknown): Mention[] {
  let v: unknown = raw;
  if (typeof raw === "string") {
    try {
      v = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(v)) return [];
  return v
    .filter((x): x is Mention => !!x && typeof x === "object" && typeof (x as Mention).id === "string" && ID.test((x as Mention).id) && typeof (x as Mention).name === "string")
    .map((x) => ({ id: x.id.toLowerCase(), name: x.name.trim().slice(0, 120) }))
    .filter((x) => x.name)
    .slice(0, 50);
}

export type MentionPiece = { text: string; id?: string };

/** Splits text into plain pieces and @name pieces (longest names first, so "@Priya Shah" beats "@Priya"). */
export function splitMentions(text: string, list: Mention[] | null | undefined): MentionPiece[] {
  const names = (list ?? []).filter((m) => m.name).sort((a, b) => b.name.length - a.name.length);
  if (!names.length || !text.includes("@")) return [{ text }];
  const out: MentionPiece[] = [];
  let plain = "";
  let i = 0;
  while (i < text.length) {
    if (text[i] === "@" && (i === 0 || !WORD.test(text[i - 1]))) {
      const hit = names.find((m) => text.startsWith(`@${m.name}`, i) && !WORD.test(text[i + m.name.length + 1] ?? ""));
      if (hit) {
        if (plain) out.push({ text: plain });
        plain = "";
        out.push({ text: `@${hit.name}`, id: hit.id });
        i += hit.name.length + 1;
        continue;
      }
    }
    plain += text[i];
    i += 1;
  }
  if (plain) out.push({ text: plain });
  return out;
}
