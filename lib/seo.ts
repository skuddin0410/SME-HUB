import type { Metadata } from "next";

/**
 * The public address of the hub. Set NEXT_PUBLIC_SITE_URL (for example https://smbcircle.com) when the
 * site goes live on its real domain. Until then search engines are told to stay out, so the
 * preview address and the demo members are not indexed.
 */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
/** A test or preview address (test.smbcircle.com): kept out of search results, so it never competes with smbcircle.com. */
export const IS_TEST_SITE = /^https?:\/\/(test|staging|stage|dev|preview|qa|uat)[.-]/i.test(SITE_URL);
export const INDEXABLE = SITE_URL !== "" && !IS_TEST_SITE;

/**
 * Crawlers told to stay out (robots.txt). Search engines (Google, Bing, DuckDuckGo) and AI search indexers stay
 * allowed, so members' businesses can be found and cited. Blocked: AI training crawlers, bulk data scrapers and
 * AI agents fetching pages for someone. Only polite bots obey robots.txt; the others are stopped by the server
 * and the database (migration 0100) and, if switched on, AWS WAF.
 */
export const BLOCKED_BOTS = [
  // AI training
  "GPTBot", "ClaudeBot", "anthropic-ai", "Google-Extended", "Applebot-Extended", "CCBot", "cohere-ai", "cohere-training-data-crawler",
  "meta-externalagent", "Meta-ExternalAgent", "FacebookBot", "Bytespider", "Amazonbot", "AI2Bot", "Ai2Bot-Dolma", "Diffbot",
  "Omgilibot", "Omgili", "Timpibot", "ImagesiftBot", "img2dataset", "PanguBot", "Kangaroo Bot", "Webzio-Extended", "YouBot",
  // AI agents fetching pages on someone's behalf
  "ChatGPT-User", "Claude-User", "Perplexity-User", "MistralAI-User", "Gemini-Deep-Research", "Devin", "NovaAct",
  // bulk data and SEO scrapers
  "DataForSeoBot", "SemrushBot-BA", "Scrapy", "magpie-crawler", "Seekr", "Sidetrade indexer bot", "TurnitinBot",
];
export const SITE_NAME = "SMB Circle";
/** The default link-preview picture (1200 × 630). */
export const SHARE_CARD = { url: "/brand/share-card.png", width: 1200, height: 630, alt: "SMB Circle: Canada's small business community" };
export const SITE_DESCRIPTION = "Canada's small business network. Connect, learn and grow with entrepreneurs, professionals and business leaders across Canada.";

/** One or two sentences for a search result, cut at a word. */
export function snippet(text: string, max = 158) {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, clean.lastIndexOf(" ", max - 1) || max - 1)}…`;
}

/** Title, description, canonical address and share-card tags for one page. */
export function pageMeta({ title, description, path, image, type = "website", index = true }: { title: string; description: string; path: string; image?: string | null; type?: "website" | "profile" | "article"; index?: boolean }): Metadata {
  const text = snippet(description);
  return {
    title,
    description: text,
    alternates: { canonical: path },
    robots: index ? undefined : { index: false, follow: false },
    // a page without its own picture shares the SMB Circle card, so link previews (WhatsApp, LinkedIn, Slack) always show one
    openGraph: { title, description: text, url: path, type, siteName: SITE_NAME, images: [image ? { url: image } : SHARE_CARD] },
    twitter: { card: "summary_large_image", title, description: text, images: [image ?? SHARE_CARD.url] },
  };
}

/** Structured data for search engines. "<" is escaped so the text cannot close the script tag. */
export function jsonLd(data: Record<string, unknown>) {
  return { __html: JSON.stringify({ "@context": "https://schema.org", ...data }).replace(/</g, "\\u003c") };
}

export const absolute = (path: string) => `${SITE_URL}${path}`;
