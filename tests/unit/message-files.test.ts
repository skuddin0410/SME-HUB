import { describe, expect, it } from "vitest";
import { fileIcon, fileKind, fileLabel, isMessageFilePath, sniffOk } from "@/lib/message-files";

describe("fileKind (what can be sent in a message)", () => {
  it("knows the allowed kinds by extension, any case", () => {
    expect(fileKind("Quote.PDF")).toEqual({ ext: "pdf", mime: "application/pdf", image: false });
    expect(fileKind("photo.jpeg")?.mime).toBe("image/jpeg");
    expect(fileKind("photo.jpg")?.image).toBe(true);
    expect(fileKind("deck.pptx")?.mime).toBe("application/vnd.openxmlformats-officedocument.presentationml.presentation");
    expect(fileKind("list.csv")?.mime).toBe("text/csv");
  });
  it("refuses everything else", () => {
    for (const n of ["page.html", "logo.svg", "setup.exe", "archive.zip", "old.doc", "noext", "x.pdf.exe"]) expect(fileKind(n)).toBeNull();
  });
});

describe("sniffOk (the first bytes match the kind)", () => {
  const b = (...x: number[]) => new Uint8Array(x);
  it("checks PDFs, images and Office files", () => {
    expect(sniffOk("pdf", b(0x25, 0x50, 0x44, 0x46, 0x2d))).toBe(true);
    expect(sniffOk("pdf", b(0x3c, 0x68, 0x74, 0x6d, 0x6c))).toBe(false);
    expect(sniffOk("png", b(0x89, 0x50, 0x4e, 0x47))).toBe(true);
    expect(sniffOk("jpg", b(0xff, 0xd8, 0xff, 0xe0))).toBe(true);
    expect(sniffOk("docx", b(0x50, 0x4b, 0x03, 0x04))).toBe(true);
    expect(sniffOk("xlsx", b(0x25, 0x50, 0x44, 0x46))).toBe(false);
  });
  it("lets text files through", () => { expect(sniffOk("csv", b(0x61, 0x2c, 0x62))).toBe(true); });
});

describe("isMessageFilePath (only your own upload)", () => {
  const me = "00000000-0000-4000-8000-000000000001";
  it("accepts your folder and the server's naming", () => {
    expect(isMessageFilePath(`${me}/msg-11111111-1111-4111-8111-111111111111.pdf`, me)).toBe(true);
  });
  it("refuses other folders, other names and tricks", () => {
    expect(isMessageFilePath(`00000000-0000-4000-8000-000000000002/msg-11111111-1111-4111-8111-111111111111.pdf`, me)).toBe(false);
    expect(isMessageFilePath(`${me}/../x/msg-11111111-1111-4111-8111-111111111111.pdf`, me)).toBe(false);
    expect(isMessageFilePath(`${me}/msg-11111111-1111-4111-8111-111111111111.html`, me)).toBe(false);
  });
});

describe("fileLabel and fileIcon", () => {
  it("shows sizes the way people read them", () => {
    expect(fileLabel(900)).toBe("900 B");
    expect(fileLabel(120_000)).toBe("117 KB");
    expect(fileLabel(2_400_000)).toBe("2.3 MB");
  });
  it("picks an icon by kind", () => {
    expect(fileIcon("application/pdf")).toBe("PDF");
    expect(fileIcon("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")).toBe("XLS");
    expect(fileIcon("text/plain")).toBe("TXT");
  });
});
