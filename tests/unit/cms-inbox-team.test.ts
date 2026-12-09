import { describe, expect, it } from "vitest";
import { fillReply, firstName, overdue, replyEmail, waited, whoOf } from "@/lib/cms-inbox-team";

describe("inbox teamwork helpers", () => {
  it("fills in first names", () => {
    expect(fillReply("Hi {first name},\n\n{My First Name}, team", "Hana Kim", "Syed Abdur Rahman")).toBe("Hi Hana,\n\nSyed, team");
    expect(fillReply("Hi {first name} {order}", "", "x")).toBe("Hi there {order}");
    expect(firstName("  Mei   Chen ")).toBe("Mei");
  });
  it("says how long something waited", () => {
    const now = Date.parse("2026-12-09T12:00:00Z");
    expect(waited("2026-12-09T11:30:00Z", now)).toBe("Just now");
    expect(waited("2026-12-09T07:00:00Z", now)).toBe("5 hours");
    expect(waited("2026-12-07T10:00:00Z", now)).toBe("2 days");
    expect(overdue("2026-12-08T10:00:00Z", now)).toBe(true);
    expect(overdue("2026-12-09T10:00:00Z", now)).toBe(false);
  });
  it("reads the list filter, defaulting to all open", () => {
    expect(whoOf("mine")).toBe("mine");
    expect(whoOf("nope")).toBe("open");
  });
  it("makes a safe email with the original quoted", () => {
    const e = replyEmail("Hi Hana,\n\nTry again <now>.", { name: "Hana", message: "No code & no luck", topicLabel: "Account and sign-in help" });
    expect(e.subject).toBe("Re: your message to SMB Circle (Account and sign-in help)");
    expect(e.html).toContain("Try again &lt;now&gt;.");
    expect(e.html).toContain("No code &amp; no luck");
    expect(e.text).toContain("Hana wrote:\nNo code & no luck");
  });
});
