import { afterEach, describe, expect, it, vi } from "vitest";
import { gateCheck, gateOpen, gateToken, safeNext } from "@/lib/site-gate";

afterEach(() => vi.unstubAllEnvs());

describe("private preview gate", () => {
  it("does nothing while no code is set", async () => {
    expect(await gateCheck("smbcircle.com", "/feed", "", undefined)).toBeNull();
  });
  it("sends a visitor without the cookie to the code page, keeping where they were going", async () => {
    vi.stubEnv("SITE_ACCESS_CODE", "circle-2026");
    expect(await gateCheck("smbcircle.com", "/in/ana", "?tab=posts", undefined)).toBe("/gate?next=%2Fin%2Fana%3Ftab%3Dposts");
  });
  it("lets the right cookie through and turns a wrong or old one away", async () => {
    vi.stubEnv("SITE_ACCESS_CODE", "circle-2026");
    expect(await gateCheck("smbcircle.com", "/feed", "", await gateToken("circle-2026"))).toBeNull();
    expect(await gateCheck("smbcircle.com", "/feed", "", await gateToken("old-code"))).not.toBeNull();
    expect(await gateCheck("smbcircle.com", "/feed", "", "forged")).not.toBeNull();
  });
  it("leaves the CMS, the API, robots.txt, app link files and the code page open", () => {
    expect(gateOpen("cms.smbcircle.com", "/")).toBe(true);
    expect(gateOpen("smbcircle.com", "/cms/posts")).toBe(true);
    expect(gateOpen("smbcircle.com", "/api/auth/send-email")).toBe(true);
    expect(gateOpen("smbcircle.com", "/robots.txt")).toBe(true);
    expect(gateOpen("smbcircle.com", "/.well-known/apple-app-site-association")).toBe(true);
    expect(gateOpen("smbcircle.com", "/gate")).toBe(true);
    expect(gateOpen("smbcircle.com", "/")).toBe(false);
    expect(gateOpen("smbcircle.com", "/auth/login")).toBe(false);
  });
  it("only sends people back to a page on this site", () => {
    expect(safeNext("/feed?x=1")).toBe("/feed?x=1");
    expect(safeNext("//evil.example")).toBe("/");
    expect(safeNext("https://evil.example")).toBe("/");
    expect(safeNext("/\\evil.example")).toBe("/");
    expect(safeNext("/gate?next=/x")).toBe("/");
    expect(safeNext(undefined)).toBe("/");
  });
  it("never stores the code itself in the cookie", async () => {
    const t = await gateToken("circle-2026");
    expect(t).toMatch(/^[0-9a-f]{64}$/);
    expect(t).not.toContain("circle");
  });
});
