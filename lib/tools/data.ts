// Update 13: business tools (calculators) built for Canadian rules. Rates reviewed October 2026 (the hand-off's TXR).
// [code, name, GST %, provincial part %, provincial tax name]
export const TXR: [string, string, number, number, string][] = [
  ["AB", "Alberta", 5, 0, ""], ["BC", "British Columbia", 5, 7, "PST"], ["MB", "Manitoba", 5, 7, "RST"], ["NB", "New Brunswick", 5, 10, "HST"],
  ["NL", "Newfoundland and Labrador", 5, 10, "HST"], ["NS", "Nova Scotia", 5, 9, "HST"], ["NT", "Northwest Territories", 5, 0, ""], ["NU", "Nunavut", 5, 0, ""],
  ["ON", "Ontario", 5, 8, "HST"], ["PE", "Prince Edward Island", 5, 10, "HST"], ["QC", "Quebec", 5, 9.975, "QST"], ["SK", "Saskatchewan", 5, 6, "PST"], ["YT", "Yukon", 5, 0, ""],
];
export const txr = (c: string) => TXR.find((t) => t[0] === c) ?? TXR[8];
export const txLabel = (c: string) => { const r = txr(c); return r[4] === "HST" ? `${r[2] + r[3]}% HST` : r[3] ? `5% GST + ${r[3]}% ${r[4]}` : "5% GST"; };

// [id, name, icon, description]
export const TOOLS: [string, string, string, string][] = [
  ["gst", "GST/HST Calculator", "calc", "Provincial and federal rates for every province and territory, including HST provinces."],
  ["sred", "SR&ED Refund Calculator", "flask", "Estimate what your R&D could get back: the federal SR&ED credit plus your province’s credit, at 2026 rates."],
  ["payroll", "Payroll Deductions Estimator", "users", "CPP, EI and income tax withheld per pay period, by province."],
  ["cashflow", "Cash-Flow Forecaster", "trend", "Project 13 weeks of money in and out, including remittance dates."],
  ["loan", "Loan Payment Calculator", "bank", "Compare term loan, operating line and equipment financing scenarios."],
  ["selfemployed", "Self-Employed Tax Estimator", "briefcase", "Income tax, both halves of CPP, monthly set-aside and quarterly instalments for sole proprietors."],
  ["import", "Import Landed Cost Calculator", "box", "Exchange, freight, duty and border GST/HST, per unit, with a margin-safe price."],
  ["pricing", "Pricing and Break-Even Calculator", "tag", "Break-even sales, markup vs margin, and the price rise needed when your costs go up."],
];
/** Payroll and self-employed use the full 2026 tax tables on CanadianSME.ca for now, so both sites give the same numbers. */
export const TLX: Record<string, string> = { payroll: "https://canadiansme.ca/tools/payroll/", selfemployed: "https://canadiansme.ca/tools/self-employed/" };

export const tlN = (v: string | number) => { const n = parseFloat(String(v).replace(/[^0-9.\-]/g, "")); return Number.isFinite(n) ? n : 0; };
export const tlM = (n: number, dp = 2) => { const neg = n < 0; const s = Math.abs(n).toLocaleString("en-CA", { minimumFractionDigits: dp, maximumFractionDigits: dp }); return `${neg ? "−" : ""}$${s}`; };

/** Rounds to the cent, half up (162.565 is 162.57, whatever the computer's decimals say). */
export const cents = (n: number) => (Math.sign(n) * Math.round(Number((Math.abs(n) * 100).toFixed(6)))) / 100;

/** GST/HST: add tax to a price, or find the tax inside a total. */
export function gst(prov: string, amount: number, mode: "add" | "remove") {
  const r = txr(prov);
  const rate = (r[2] + r[3]) / 100;
  // each tax is rounded to the cent first, so the lines always add up to the total
  const net = mode === "remove" ? amount / (1 + rate) : amount;
  const hst = r[4] === "HST";
  const fed = cents((net * (hst ? r[2] + r[3] : r[2])) / 100);
  const pv = hst ? 0 : cents((net * r[3]) / 100);
  const base = mode === "remove" ? cents(amount - fed - pv) : cents(amount);
  return { r, base, tot: cents(base + fed + pv), gst: fed, pv };
}
export const loanPay = (P: number, r: number, y: number, f: number) => { const n = y * f, i = r / 100 / f; return i ? (P * i) / (1 - Math.pow(1 + i, -n)) : n ? P / n : 0; };

// SR&ED Refund Calculator (Update 95). Rates reviewed December 2026: CRA provincial programs page, Revenu Québec (CRIC),
// Alberta Innovation Employment Grant, and the federal $6M expenditure limit (Bill C-15, tax years starting on or after Dec 16, 2024).
// [code, name, credit name, rate shown, how it is paid, short rate for the list, top provincial rate % for the combined figure]
export type SrProv = [string, string, string, string, string, string, number];
export const SRP: SrProv[] = [
  ["BC", "British Columbia", "BC SR&ED tax credit", "10%", "Refundable for CCPCs", "+10%", 10],
  ["YT", "Yukon", "Yukon R&D tax credit", "15%", "Refundable", "+15%", 15],
  ["NT", "Northwest Territories", "", "No credit", "—", "Federal only", 0],
  ["NU", "Nunavut", "", "No credit", "—", "Federal only", 0],
  ["AB", "Alberta", "Innovation Employment Grant", "8% / 20%", "Refundable", "+8–20%", 20],
  ["SK", "Saskatchewan", "Saskatchewan R&D tax credit", "10%", "Refundable for CCPCs on the first $1M", "+10%", 10],
  ["MB", "Manitoba", "Manitoba R&D tax credit", "15%", "Half refundable", "+15%", 15],
  ["ON", "Ontario", "Ontario Innovation Tax Credit + Ontario R&D Tax Credit", "8% + 3.5%", "8% refundable", "+11.5%", 11.5],
  ["QC", "Quebec", "Quebec CRIC credit", "30% / 20%", "Refundable", "+20–30%", 30],
  ["NB", "New Brunswick", "New Brunswick R&D tax credit", "15%", "Refundable", "+15%", 15],
  ["NS", "Nova Scotia", "Nova Scotia R&D tax credit", "15%", "Refundable", "+15%", 15],
  ["PE", "Prince Edward Island", "", "No credit", "—", "Federal only", 0],
  ["NL", "Newfoundland and Labrador", "NL R&D tax credit", "15%", "Refundable", "+15%", 15],
];
export const SR_REGIONS: [string, string[]][] = [["West and North", ["BC", "YT", "NT", "NU"]], ["Prairies", ["AB", "SK", "MB"]], ["Central Canada", ["ON", "QC"]], ["Atlantic Canada", ["NB", "NS", "PE", "NL"]]];
export const srP = (c: string) => SRP.find((x) => x[0] === c) ?? SRP[7];
/** Best combined rate for a CCPC: 35% federal on what is left after the provincial credit. */
export const srTopRate = (c: string) => { const r = srP(c)[6]; return Math.round((35 + r - 0.35 * r) * 10) / 10; };

export type SrInput = { prov: string; wages: number; share: number; contr: number; mat: number; grants: number; ccpc: boolean; prior: number | null };
/**
 * Estimate only. Qualifying costs = R&D share of wages + 55% proxy overhead + 80% of arm's-length contractors + materials − grants.
 * The provincial credit is worked out first and lowers the federal base. Federal: CCPC 35% refundable on up to $6M, then 15%
 * (40% of that refundable); other corporations 15% non-refundable.
 */
export function srCalc(R: SrInput) {
  const share = Math.min(100, Math.max(0, R.share));
  const wE = Math.max(0, R.wages) * share / 100, proxy = wE * 0.55, cE = Math.max(0, R.contr) * 0.8, mat = Math.max(0, R.mat), grants = Math.max(0, R.grants);
  const Q = Math.max(0, wE + proxy + cE + mat - grants), spend = wE + Math.max(0, R.contr) + mat;
  const pr: [string, number][] = []; let ref = 0, non = 0;
  const add = (l: string, amt: number, r: number) => { pr.push([l, amt]); ref += r; non += amt - r; };
  switch (R.prov) {
    case "AB": { const cap = Math.min(Q, 4e6), base = R.prior == null ? cap : Math.max(0, R.prior), inc = Math.max(0, cap - base), a = inc * 0.2 + (cap - inc) * 0.08; add(`Alberta Innovation Employment Grant (${inc > 0 ? "20% above your usual spending, 8% on the rest" : "8%"})`, a, a); break; }
    case "BC": add("BC SR&ED tax credit (10%)", Q * 0.1, R.ccpc ? Math.min(Q, 3e6) * 0.1 : 0); break;
    case "SK": add("Saskatchewan R&D tax credit (10%)", Q * 0.1, R.ccpc ? Math.min(Q, 1e6) * 0.1 : 0); break;
    case "MB": add("Manitoba R&D tax credit (15%)", Q * 0.15, Q * 0.075); break;
    case "NB": case "NL": case "NS": case "YT": add(`${srP(R.prov)[2]} (15%)`, Q * 0.15, Q * 0.15); break;
    case "ON": { const o1 = Math.min(Q, 3e6) * 0.08, o2 = (Q - o1) * 0.035; add("Ontario Innovation Tax Credit (8%)", o1, o1); add("Ontario R&D Tax Credit (3.5%)", o2, 0); break; }
    case "QC": { const qb = Math.max(0, Q - proxy - 50000), q = Math.min(qb, 1e6) * 0.3 + Math.max(0, qb - 1e6) * 0.2; add("Quebec CRIC credit (30% on the first $1M, then 20%)", q, q); break; }
  }
  const P = pr.reduce((t, x) => t + x[1], 0), F = Math.max(0, Q - P);
  let fed: number, fedRef: number, fedLbl: string;
  if (R.ccpc) { const e = Math.min(F, 6e6), x = F - e; fed = e * 0.35 + x * 0.15; fedRef = e * 0.35 + x * 0.15 * 0.4; fedLbl = x > 0 ? "Federal SR&ED credit (35% on the first $6M, 15% above)" : "Federal SR&ED credit (35%)"; }
  else { fed = F * 0.15; fedRef = 0; fedLbl = "Federal SR&ED credit (15%)"; }
  const T = fed + P;
  return { wE, proxy, cE, mat, grants, Q, spend, pr, P, F, fed, fedLbl, T, cash: fedRef + ref, cut: fed - fedRef + non, rate: spend ? T / spend : 0, low: Math.round((T * 0.8) / 1000) * 1000, high: Math.round(T / 1000) * 1000 };
}
