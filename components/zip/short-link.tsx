import { Ic } from "@/components/zip/ic";
import Link from "next/link";
import { Fragment } from "react";
import { splitMentions, type Mention } from "@/lib/mentions";
import { splitLinks, type TextPiece } from "@/lib/zip/post-text";

/** Update 10: a web address in a post or comment, shown short; it opens the full address in a new tab. */
export function ShortLink({ piece }: { piece: TextPiece }) {
  return (
    <a className="cplink" href={piece.href} target="_blank" rel="noopener nofollow ugc" title={piece.text}>
      <Ic n="ext" s={13} />{piece.short}
    </a>
  );
}

/** Text with its web addresses shown short (comments). */
export function LinkedText({ text, mentions }: { text: string; mentions?: Mention[] | null }) {
  return (
    <>
      {splitLinks(text).map((p, i) =>
        p.href ? <ShortLink key={i} piece={p} /> : <MentionText key={i} text={p.text} mentions={mentions} />,
      )}
    </>
  );
}

/** Dec 4: "@Full Name" of a mentioned member links to their profile; the rest is passed to `rest` (hashtags). */
export function MentionText({ text, mentions, rest }: { text: string; mentions?: Mention[] | null; rest?: (t: string, key: string) => React.ReactNode }) {
  return (
    <>
      {splitMentions(text, mentions).map((m, i) =>
        m.id ? <Link key={i} href={`/members/${m.id}`} className="mlink">{m.text}</Link> : rest ? <Fragment key={i}>{rest(m.text, String(i))}</Fragment> : <Fragment key={i}>{m.text}</Fragment>,
      )}
    </>
  );
}
