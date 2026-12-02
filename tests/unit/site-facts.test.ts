import { describe, expect, it } from "vitest";
import { extractSiteFacts, phoneOf, socialLink } from "@/lib/site-facts";

const HOME = `<!doctype html><html><head>
<title>Maple Bakery | Sourdough &amp; Pastries in Toronto</title>
<meta name="description" content="Small-batch sourdough, pastries and office catering in downtown Toronto.">
<meta property="og:image" content="/img/storefront.jpg">
<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
</head><body>
<header><img class="site-logo" src="/logo.svg"></header>
<a href="https://www.facebook.com/sharer/sharer.php?u=x">Share</a>
<a href="https://www.instagram.com/p/C1234/">A post</a>
<a href="https://instagram.com/maplebakeryto/">Instagram</a>
<a href="https://www.facebook.com/MapleBakeryTO">Facebook</a>
<a href="https://ca.linkedin.com/company/maple-bakery-inc/about/">LinkedIn</a>
<a href="https://www.linkedin.com/shareArticle?url=x">Share</a>
<a href="mailto:hello@maplebakery.ca?subject=Hi">Email us</a>
<a href="tel:+1-416-555-0134">Call</a>
<a href="https://calendly.com/maplebakery/catering">Book a tasting</a>
<footer>Maple Bakery<br>120 Queen St W, Toronto, ON M5H 2N2<br>Questions? orders@gmail.com</footer>
</body></html>`;

describe("reading a business website (lib/site-facts.ts)", () => {
  it("finds the business's own social profiles and skips share buttons and posts", () => {
    const f = extractSiteFacts([HOME], "https://maplebakery.ca/");
    expect(f.instagram).toBe("https://www.instagram.com/maplebakeryto");
    expect(f.facebook).toBe("https://www.facebook.com/MapleBakeryTO");
    expect(f.linkedin).toBe("https://www.linkedin.com/company/maple-bakery-inc");
  });

  it("prefers an email on the site's own domain, and formats the phone", () => {
    const f = extractSiteFacts([HOME], "https://www.maplebakery.ca/");
    expect(f.bizEmail).toBe("hello@maplebakery.ca");
    expect(f.phone).toBe("416-555-0134");
  });

  it("reads street, city, province and postal code from the text", () => {
    const f = extractSiteFacts([HOME], "https://maplebakery.ca/");
    expect(f).toMatchObject({ street: "120 Queen St W", city: "Toronto", province: "ON", postal: "M5H 2N2" });
  });

  it("finds a booking link, a logo (not SVG), a cover picture, the name and the description", () => {
    const f = extractSiteFacts([HOME], "https://maplebakery.ca/");
    expect(f.bookingUrl).toBe("https://calendly.com/maplebakery/catering");
    expect(f.logoUrl).toBe("https://maplebakery.ca/apple-touch-icon.png");
    expect(f.coverUrl).toBe("https://maplebakery.ca/img/storefront.jpg");
    expect(f.name).toBe("Maple Bakery");
    expect(f.description).toBe("Small-batch sourdough, pastries and office catering in downtown Toronto.");
  });

  it("structured data (schema.org) wins: address, phone, email, logo and sameAs links", () => {
    const ld = `<script type="application/ld+json">${JSON.stringify({
      "@context": "https://schema.org",
      "@graph": [{
        "@type": "Bakery", name: "Maple Bakery Inc.", telephone: "(647) 555-0199", email: "info@maplebakery.ca",
        logo: { "@type": "ImageObject", url: "https://cdn.maplebakery.ca/logo.png" },
        address: { "@type": "PostalAddress", streetAddress: "88 King St E", addressLocality: "Hamilton", addressRegion: "Ontario", postalCode: "l8n1a8" },
        sameAs: ["https://www.instagram.com/maple.hamilton/"],
      }],
    })}</script>`;
    const f = extractSiteFacts([`<html><head><title>Home</title>${ld}</head><body></body></html>`], "https://maplebakery.ca/");
    expect(f).toMatchObject({ name: "Maple Bakery Inc.", phone: "647-555-0199", bizEmail: "info@maplebakery.ca", logoUrl: "https://cdn.maplebakery.ca/logo.png", street: "88 King St E", city: "Hamilton", province: "ON", postal: "L8N 1A8", instagram: "https://www.instagram.com/maple.hamilton" });
  });

  it("nothing found means nothing filled (no guesses)", () => {
    const f = extractSiteFacts(["<html><body><p>Coming soon</p></body></html>"], "https://example.ca/");
    expect(f).toEqual({});
  });

  it("social and phone helpers reject what isn't a profile or a real number", () => {
    expect(socialLink("https://www.instagram.com/explore/tags/bread")).toBeNull();
    expect(socialLink("https://www.facebook.com/groups/abc")).toBeNull();
    expect(socialLink("https://www.linkedin.com/in/priya-raman-123/")).toEqual({ key: "linkedin", url: "https://www.linkedin.com/in/priya-raman-123" });
    expect(socialLink("https://www.facebook.com/profile.php?id=10001234")).toEqual({ key: "facebook", url: "https://www.facebook.com/profile.php?id=10001234" });
    expect(phoneOf("1 (905) 555 0100")).toBe("905-555-0100");
    expect(phoneOf("123-456-7890")).toBe("");
    expect(phoneOf("2024")).toBe("");
  });
});

describe("links stay within the import's limits", () => {
  it("a picture link over 500 characters or a booking link over 200 is skipped, not filled", () => {
    const long = "https://maplebakery.ca/" + "a".repeat(600) + ".png";
    const html = `<html><head><meta property="og:image" content="${long}"></head><body><a href="https://calendly.com/${"b".repeat(220)}">Book</a></body></html>`;
    const f = extractSiteFacts([html], "https://maplebakery.ca/");
    expect(f.coverUrl).toBeUndefined();
    expect(f.bookingUrl).toBeUndefined();
  });
});
