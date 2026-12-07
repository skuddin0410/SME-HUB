import ExcelJS from "exceljs";

/**
 * The bulk company import's columns (plan: docs/superpowers/plans/2026-11-30-bulk-company-import.md).
 * The single list the template, the parser, the checks and the preview all read: adding a field means one entry here
 * plus a rule in the row checks (lib/import/companies.ts). Headers are matched case-insensitively, ignoring the "*".
 */
export type ColumnKey =
  | "name" | "ownerFirst" | "ownerLast" | "ownerEmail" | "ownerTitle" | "category" | "sub" | "kind" | "description" | "about"
  | "city" | "province" | "street" | "postal" | "showAddress" | "bizEmail" | "showEmail" | "phone" | "showPhone" | "website"
  | "bookingUrl" | "serviceArea" | "instagram" | "facebook" | "linkedin" | "logoUrl" | "coverUrl";

/** `was`: older headers for the same column, so a file made from an earlier template still imports. */
export type Column = { key: ColumnKey; header: string; required: boolean; example: string; help: string; was?: string[] };

export const COLUMNS: Column[] = [
  { key: "name", header: "Company name *", required: true, example: "Maple Bakery", help: "1 to 100 characters." },
  { key: "ownerFirst", header: "First name *", required: true, example: "Priya", help: "The owner's first name. 1 to 60 characters.", was: ["Owner first name"] },
  { key: "ownerLast", header: "Last name *", required: true, example: "Raman", help: "The owner's last name. 1 to 60 characters.", was: ["Owner last name"] },
  { key: "ownerEmail", header: "Email *", required: true, example: "priya@maplebakery.ca", help: "The owner's email: they sign in with this. Once per file, and new to SMB Circle.", was: ["Owner email"] },
  { key: "ownerTitle", header: "Owner job title", required: false, example: "Founder", help: "80 characters at most." },
  { key: "category", header: "Category *", required: true, example: "Food & Drink", help: "Pick from the list." },
  { key: "sub", header: "Subcategory", required: false, example: "Bakeries", help: "Pick from the list for the chosen category." },
  { key: "kind", header: "Business type", required: false, example: "Storefront", help: "Storefront, Service or Online (Storefront if empty)." },
  { key: "description", header: "Short description *", required: true, example: "Small-batch sourdough, pastries and office catering in Toronto.", help: "20 to 1,000 characters." },
  { key: "about", header: "About", required: false, example: "", help: "2,000 characters at most." },
  { key: "city", header: "City *", required: true, example: "Toronto", help: "80 characters at most." },
  { key: "province", header: "Province *", required: true, example: "ON", help: "Two-letter code: AB, BC, MB, NB, NL, NS, NT, NU, ON, PE, QC, SK, YT." },
  { key: "street", header: "Street address", required: false, example: "120 Queen St W", help: "120 characters at most." },
  { key: "postal", header: "Postal code", required: false, example: "M5H 2N2", help: "Canadian format A1A 1A1." },
  { key: "showAddress", header: "Show address on page", required: false, example: "No", help: "Yes or No (No if empty)." },
  { key: "bizEmail", header: "Business email", required: false, example: "hello@maplebakery.ca", help: "A valid email." },
  { key: "showEmail", header: "Show email on page", required: false, example: "No", help: "Yes or No (No if empty)." },
  { key: "phone", header: "Business phone", required: false, example: "416-555-0134", help: "10 digits, any punctuation." },
  { key: "showPhone", header: "Show phone on page", required: false, example: "Yes", help: "Yes or No (No if empty)." },
  { key: "website", header: "Website", required: false, example: "maplebakery.ca", help: "A web address; https:// is added if it's missing." },
  { key: "bookingUrl", header: "Booking link", required: false, example: "", help: "A web address." },
  { key: "serviceArea", header: "Service area", required: false, example: "Greater Toronto Area", help: "120 characters at most." },
  { key: "instagram", header: "Instagram", required: false, example: "", help: "A full instagram.com profile link." },
  { key: "facebook", header: "Facebook", required: false, example: "", help: "A full facebook.com page link." },
  { key: "linkedin", header: "LinkedIn", required: false, example: "", help: "A full linkedin.com page link." },
  { key: "logoUrl", header: "Logo URL", required: false, example: "", help: "A public https link to a JPG, PNG or WebP image, 5 MB at most." },
  { key: "coverUrl", header: "Cover image URL", required: false, example: "", help: "As for the logo." },
];

export const PROVINCE_CODES = ["AB", "BC", "MB", "NB", "NL", "NS", "NT", "NU", "ON", "PE", "QC", "SK", "YT"] as const;
export const TEMPLATE_ROWS = 50;
export const TEMPLATE_FILE = "smb-circle-company-import-template.xlsx";

const letter = (key: ColumnKey) => {
  let n = COLUMNS.findIndex((c) => c.key === key) + 1;
  let s = "";
  while (n > 0) { s = String.fromCharCode(65 + ((n - 1) % 26)) + s; n = Math.floor((n - 1) / 26); }
  return s;
};
/** An Excel range name for a category ("Finance, Accounting & Insurance" → "c_Finance_Accounting_Insurance"). */
export const rangeName = (category: string) => `c_${category.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "")}`;

/** The .xlsx admins download: instructions, the Companies sheet with dropdowns, and a hidden Lists sheet. */
export async function buildTemplate(lists: { categories: string[]; specialities: Record<string, string[]> }): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "SMB Circle";

  const readme = wb.addWorksheet("Read me");
  readme.getColumn(1).width = 110;
  [
    "Import up to 50 companies per file. Save it as Excel Workbook (.xlsx), 2 MB at most.",
    "Fill in one company per row on the Companies sheet, from row 2. Columns marked * are required.",
    "Each row creates one SMB Circle account for the owner and one business page. Nothing is saved until every row passes the check.",
    "No email is sent. After the import you get a one-time set-up link for each owner, to share with them yourself.",
    "Type values; don't use formulas. Text can't start with = + - or @.",
    "",
    "Columns:",
    ...COLUMNS.map((c) => `${c.header}: ${c.help}${c.example ? ` Example: ${c.example}` : ""}`),
  ].forEach((t) => readme.addRow([t]));
  readme.getRow(1).font = { bold: true };

  const ws = wb.addWorksheet("Companies", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.addRow(COLUMNS.map((c) => c.header));
  ws.getRow(1).font = { bold: true };
  COLUMNS.forEach((c, i) => {
    ws.getColumn(i + 1).width = Math.max(14, Math.min(40, c.header.length + 4));
    ws.getRow(1).getCell(i + 1).note = c.help;
  });

  const listsWs = wb.addWorksheet("Lists", { state: "hidden" });
  listsWs.getRow(1).values = ["Category", "Range", "Provinces"];
  lists.categories.forEach((cat, i) => {
    listsWs.getRow(i + 2).getCell(1).value = cat;
    listsWs.getRow(i + 2).getCell(2).value = rangeName(cat);
  });
  PROVINCE_CODES.forEach((p, i) => (listsWs.getRow(i + 2).getCell(3).value = p));
  // each category's specialities in its own column, from D, under a name the Subcategory dropdown looks up
  lists.categories.forEach((cat, i) => {
    const col = listsWs.getColumn(4 + i);
    const subs = lists.specialities[cat] ?? [];
    col.header = cat;
    subs.forEach((s, j) => (listsWs.getRow(j + 2).getCell(4 + i).value = s));
    const L = col.letter;
    wb.definedNames.add(`'Lists'!$${L}$2:$${L}$${Math.max(2, subs.length + 1)}`, rangeName(cat));
  });

  const last = lists.categories.length + 1;
  const catCol = letter("category");
  const list = (key: ColumnKey, formula: string, title: string) => {
    for (let r = 2; r <= TEMPLATE_ROWS + 1; r++) {
      ws.getCell(`${letter(key)}${r}`).dataValidation = {
        type: "list", allowBlank: true, formulae: [formula], showErrorMessage: true, errorTitle: title, error: "Pick a value from the list.",
      };
    }
  };
  list("category", `Lists!$A$2:$A$${last}`, "Category");
  list("province", `"${PROVINCE_CODES.join(",")}"`, "Province");
  list("kind", '"Storefront,Service,Online"', "Business type");
  for (const k of ["showAddress", "showEmail", "showPhone"] as ColumnKey[]) list(k, '"Yes,No"', "Yes or No");
  for (let r = 2; r <= TEMPLATE_ROWS + 1; r++) {
    ws.getCell(`${letter("sub")}${r}`).dataValidation = {
      type: "list", allowBlank: true, formulae: [`INDIRECT(VLOOKUP($${catCol}${r},Lists!$A$2:$B$${last},2,FALSE))`],
      showErrorMessage: true, errorTitle: "Subcategory", error: "Pick a subcategory from the list for this category.",
    };
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
