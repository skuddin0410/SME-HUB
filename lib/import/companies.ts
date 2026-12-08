import ExcelJS from "exceljs";
import { z } from "zod";
import { catMain } from "@/lib/categories";
import { COLUMNS, PROVINCE_CODES, type ColumnKey } from "./template";
import { assertSafeZip, ImportFileError } from "./zip-guard";
import { normalizeXlsx } from "./normalize-xlsx";

/**
 * Reading and checking the bulk import file (plan Task 3). Two steps:
 * readCompanySheet turns the workbook into raw text cells (file-level problems throw ImportFileError), and checkRows
 * turns raw rows into clean records plus every problem found, tied to the Excel row number and the column.
 * Nothing here touches the database.
 */
export { ImportFileError };
export const MAX_ROWS = 50;
export const MAX_BYTES = 2 * 1024 * 1024;

export type RawRow = { rowNo: number; cells: Partial<Record<ColumnKey, string>>; formulaIn: ColumnKey[] };
export type RowIssue = { rowNo: number; column: ColumnKey | null; level: "error" | "warning"; message: string };

export type CompanyRow = {
  name: string; ownerFirst: string; ownerLast: string; ownerEmail: string; ownerTitle: string;
  category: string; sub: string; kind: "storefront" | "service" | "online"; description: string; about: string;
  city: string; province: string; street: string; postal: string; showAddress: boolean;
  bizEmail: string; showEmail: boolean; phone: string; showPhone: boolean; website: string; bookingUrl: string; serviceArea: string;
  instagram: string; facebook: string; linkedin: string; logoUrl: string; coverUrl: string;
};
export type ImportLists = { categories: string[]; specialities: Record<string, string[]> };

const norm = (s: string) => s.toLowerCase().replace(/\*/g, "").replace(/\s+/g, " ").trim();
const BY_HEADER = new Map(COLUMNS.flatMap((c) => [c.header, ...(c.was ?? [])].map((h) => [norm(h), c] as const)));
const LABEL = new Map(COLUMNS.map((c) => [c.key, c.header.replace(/ \*$/, "")]));
export const labelOf = (k: ColumnKey) => LABEL.get(k) ?? k;

function cellText(cell: ExcelJS.Cell): { text: string; formula: boolean } {
  const v = cell.value;
  if (v == null) return { text: "", formula: false };
  if (typeof v === "object" && ("formula" in v || "sharedFormula" in v)) return { text: "", formula: true };
  if (typeof v === "object" && "error" in v) return { text: "", formula: true };
  if (typeof v === "object" && "richText" in v) return { text: v.richText.map((r) => r.text).join("").trim(), formula: false };
  if (typeof v === "object" && "hyperlink" in v) return { text: String(v.text ?? v.hyperlink).trim(), formula: false };
  if (v instanceof Date) return { text: v.toISOString().slice(0, 10), formula: false };
  if (typeof v === "boolean") return { text: v ? "yes" : "no", formula: false };
  // Excel stores a typed phone such as 4165550134 as a number: never write it as 4.16e9
  if (typeof v === "number") return { text: Number.isInteger(v) ? v.toFixed(0) : String(v), formula: false };
  return { text: String(v).trim(), formula: false };
}

/** The Companies sheet as raw text rows. Throws ImportFileError for a problem with the file as a whole. */
export async function readCompanySheet(buf: Buffer): Promise<{ rows: RawRow[]; warnings: string[] }> {
  if (buf.length === 0) throw new ImportFileError("The file is empty.");
  if (buf.length > MAX_BYTES) throw new ImportFileError("The file is bigger than 2 MB.");
  const sig = buf.subarray(0, 4).toString("hex");
  if (sig === "d0cf11e0") throw new ImportFileError("This is an old .xls file. Save it as Excel Workbook (.xlsx).");
  if (sig !== "504b0304") throw new ImportFileError("This isn't an .xlsx file. Save it as Excel Workbook (.xlsx).");
  await assertSafeZip(buf);

  const wb = new ExcelJS.Workbook();
  try {
    // files saved by Excel Online, SharePoint and similar tools are read like Excel desktop's (normalize-xlsx.ts)
    await wb.xlsx.load((await normalizeXlsx(buf)) as unknown as ExcelJS.Buffer);
  } catch {
    throw new ImportFileError("The file is damaged. Save it again from Excel.");
  }
  const ws = wb.getWorksheet("Companies");
  if (!ws) throw new ImportFileError('Couldn\'t find a sheet called "Companies". Use the template.');

  const colOf = new Map<ColumnKey, number>();
  const warnings: string[] = [];
  ws.getRow(1).eachCell((cell, col) => {
    const text = cellText(cell).text;
    const def = BY_HEADER.get(norm(text));
    if (def && !colOf.has(def.key)) colOf.set(def.key, col);
    else if (text) warnings.push(`Column "${text}" isn't used and was skipped.`);
  });
  const missing = COLUMNS.filter((c) => c.required && !colOf.has(c.key)).map((c) => labelOf(c.key));
  if (missing.length) throw new ImportFileError(`Missing columns: ${missing.join(", ")}.`);

  const rows: RawRow[] = [];
  ws.eachRow({ includeEmpty: false }, (row, rowNo) => {
    if (rowNo === 1) return;
    const cells: RawRow["cells"] = {};
    const formulaIn: ColumnKey[] = [];
    for (const [key, col] of colOf) {
      const { text, formula } = cellText(row.getCell(col));
      if (formula) formulaIn.push(key);
      if (text) cells[key] = text;
    }
    if (Object.keys(cells).length || formulaIn.length) rows.push({ rowNo, cells, formulaIn });
  });
  if (rows.length === 0) throw new ImportFileError("The sheet has no companies in it.");
  if (rows.length > MAX_ROWS) throw new ImportFileError(`The file has ${rows.length} companies. The limit is ${MAX_ROWS} per import. Split it into two files.`);
  return { rows, warnings };
}

/** A company name as the database compares them: lower case, letters and digits only. */
export const nameKey = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "");

const STARTS_BAD = /^[=+\-@\t\r]/;
const EMAIL = z.email();
const URL_OK = z.url({ protocol: /^https?$/, hostname: z.regexes.domain });
const withHttps = (v: string) => (v && !/^https?:\/\//i.test(v) ? `https://${v}` : v);
const YES = new Set(["yes", "y", "true"]);
const NO = new Set(["no", "n", "false", ""]);

type Rule = { max?: number; min?: number; required?: boolean };
const TEXT: Partial<Record<ColumnKey, Rule>> = {
  name: { required: true, max: 100 }, ownerFirst: { required: true, max: 60 }, ownerLast: { required: true, max: 60 },
  ownerTitle: { max: 80 }, description: { required: true, min: 20, max: 1000 }, about: { max: 2000 },
  city: { required: true, max: 80 }, street: { max: 120 }, serviceArea: { max: 120 },
};
const SOCIAL: Partial<Record<ColumnKey, RegExp>> = {
  instagram: /^https:\/\/(www\.)?instagram\.com\//i, facebook: /^https:\/\/(www\.)?facebook\.com\//i, linkedin: /^https:\/\/([a-z]{2,3}\.)?linkedin\.com\//i,
};
const SITE: Partial<Record<ColumnKey, string>> = { instagram: "instagram.com", facebook: "facebook.com", linkedin: "linkedin.com" };

/** Checks every raw row; returns clean records for rows with no errors, and every problem (errors and warnings). */
/**
 * `required`: the fields that must be filled in. The Excel import uses the template's required columns (the default);
 * CMS "Add a business" passes a shorter list, and then the description has no minimum length (the rest is edited later).
 */
export function checkRows(rows: RawRow[], lists: ImportLists, opts: { required?: readonly ColumnKey[] } = {}): { records: { rowNo: number; data: CompanyRow }[]; issues: RowIssue[] } {
  const isRequired = (k: ColumnKey) => (opts.required ? opts.required.includes(k) : COLUMNS.some((c) => c.key === k && c.required));
  const issues: RowIssue[] = [];
  const records: { rowNo: number; data: CompanyRow }[] = [];
  const thousands = (n: number) => n.toLocaleString("en-CA");

  for (const raw of rows) {
    const bad = new Map<ColumnKey, string>(); // one message per cell: the first problem found
    const err = (k: ColumnKey, m: string) => { if (!bad.has(k)) bad.set(k, m); };
    const get = (k: ColumnKey) => (raw.cells[k] ?? "").trim();
    for (const k of raw.formulaIn) err(k, `${labelOf(k)} is a formula. Type the value instead.`);

    // text cells: required, length, and no formula-like start (a phone may start with +)
    for (const c of COLUMNS) {
      const v = get(c.key);
      if (isRequired(c.key) && !v && !raw.formulaIn.includes(c.key)) err(c.key, `${labelOf(c.key)} is empty.`);
      if (v && c.key !== "phone" && STARTS_BAD.test(v)) err(c.key, `${labelOf(c.key)} can't start with ${v[0] === "\t" ? "a tab" : v[0] === "\r" ? "a line break" : v[0]}.`);
    }
    for (const [k, rule] of Object.entries(TEXT) as [ColumnKey, Rule][]) {
      const v = get(k);
      if (!v) continue;
      if (rule.max && v.length > rule.max) err(k, `${labelOf(k)} must be ${thousands(rule.max)} characters or fewer.`);
      if (rule.min && isRequired(k) && v.length < rule.min) err(k, `${labelOf(k)} needs at least ${rule.min} characters.`);
    }

    const ownerEmail = get("ownerEmail").toLowerCase();
    if (ownerEmail && (ownerEmail.length > 120 || !EMAIL.safeParse(ownerEmail).success)) err("ownerEmail", "Email must be a valid email.");
    const bizEmail = get("bizEmail").toLowerCase();
    if (bizEmail && (bizEmail.length > 120 || !EMAIL.safeParse(bizEmail).success)) err("bizEmail", "Business email must be a valid email.");

    const typedCat = get("category");
    const category = lists.categories.includes(typedCat) ? typedCat : lists.categories.includes(catMain(typedCat)) ? catMain(typedCat) : "";
    if (typedCat && !category) err("category", "Category must be one of SMB Circle's categories.");
    const sub = get("sub");
    if (sub && category && !(lists.specialities[category] ?? []).includes(sub)) err("sub", `Subcategory must be one from the list for ${category}.`);
    if (sub.length > 80) err("sub", "Subcategory must be 80 characters or fewer.");

    const kind = get("kind").toLowerCase();
    if (kind && !["storefront", "service", "online"].includes(kind)) err("kind", "Business type must be Storefront, Service or Online.");

    const province = get("province").toUpperCase();
    if (province && !(PROVINCE_CODES as readonly string[]).includes(province)) err("province", "Province must be a two-letter code such as ON.");

    const postalRaw = get("postal").toUpperCase().replace(/\s+/g, "");
    if (postalRaw && !/^[A-Z]\d[A-Z]\d[A-Z]\d$/.test(postalRaw)) err("postal", "Postal code must look like A1A 1A1.");
    const postal = postalRaw ? `${postalRaw.slice(0, 3)} ${postalRaw.slice(3)}` : "";

    const yesNo = (k: ColumnKey) => {
      const v = get(k).toLowerCase();
      if (YES.has(v)) return true;
      if (!NO.has(v)) err(k, `${labelOf(k)} must be Yes or No.`);
      return false;
    };
    const showAddress = yesNo("showAddress");
    const showEmail = yesNo("showEmail");
    const showPhone = yesNo("showPhone");

    const phone = get("phone").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
    if (get("phone") && phone.length !== 10) err("phone", "Business phone must have 10 digits.");

    const webField = (k: ColumnKey) => {
      const v = withHttps(get(k));
      if (v && (v.length > 200 || !URL_OK.safeParse(v).success)) err(k, `${labelOf(k)} must be a web address.`);
      return v;
    };
    const website = webField("website");
    const bookingUrl = webField("bookingUrl");
    const social = (k: ColumnKey) => {
      const v = withHttps(get(k)).replace(/^http:\/\//i, "https://");
      if (v && (!SOCIAL[k]!.test(v) || v.length > 200)) err(k, `${labelOf(k)} must be an ${SITE[k]} link.`.replace("an facebook", "a facebook").replace("an linkedin", "a linkedin"));
      return v;
    };
    const instagram = social("instagram");
    const facebook = social("facebook");
    const linkedin = social("linkedin");
    const image = (k: ColumnKey) => {
      const v = get(k);
      if (v && (!/^https:\/\//i.test(v) || v.length > 500 || !URL_OK.safeParse(v).success)) err(k, `${labelOf(k)} must be an https link.`);
      return v;
    };
    const logoUrl = image("logoUrl");
    const coverUrl = image("coverUrl");

    for (const [k, m] of bad) issues.push({ rowNo: raw.rowNo, column: k, level: "error", message: m });
    if (bad.size) continue;
    records.push({
      rowNo: raw.rowNo,
      data: {
        name: get("name"), ownerFirst: get("ownerFirst"), ownerLast: get("ownerLast"), ownerEmail, ownerTitle: get("ownerTitle"),
        category, sub, kind: (kind || "storefront") as CompanyRow["kind"], description: get("description"), about: get("about"),
        city: get("city"), province, street: get("street"), postal, showAddress, bizEmail, showEmail, phone, showPhone,
        website, bookingUrl, serviceArea: get("serviceArea"), instagram, facebook, linkedin, logoUrl, coverUrl,
      },
    });
  }

  // the same email, or the same company in the same city, twice in the file: an error on every copy
  const dupes = (key: (r: RawRow) => string, column: ColumnKey, message: (rowNos: number[], r: RawRow) => string) => {
    const seen = new Map<string, RawRow[]>();
    for (const r of rows) {
      const k = key(r);
      if (k) seen.set(k, [...(seen.get(k) ?? []), r]);
    }
    for (const group of seen.values()) {
      if (group.length < 2) continue;
      const nos = group.map((g) => g.rowNo);
      for (const g of group) issues.push({ rowNo: g.rowNo, column, level: "error", message: message(nos, group[0]) });
    }
  };
  const and = (nos: number[]) => (nos.length === 2 ? `${nos[0]} and ${nos[1]}` : `${nos.slice(0, -1).join(", ")} and ${nos[nos.length - 1]}`);
  dupes((r) => (r.cells.ownerEmail ?? "").trim().toLowerCase(), "ownerEmail", (nos) => `Rows ${and(nos)} use the same email.`);
  dupes(
    (r) => (r.cells.name && r.cells.city ? `${nameKey(r.cells.name)}|${r.cells.city.trim().toLowerCase()}` : ""),
    "name",
    (nos, first) => `Rows ${and(nos)} are both ${first.cells.name!.trim()}, ${first.cells.city!.trim()}.`,
  );
  const dupRows = new Set(issues.filter((i) => i.message.startsWith("Rows ")).map((i) => i.rowNo));
  issues.sort((a, b) => a.rowNo - b.rowNo || COLUMNS.findIndex((c) => c.key === a.column) - COLUMNS.findIndex((c) => c.key === b.column));
  return { records: records.filter((r) => !dupRows.has(r.rowNo)), issues };
}

/** The problems as CSV (Row, Column, Problem, Value). A value that could run as a formula in Excel gets a leading '. */
export function problemsCsv(issues: RowIssue[], rows: RawRow[]): string {
  const byRow = new Map(rows.map((r) => [r.rowNo, r]));
  const safe = (v: string) => (STARTS_BAD.test(v) ? `'${v}` : v);
  const cell = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = ["Row,Column,Problem,Value"];
  for (const i of issues) {
    const value = i.column ? byRow.get(i.rowNo)?.cells[i.column] ?? "" : "";
    lines.push([String(i.rowNo), i.column ? labelOf(i.column) : "", safe(i.message), safe(value)].map(cell).join(","));
  }
  return lines.join("\r\n");
}
