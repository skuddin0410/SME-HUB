import yauzl from "yauzl";

/** A problem with the uploaded file as a whole; its message is shown to the admin as it is. */
export class ImportFileError extends Error {}

const MAX_ENTRIES = 200;
const MAX_UNPACKED = 20 * 1024 * 1024;
const MAX_RATIO = 100;

/**
 * An .xlsx is a zip of XML files. Before ExcelJS opens one, check that it really is an Excel workbook, has no macros,
 * and isn't a zip bomb (too many entries, too much unpacked, or an entry that unpacks over 100 times its packed size).
 * Only the zip's directory is read here; nothing is unpacked.
 */
export function assertSafeZip(buf: Buffer): Promise<void> {
  return new Promise((resolve, reject) => {
    yauzl.fromBuffer(buf, { lazyEntries: true, autoClose: true }, (err, zip) => {
      if (err || !zip) return reject(new ImportFileError("The file is damaged. Save it again from Excel."));
      let entries = 0;
      let total = 0;
      let workbook = false;
      let done = false;
      const fail = (m: string) => {
        if (done) return;
        done = true;
        zip.close();
        reject(new ImportFileError(m));
      };
      zip.on("error", () => fail("The file is damaged. Save it again from Excel."));
      zip.on("entry", (e: yauzl.Entry) => {
        if (done) return;
        entries += 1;
        total += e.uncompressedSize;
        if (/(^|\/)vbaProject\.bin$/i.test(e.fileName)) return fail("Files with macros aren't accepted.");
        if (entries > MAX_ENTRIES || total > MAX_UNPACKED || e.uncompressedSize > MAX_RATIO * Math.max(e.compressedSize, 1024)) {
          return fail("The file is too large inside. Use the template.");
        }
        if (e.fileName === "xl/workbook.xml") workbook = true;
        zip.readEntry();
      });
      zip.on("end", () => {
        if (done) return;
        done = true;
        if (!workbook) return reject(new ImportFileError("This isn't an Excel workbook. Save it as Excel Workbook (.xlsx)."));
        resolve();
      });
      zip.readEntry();
    });
  });
}
