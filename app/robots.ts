import type { MetadataRoute } from "next";
import { gateCode } from "@/lib/site-gate";
import { BLOCKED_BOTS, INDEXABLE, IS_TEST_SITE, SITE_URL } from "@/lib/seo";

const PRIVATE = ["/admin", "/cms", "/auth", "/messages", "/network", "/notifications", "/profile", "/search", "/settings", "/businesses/mine", "/email-preview", "/email-assets"];

export default function robots(): MetadataRoute.Robots {
  const bots = { userAgent: BLOCKED_BOTS, disallow: "/" };
  // private preview (SITE_ACCESS_CODE set): nothing is open to search engines
  if (gateCode()) return { rules: { userAgent: "*", disallow: "/" } };
  // the test site: crawlable only so search engines see "noindex" on every page and drop it (a blocked page can't be dropped)
  if (IS_TEST_SITE) return { rules: [bots, { userAgent: "*", allow: "/", disallow: PRIVATE }] };
  // before launch (no NEXT_PUBLIC_SITE_URL) nothing is open to search engines
  if (!INDEXABLE) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: [bots, { userAgent: "*", allow: "/", disallow: PRIVATE }],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
