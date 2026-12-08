/**
 * "Your first week" card: who the member is decides how we welcome them (6 Dec, SK).
 * Owners: "Let's find your first customers." Marketing and sales managers, and anyone else who works in a business:
 * "Let's find your next connections." SMB Circle Advisors: "Let's find owners you can help."
 */
export type WeekRole = "owner" | "pro" | "advisor";

/** profile_type defaults to "owner" for older accounts, so a job title like "Marketing Manager" also counts. */
export function weekRole(profileType: string | null | undefined, ownsBusiness: boolean, headline?: string | null): WeekRole {
  if (profileType === "advisor") return "advisor";
  if (ownsBusiness) return "owner";
  if (profileType === "provider" || profileType === "team") return "pro";
  const h = (headline ?? "").toLowerCase();
  const ownerWords = /\b(owner|co-?owner|founder|co-?founder|ceo|president|proprietor|principal|self-employed)\b/;
  const jobWords = /\b(manager|director|coordinator|specialist|executive|lead|associate|analyst|officer|assistant|representative|rep|marketer|recruiter|consultant|vp|head of)\b/;
  if (h && !ownerWords.test(h) && jobWords.test(h)) return "pro";
  return "owner";
}

export type WeekCopy = {
  hi: string; sub: string;
  profileTitle: string; profileText: string; meetText: string; connectText: string;
  matchLabel: string; matchHint: string; picksLabel: string; unlocks: string;
};

export const WEEK_COPY: Record<WeekRole, WeekCopy> = {
  owner: {
    hi: "Let’s find your first customers.", sub: "A few short steps · about 6 minutes",
    profileTitle: "Set up your business profile", profileText: "Add your role, city and what your business can help with.",
    meetText: "Pick your ideal customers and the businesses that send you work.", connectText: "Start with 3 owners you have worked with.",
    matchLabel: "Potential customers", matchHint: "Match who you want to meet", picksLabel: "people to meet", unlocks: "introductions",
  },
  pro: {
    hi: "Let’s find your next connections.", sub: "A few short steps to meet the right people · about 6 minutes",
    profileTitle: "Set up your profile", profileText: "Add your job title, company and what you work on.",
    meetText: "Pick the businesses and people you want to reach: clients, partners, suppliers.", connectText: "Start with 3 people you have worked with.",
    matchLabel: "Good matches", matchHint: "People you said you want to meet", picksLabel: "people to meet", unlocks: "opportunities",
  },
  advisor: {
    hi: "Let’s find owners you can help.", sub: "A few short steps · about 6 minutes",
    profileTitle: "Set up your advisor profile", profileText: "Add your expertise, city and how owners can work with you.",
    meetText: "Pick the kinds of businesses you help most.", connectText: "Start with 3 owners you have worked with.",
    matchLabel: "Owners you can help", matchHint: "Match your expertise", picksLabel: "owners to meet", unlocks: "requests",
  },
};

/** Short labels on the journey line, and a rough time for each step. */
export const STEP_META: Record<string, { label: string; mins: number; icon: string; why: string }> = {
  profile: { label: "Profile", mins: 2, icon: "user", why: "Members check your profile before they reply." },
  meet: { label: "Who to meet", mins: 1, icon: "search", why: "We use this to suggest the right introductions." },
  connect: { label: "Connect", mins: 3, icon: "users", why: "Your first 3 connections open up their networks to you." },
  referrals: { label: "Referrals", mins: 1, icon: "spark", why: "Fresh picks every morning." },
};
