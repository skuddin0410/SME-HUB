/**
 * Dec 4: files in messages. The kinds that can be sent, checked in the browser before upload and again by the
 * database (migration 0122), which takes the size and kind from storage, never from the browser.
 */
export const MESSAGE_FILE_MB = 25;
export const MESSAGE_FILE_BYTES = MESSAGE_FILE_MB * 1024 * 1024;

const KINDS: Record<string, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  csv: "text/csv",
  txt: "text/plain",
};

/** For the file picker's accept list. */
export const MESSAGE_FILE_ACCEPT = Object.keys(KINDS).map((e) => `.${e}`).join(",");
/** Said when a file isn't allowed. */
export const MESSAGE_FILE_HELP = "You can send PDFs, photos (JPG, PNG, WebP, GIF), Word, Excel and PowerPoint files, CSV and text files, up to 25 MB.";

export function fileKind(name: string): { ext: string; mime: string; image: boolean } | null {
  const m = /\.([A-Za-z0-9]+)$/.exec(name.trim());
  const ext = m?.[1].toLowerCase() ?? "";
  const mime = KINDS[ext];
  return mime ? { ext, mime, image: mime.startsWith("image/") } : null;
}

/** The first bytes of the file match its kind (a renamed web page or program is refused). */
export function sniffOk(ext: string, head: Uint8Array): boolean {
  const at = (...x: number[]) => x.every((v, i) => head[i] === v);
  switch (ext) {
    case "pdf": return at(0x25, 0x50, 0x44, 0x46);
    case "png": return at(0x89, 0x50, 0x4e, 0x47);
    case "jpg": case "jpeg": return at(0xff, 0xd8, 0xff);
    case "gif": return at(0x47, 0x49, 0x46, 0x38);
    case "webp": return at(0x52, 0x49, 0x46, 0x46);
    case "docx": case "xlsx": case "pptx": return at(0x50, 0x4b, 0x03, 0x04);
    default: return true; // csv and txt are plain text
  }
}

/** Only a path in the sender's own folder, named the way the upload names it. */
export function isMessageFilePath(path: string, userId: string): boolean {
  return new RegExp(`^${userId}/msg-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.(pdf|jpg|jpeg|png|webp|gif|docx|xlsx|pptx|csv|txt)$`).test(path);
}

export function fileLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** A short tag for the file card. */
export function fileIcon(mime: string | null | undefined): string {
  if (!mime) return "FILE";
  if (mime === "application/pdf") return "PDF";
  if (mime.startsWith("image/")) return "IMG";
  if (mime.includes("wordprocessing")) return "DOC";
  if (mime.includes("spreadsheet")) return "XLS";
  if (mime.includes("presentation")) return "PPT";
  if (mime === "text/csv") return "CSV";
  return "TXT";
}

/** What a sent file looks like to the page. */
export type MessageFile = { file_path: string | null; file_name: string | null; file_size: number | null; file_type: string | null };

/** The database's words about a file, for the person sending it. */
export function messageFileError(msg: string): string {
  if (/25 MB/.test(msg)) return "Files can be up to 25 MB.";
  if (/did not finish/.test(msg)) return "The file didn’t finish uploading. Attach it again.";
  if (/kind of file/.test(msg)) return "That kind of file can’t be sent.";
  return "That file can’t be sent. Attach it again.";
}
