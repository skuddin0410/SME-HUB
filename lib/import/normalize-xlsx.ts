import JSZip from "jszip";

/**
 * Excel Online, SharePoint and other tools that build files with the Open XML SDK save a valid .xlsx in a form
 * Excel desktop never writes, and the reader (ExcelJS) can't open it ("The file is damaged"):
 *   - every tag carries a prefix for the spreadsheet namespace: <x:workbook>, <x:sheet>, <x:c>
 *   - links between the file's parts are full paths (/xl/worksheets/sheet1.xml) instead of relative ones
 *   - cell notes use a drawing part with a name ExcelJS doesn't expect (vmldrawing.vml)
 * This rewrites those parts the way Excel desktop writes them. Only cell values are read by the import, so cell notes
 * and their drawings are left out. A file already in Excel desktop's form comes back with its cells unchanged.
 * Runs after assertSafeZip, so the file's size and contents have already been checked.
 */
const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const NOTES = /\/relationships\/(comments|vmlDrawing|threadedComment|person)"/;

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** "/xl/worksheets/sheet1.xml" seen from "xl/" → "worksheets/sheet1.xml"; from "xl/worksheets/" → "sheet1.xml". */
function relative(target: string, base: string): string {
  const from = base.split("/").filter(Boolean);
  const to = target.replace(/^\//, "").split("/");
  let i = 0;
  while (i < from.length && i < to.length - 1 && from[i] === to[i]) i++;
  return "../".repeat(from.length - i) + to.slice(i).join("/");
}

export async function normalizeXlsx(buf: Buffer): Promise<Buffer> {
  const zip = await JSZip.loadAsync(buf);
  let changed = false;
  for (const name of Object.keys(zip.files)) {
    const f = zip.files[name];
    if (f.dir || !/\.(xml|rels)$/i.test(name)) continue;
    const before = await f.async("string");
    let s = before;
    // <x:workbook xmlns:x="…/main"> → <workbook xmlns="…/main">
    for (const m of before.matchAll(/xmlns:([A-Za-z_][\w.-]*)="([^"]+)"/g)) {
      if (m[2] !== MAIN) continue;
      const p = esc(m[1]);
      s = s.replace(new RegExp(`<(/?)${p}:`, "g"), "<$1").replace(new RegExp(`xmlns:${p}="${esc(MAIN)}"`, "g"), `xmlns="${MAIN}"`);
    }
    if (name.endsWith(".rels")) {
      const base = name.replace(/_rels\/[^/]+\.rels$/, "");
      s = s.replace(/Target="(\/[^"]+)"/g, (_m, t: string) => `Target="${relative(t, base)}"`);
      // a worksheet's notes and their drawings: not needed to read cell values
      if (/^xl\/worksheets\/_rels\//.test(name)) s = s.replace(/<Relationship\b[^>]*\/>/g, (r) => (NOTES.test(r) ? "" : r));
    }
    if (/^xl\/worksheets\/sheet[^/]*\.xml$/.test(name)) s = s.replace(/<legacyDrawing(HF)?\b[^>]*\/>/g, "");
    if (s !== before) {
      zip.file(name, s);
      changed = true;
    }
  }
  return changed ? ((await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" })) as Buffer) : buf;
}
