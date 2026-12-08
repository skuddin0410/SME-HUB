import { describe, expect, it } from "vitest";
import { askAbout } from "@/components/advisors/slider";

describe("Talk to an SMB Circle Advisor: the 'Ask about' line", () => {
  it("uses the first two services", () => {
    expect(askAbout("Legal", [{ name: "Lease review" }, { name: "Contract templates" }, { name: "Hiring" }])).toBe("Ask about lease review and contract templates");
  });
  it("falls back to the field, then a general line", () => {
    expect(askAbout("Finance", [])).toBe("Ask about finance");
    expect(askAbout(null, null)).toBe("Ask a question about your business");
  });
});
