import { describe, expect, it } from "vitest";
import { isLeaderHeadline } from "@/lib/motd-rules";

describe("Entrepreneur of the Day: owners, founders and CEOs only", () => {
  it("accepts people who run a business", () => {
    for (const h of ["Owner, Cedarline Office Solutions", "Co-Founder & CEO, Acme", "Sr. Media Relations, CANADIAN SME | Founder, She & Success", "President, Northside Coffee"]) expect(isLeaderHeadline(h)).toBe(true);
  });
  it("leaves out managers, employees and vice presidents", () => {
    for (const h of ["Manager, CanadianSME Small Business Magazine", "Sr. Media Manager, CanadianSME", "Senior Developer, CanadianSME", "Vice President, Sales, Acme", "", null]) expect(isLeaderHeadline(h)).toBe(false);
  });
});
