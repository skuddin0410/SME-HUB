/**
 * Update 76: content safety. How an AI result becomes a decision: remove with a strike, ask the team, or leave it.
 * Pure rules (no network), shared by the AI check and its tests.
 */

export type CsRules = {
  strikes: number;
  text_ai: boolean;
  image_ai: boolean;
  ai_text_strike: number;
  ai_text_review: number;
  ai_image_strike: number;
  ai_image_review: number;
  image_strike_labels: string[];
  image_review_labels: string[];
};

export type Verdict = { level: "strike" | "review" | null; hit: string; labels: { name: string; score: number }[] };
export const CLEAN: Verdict = { level: null, hit: "", labels: [] };

/** AWS Comprehend's toxicity labels, in members' words. */
export const TEXT_LABEL: Record<string, string> = {
  HATE_SPEECH: "Hate speech",
  HARASSMENT_OR_ABUSE: "Harassment or abuse",
  SEXUAL: "Sexual content",
  VIOLENCE_OR_THREAT: "Violence or threats",
  INSULT: "Insults",
  PROFANITY: "Swearing",
  GRAPHIC: "Graphic content",
};

/** Text: any harmful label at or above the strike score removes it; a lower but worrying score goes to the team. */
export function decideText(r: CsRules, labels: { name: string; score: number }[], toxicity: number): Verdict {
  const known = labels.filter((l) => TEXT_LABEL[l.name]).sort((a, b) => b.score - a.score);
  const top = known[0];
  const pct = (s: number) => `${Math.round(s * 100)}%`;
  if (top && top.score >= r.ai_text_strike) return { level: "strike", hit: `${TEXT_LABEL[top.name]} (${pct(top.score)})`, labels: known };
  const worry = Math.max(toxicity, top?.score ?? 0);
  if (worry >= r.ai_text_review) return { level: "review", hit: top ? `${TEXT_LABEL[top.name]} (${pct(top.score)})` : `Possibly harmful (${pct(toxicity)})`, labels: known };
  return CLEAN;
}

/** Pictures: a label on the strike list (or its parent) at the strike confidence removes it; the review list, or a
 *  strike label with lower confidence, goes to the team. Confidence is 0 to 100, as Rekognition gives it. */
export function decideImage(r: CsRules, labels: { name: string; parent: string; confidence: number }[]): Verdict {
  const on = (list: string[], l: { name: string; parent: string }) => list.some((x) => x.toLowerCase() === l.name.toLowerCase() || (!!l.parent && x.toLowerCase() === l.parent.toLowerCase()));
  const sorted = [...labels].sort((a, b) => b.confidence - a.confidence);
  const out = sorted.map((l) => ({ name: l.name, score: Math.round(l.confidence) / 100 }));
  const strike = sorted.find((l) => on(r.image_strike_labels, l) && l.confidence >= r.ai_image_strike);
  if (strike) return { level: "strike", hit: `${strike.name} (${Math.round(strike.confidence)}%)`, labels: out };
  const review = sorted.find((l) => (on(r.image_strike_labels, l) || on(r.image_review_labels, l)) && l.confidence >= r.ai_image_review);
  if (review) return { level: "review", hit: `${review.name} (${Math.round(review.confidence)}%)`, labels: out };
  return CLEAN;
}

/** The stronger of two verdicts. */
export const worst = (a: Verdict, b: Verdict): Verdict => (a.level === "strike" ? a : b.level === "strike" ? b : a.level === "review" ? a : b.level === "review" ? b : CLEAN);

/** Splits text into pieces Comprehend accepts: at most 10, each under 1,000 bytes, on word boundaries. */
export function textSegments(text: string, maxBytes = 990, maxParts = 10): string[] {
  const enc = new TextEncoder();
  const out: string[] = [];
  let cur = "";
  for (const word of text.replace(/\s+/g, " ").trim().split(" ")) {
    const next = cur ? `${cur} ${word}` : word;
    if (enc.encode(next).length <= maxBytes) cur = next;
    else {
      if (cur) out.push(cur);
      cur = enc.encode(word).length <= maxBytes ? word : word.slice(0, 300);
      if (out.length >= maxParts) break;
    }
  }
  if (cur && out.length < maxParts) out.push(cur);
  return out.filter(Boolean);
}

/** What the member is told the item broke, by how it was found. */
export function whyText(source: string, hit: string): string {
  if (source === "insult") return "abusive language aimed at someone";
  if (source === "words") return "offensive language";
  if (source === "image_words") return "offensive words in a picture";
  if (source === "ai_image") return `a picture that isn’t allowed (${hit.replace(/\s*\(\d+%\)$/, "").toLowerCase()})`;
  if (source === "ai_text") return hit.replace(/\s*\(\d+%\)$/, "").toLowerCase() || "harmful language";
  return "SME Hub’s community rules";
}

/** The warning's wording, the same in the window and the email. */
export function warningLine(outcome: string, strikeNo: number, strikes: number): string {
  const left = Math.max(0, strikes - strikeNo);
  if (outcome === "suspended") return "You had already been warned, so your account is now suspended and hidden from SME Hub.";
  if (outcome === "final") return "This is your final warning. If it happens again, your account will be suspended.";
  if (outcome === "blocked") return "It wasn’t posted.";
  return `This is warning ${strikeNo} of ${strikes - 1}. ${left === 1 ? "One more time" : `${left} more times`} and your account will be suspended.`;
}
