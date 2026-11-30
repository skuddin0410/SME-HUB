import ExcelJS from "exceljs";
import JSZip from "jszip";
import { COLUMNS, type ColumnKey } from "@/lib/import/template";

/**
 * A test workbook built in code, so each test shows exactly what is in its file.
 * Row keys are column keys (e.g. "ownerEmail") or raw header text. A value can be a plain value or any ExcelJS cell
 * value (a formula, rich text, a hyperlink, a date).
 */
export async function makeWorkbook(
  rows: Record<string, unknown>[],
  opts: { headers?: string[]; sheetName?: string; extraEntries?: Record<string, Buffer>; blankRowsAfter?: number } = {},
): Promise<Buffer> {
  const headers = opts.headers ?? COLUMNS.map((c) => c.header);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(opts.sheetName ?? "Companies");
  ws.addRow(headers);
  const headerOf = (k: string) => COLUMNS.find((c) => c.key === (k as ColumnKey))?.header ?? k;
  for (const r of rows) {
    const row = ws.addRow([]);
    for (const [k, v] of Object.entries(r)) {
      // match the header the way a person might have retyped it (no *, any capitals)
      const key = (h: string) => h.toLowerCase().replace(/\*/g, "").replace(/\s+/g, " ").trim();
      const col = headers.findIndex((h) => key(h) === key(headerOf(k)));
      if (col >= 0) row.getCell(col + 1).value = v as ExcelJS.CellValue;
    }
  }
  // blank rows Excel keeps after the data (formatted but empty)
  for (let i = 0; i < (opts.blankRowsAfter ?? 0); i++) ws.addRow([]).getCell(1).style = { font: { bold: true } };
  let buf: Buffer = Buffer.from(await wb.xlsx.writeBuffer());
  if (opts.extraEntries) {
    const zip = await JSZip.loadAsync(buf);
    for (const [name, data] of Object.entries(opts.extraEntries)) zip.file(name, data);
    buf = (await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" })) as Buffer;
  }
  return buf;
}

/** One complete, valid company row (column keys). */
export function goodRow(n = 1, over: Partial<Record<ColumnKey, unknown>> = {}): Record<string, unknown> {
  return {
    name: `Maple Bakery ${n}`, ownerFirst: "Priya", ownerLast: "Raman", ownerEmail: `priya${n}@maplebakery.ca`, ownerTitle: "Founder",
    category: "Food & Drink", sub: "Bakeries", kind: "Storefront", description: "Small-batch sourdough, pastries and office catering in Toronto.",
    city: "Toronto", province: "ON", phone: "416-555-0134", website: "maplebakery.ca", ...over,
  };
}
