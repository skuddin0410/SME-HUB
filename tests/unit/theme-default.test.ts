import { describe, expect, it } from "vitest";
import { THEME_SCRIPT } from "@/lib/theme";

// Runs the head script the way a browser would, with a stored choice and the device's dark-mode setting.
function darkAfter(stored: string | null, deviceDark: boolean, host = "smbcircle.com", path = "/") {
  const classes = new Set<string>();
  const env = {
    location: { hostname: host, pathname: path },
    localStorage: { getItem: () => stored },
    window: { matchMedia: () => ({ matches: deviceDark }) },
    document: { documentElement: { classList: { add: (c: string) => classes.add(c) } } },
  };
  new Function("location", "localStorage", "window", "document", THEME_SCRIPT)(env.location, env.localStorage, env.window, env.document);
  return classes.has("dark");
}

describe("theme on first visit", () => {
  it("is light by default, even on a device set to dark", () => {
    expect(darkAfter(null, true)).toBe(false);
  });
  it("is dark when the member chose dark", () => {
    expect(darkAfter("dark", false)).toBe(true);
  });
  it("follows the device only when the member chose Device", () => {
    expect(darkAfter("device", true)).toBe(true);
    expect(darkAfter("device", false)).toBe(false);
  });
  it("keeps the CMS light", () => {
    expect(darkAfter("dark", true, "cms.smbcircle.com")).toBe(false);
  });
});
