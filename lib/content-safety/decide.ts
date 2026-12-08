/**
 * Update 76: content safety (text). The words a member is shown, the same in the warning window, the email and the
 * team's Content safety page. The checking itself runs in the database (cs_check in migration 0104).
 */

/** What the member is told the item broke, by how it was found. */
export function whyText(source: string, hit: string): string {
  if (source === "insult") return "abusive language aimed at someone";
  if (source === "team") return `content the SMB Circle team removed${hit ? ` (“${hit}”)` : ""}`;
  return "offensive language";
}

/** The warning's wording. strikes is the strike that suspends (3 = two warnings first). */
export function warningLine(outcome: string, strikeNo: number, strikes: number): string {
  const left = Math.max(0, strikes - strikeNo);
  if (outcome === "suspended") return "You had already been warned, so your account is now suspended and hidden from SMB Circle.";
  if (outcome === "final") return "This is your final warning. If it happens again, your account will be suspended.";
  if (outcome === "blocked") return "It wasn’t posted.";
  return `This is warning ${strikeNo} of ${strikes - 1}. ${left === 1 ? "One more time" : `${left} more times`} and your account will be suspended.`;
}
