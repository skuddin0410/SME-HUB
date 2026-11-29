"use client";
/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useRef } from "react";
import { Ic } from "@/components/zip/ic";

/** One post as a small gallery card (Update 55). Built on the server from a Post, so only plain values cross over. */
export type GalleryPost = {
  id: string;
  text: string;
  media: string | null;
  video: boolean;
  more: number;
  created_at: string;
  reactions: number;
  comments: number;
  reposts: number;
  repostOf: string | null;
  author: { name: string; avatar: string | null; headline: string };
};

function ago(iso: string) {
  const s = Math.max(1, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m`;
  if (s < 86400) return `${Math.round(s / 3600)}h`;
  if (s < 604800) return `${Math.round(s / 86400)}d`;
  if (s < 2629800) return `${Math.round(s / 604800)}w`;
  if (s < 31557600) return `${Math.round(s / 2629800)}mo`;
  return `${Math.round(s / 31557600)}y`;
}

function Initial({ name, src, size }: { name: string; src: string | null; size: number }) {
  return src
    ? <img src={src} alt="" width={size} height={size} className="agav" style={{ width: size, height: size }} />
    : <span className="agav agini" style={{ width: size, height: size }}>{(name || "M").slice(0, 1).toUpperCase()}</span>;
}

export function GalleryCard({ p, owner }: { p: GalleryPost; owner: string }) {
  return (
    <Link href={`/posts/${p.id}`} className="agcard" aria-label={`Open post: ${p.text.slice(0, 80) || "photo"}`}>
      {p.repostOf && <span className="agrep"><Ic n="repost" s={12} />{owner} reposted this</span>}
      <span className="agwho">
        <Initial name={p.author.name} src={p.author.avatar} size={36} />
        <span className="agwhot"><b>{p.author.name}</b><span>{p.author.headline}</span><span>{ago(p.created_at)}</span></span>
      </span>
      {p.text && <span className="agtext">{p.text}</span>}
      {p.media ? (
        <span className="agmedia">
          <img src={p.media} alt="" loading="lazy" />
          {p.video && <span className="agplay" aria-hidden="true">▶</span>}
          {p.more > 0 && <span className="agmore">+{p.more}</span>}
        </span>
      ) : <span className="agspace" />}
      <span className="agcounts">
        <span><Ic n="thumb" s={14} />{p.reactions}</span>
        <span><Ic n="msg" s={14} />{p.comments}</span>
        <span><Ic n="repost" s={14} />{p.reposts}</span>
      </span>
    </Link>
  );
}

/** The "Latest from <first name>" card on a profile (Update 55): the latest posts side by side, scrolled with the arrows or a swipe. */
export function ActivityGallery({ posts, owner, followers, isMe, allHref }: { posts: GalleryPost[]; owner: string; followers: number | null; isMe: boolean; allHref: string }) {
  const strip = useRef<HTMLDivElement>(null);
  const move = (dir: number) => strip.current?.scrollBy({ left: dir * (strip.current.clientWidth * 0.9), behavior: "smooth" });
  return (
    <section className="card psec agwrap" aria-label={`Latest from ${owner}`}>
      <div className="row" style={{ alignItems: "flex-start" }}>
        <div className="stack grow" style={{ gap: 2 }}>
          <h2>Latest from {owner}</h2>
          {followers !== null && followers > 0 && <span className="agfol">{followers.toLocaleString("en-CA")} follower{followers === 1 ? "" : "s"}</span>}
        </div>
        {isMe && <Link href="/feed?compose=update" className="btn line">Create a post</Link>}
      </div>
      {posts.length === 0 ? (
        <p className="muted">{isMe ? "You have not posted yet. Your posts will show here as a gallery." : "Nothing posted yet."}</p>
      ) : (
        <div className="agstripw">
          <div className="agstrip" ref={strip}>
            {posts.map((p) => <GalleryCard key={p.id} p={p} owner={owner} />)}
          </div>
          {posts.length > 2 && (
            <>
              <button type="button" className="agarrow l" onClick={() => move(-1)} aria-label="Previous posts"><Ic n="left" s={16} /></button>
              <button type="button" className="agarrow r" onClick={() => move(1)} aria-label="More posts"><Ic n="right" s={16} /></button>
            </>
          )}
        </div>
      )}
      {posts.length > 0 && <Link href={allHref} className="agall">Show all posts <Ic n="right" s={14} /></Link>}
    </section>
  );
}
