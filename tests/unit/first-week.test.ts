import { describe, expect, it } from "vitest";
import { weekRole, WEEK_COPY } from "@/lib/first-week";

describe("Your first week: welcome by kind of member", () => {
  it("welcomes owners, working professionals and advisors differently", () => {
    expect(WEEK_COPY[weekRole("owner", true)].hi).toBe("Let’s find your first customers.");
    expect(WEEK_COPY[weekRole("provider", false)].hi).toBe("Let’s find your next connections.");
    expect(WEEK_COPY[weekRole("advisor", true)].hi).toBe("Let’s find owners you can help.");
  });
  it("treats a marketing or sales manager as a working professional even on an older account", () => {
    expect(weekRole("owner", false, "Marketing Manager at Maple Foods")).toBe("pro");
    expect(weekRole("owner", false, "Sales Director, Northwind")).toBe("pro");
    expect(weekRole("owner", false, "Founder & CEO, Northwind")).toBe("owner");
    expect(weekRole("owner", false, "")).toBe("owner");
  });
  it("anyone who owns a business page is welcomed as an owner", () => {
    expect(weekRole("owner", true, "Marketing Manager")).toBe("owner");
    expect(weekRole("team", false)).toBe("pro");
  });
});
