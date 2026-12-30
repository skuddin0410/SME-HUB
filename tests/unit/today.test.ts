import { describe, expect, it } from "vitest";
import { greeting, todayList, whenText } from "@/lib/today";
import { draftReply, missing, payReminder, readNeed } from "@/lib/helpers";
import { cents, gst } from "@/lib/tools/data";
import { CATSYN, catTerms } from "@/lib/categories";
import { didYouMean } from "@/lib/search-help";

const quiet = { profileDone: true, waiting: 0, next: null, hasDates: true, grants: 0, hasBusiness: true };
const keys = (f: Partial<Parameters<typeof todayList>[0]>) => todayList({ ...quiet, ...f }).map((x) => x.key);

describe("Today: what to do next", () => {
  it("starts with what is already done, then the most urgent, and shows at most three open items", () => {
    expect(keys({ waiting: 2, next: { t: "GST/HST return", days: 1 }, grants: 5, hasBusiness: false })).toEqual(["profile", "reply", "date", "grants"]);
    expect(todayList({ ...quiet, waiting: 1 })[1].title).toBe("Reply to 1 customer");
  });
  it("leaves out dates that are far away, and asks for missing set-up", () => {
    expect(keys({ next: { t: "Payroll remittance", days: 46 } })).toEqual(["profile", "ask"]);
    expect(keys({ hasDates: false, profileDone: false })).toEqual(["setup", "profile", "ask"]);
  });
  it("works before the leads table exists", () => expect(keys({ waiting: null })).toEqual(["profile", "ask"]));
  it("says when in plain words", () => expect([-1, 0, 1, 9].map(whenText)).toEqual(["1 day late", "today", "tomorrow", "in 9 days"]));
  it("greets by Toronto time", () => {
    expect(greeting(new Date("2026-12-31T13:00:00Z"))).toBe("Good morning");
    expect(greeting(new Date("2026-12-31T18:00:00Z"))).toBe("Good afternoon");
    expect(greeting(new Date("2026-12-31T05:30:00Z"))).toBe("Good morning");
    expect(greeting(new Date("2026-12-31T23:00:00Z"))).toBe("Good evening");
  });
});

describe("GST/HST adds up to the cent", () => {
  it("rounds $1,250.50 in Ontario to $162.57 tax and $1,413.07", () => {
    const x = gst("ON", 1250.5, "add");
    expect([x.gst, x.tot]).toEqual([162.57, 1413.07]);
  });
  it("the lines equal the total in every province, both ways", () => {
    for (const p of ["AB", "BC", "MB", "NB", "NL", "NS", "NT", "NU", "ON", "PE", "QC", "SK", "YT"])
      for (const amt of [0.01, 0.99, 19.99, 100, 1250.5, 98765.43])
        for (const m of ["add", "remove"] as const) {
          const x = gst(p, amt, m);
          expect(cents(x.base + x.gst + x.pv), `${p} ${amt} ${m}`).toBe(x.tot);
          expect(m === "add" ? x.base : x.tot).toBe(amt);
        }
  });
});

describe("search understands everyday words", () => {
  it("lawyer looks for legal only, so a business in Legal is found", () => {
    expect(CATSYN.lawyer).toBe("legal");
    expect(catTerms("lawyer")).toBe("lega");
  });
  it("suggests a correction for a typo, and leaves everyday words alone", () => {
    expect(didYouMean("bakry")).toBe("bakery");
    expect(didYouMean("lawyer")).toBeNull();
    expect(didYouMean("bookeeping")).toBe("bookkeeping");
  });
});

describe("AI helpers (demo rules)", () => {
  it("reads quantity, date and city from one sentence", () => {
    expect(readNeed("500 printed boxes by March 10 in Toronto")).toMatchObject({ qty: 500, by: "March 10", where: "Toronto", cat: "Packaging" });
    expect(missing(readNeed("I need a bookkeeper"))).toHaveLength(3);
    expect(readNeed("1,200 flyers before Friday").qty).toBe(1200);
  });
  it("drafts change with the tone, and reminders get firmer with time", () => {
    expect(new Set((["friendly", "short", "formal"] as const).map((t) => draftReply("Sam", "Catering for 40", t))).size).toBe(3);
    expect(payReminder("Sam", "$100.00", 1)).toContain("yesterday");
    expect(payReminder("Sam", "$100.00", 45)).toContain("payment plan");
  });
});
