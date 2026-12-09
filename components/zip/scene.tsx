import { scene } from "@/lib/zip/scene";

/** One of the guide's illustrations. They are drawn from our own code, so the markup is safe to insert. */
export function Scene({ n, h = 190, className }: { n: string; h?: number; className?: string }) {
  return <span className={className} style={{ display: "block", lineHeight: 0 }} dangerouslySetInnerHTML={{ __html: scene(n, h) }} />;
}

/** CMS Phase 6c: a group's cover: the uploaded photo when there is one, otherwise its picture. */
export function GroupArt({ cover, url, h }: { cover: string; url?: string | null; h: number }) {
  if (!url) return <Scene n={cover} h={h} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <span style={{ display: "block", lineHeight: 0, height: "100%" }}><img src={url} alt="" loading="lazy" style={{ width: "100%", height: "100%", minHeight: Math.min(h, 120), objectFit: "cover", display: "block" }} /></span>;
}
