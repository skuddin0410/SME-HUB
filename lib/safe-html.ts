import "server-only";
import sanitizeHtml from "sanitize-html";

/**
 * Help Centre article HTML, cleaned before it is saved: only the tags and attributes the Help Centre uses, links only
 * to https, mailto or Hub pages, pictures and videos only from the Hub. Scripts, styles, event handlers and
 * javascript: links are removed, so an article can never run code in a member's browser.
 */
export function cleanHelpHtml(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: ["p", "b", "strong", "i", "em", "br", "h3", "h4", "ul", "ol", "li", "a", "span", "div", "figure", "figcaption", "img", "video",
      "button", "table", "thead", "tbody", "tr", "th", "td", "code", "blockquote"],
    allowedAttributes: {
      a: ["href"],
      img: ["src", "alt", "loading"],
      video: ["src", "poster", "muted", "loop", "playsinline", "preload", "aria-label"],
      button: ["type", "class", "data-zoom", "aria-label"],
      figure: ["class"], div: ["class"], span: ["class"], ol: ["class"], ul: ["class"], table: ["class"],
    },
    allowedSchemes: ["https", "mailto"],
    allowedSchemesByTag: { img: [], video: [] },
    allowProtocolRelative: false,
    // pictures and videos: the Hub's own files only
    exclusiveFilter: (frame) => (frame.tag === "img" || frame.tag === "video") && !/^\/[a-z0-9/_.-]+$/i.test(frame.attribs.src ?? ""),
    transformTags: { button: (tag, attribs) => ({ tagName: tag, attribs: { ...attribs, type: "button" } }) },
  }).slice(0, 200_000);
}
