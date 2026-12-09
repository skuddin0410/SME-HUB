import { describe, expect, it } from "vitest";
import { csvCell, demoFilter, isBulkMemberAction, suspendText, toCsv } from "@/lib/cms-members";

describe("demoFilter", () => {
  it("defaults to real members only", () => {
    expect(demoFilter(undefined)).toBe("");
    expect(demoFilter("nonsense")).toBe("");
  });
  it("keeps all and only", () => {
    expect(demoFilter("all")).toBe("all");
    expect(demoFilter("only")).toBe("only");
  });
});

describe("isBulkMemberAction", () => {
  it("accepts the six actions only", () => {
    for (const a of ["suspend", "plan", "demo", "undemo", "delete", "export"]) expect(isBulkMemberAction(a)).toBe(true);
    expect(isBulkMemberAction("drop")).toBe(false);
    expect(isBulkMemberAction(null)).toBe(false);
  });
});

describe("suspendText", () => {
  it("joins the reason and the note", () => expect(suspendText("Spam or fake account", "Reply if wrong.")).toBe("Spam or fake account. Reply if wrong."));
  it("uses whichever is there", () => {
    expect(suspendText("Other", "")).toBe("Other");
    expect(suspendText(null, " Note ")).toBe("Note");
    expect(suspendText(null, null)).toBe("");
  });
});

describe("csv", () => {
  it("quotes commas, quotes and line breaks", () => {
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("two\nlines")).toBe('"two\nlines"');
  });
  it("defuses formulas", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("+1 416")).toBe("'+1 416");
  });
  it("writes empty cells for missing values", () => expect(csvCell(null)).toBe(""));
  it("builds rows with CRLF", () => expect(toCsv(["Name", "Email"], [["Ann", "a@x.ca"]])).toBe("Name,Email\r\nAnn,a@x.ca\r\n"));
});
