import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BOOT_GUARD } from "@/lib/boot-guard";

describe("boot guard (deploy-time reload, lib/boot-guard.ts)", () => {
  it("is valid plain JavaScript that runs on its own", () => {
    expect(() => new Function(BOOT_GUARD)).not.toThrow();
  });
  it("watches Hub files and Next.js's raw error screen, with a capped number of reloads", () => {
    expect(BOOT_GUARD).toContain("/_next/static/");
    expect(BOOT_GUARD).toContain("Application error: a (client|server)-side exception has occurred");
    expect(BOOT_GUARD).toMatch(/MAX=4/);
    expect(BOOT_GUARD).toContain("__smehubBooted");
  });
  it("runs first in the page head, before the theme script", () => {
    const layout = readFileSync("app/layout.tsx", "utf8");
    expect(layout.indexOf("__html: BOOT_GUARD")).toBeGreaterThan(-1);
    expect(layout.indexOf("__html: BOOT_GUARD")).toBeLessThan(layout.indexOf("__html: THEME_SCRIPT"));
  });
  it("the page marks itself running, so later problems are left to VersionWatch", () => {
    expect(readFileSync("components/version-watch.tsx", "utf8")).toContain("__smehubBooted = true");
  });
});
