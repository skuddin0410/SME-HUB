import { describe, expect, it } from "vitest";
import { finishFooter } from "@/lib/email/footer";
import { commonVars, renderEmail } from "@/lib/email/render";
import { keepLose } from "@/lib/billing-mail-format";

const left = (s: string) => /%%|__RECIPIENT__|__(APP|PLAY)_STORE_URL__|<!--\/?(TO|APPS)-->|\{\{/.test(s);

describe("email footer (Update 60)", () => {
  it("says who the email was intended for, with their headline, and why we sent it", async () => {
    const m = await renderEmail("new-message", { ...commonVars("https://smbcircle.com", "Alex", { fullName: "Alex Morgan", headline: "Owner, Morgan Home" }) });
    const r = finishFooter(m.html, m.text, { to: "alex@example.ca" });
    expect(r.text).toContain("This email was intended for Alex Morgan (Owner, Morgan Home).");
    expect(r.html).toContain("https://smbcircle.com/help/why-emails");
    expect(r.html).toContain(String(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", year: "numeric" }).format(new Date())));
    expect(left(r.html + r.text)).toBe(false);
  });
  it("falls back to the address it was sent to when there is no name, escaped", async () => {
    const m = await renderEmail("new-message", { ...commonVars("https://smbcircle.com", null) });
    const r = finishFooter(m.html, m.text, { to: "alex@example.ca" });
    expect(r.text).toContain("This email was intended for alex@example.ca.");
    expect(left(r.html + r.text)).toBe(false);
    const bad = finishFooter(m.html, m.text, { to: "<script>" });
    expect(bad.html).not.toContain("<script>");
    expect(bad.text).toContain("This email was intended for you.");
  });
});

describe("billing emails (Update 60)", () => {
  it("renders every billing email with no variable left unfilled", async () => {
    const team = { member_name: "Alex Morgan", member_email: "a@b.ca", member_role: "Owner · Toronto, ON", member_photo_url: "https://smbcircle.com/x.png", member_admin_url: "https://smbcircle.com/cms/members/1", stripe_url: "https://dashboard.stripe.com/test/invoices/in_1" };
    const all: [string, Record<string, unknown>][] = [
      ["upgrade-receipt", { plan_name: "Plus", plan_period: "Yearly", plan_price: "$240.00", tax: "$31.20", tax_label: "GST/HST", total: "$271.20", invoice_no: "SME-1", card: "Visa ending 4242", paid_date: "November 29, 2026", renew_date: "November 29, 2027", gst_no: "1", invoice_url: "https://x", billing_url: "https://x", digest_url: "https://x", group_url: "https://x", viewers_url: "https://x" }],
      ["renewal-receipt", { plan_name: "Plus", card: "Visa ending 4242", tax_label: "GST/HST", gst_no: "1", invoice_url: "https://x", billing_url: "https://x", month_invoice: "SME-2", month_paid: "November 29, 2026", month_period: "Monthly", month_price: "$25.00", month_tax: "$3.25", month_total: "$28.25", next_charge: "December 29, 2026" }],
      ["team-payment-received", { ...team, month_revenue: "$1.00", paying_members: "3", card: "Visa ending 4242", invoice_no: "SME-1", paid_date: "November 29, 2026", pay_type: "Upgrade", plan_name: "Plus", plan_period: "Yearly", plan_price: "$240.00", tax: "$31.20", tax_label: "GST/HST", total: "$271.20" }],
      ["team-plan-change", { ...team, change_word: "downgraded", old_plan: "SMB Circle Advisor", new_plan: "Plus", change_date: "November 29, 2026", change_reason: "Chose a lower plan in Billing" }],
      ["team-payment-failed", { ...team, plan_name: "Plus", card: "Visa ending 4242", fail_amount: "$28.25", retry_date: "December 2, 2026" }],
      ["plan-changed-down", { old_plan: "SMB Circle Advisor", new_plan: "Plus", change_date: "December 29, 2026", new_price: "$25.00 a month plus tax", ...keepLose("advisor", "plus"), resume_url: "https://x", billing_url: "https://x" }],
      ["plan-cancelled", { plan_name: "Plus", cancel_end: "December 29, 2026", resume_url: "https://x" }],
      ["plan-downgraded", { plan_name: "Plus", downgrade_date: "November 29, 2026", resume_url: "https://x" }],
      ["payment-failed", { plan_name: "Plus", card: "Visa ending 4242", fail_amount: "$28.25", retry_date: "December 2, 2026", update_card_url: "https://x" }],
    ];
    for (const [id, vars] of all) {
      const m = await renderEmail(id, { ...commonVars("https://smbcircle.com", "Alex", { fullName: "Alex Morgan" }), ...vars });
      const r = finishFooter(m.html, m.text, { to: "a@b.ca" });
      expect(left(r.html + r.text + m.subject), id).toBe(false);
      expect(m.subject.length, id).toBeGreaterThan(0);
    }
  });
  it("says what a lower plan keeps and loses", () => {
    expect(keepLose("advisor", "plus").lose_list).toContain("SMB Circle Advisor badge");
    expect(keepLose("plus", "free").keep_list).toBeTruthy();
  });
});
