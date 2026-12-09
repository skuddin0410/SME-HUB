/** CMS review R1 (Dec 10, SK): small checks for the Launch clean-up page and the moderation queue. Pure, tested. */

const KEYBOARD = ["qwerty", "asdf", "zxcv", "hjkl", "uiop", "dfgh", "sdfg", "fghj"];

/** A name that looks like keyboard mashing ("rgregegh gergth"): a hint for the team, never acted on by itself. */
export function looksJunk(name: string | null | undefined): boolean {
  const n = (name ?? "").toLowerCase().replace(/\([^)]*\)/g, " ").trim();
  const letters = n.replace(/[^a-z]/g, "");
  if (letters.length < 3) return true;
  if (KEYBOARD.some((k) => letters.includes(k))) return true;
  const words = n.split(/[^a-z']+/).filter(Boolean);
  // a word with no vowel (y counts) that is longer than 3 letters, or 5+ consonants in a row
  if (words.some((w) => w.length > 3 && !/[aeiouy]/.test(w))) return true;
  if (/[bcdfghjklmnpqrstvwxz]{5,}/.test(letters)) return true;
  // the same few letters again and again ("gergth", "rgregegh"): few distinct letters for a long name, and few vowels
  const vowels = (letters.match(/[aeiouy]/g) ?? []).length;
  if (letters.length >= 10 && new Set(letters).size <= 5 && vowels / letters.length < 0.25) return true;
  return false;
}

/** Older held items say "New member (day 2)"; say how long they had been a member when they posted. */
export function reasonText(r: string): string {
  const m = /^New member \(day (\d+)\)$/.exec(r);
  if (!m) return r;
  const d = Number(m[1]) - 1;
  return d <= 0 ? "New member: joined the same day" : `New member: joined ${d} ${d === 1 ? "day" : "days"} before posting`;
}
