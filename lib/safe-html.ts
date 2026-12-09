import "server-only";
import sanitizeHtml from "sanitize-html";

/**
 * Help Centre article HTML, cleaned before it is saved: only the tags and attributes the Help Centre uses, links only
 * to https, mailto or Hub pages, pictures and videos only from the Hub. Scripts, styles, event handlers and
 * javascript: links are removed, so an article can never run code in a member's browser.
 */
const LOCAL_MEDIA = /^(\/|media\/)[a-z0-9/_.-]+$/i;
const STORAGE_MEDIA = /^https:\/\/[a-z0-9]+\.supabase\.co\/storage\/v1\/object\/public\/media\/[a-z0-9/_.-]+$/i;
/** A picture or video from the Hub itself: its own files, or (pictures only) its own storage. */
export function ownMedia(src: string, picture: boolean): boolean {
  return LOCAL_MEDIA.test(src) || (picture && STORAGE_MEDIA.test(src));
}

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
    allowedSchemesByTag: { img: ["https"], video: [] },
    allowProtocolRelative: false,
    // pictures and videos: the Hub's own files only. Dec 9 (SK): the articles store them as "media/…" (shown from /help-media),
    // which this used to strip, so saving an article in the CMS dropped its screenshots; pictures uploaded in the editor
    // live in SMB Circle's own storage.
    exclusiveFilter: (frame) => (frame.tag === "img" || frame.tag === "video") && !ownMedia(frame.attribs.src ?? "", frame.tag === "img"),
    transformTags: { button: (tag, attribs) => ({ tagName: tag, attribs: { ...attribs, type: "button" } }) },
  }).slice(0, 200_000);
}
