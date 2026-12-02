import { describe, expect, it } from "vitest";
import { heldForImport } from "@/lib/email/hold";

describe("heldForImport: no Hub email reaches an imported owner before they set up their account", () => {
  it("holds an imported owner who has never signed in", () => {
    expect(heldForImport({ app_metadata: { imported_by_job: "job-1" }, last_sign_in_at: null })).toBe(true);
    expect(heldForImport({ app_metadata: { imported_by_job: "job-1" } })).toBe(true);
  });
  it("lets emails through once they have signed in (set up from their link)", () => {
    expect(heldForImport({ app_metadata: { imported_by_job: "job-1" }, last_sign_in_at: "2026-12-03T10:00:00Z" })).toBe(false);
  });
  it("never affects members who signed up themselves", () => {
    expect(heldForImport({ app_metadata: { provider: "email" }, last_sign_in_at: null })).toBe(false);
    expect(heldForImport({})).toBe(false);
    expect(heldForImport(null)).toBe(false);
  });
});
