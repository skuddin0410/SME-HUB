import { describe, expect, it } from "vitest";
import { greeting, todayTask, whenText } from "@/lib/today";
import { cents, gst } from "@/lib/tools/data";
import { CATSYN, catTerms } from "@/lib/categories";
import { didYouMean } from "@/lib/search-help";

const quiet = { waiting: 0, next: null, hasDates: true, grants: 0 };

describe("Today: the one task", () => {
  it("puts a waiting customer before everything else", () => {
    expect(todayTask({ ...quiet, waiting: 2, next: { t: "GST/HST return", days: 1 }, grants: 5 })).toMatchObject({ title: "Reply to 2 customers", href: "/leads" });
    expect(todayTask({ ...quiet, waiting: 1 }).title).toBe("Reply to 1 customer");
  });
  it("then a date within two weeks, then set-up, then funding, then a question", () => {
    expect(todayTask({ ...quiet, next: { t: "Payroll remittance", days: 14 } }).href).toBe("/deadlines");
    expect(todayTask({ ...quiet, next: { t: "Payroll remittance", days: 15 }, grants: 1 }).title).toBe("Check 1 funding program");
    expect(todayTask({ ...quiet, hasDates: false, grants: 3 }).title).toBe("Add your tax dates");
    expect(todayTask(quiet).href).toBe("/feed?compose=question");
  });
  it("works before the leads table exists", () => expect(todayTask({ ...quiet, waiting: null }).title).toBe("Ask other owners a question"));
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
