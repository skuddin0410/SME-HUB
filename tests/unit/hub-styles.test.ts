import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const styles = (file: string) => [...readFileSync(file, "utf8").matchAll(/import "@\/styles\/([^"]+)"/g)].map((m) => m[1]);

describe("CMS business editor styles", () => {
  it("loads the same hub stylesheets, in the same order, as the hub layout", () => {
    const hub = styles("app/(hub)/layout.tsx");
    expect(hub.length).toBeGreaterThan(10);
    expect(styles("components/zip/hub-styles.ts")).toEqual(hub);
  });
  it("is loaded by the CMS business edit page", () => {
    expect(readFileSync("app/cms/(console)/businesses/[id]/page.tsx", "utf8")).toContain('import "@/components/zip/hub-styles"');
  });
});
