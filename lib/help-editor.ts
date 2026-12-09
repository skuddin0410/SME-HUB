/**
 * CMS Phase 3 (Dec 9, SK): the help article editor's content model. The articles' HTML has a few house blocks:
 * callouts (<div class="call tip|note|plan"><b>Tip</b><span>…</span></div>), screenshots (<figure class="fig">),
 * videos (<figure class="fig vid">), tables (<div class="tw">) and numbered steps (<ol class="steps">).
 * The editor edits text, lists, links, callouts and screenshots; videos and tables pass through untouched.
 * toEditorHtml() / fromEditorHtml() wrap the editor so an article that isn't changed is saved exactly as it was.
 */
import { Extension, Mark, Node, mergeAttributes, type Extensions } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";

// ---------- house blocks the editor keeps as one piece ----------

const enc = (s: string) => encodeURIComponent(s);
const dec = (s: string) => decodeURIComponent(s);

export type Shot = { src: string; zoom: string; alt: string; label: string; caption: string; loading: string };

/** Screenshots: <figure class="fig"><button … class="zoom" data-zoom aria-label><img src alt loading></button><figcaption>…</figcaption></figure> */
const SHOT = /<figure class="fig">\s*<button type="button" class="zoom" data-zoom="([^"]*)" aria-label="([^"]*)">\s*<img src="([^"]*)" alt="([^"]*)"(?: loading="([^"]*)")?>\s*<\/button>\s*<figcaption>([\s\S]*?)<\/figcaption>\s*<\/figure>/g;
/** Videos and tables: kept exactly as written. */
const RAW = [/<figure class="fig vid">[\s\S]*?<\/figure>/g, /<div class="tw">[\s\S]*?<\/table>\s*<\/div>/g];

/** Values are stored as they appear in the HTML (already escaped); escapeHtml() is for text typed in the editor. */
export function shotHtml(s: Shot): string {
  const label = s.label || `Enlarge screenshot: ${s.alt}`;
  return `<figure class="fig"><button type="button" class="zoom" data-zoom="${s.zoom || s.src}" aria-label="${label}"><img src="${s.src}" alt="${s.alt}"${s.loading ? ` loading="${s.loading}"` : ""}></button><figcaption>${s.caption}</figcaption></figure>`;
}

export const escapeHtml = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const unescapeHtml = (v: string) => v.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;/g, "'").replace(/&amp;/g, "&");

/** Before the editor opens: house blocks become placeholders the editor carries without touching. */
export function toEditorHtml(html: string): string {
  let out = html.replace(SHOT, (_m, zoom, label, src, alt, loading, caption) =>
    `<div data-shot="${enc(JSON.stringify({ src, zoom, alt, label, caption, loading: loading ?? "" } satisfies Shot))}"></div>`,
  );
  for (const re of RAW) out = out.replace(re, (m) => `<div data-raw="${enc(m)}"></div>`);
  return out;
}

/** After the editor: placeholders back to the house HTML, and <li><p>…</p> back to <li>…. */
export function fromEditorHtml(html: string): string {
  return html
    .replace(/<div data-raw="([^"]*)"><\/div>/g, (_m, v) => dec(v))
    .replace(/<div data-shot="([^"]*)"><\/div>/g, (_m, v) => shotHtml(JSON.parse(dec(v)) as Shot))
    .replace(/<li><p>([\s\S]*?)<\/p>(?=<\/li>|<ul|<ol)/g, "<li>$1")
    .replace(/<p><\/p>$/, "");
}

// ---------- the editor's nodes ----------

const RawBlock = Node.create({
  name: "rawBlock",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes: () => ({ raw: { default: "", parseHTML: (el) => el.getAttribute("data-raw") ?? "", renderHTML: (a) => ({ "data-raw": a.raw }) } }),
  parseHTML: () => [{ tag: "div[data-raw]" }],
  renderHTML: ({ HTMLAttributes }) => ["div", HTMLAttributes],
});

export const ShotBlock = Node.create({
  name: "shot",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,
  addAttributes: () => ({ shot: { default: "", parseHTML: (el) => el.getAttribute("data-shot") ?? "", renderHTML: (a) => ({ "data-shot": a.shot }) } }),
  parseHTML: () => [{ tag: "div[data-shot]" }],
  renderHTML: ({ HTMLAttributes }) => ["div", HTMLAttributes],
});

export const CALLOUTS = { tip: "Tip", note: "Note", plan: "Plan" } as const;
export type CalloutKind = keyof typeof CALLOUTS;

/** <div class="call tip"><b>Tip</b><span>text</span></div>: the label is fixed, the text is edited. */
export const Callout = Node.create({
  name: "callout",
  group: "block",
  content: "inline*",
  defining: true,
  addAttributes: () => ({
    kind: { default: "tip", parseHTML: (el) => (el.getAttribute("class") ?? "").replace(/^call\s*/, "") || "tip" },
    label: { default: "Tip", parseHTML: (el) => el.querySelector("b")?.textContent ?? "Tip" },
  }),
  parseHTML: () => [{ tag: "div.call", contentElement: "span" }],
  renderHTML: ({ node }) => ["div", { class: `call ${node.attrs.kind}` }, ["b", {}, node.attrs.label], ["span", {}, 0]],
});

/** The articles use <b>, not <strong>. */
const BoldB = Mark.create({
  name: "bold",
  parseHTML: () => [{ tag: "b" }, { tag: "strong" }],
  renderHTML: ({ HTMLAttributes }) => ["b", mergeAttributes(HTMLAttributes), 0],
  addKeyboardShortcuts() {
    return { "Mod-b": () => this.editor.commands.toggleMark(this.name) };
  },
});

export function helpExtensions(): Extensions {
  return [
    StarterKit.configure({
      bold: false,
      heading: { levels: [3] },
      code: false,
      codeBlock: false,
      blockquote: false,
      horizontalRule: false,
      strike: false,
      underline: false,
      link: { openOnClick: false, autolink: false, HTMLAttributes: { target: null, rel: null, class: null }, isAllowedUri: () => true },
      orderedList: {},
    }),
    BoldB,
    Callout,
    ShotBlock,
    RawBlock,
    // <ol class="steps"> keeps its class
    Extension.create({ name: "stepsClass", addGlobalAttributes: () => [{ types: ["orderedList"], attributes: { class: { default: null, parseHTML: (el) => el.getAttribute("class"), renderHTML: (a) => (a.class ? { class: a.class } : {}) } } }] }),
  ];
}
