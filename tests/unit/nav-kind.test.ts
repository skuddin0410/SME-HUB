import { describe, expect, it } from "vitest";
import { navKind } from "@/lib/nav-kind";

const at = "https://test.smbcircle.com/businesses/asante-legal?tab=feed";

describe("navKind: what a click on a link does while the next page loads", () => {
  it("another page: the loading shape (as before)", () => {
    expect(navKind("/businesses", at)).toBe("page");
    expect(navKind("https://test.smbcircle.com/members/3f2b6c1e-1a2b-4c3d-8e9f-0a1b2c3d4e5f", at)).toBe("page");
  });
  it("a tab or filter on the same page: the page stays and only the tapped link reacts", () => {
    expect(navKind("/businesses/asante-legal?tab=reviews", at)).toBe("same");
    expect(navKind("/businesses/asante-legal", at)).toBe("same");
    expect(navKind("?tab=about", at)).toBe("same");
  });
  it("nothing for the page already open, a #section, other sites and the excluded areas", () => {
    expect(navKind("/businesses/asante-legal?tab=feed", at)).toBeNull();
    expect(navKind("/businesses/asante-legal?tab=feed#reviews", at)).toBeNull();
    expect(navKind("https://canadiansme.ca/x", at)).toBeNull();
    for (const h of ["/auth/logout", "/api/vitals", "/admin", "/cms/members"]) expect(navKind(h, at)).toBeNull();
  });
});
