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
    expect(COLUMNS.find((c) => c.key === "ownerEmail")!.header).toBe("Owner email *");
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
