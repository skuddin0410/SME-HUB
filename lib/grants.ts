/** Update 15: Grant Finder (shared by server and browser). */
export type GrantType = "grant" | "loan" | "tax" | "wage" | "train";
export type Grant = {
  id: string; name: string; by_org: string; type: GrantType; amount: string; use_for: string; prov: string;
  deadline: string; checked: string; fit: string; who: string[]; how: string[]; url: string | null;
};
export type GrantSave = { program_id: string; stage: Stage; ready: Record<string, boolean> };
export type Stage = "Saved" | "Preparing" | "Submitted" | "Decision pending" | "Completed";
export type AiLeft = { plus: boolean; questions: number; drafts: number; qmax: number; dmax: number };

/** Update 83: the tracker gains "Decision pending"; "Approved" became "Completed" (a program can end either way). */
export const STAGES: Stage[] = ["Saved", "Preparing", "Submitted", "Decision pending", "Completed"];
export const GRANT_FIELDS = "id, name, by_org, type, amount, use_for, prov, deadline, checked, fit, who, how, url";

/** [label, tag colour class] as in the zip (GFT). */
export const GFT: Record<GrantType, [string, string]> = { grant: ["Grant", "offer"], loan: ["Loan", "question"], tax: ["Tax credit", "hiring"], wage: ["Wage subsidy", "win"], train: ["Training grant", "offer"] };
export const TYPE_OPTS: [string, string][] = [["all", "All types"], ["grant", "Grants"], ["loan", "Loans"], ["tax", "Tax credits"], ["wage", "Wage subsidies"], ["train", "Training grants"]];

export const PROV_NAMES: Record<string, string> = {
  CA: "Federal", AB: "Alberta", BC: "British Columbia", MB: "Manitoba", NB: "New Brunswick", NL: "Newfoundland and Labrador", NS: "Nova Scotia",
  NT: "Northwest Territories", NU: "Nunavut", ON: "Ontario", PE: "Prince Edward Island", QC: "Quebec", SK: "Saskatchewan", YT: "Yukon",
};

export const READY_ITEMS = [
  "I meet every rule under “Who can apply”",
  "My business is registered and my CRA business number is ready",
  "I have my last 2 years of financial statements",
  "I have quotes or a budget for what I want to pay for",
  "I can explain how this helps my business grow",
];

export const ASK_CHIPS = ["Do I qualify?", "What can I spend it on?", "What do I need to apply?"];

/** The Government of Canada's own finder, for when results are few. */
export const BENEFITS_FINDER = "https://innovation.ised-isde.canada.ca/innovation/s/?language=en_CA";

export const kindOf = (t: GrantType) =>
  t === "loan" ? "loan" : t === "tax" ? "tax" : t === "wage" ? "wage" : "grant";

/** Programs for a province: federal ones plus that province's. */
export const matchesFor = (all: Grant[], prov: string | null) => all.filter((p) => p.prov === "CA" || (prov && p.prov === prov));

export function filterGrants(all: Grant[], q: string, prov: string, type: string) {
  const s = q.toLowerCase().trim();
  return all
    .filter((p) => (prov === "all" || p.prov === "CA" || p.prov === prov) && (type === "all" || p.type === type) && (!s || `${p.name} ${p.by_org} ${p.use_for}`.toLowerCase().includes(s)))
    .sort((a, b) => (b.checked ? 1 : 0) - (a.checked ? 1 : 0));
}

/** A province code from a profile location such as "Toronto, ON". */
export const provFromLocation = (loc: string | null | undefined) => {
  const m = /,\s*([A-Z]{2})\s*$/.exec(loc ?? "");
  return m && PROV_NAMES[m[1]] && m[1] !== "CA" ? m[1] : null;
};

/* ---------- Update 83 (feedback round 4): Grant Finder as a funding action system ---------- */

export type MatchLevel = "Strong" | "Moderate" | "Possible";
export type Urgency = { label: string; days: number | null; level: "soon" | "month" | "later" | "open" | "closed" };
export type Effort = "Low" | "Medium" | "High";
export type GrantFit = { level: MatchLevel; reason: string; eligible: string[]; missing: string[]; urgency: Urgency; effort: Effort };
export type FitMe = { prov: string | null; industry: string; team: string };

const words = (t: string) => t.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3);
const STOP = new Set(["small", "business", "businesses", "services", "service", "other", "company", "canada", "canadian"]);

/** Days until a deadline written as a date ("March 31, 2027", "2027-03-31"); null for "Ongoing", "Rolling" and the like. */
export function deadlineDays(deadline: string, now = new Date()): number | null {
  const t = Date.parse(deadline);
  if (Number.isNaN(t)) return null;
  return Math.ceil((t - now.getTime()) / 86400000);
}

export function urgencyOf(deadline: string, now = new Date()): Urgency {
  const d = deadlineDays(deadline, now);
  if (d === null) return { label: deadline && !/^\s*$/.test(deadline) ? `${deadline}: no fixed closing date` : "No fixed closing date", days: null, level: "open" };
  if (d < 0) return { label: "Closed", days: d, level: "closed" };
  if (d <= 14) return { label: d === 0 ? "Closes today" : `Closes in ${d} ${d === 1 ? "day" : "days"}`, days: d, level: "soon" };
  if (d <= 45) return { label: `Closes in ${d} days`, days: d, level: "month" };
  return { label: `Closes in ${Math.round(d / 30)} months`, days: d, level: "later" };
}

/** How much work applying takes: tax credits are claimed when you file; grants usually need a full application. */
export function effortOf(p: Grant): Effort {
  const base: Effort = p.type === "tax" ? "Low" : p.type === "grant" ? "High" : "Medium";
  if (base === "Medium" && p.how.length > 4) return "High";
  if (base === "High" && p.how.length <= 2) return "Medium";
  return base;
}

/**
 * Strong, Moderate or Possible, with the reason in one line, what we can already see they meet, and what is
 * missing from their profile before we can say more. Uses only the profile answers and the program's own text.
 */
export function fitOf(p: Grant, me: FitMe, now = new Date()): GrantFit {
  let score = 0;
  const why: string[] = [];
  const eligible: string[] = [];
  const missing: string[] = [];
  if (p.prov === "CA") { score += 1; eligible.push("Open to businesses across Canada"); }
  else if (me.prov && p.prov === me.prov) { score += 2; why.push(`it is open to businesses in ${PROV_NAMES[p.prov]}`); eligible.push(`Your business is in ${PROV_NAMES[p.prov]}`); }
  if (!me.prov) missing.push("Your city and province");
  const text = `${p.name} ${p.use_for} ${p.fit} ${p.who.join(" ")}`.toLowerCase();
  if (me.industry) {
    const hit = words(me.industry).filter((w) => !STOP.has(w)).find((w) => text.includes(w.replace(/(ies|y|s)$/, "")));
    if (hit) { score += 2; why.push(`it names your industry (${me.industry.toLowerCase()})`); eligible.push(`Fits your industry: ${me.industry}`); }
  } else missing.push("Your industry");
  if (me.team) {
    const n = parseInt(me.team, 10);
    const cap = /(\d+)\s*(?:or fewer|employees|staff)/i.exec(p.who.join(" "));
    if (cap && !Number.isNaN(n)) {
      if (n <= Number(cap[1])) { score += 1; eligible.push(`Your team size (${me.team}) is within the limit`); }
      else { score -= 2; why.push(`it may be limited to ${cap[1]} staff`); }
    }
    if (p.type === "wage" && n > 0) { score += 1; why.push("you have staff to hire or train"); }
  } else missing.push("Your team size");
  const urgency = urgencyOf(p.deadline, now);
  if (urgency.level === "closed") score -= 3;
  const level: MatchLevel = score >= 4 ? "Strong" : score >= 2 ? "Moderate" : "Possible";
  const reason = why.length
    ? `Matched because ${why.slice(0, 2).join(" and ")}.`
    : level === "Possible"
      ? "Open to many businesses; check the rules to see if yours qualifies."
      : "Open to businesses like yours across Canada.";
  return { level, reason, eligible, missing, urgency, effort: effortOf(p) };
}

/** Matches for a member, strongest first, without programs they marked "Not relevant". Closed programs go last. */
export function rankMatches(all: Grant[], me: FitMe, hidden: string[] = [], now = new Date()) {
  const H = new Set(hidden);
  const order: Record<MatchLevel, number> = { Strong: 0, Moderate: 1, Possible: 2 };
  return matchesFor(all, me.prov)
    .filter((p) => !H.has(p.id))
    .map((p) => ({ p, f: fitOf(p, me, now) }))
    .sort((a, b) => (a.f.urgency.level === "closed" ? 1 : 0) - (b.f.urgency.level === "closed" ? 1 : 0) || order[a.f.level] - order[b.f.level] || (a.f.urgency.days ?? 9999) - (b.f.urgency.days ?? 9999));
}
