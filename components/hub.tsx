/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { Ic } from "@/components/zip/ic";
import { DEGREE_LABEL, MEMBER_TYPES, timeAgo, type Author, type Degree, type Post, type Profile } from "@/lib/hub";
import { getTagRules } from "@/lib/zip/hashtags-server";
import { AvatarImg, GroupLogo, PostActions, PostBody, PostMenu } from "@/components/hub-client";
import { getPostRules } from "@/lib/zip/settings-load";
import { TypeBadge } from "@/components/zip/type-badge";
import { LevelPill } from "@/components/recognition";
import { PollView, PostManage, QuoteButton, QuoteEmbed } from "@/components/post-extras";
import { ConnectButton } from "@/components/network-client";
import { ZipAv } from "@/components/zip/bits";
import { KINDS, type Kind } from "@/lib/demo";
import { PostMedia } from "@/components/zip/post-media";
import { PdfViewer } from "@/components/zip/post-pdf";
import { EditPostWindow } from "@/components/zip/edit-post";

export type Viewer = { userId: string | null; profile: Profile | null; isStaff: boolean };

/** Membership badge, as on posts in the design (docs/design/feed.html). */
export function TierBadge({ type }: { type: Profile["member_type"]; always?: boolean }) {
  // 2 Dec 2026: only SMB Circle Advisor is shown; Business Owner and Plus member tags are off for now
  if (type !== "advisor") return null;
  const tone = {
    owner: "bg-zinc-100 text-zinc-800 border-zinc-200",
    plus: "bg-white text-zinc-900 border-zinc-300",
    elite: "bg-blue-950 text-white border-blue-900",
    advisor: "bg-zinc-100 text-zinc-800 border-zinc-200",
  }[type];
  return <span className={`px-2 py-0.5 rounded-md text-[0.6562rem] font-semibold border ${tone}`}>{MEMBER_TYPES[type]}</span>;
}

export function PersonLine({ person, extra, size = 44, degree }: { person: Author; extra?: React.ReactNode; size?: number; degree?: Degree }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Link href={`/members/${person.id}`} className="shrink-0">
        <AvatarImg person={person} size={size} />
      </Link>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <Link href={`/members/${person.id}`} className="truncate text-sm font-semibold leading-tight hover:underline">
            {person.full_name || "Member"}
          </Link>
          {degree && <span className="text-xs text-muted-foreground">· {DEGREE_LABEL[degree]}</span>}
          <TierBadge type={person.member_type} />
        </div>
        <p className="truncate text-xs text-muted-foreground">{extra ?? (person.headline || "SMB Circle member")}</p>
      </div>
    </div>
  );
}

const VISIBILITY_LABEL = { public: "", members: "Members only", connections: "Connections", private: "Only you" };

/** One post in the feed (design: docs/design/feed.html). */
export async function PostCard({ post, viewer, startOpen }: { post: Post; viewer: Viewer; startOpen?: boolean }) {
  const rules = await getPostRules();
  const tr = await getTagRules();
  const anon = post.anon ?? null; // Update 42: an anonymous question: no profile link, no Connect
  const own = anon ? anon.mine : post.author.id === viewer.userId;
  // Update 26: the author may edit while the window lasts (Forever by default)
  const canEditNow = !anon && own && Date.now() - new Date(post.created_at).getTime() <= rules.editMins * 60_000;
  return (
    <article id={`post-${post.id}`} data-view={viewer.userId && post.author.id !== viewer.userId ? post.id : undefined} className={`card post${post.pinned_at ? " pinnedp" : ""}`}>
      {post.pinned_at && <p className="eyebrow">📌 Pinned by the SMB Circle team</p>}
      {post.hidden_at && <p className="phidden"><Ic n="eyeoff" s={14} />Hidden by the SMB Circle team. Only you can see this post.</p>}
      {post.repostedBy && (
        <p className="prepost"><Ic n="repost" s={14} /><Link href={`/members/${post.repostedBy.id}`}>{post.repostedBy.full_name || "A member"}</Link> reposted this</p>
      )}
      <div className="row" style={{ alignItems: "flex-start" }}>
        {anon ? (
          <span className="ccav" style={{ width: 40, height: 40 }} aria-hidden="true"><Ic n="lock" s={20} /></span>
        ) : post.business ? (
          // Dec 3 (SK): a business post shows the business first, with the person who posted it on the logo's corner
          <span className="bzface">
            <Link href={`/businesses/${post.business.slug}`} style={{ display: "flex" }} aria-label={post.business.name}>
              {post.business.logo_url ? (
                <img src={post.business.logo_url} alt="" className="av bzav" />
              ) : (
                <span className="av bzav" aria-hidden="true">{post.business.name.charAt(0).toUpperCase()}</span>
              )}
            </Link>
            <Link href={`/members/${post.author.id}`} className="bzfme" aria-label={`Posted by ${post.author.full_name || "a team member"}`}>
              <ZipAv name={post.author.full_name || "Member"} src={post.author.avatar_url} size="s" />
            </Link>
          </span>
        ) : (
          <Link href={`/members/${post.author.id}`} style={{ display: "flex", flex: "none" }} aria-label={post.author.full_name || "Member"}>
            <ZipAv name={post.author.full_name || "Member"} src={post.author.avatar_url} />
          </Link>
        )}
        <div className="grow stack">
          {anon ? (
            <span className="namebtn ccanonname">A business owner</span>
          ) : (
          <Link className="namebtn" href={post.business ? `/businesses/${post.business.slug}` : `/members/${post.author.id}`}>
            {post.business ? post.business.name : post.author.full_name || "Member"}
          </Link>
          )}
          <span className="muted small">
            {anon ? `Asked anonymously · ${anon.where}` : post.business ? (
              <>
                Posted by <Link href={`/members/${post.author.id}`} className="bzby">{post.author.full_name || "a team member"}</Link> · Business page
              </>
            ) : (
              post.author.headline || "SMB Circle member"
            )}
          </span>
          {/* badges first, then when it was posted (and where). Update 64 (review item 16): the post type is shown too */}
          <span className="row phmeta" style={{ gap: 6, flexWrap: "wrap", marginTop: 3, alignItems: "center" }}>
            {post.kind in KINDS && post.kind !== "update" && <Link href={`/feed?kind=${post.kind}`} className={`tag ptype pt-${post.kind}`}>{KINDS[post.kind as Kind].label === "Intro" ? "Introduction" : KINDS[post.kind as Kind].label}</Link>}
            {anon && <span className="tag ccanontag"><Ic n="lock" s={11} />Anonymous</span>}
            {post.author.member_type === "advisor" && !post.business && <TypeBadge type="advisor" size="sm" />}
            {!anon && !post.business && (post.author.level ?? 1) > 1 && <LevelPill level={post.author.level} name={post.author.levelName} />}
            {post.author.member_type !== "advisor" && post.author.member_type !== "owner" && !post.business && <TierBadge type={post.author.member_type} always />}
            <Link href={`/posts/${post.id}`} className="small" style={{ color: "#71717A" }}>
              {timeAgo(post.created_at)}
              {post.edited_at ? " · Edited" : ""}
            </Link>
            {post.group && (
              <Link href={`/groups/${post.group.slug}`} className="small" style={{ color: "#71717A" }}>
                · {post.group.name}
              </Link>
            )}
            {/* Update 75: a clear Pinned label, with its end date when it has one */}
            {post.profile_pinned && <span className="tag pinned"><span aria-hidden="true">📌 </span>Pinned{post.profile_pin_until ? ` until ${new Date(post.profile_pin_until).toLocaleDateString("en-CA", { month: "short", day: "numeric" })}` : ""}</span>}
            {VISIBILITY_LABEL[post.visibility] && <span className="tag">{VISIBILITY_LABEL[post.visibility]}</span>}
          </span>
        </div>
        <div className="row" style={{ gap: 6, flex: "none" }}>
          {/* Dec 3 (SK): "Connected" stays on the right, as a badge like the post type rather than a button */}
          {/* review (8 Dec): "+ Connect" only for people you are not connected to; a "Connected" badge on every post told nothing */}
          {!own && !post.business && !anon && post.link !== "connected" && <ConnectButton otherId={post.author.id} initial={post.link} signedIn={!!viewer.userId} variant="text" />}
          <PostMenu postId={post.id} canDelete={own || viewer.isStaff} canReport={!own && !!viewer.userId} canEdit={canEditNow && !anon} />
        </div>
      </div>
      {/* the cover shows only when the post has no photo or video of its own, so a picture never appears twice */}
      {post.cover_url && !(post.images.length > 0 || post.video_url || post.image_url) && (
        <div className="overflow-hidden rounded-xl border border-[#E5E5E8] bg-zinc-100">
          <img src={post.cover_url} alt="" loading="lazy" className="h-44 w-full object-cover" />
        </div>
      )}
      {post.title && <h3 className="font-display text-[1.125rem] font-bold leading-snug text-zinc-900">{post.title}</h3>}
      <PostBody text={post.body} tags={tr.on ? tr : null} mentions={post.mentions} />
      {post.quoted && <QuoteEmbed quoted={post.quoted} />}
      {post.poll && <PollView postId={post.id} poll={post.poll} signedIn={!!viewer.userId} />}
      {post.images.length > 0 || post.video_url ? (
        <PostMedia images={post.images} video={post.video_url} poster={post.video_poster} />
      ) : post.image_url && (
        <div className="rounded-xl overflow-hidden border border-[#E5E5E8] bg-zinc-100">
          <img src={post.image_url} alt="" loading="lazy" className="block h-auto max-h-[min(80vh,760px)] w-full object-contain" />
        </div>
      )}
      {post.pdf && <PdfViewer pdf={post.pdf} sharedBy={post.business ? post.business.name : post.author.full_name || "a member"} />}
      {anon?.mine && <p className="ccyou"><Ic n="lock" s={12} />You asked this anonymously. Only you and the SMB Circle team can see it’s you.</p>}
      {post.kind === "question" && post.comments === 0 && (
        <p className="small" style={{ fontWeight: 600, color: "var(--brand-ink)" }}>No answers yet. Can you help?</p>
      )}
      <PostActions
        postId={post.id}
        postKind={post.kind}
        comments={post.comments}
        counts={post.counts}
        myReaction={post.myReaction}
        reposts={post.reposts}
        views={post.view_count ?? 0}
        reposted={post.reposted}
        saved={post.saved}
        me={viewer.profile ? { id: viewer.profile.id, full_name: viewer.profile.full_name, avatar_url: viewer.profile.avatar_url } : null}
        isStaff={viewer.isStaff}
        startOpen={startOpen}
        commentsClosed={post.comments_closed}
        rules={rules}
        canQuote={!!(rules.share && post.id)}
      />
      {rules.share && viewer.userId && post.id && <QuoteButton postId={post.id} signedIn />}
      {own && !anon && <PostManage post={post} />}
      {canEditNow && viewer.profile && (
        <EditPostWindow
          post={{ id: post.id, kind: post.kind, title: post.title, body: post.body, mentions: post.mentions, images: post.images, image_url: post.image_url, video_url: post.video_url, pdf: post.pdf }}
          me={{ full_name: viewer.profile.full_name, avatar_url: viewer.profile.avatar_url }}
          free={!viewer.isStaff && !["plus", "advisor"].includes(String((viewer.profile as { plan?: string }).plan))}
          titleRule={rules.title}
        />
      )}
    </article>
  );
}

export function GroupLine({ group }: { group: { slug: string; name: string; is_private: boolean; members: number } }) {
  return (
    <Link href={`/groups/${group.slug}`} className="group flex items-center gap-3">
      <GroupLogo seed={group.slug} name={group.name} size={44} />
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold group-hover:underline">{group.name}</span>
        <span className="block text-xs text-muted-foreground">
          {group.members} {group.members === 1 ? "member" : "members"}
          {group.is_private ? ", private" : ""}
        </span>
      </span>
    </Link>
  );
}

export function Pager({ page, hasMore, base }: { page: number; hasMore: boolean; base: string }) {
  if (page === 1 && !hasMore) return null;
  const sep = base.includes("?") ? "&" : "?";
  const cls = "px-3.5 py-2 rounded-xl text-xs font-semibold border border-[#E5E5E8] bg-white text-zinc-800 hover:bg-[#F5F5F6] transition-colors";
  return (
    <div className="flex justify-between">
      {page > 1 ? (
        <Link href={`${base}${sep}page=${page - 1}`} className={cls}>
          Newer
        </Link>
      ) : (
        <span />
      )}
      {hasMore && (
        <Link href={`${base}${sep}page=${page + 1}`} className={cls}>
          Show older
        </Link>
      )}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="panel p-8 text-center space-y-2">
      <p className="font-display font-bold text-sm text-zinc-900">{title}</p>
      {children && <div className="mx-auto max-w-sm text-xs text-zinc-500">{children}</div>}
    </div>
  );
}

export function PageTitle({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <h1 className="font-display font-bold text-lg text-zinc-900">{title}</h1>
      {children}
    </div>
  );
}
