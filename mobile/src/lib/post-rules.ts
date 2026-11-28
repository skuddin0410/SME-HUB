/**
 * The website's rules for a new post (createPost in app/(hub)/actions.ts and lib/feed-rules.ts on the website),
 * copied so the app accepts exactly what the website accepts. The database checks them again.
 */
export const POST_LIMITS = { body: 5000, title: 120, photos: 10, pollMin: 2, pollMax: 10, option: 80 };
export const KINDS = ["update", "question", "win", "offer", "hiring", "intro"] as const;
export type Kind = (typeof KINDS)[number];
export type Audience = "public" | "members" | "connections";

/** What the Hub team has switched on for posting (hub_settings, key "feed"), with the website's defaults. */
export type PostSettings = { canPost: boolean; title: "off" | "optional" | "required"; polls: boolean; pollMax: number; offer: boolean };
export const DEFAULT_POST_SETTINGS: PostSettings = { canPost: true, title: "optional", polls: true, pollMax: 10, offer: false };

export function readPostSettings(feed: Record<string, unknown> | null, me: { role?: string; plan?: string; profile_type?: string } | null): PostSettings {
  const f = feed ?? {};
  const staff = Boolean(me?.role && me.role !== "member");
  const access = String(f.access ?? "all");
  const types = (f.accessTypes ?? {}) as Record<string, boolean>;
  const canPost = staff || access === "all" || (access === "paid" ? ["plus", "advisor"].includes(String(me?.plan)) : types[me?.profile_type ?? "owner"] !== false);
  const title = ["off", "optional", "required"].includes(String(f.title)) ? (String(f.title) as PostSettings["title"]) : "optional";
  const pollMax = Math.min(POST_LIMITS.pollMax, Math.max(POST_LIMITS.pollMin, Number(f.pollMax) || POST_LIMITS.pollMax));
  return { canPost, title, polls: f.polls !== false, pollMax, offer: staff || ["plus", "advisor"].includes(String(me?.plan)) };
}

export type NewPost = {
  body: string; title: string; kind: Kind; audience: Audience; asBusiness: string | null; group: string | null;
  photos: string[]; poll: { options: string[]; days: number } | null; anonymous: boolean;
};

/** Checks a new post the way the website does. Returns the first problem in plain words, or the cleaned post. */
export function checkPost(p: NewPost, s: PostSettings): { error: string } | { ok: NewPost } {
  if (!s.canPost) return { error: "Posting is limited to certain members right now. You can still react, reply and vote." };
  const body = p.body.trim();
  const pollOptions = p.poll ? p.poll.options.map((o) => o.trim()).filter(Boolean) : [];
  if (!body && !p.photos.length) return { error: "Write something before posting." };
  if (body.length > POST_LIMITS.body) return { error: "A post can be up to 5,000 characters." };
  const title = s.title === "off" ? "" : p.title.trim().slice(0, POST_LIMITS.title);
  if (s.title === "required" && !title) return { error: "Add a title to your post." };
  if (p.kind === "offer" && !s.offer) return { error: "Offers are for Plus members and Advisors." };
  if (p.photos.length > POST_LIMITS.photos) return { error: "A post can have up to 10 photos." };
  if (p.poll) {
    if (!s.polls) return { error: "Polls are turned off." };
    if (pollOptions.length > s.pollMax) return { error: `A poll can have up to ${s.pollMax} options.` };
    if (pollOptions.length < POST_LIMITS.pollMin || pollOptions.some((o) => o.length > POST_LIMITS.option))
      return { error: `A poll needs ${POST_LIMITS.pollMin} to ${POST_LIMITS.pollMax} options of up to ${POST_LIMITS.option} characters.` };
  }
  if (p.anonymous) {
    if (p.kind !== "question") return { error: "Only questions can be asked anonymously." };
    if (p.photos.length || p.poll || p.asBusiness) return { error: "Anonymous questions are text only. Take out the photo, poll or business, or ask under your name." };
    if (!body) return { error: "Write your question first." };
  }
  return { ok: {
    ...p, body, title, photos: p.photos.slice(0, POST_LIMITS.photos),
    // a business page always posts to everyone, and a group post stays in the group (as on the website)
    audience: p.asBusiness ? "public" : p.audience, group: p.asBusiness ? null : p.group,
    poll: p.poll ? { options: pollOptions, days: Math.min(30, Math.max(1, Math.round(p.poll.days) || 3)) } : null,
  } };
}
