import { describe, expect, it } from "vitest";
import { gst, loanPay, srCalc, tlM } from "@/lib/tools/data";

// Update 13 checklist: 1,000 → $1,130.00 in Ontario and 250 → $287.44 in Quebec
describe("GST/HST calculator", () => {
  it("adds Ontario HST", () => expect(tlM(gst("ON", 1000, "add").tot)).toBe("$1,130.00"));
  it("adds GST and QST in Quebec", () => expect(tlM(gst("QC", 250, "add").tot)).toBe("$287.44"));
  it("finds the tax inside a total", () => expect(tlM(gst("ON", 1130, "remove").base)).toBe("$1,000.00"));
});
describe("loan calculator", () => {
  it("monthly payment on $50,000 at 7.5% over 5 years", () => expect(loanPay(50000, 7.5, 5, 12).toFixed(2)).toBe("1001.90"));
});

// Update 95: SR&ED Refund Calculator. $250,000 wages at 80%, $60,000 contractors, $15,000 materials, a CCPC.
describe("SR&ED refund calculator", () => {
  const base = { wages: 250000, share: 80, contr: 60000, mat: 15000, grants: 0, ccpc: true, prior: null };
  it("Ontario: OITC 8% + ORDTC 3.5%, then 35% federal on the rest", () => {
    const c = srCalc({ ...base, prov: "ON" });
    expect(Math.round(c.Q)).toBe(373000);
    expect(Math.round(c.P)).toBe(41851);
    expect(Math.round(c.fed)).toBe(115902);
    expect(Math.round(c.cut)).toBe(12011);
  });
  it("PEI has no provincial credit: federal 35% only", () => expect(Math.round(srCalc({ ...base, prov: "PE" }).T)).toBe(130550));
  it("Quebec CRIC leaves out the overhead allowance and the first $50,000", () => expect(Math.round(srCalc({ ...base, prov: "QC" }).P)).toBe(63900));
  it("Federal is 35% on the first $6M, then 15%", () => {
    const c = srCalc({ ...base, wages: 8000000, share: 100, contr: 0, mat: 0, prov: "PE" });
    expect(Math.round(c.fed)).toBe(Math.round(6e6 * 0.35 + 6.4e6 * 0.15));
  });
  it("Not a CCPC: 15% and nothing refunded", () => {
    const c = srCalc({ ...base, ccpc: false, prov: "NT" });
    expect(Math.round(c.fed)).toBe(Math.round(373000 * 0.15));
    expect(c.cash).toBe(0);
  });
});
