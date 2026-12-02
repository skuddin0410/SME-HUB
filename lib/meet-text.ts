/**
 * Round 3 (item 2): Maple's "Who do you want to meet?" answers are kept in the one "Who I want to meet" field (so search,
 * the directory and AI introductions keep working), written as "Marketing directors · in banking · near Toronto · to find
 * customers". These turn the four answers into that text and back.
 */
export const MEET_PURPOSES: [string, string][] = [
  ["customers", "to find customers"],
  ["partners", "to find partners"],
  ["suppliers", "to find suppliers"],
  ["advice", "for advice"],
  ["peers", "to swap notes with other owners"],
  ["hiring", "to hire"],
];
export type MeetAnswers = { who: string; industry: string; where: string; purpose: string };

const clean = (s: string, n: number) => s.replace(/[·\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);

export function meetText(a: MeetAnswers): string {
  const p = MEET_PURPOSES.find(([k]) => k === a.purpose)?.[1];
  return [clean(a.who, 90), a.industry.trim() && `in ${clean(a.industry, 50)}`, a.where.trim() && `near ${clean(a.where, 50)}`, p].filter(Boolean).join(" · ").slice(0, 200);
}

export function readMeet(text: string): MeetAnswers {
  const parts = String(text ?? "").split(" · ").map((x) => x.trim());
  const out: MeetAnswers = { who: "", industry: "", where: "", purpose: "" };
  const rest: string[] = [];
  for (const x of parts) {
    const p = MEET_PURPOSES.find(([, l]) => l === x);
    if (p) out.purpose = p[0];
    else if (x.startsWith("in ") && !out.industry) out.industry = x.slice(3);
    else if (x.startsWith("near ") && !out.where) out.where = x.slice(5);
    else if (x) rest.push(x);
  }
  out.who = rest.join(" · ");
  return out;
}
