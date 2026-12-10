import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { buildTemplate, COLUMNS } from "@/lib/import/template";

const LISTS = {
  categories: ["Food & Drink", "Finance, Accounting & Insurance", "Retail & Shops"],
  specialities: { "Food & Drink": ["Bakeries", "Cafés and coffee shops"], "Finance, Accounting & Insurance": ["Bookkeeping"], "Retail & Shops": ["Gift shops"] },
};
const colOf = (key: string) => COLUMNS.findIndex((c) => c.key === key) + 1;

async function template() {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await buildTemplate(LISTS)) as unknown as ExcelJS.Buffer);
  return wb;
}

describe("the Excel template", () => {
  it("has Read me, Companies and a hidden Lists sheet", async () => {
    const wb = await template();
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Read me", "Companies", "Lists"]);
    expect(wb.getWorksheet("Lists")!.state).toBe("hidden");
    expect(wb.getWorksheet("Read me")!.getCell("A1").text).toMatch(/50 companies/);
  });

  it("Companies row 1 equals the COLUMNS headers, and required ones end in *", async () => {
    const ws = (await template()).getWorksheet("Companies")!;
    const row1 = COLUMNS.map((_, i) => ws.getRow(1).getCell(i + 1).text);
    expect(row1).toEqual(COLUMNS.map((c) => c.header));
    expect(COLUMNS.filter((c) => c.required).every((c) => c.header.endsWith(" *"))).toBe(true);
    expect(COLUMNS.filter((c) => !c.required).every((c) => !c.header.endsWith("*"))).toBe(true);
    expect(COLUMNS.find((c) => c.key === "ownerFirst")!.header).toBe("First name *");
    expect(COLUMNS.find((c) => c.key === "ownerLast")!.header).toBe("Last name *");
    expect(COLUMNS.find((c) => c.key === "ownerEmail")!.header).toBe("Email *");
  });

  it("Category, Province, Business type and the three Show… columns have list validation", async () => {
    const ws = (await template()).getWorksheet("Companies")!;
    for (const key of ["category", "province", "kind", "showAddress", "showEmail", "showPhone"]) {
      const v = ws.getRow(2).getCell(colOf(key)).dataValidation;
      expect(v?.type, key).toBe("list");
      expect(ws.getRow(51).getCell(colOf(key)).dataValidation?.type, `${key} row 51`).toBe("list");
    }
    expect(ws.getRow(2).getCell(colOf("province")).dataValidation!.formulae![0]).toContain("AB,BC,MB");
    expect(ws.getRow(2).getCell(colOf("kind")).dataValidation!.formulae![0]).toBe('"Storefront,Service,Online"');
    expect(ws.getRow(2).getCell(colOf("showEmail")).dataValidation!.formulae![0]).toBe('"Yes,No"');
  });

  it("Subcategory validation looks up the chosen category's list (INDIRECT + VLOOKUP)", async () => {
    const wb = await template();
    const ws = wb.getWorksheet("Companies")!;
    const cat = ws.getRow(2).getCell(colOf("category")).address.replace(/\d+$/, "");
    const f = ws.getRow(2).getCell(colOf("sub")).dataValidation!.formulae![0];
    expect(f).toMatch(/^INDIRECT\(VLOOKUP\(\$?[A-Z]+\$?2,Lists!/);
    expect(f).toContain(cat);
    // the range named for "Finance, Accounting & Insurance" holds its specialities
    const lists = wb.getWorksheet("Lists")!;
    const names = new Map<string, string>();
    lists.getColumn(1).eachCell((c, r) => { if (r > 1 && c.text) names.set(c.text, lists.getRow(r).getCell(2).text); });
    const rangeName = names.get("Finance, Accounting & Insurance")!;
    expect(rangeName).toMatch(/^[A-Za-z_][A-Za-z0-9_]*$/);
    const ranges = wb.definedNames.getRanges(rangeName).ranges;
    expect(ranges.length).toBe(1);
  });

  it("the Lists sheet holds every live category", async () => {
    const lists = (await template()).getWorksheet("Lists")!;
    const cats: string[] = [];
    lists.getColumn(1).eachCell((c, r) => { if (r > 1 && c.text) cats.push(c.text); });
    expect(cats).toEqual(LISTS.categories);
  });
});

// ---------------------------------------------------------------- Task 3: reading and checking the file
import { checkRows, ImportFileError, MAX_BYTES, nameKey, problemsCsv, readCompanySheet, type RawRow } from "@/lib/import/companies";
import { goodRow, makeWorkbook } from "./fixtures/xlsx";
import JSZip from "jszip";

const read = async (rows: Record<string, unknown>[], opts?: Parameters<typeof makeWorkbook>[1]) => readCompanySheet(await makeWorkbook(rows, opts));
const fileError = async (buf: Buffer) => {
  try {
    await readCompanySheet(buf);
    return "no error";
  } catch (e) {
    return e instanceof ImportFileError ? e.message : `other: ${(e as Error).message}`;
  }
};
const check = async (rows: Record<string, unknown>[]) => checkRows((await read(rows)).rows, LISTS);
const messages = (r: ReturnType<typeof checkRows>, rowNo?: number) => r.issues.filter((i) => rowNo == null || i.rowNo === rowNo).map((i) => i.message);

describe("reading the file", () => {
  it("exactly 50 valid rows give 50 clean records and no issues", async () => {
    const r = await check(Array.from({ length: 50 }, (_, i) => goodRow(i + 1)));
    expect(r.issues).toEqual([]);
    expect(r.records).toHaveLength(50);
    expect(r.records[0]).toMatchObject({ rowNo: 2, data: { name: "Maple Bakery 1", ownerEmail: "priya1@maplebakery.ca", kind: "storefront", phone: "4165550134", website: "https://maplebakery.ca", province: "ON" } });
  });
  it("51 rows are refused", async () => {
    expect(await fileError(await makeWorkbook(Array.from({ length: 51 }, (_, i) => goodRow(i + 1))))).toBe("The file has 51 companies. The limit is 50 per import. Split it into two files.");
  });
  it("50 rows plus 30 empty rows at the bottom count as 50", async () => {
    expect((await read(Array.from({ length: 50 }, (_, i) => goodRow(i + 1)), { blankRowsAfter: 30 })).rows).toHaveLength(50);
  });
  it("a header-only sheet has no companies", async () => {
    expect(await fileError(await makeWorkbook([]))).toBe("The sheet has no companies in it.");
  });
  it("columns in another order are read by header, and an unknown column is a warning", async () => {
    const headers = ["Email *", "Company name *", "Favourite colour", ...COLUMNS.map((c) => c.header).filter((h) => h !== "Email *" && h !== "Company name *")];
    const r = await read([{ ...goodRow(1), "Favourite colour": "blue" }], { headers });
    expect(r.rows[0].cells.ownerEmail).toBe("priya1@maplebakery.ca");
    expect(r.rows[0].cells.name).toBe("Maple Bakery 1");
    expect(r.warnings).toEqual(['Column "Favourite colour" isn\'t used and was skipped.']);
  });
  it("headers match without the * and in any capitals", async () => {
    const headers = COLUMNS.map((c) => c.header.replace(" *", "").toUpperCase());
    expect((await read([goodRow(1)], { headers })).rows[0].cells.ownerEmail).toBe("priya1@maplebakery.ca");
  });
  it("a missing required column is refused, by name", async () => {
    expect(await fileError(await makeWorkbook([goodRow(1)], { headers: COLUMNS.map((c) => c.header).filter((h) => h !== "Email *") }))).toBe("Missing columns: Email.");
  });
  it("a file made from the older template (Owner first name, Owner last name, Owner email) still imports", async () => {
    const old: Record<string, string> = { "First name *": "Owner first name *", "Last name *": "Owner last name *", "Email *": "Owner email *" };
    const headers = COLUMNS.map((c) => old[c.header] ?? c.header);
    const row = { ...goodRow(1), "Owner first name": "Priya", "Owner last name": "Raman", "Owner email": "priya1@maplebakery.ca" };
    delete (row as Record<string, unknown>).ownerFirst; delete (row as Record<string, unknown>).ownerLast; delete (row as Record<string, unknown>).ownerEmail;
    const r = await read([row], { headers });
    expect([r.rows[0].cells.ownerFirst, r.rows[0].cells.ownerLast, r.rows[0].cells.ownerEmail]).toEqual(["Priya", "Raman", "priya1@maplebakery.ca"]);
    expect(r.warnings).toEqual([]);
  });
  it("a sheet not called Companies is refused", async () => {
    expect(await fileError(await makeWorkbook([goodRow(1)], { sheetName: "Sheet1" }))).toBe('Couldn\'t find a sheet called "Companies". Use the template.');
  });
  it("a CSV, an old .xls, a renamed .docx, an empty file and a 3 MB file are each refused with their own message", async () => {
    expect(await fileError(Buffer.from("Company name *,Owner email *\nMaple,priya@x.ca\n"))).toBe("This isn't an .xlsx file. Save it as Excel Workbook (.xlsx).");
    expect(await fileError(Buffer.concat([Buffer.from("d0cf11e0a1b11ae1", "hex"), Buffer.alloc(600)]))).toBe("This is an old .xls file. Save it as Excel Workbook (.xlsx).");
    const docx = new JSZip();
    docx.file("[Content_Types].xml", "<Types/>");
    docx.file("word/document.xml", "<w:document/>");
    expect(await fileError((await docx.generateAsync({ type: "nodebuffer" })) as Buffer)).toBe("This isn't an Excel workbook. Save it as Excel Workbook (.xlsx).");
    expect(await fileError(Buffer.alloc(0))).toBe("The file is empty.");
    expect(await fileError(Buffer.concat([Buffer.from("504b0304", "hex"), Buffer.alloc(3 * 1024 * 1024)]))).toBe("The file is bigger than 2 MB.");
    expect(MAX_BYTES).toBe(2 * 1024 * 1024);
  });
  it("a damaged zip is refused", async () => {
    expect(await fileError(Buffer.concat([Buffer.from("504b0304", "hex"), Buffer.alloc(200, 7)]))).toBe("The file is damaged. Save it again from Excel.");
  });
  it("a workbook with macros is refused", async () => {
    expect(await fileError(await makeWorkbook([goodRow(1)], { extraEntries: { "xl/vbaProject.bin": Buffer.from("macro") } }))).toBe("Files with macros aren't accepted.");
  });
  it("a zip that unpacks to 50 MB is refused before the workbook is opened", async () => {
    expect(await fileError(await makeWorkbook([goodRow(1)], { extraEntries: { "xl/media/huge.bin": Buffer.alloc(50 * 1024 * 1024) } }))).toBe("The file is too large inside. Use the template.");
  });
  it("rich text, hyperlink, date and number cells are read as plain text", async () => {
    const r = await read([goodRow(1, {
      name: { richText: [{ text: "Maple " }, { text: "Bakery", font: { bold: true } }] },
      website: { text: "maplebakery.ca", hyperlink: "https://maplebakery.ca" },
      about: new Date(Date.UTC(2026, 10, 30)),
      phone: 4165550134,
    })]);
    expect(r.rows[0].cells).toMatchObject({ name: "Maple Bakery", website: "maplebakery.ca", about: "2026-11-30", phone: "4165550134" });
  });
});

describe("checking each row", () => {
  it("a formula cell is an error naming the column", async () => {
    const r = await check([goodRow(1, { website: { formula: 'HYPERLINK("https://x.ca")', result: "x" } })]);
    expect(r.issues).toEqual([{ rowNo: 2, column: "website", level: "error", message: "Website is a formula. Type the value instead." }]);
  });
  it("text starting with = + - or @ is refused, and the problems CSV writes it safely", async () => {
    const rows = [goodRow(1, { name: "=SUM(1)" }), goodRow(2, { city: "+Toronto" }), goodRow(3, { ownerTitle: "-CEO" }), goodRow(4, { about: "@me" })];
    const parsed = await read(rows);
    const r = checkRows(parsed.rows, LISTS);
    expect(messages(r)).toEqual(["Company name can't start with =.", "City can't start with +.", "Owner job title can't start with -.", "About can't start with @."]);
    const csv = problemsCsv(r.issues, parsed.rows);
    expect(csv.split("\r\n")[0]).toBe("Row,Column,Problem,Value");
    expect(csv).toContain(`2,Company name,Company name can't start with =.,'=SUM(1)`);
    expect(csv).toContain(`3,City,City can't start with +.,'+Toronto`);
  });
  it("a phone may start with +1 or have spaces", async () => {
    const r = await check([goodRow(1, { phone: "+1 (416) 555 0134" }), goodRow(2, { phone: "1-416-555-0134" })]);
    expect(r.issues).toEqual([]);
    expect(r.records.map((x) => x.data.phone)).toEqual(["4165550134", "4165550134"]);
  });
  it("the same owner email twice, in different capitals, is an error on both rows", async () => {
    const r = await check([goodRow(1, { ownerEmail: "Priya@Maple.ca" }), goodRow(2), goodRow(3, { ownerEmail: "priya@maple.ca" })]);
    expect(r.issues.filter((i) => i.column === "ownerEmail")).toEqual([
      { rowNo: 2, column: "ownerEmail", level: "error", message: "Rows 2 and 4 use the same email." },
      { rowNo: 4, column: "ownerEmail", level: "error", message: "Rows 2 and 4 use the same email." },
    ]);
  });
  it("the same company name and city twice is an error on both rows", async () => {
    const r = await check([goodRow(1, { name: "Maple Bakery Inc." }), goodRow(2, { name: "maple bakery inc" })]);
    expect(messages(r)).toEqual(["Rows 2 and 3 are both Maple Bakery Inc., Toronto.", "Rows 2 and 3 are both Maple Bakery Inc., Toronto."]);
    expect(nameKey("Maple Bakery Inc.")).toBe("maplebakeryinc");
  });
  it("every format rule gives one clear message", async () => {
    const bad = (over: Record<string, unknown>) => check([goodRow(1, over)]).then((r) => messages(r));
    expect(await bad({ ownerEmail: "" })).toEqual(["Email is empty."]);
    expect(await bad({ ownerEmail: "priya@" })).toEqual(["Email must be a valid email."]);
    expect(await bad({ province: "Ontario" })).toEqual(["Province must be a two-letter code such as ON."]);
    expect(await bad({ postal: "12345" })).toEqual(["Postal code must look like A1A 1A1."]);
    expect(await bad({ phone: "555-0134" })).toEqual(["Business phone must have 10 digits."]);
    expect(await bad({ website: "not a site" })).toEqual(["Website must be a web address."]);
    expect(await bad({ instagram: "https://facebook.com/maple" })).toEqual(["Instagram must be an instagram.com link."]);
    expect(await bad({ linkedin: "linkedin.com/company/maple" })).toEqual([]);
    expect(await bad({ category: "Pottery" })).toEqual(["Category must be one of SMB Circle's categories."]);
    expect(await bad({ sub: "Plumbers" })).toEqual(["Subcategory must be one from the list for Food & Drink."]);
    expect(await bad({ kind: "Shop" })).toEqual(["Business type must be Storefront, Service or Online."]);
    expect(await bad({ showEmail: "maybe" })).toEqual(["Show email on page must be Yes or No."]);
    expect(await bad({ logoUrl: "http://maple.ca/logo.png" })).toEqual(["Logo URL must be an https link."]);
    expect(await bad({ bizEmail: "hello at maple" })).toEqual(["Business email must be a valid email."]);
  });
  it("normalises what it accepts", async () => {
    const r = await check([goodRow(1, { province: "on", postal: "m5h2n2", showEmail: "YES", kind: "online", website: "maple.ca", ownerEmail: " Priya@Maple.CA " })]);
    expect(r.issues).toEqual([]);
    expect(r.records[0].data).toMatchObject({ province: "ON", postal: "M5H 2N2", showEmail: true, showPhone: false, kind: "online", website: "https://maple.ca", ownerEmail: "priya@maple.ca" });
  });
  it("an old category name is saved as the current one", async () => {
    const r = await check([goodRow(1, { category: "Finance & Accounting", sub: "Bookkeeping" })]);
    expect(r.issues).toEqual([]);
    expect(r.records[0].data.category).toBe("Finance, Accounting & Insurance");
  });
  it("a description of 19 or 1,001 characters is refused; 20 and 1,000 pass", async () => {
    expect(messages(await check([goodRow(1, { description: "x".repeat(19) })]))).toEqual(["Short description needs at least 20 characters."]);
    expect(messages(await check([goodRow(1, { description: "x".repeat(1001) })]))).toEqual(["Short description must be 1,000 characters or fewer."]);
    expect((await check([goodRow(1, { description: "x".repeat(20) }), goodRow(2, { description: "y".repeat(1000) })])).issues).toEqual([]);
  });
  it("a row with problems gives no record; the others still do", async () => {
    const r = await check([goodRow(1), goodRow(2, { province: "XX" })]);
    expect(r.records.map((x) => x.rowNo)).toEqual([2]);
  });
  it("RawRow keeps the real Excel row number", async () => {
    const rows: RawRow[] = (await read([goodRow(1), goodRow(2)])).rows;
    expect(rows.map((r) => r.rowNo)).toEqual([2, 3]);
  });
});

describe("set-up links", () => {
  it("newSetupToken gives 43 base64url chars, its hash is sha256 hex, and 1,000 tokens are all different", async () => {
    const { newSetupToken, hashSetupToken, SETUP_DAYS, setupUrl } = await import("@/lib/import/setup-token");
    const { createHash } = await import("node:crypto");
    const seen = new Set<string>();
    for (let i = 0; i < 1000; i++) {
      const { token, hash } = newSetupToken();
      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(hash).toBe(createHash("sha256").update(token).digest("hex"));
      expect(hashSetupToken(token)).toBe(hash);
      seen.add(token);
    }
    expect(seen.size).toBe(1000);
    expect(SETUP_DAYS).toBe(14);
    expect(setupUrl("https://test.smbcircle.com/", "abc")).toBe("https://test.smbcircle.com/auth/setup?t=abc");
  });
  it("hashSetupToken refuses wrong lengths and characters", async () => {
    const { hashSetupToken } = await import("@/lib/import/setup-token");
    for (const bad of ["", "a".repeat(42), "a".repeat(44), "a".repeat(42) + "=", "a".repeat(42) + "/", "a".repeat(42) + " "]) expect(hashSetupToken(bad)).toBeNull();
    expect(hashSetupToken("a".repeat(43))).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("files saved by Excel Online, SharePoint or other tools", () => {
  // the way those tools write the same workbook: <x:…> tags, links written as full paths (/xl/…), and cell notes
  // whose drawing part has a name Excel desktop never uses
  async function likeExcelOnline(buf: Buffer): Promise<Buffer> {
    const JSZip = (await import("jszip")).default;
    const zip = await JSZip.loadAsync(buf);
    const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    for (const name of Object.keys(zip.files)) {
      if (!/^xl\/(workbook|worksheets\/sheet\d+)\.xml$/.test(name)) continue;
      let s = await zip.file(name)!.async("string");
      s = s.replace(/<(\/?)(?=[A-Za-z])/g, "<$1x:").replace(/<x:\?/g, "<?").replace(`xmlns="${MAIN}"`, `xmlns:x="${MAIN}"`);
      zip.file(name, s);
    }
    for (const name of Object.keys(zip.files)) {
      if (!name.endsWith(".rels")) continue;
      const base = name.replace(/_rels\/[^/]+\.rels$/, "");
      let s = await zip.file(name)!.async("string");
      s = s.replace(/Target="(?!\/)([^"]+)"/g, (_m, t: string) => `Target="/${new URL(t, `http://x/${base}`).pathname.slice(1)}"`);
      zip.file(name, s);
    }
    // a note on the Companies sheet, stored the way those tools store it
    const sheet = Object.keys(zip.files).find((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n) && n !== "xl/worksheets/sheet1.xml") ?? "xl/worksheets/sheet1.xml";
    const relsName = sheet.replace("worksheets/", "worksheets/_rels/") + ".rels";
    const rel = '<Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="/xl/comments1.xml" Id="Rc1" /><Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/vmlDrawing" Target="/xl/drawings/vmldrawing.vml" Id="Rv1" />';
    const rels = zip.file(relsName) ? (await zip.file(relsName)!.async("string")).replace("</Relationships>", `${rel}</Relationships>`)
      : `<?xml version="1.0" encoding="utf-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rel}</Relationships>`;
    zip.file(relsName, rels);
    zip.file(sheet, (await zip.file(sheet)!.async("string")).replace("</x:worksheet>", '<x:legacyDrawing r:id="Rv1" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" /></x:worksheet>'));
    zip.file("xl/comments1.xml", `<?xml version="1.0"?><x:comments xmlns:x="${MAIN}"><x:authors><x:author>A</x:author></x:authors><x:commentList><x:comment ref="A1" authorId="0"><x:text><x:t>note</x:t></x:text></x:comment></x:commentList></x:comments>`);
    zip.file("xl/drawings/vmldrawing.vml", "<xml></xml>");
    return (await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" })) as Buffer;
  }

  it("a file saved this way is read like any other, with the same rows", async () => {
    const plain = await makeWorkbook([goodRow(1), goodRow(2)]);
    const online = await likeExcelOnline(plain);
    // the file really is in that format, and Excel desktop's reader alone can't open it
    const ExcelJS = (await import("exceljs")).default;
    await expect(new ExcelJS.Workbook().xlsx.load(online as unknown as ArrayBuffer)).rejects.toThrow();
    const a = await readCompanySheet(plain);
    const b = await readCompanySheet(online);
    expect(b.rows.map((r) => r.cells)).toEqual(a.rows.map((r) => r.cells));
    expect(b.rows.length).toBe(2);
  });
});
