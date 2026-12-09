import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { generateHTML, generateJSON } from "@tiptap/html";
import { fromEditorHtml, helpExtensions, toEditorHtml } from "@/lib/help-editor";
import { cleanHelpHtml } from "@/lib/safe-html";

/** Every article in the Help Centre seed, as stored. */
function seedArticles(): { id: string; html: string }[] {
  const sql = readFileSync("supabase/seed/help_centre.sql", "utf8");
  const out: { id: string; html: string }[] = [];
  for (const line of sql.split("\n")) {
    if (!line.startsWith("insert into help_articles")) continue;
    const vals = [...line.matchAll(/\$h\$([\s\S]*?)\$h\$/g)].map((m) => m[1]);
    out.push({ id: vals[0], html: vals[5] });
  }
  return out;
}

const ext = helpExtensions();
const roundTrip = (html: string) => fromEditorHtml(generateHTML(generateJSON(toEditorHtml(html), ext), ext));
// a bare & and &amp; are the same character on the page
// and a character written as a number (&#9654;) is the same as the character itself
const norm = (h: string) =>
  h
    .replace(/&#(\d+);/g, (_m, n) => String.fromCodePoint(Number(n)))
    .replace(/>\s+</g, "><")
    .replace(/&(?![#\w]+;)/g, "&amp;")
    .trim();

describe("help editor round trip", () => {
  const articles = seedArticles();
  it("reads the seed", () => expect(articles.length).toBeGreaterThan(80));
  for (const a of articles) {
    it(`keeps ${a.id} exactly as it was`, () => expect(norm(roundTrip(a.html))).toBe(norm(a.html)));
  }
});

describe("help editor blocks", () => {
  it("keeps a callout's kind, label and links", () => {
    const h = '<div class="call note"><b>Note</b><span>Read <a href="#/a/plans-compared">the plans</a> first.</span></div>';
    expect(roundTrip(h)).toBe(h);
  });
  it("keeps numbered steps", () => {
    const h = '<ol class="steps"><li>Open <b>Settings</b>.</li><li>Press Save.</li></ol>';
    expect(roundTrip(h)).toBe(h);
  });
  it("keeps tables and videos untouched", () => {
    const h = '<div class="tw"><table><thead><tr><th>A</th></tr></thead><tbody><tr><td>1</td></tr></tbody></table></div>';
    expect(roundTrip(h)).toBe(h);
  });
});

describe("saving a help article keeps its pictures and videos", () => {
  const articles = seedArticles();
  for (const a of articles) {
    it(`the cleaner keeps ${a.id} whole`, () => expect(norm(cleanHelpHtml(a.html)).replace(/ \/>/g, ">")).toBe(norm(a.html).replace(/ \/>/g, ">")));
  }
  it("keeps a screenshot uploaded to SMB Circle's own storage", () => {
    const h = '<figure class="fig"><button type="button" class="zoom" data-zoom="x" aria-label="x"><img src="https://kjxbjqcmtjopamxyojzs.supabase.co/storage/v1/object/public/media/u/post-1.jpg" alt="A"></button><figcaption>A</figcaption></figure>';
    expect(cleanHelpHtml(h)).toContain("storage/v1/object/public/media/u/post-1.jpg");
  });
  it("still removes pictures from other sites and script links", () => {
    expect(cleanHelpHtml('<img src="https://evil.example/x.png" alt="x">')).not.toContain("evil");
    expect(cleanHelpHtml('<a href="javascript:alert(1)">x</a>')).not.toContain("javascript");
  });
});
