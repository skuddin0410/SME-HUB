import { describe, expect, it } from "vitest";
import { finishFooter } from "@/lib/email/footer";
import { html, text } from "@/lib/email/generated/new-message";

const left = (s: string) => /%%|__(APP|PLAY)_STORE_URL__|<!--\/?(TO|APPS)-->/.test(s);

describe("email footer", () => {
  it("names the recipient and the year, and hides the app buttons until both store links are set", () => {
    const r = finishFooter(html, text, { to: "alex@example.ca", year: 2026 });
    expect(r.html).toContain("alex@example.ca");
    expect(r.html).toContain("© 2026");
    expect(r.html).not.toContain("App Store");
    expect(r.text).toContain("This email was sent to alex@example.ca.");
    expect(left(r.html + r.text)).toBe(false);
  });
  it("shows the app buttons with https store links, escaped", () => {
    const r = finishFooter(html, text, { to: "a@b.ca", appStore: "https://apps.apple.com/ca/app/sme-hub/id1", playStore: "https://play.google.com/store/apps/details?id=ca.canadiansme.smehub&hl=en" });
    expect(r.html).toContain('href="https://play.google.com/store/apps/details?id=ca.canadiansme.smehub&amp;hl=en"');
    expect(r.text).toContain("Get the SME Hub app:");
    expect(left(r.html + r.text)).toBe(false);
  });
  it("drops a bad recipient or a non-https store link", () => {
    const r = finishFooter(html, text, { to: "<script>", appStore: "javascript:alert(1)", playStore: "https://play.google.com/x" });
    expect(r.html).not.toContain("This email was sent to");
    expect(r.html).not.toContain("javascript:");
    expect(r.html).not.toContain("App Store");
    expect(left(r.html + r.text)).toBe(false);
  });
});
