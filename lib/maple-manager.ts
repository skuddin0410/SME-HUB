/**
 * Maple, the hub manager (Update 75). Maple notices what would help a member most right now and suggests it.
 * It only advises: every suggestion is a link the member chooses to follow. Nothing here changes data.
 *
 * Pure rules, shared by the server (which gathers the facts) and the browser (which picks what to show).
 * No AI model is called for these suggestions, so they cost nothing and are the same every time.
 */

export type MgrRole = "owner" | "advisor" | "pro";
export type MgrKind = "requests" | "deadline" | "business" | "profile" | "network" | "role";
export const MGR_KINDS: MgrKind[] = ["requests", "deadline", "business", "profile", "network", "role"];

/** What the team sets in the CMS (hub_settings, key "manager"). */
export type ManagerCfg = {
  on: boolean;
  /** suggestions Maple may raise on its own each day (the member can always open more) */
  perDay: string;
  /** a deadline is raised this many days before it is due */
  deadlineDays: string;
  /** minutes without activity before Maple rests */
  idleMins: string;
  welcome: boolean;
  kinds: Record<MgrKind, boolean>;
  /** one tip per role: [text, button label, link] */
  tips: Record<MgrRole, [string, string, string]>;
};

export const MANAGER_DEFAULTS: ManagerCfg = {
  on: true,
  perDay: "2",
  deadlineDays: "14",
  idleMins: "2",
  welcome: true,
  kinds: { requests: true, deadline: true, business: true, profile: true, network: true, role: true },
  tips: {
    owner: ["Tell members who you want to meet, so Maple and Matches can suggest the right people.", "Choose who to meet", "/profile/edit#looking"],
    advisor: ["Owners look for advisors by what they help with. Keep your list short and specific.", "Edit what I help with", "/profile/edit"],
    pro: ["Groups are the quickest way to meet owners in your field. Join one and say hello.", "Find a group", "/groups"],
  },
};

/** The member's own facts, gathered on the server with their own sign-in (only what they can already see). */
export type MgrFacts = {
  first: string;
  role: MgrRole;
  ageDays: number;
  photo: boolean;
  headline: boolean;
  city: boolean;
  bio: boolean;
  helps: number;
  conns: number;
  requests: number;
  /** the member's first business page they can edit, if any */
  biz: { name: string; pct: number; next: { label: string; href: string } | null } | null;
  /** the next deadline that isn't done */
  deadline: { title: string; days: number } | null;
  /** Round 3: "Who I want to meet", as the member wrote it ("" when not set yet) */
  meet?: string;
};

export type Insight = { kind: MgrKind; key: string; title: string; text: string; why: string; act: [string, string]; rank: number; /** Round 3: what the member gets, shown before the button */ gain?: string };
export type LaunchStep = { key: string; label: string; href: string; done: boolean };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const num = (v: string, d: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(Number(v)) ? Number(v) : d));

export const cfgPerDay = (c: ManagerCfg) => num(c.perDay, 2, 0, 3);
export const cfgDeadlineDays = (c: ManagerCfg) => num(c.deadlineDays, 14, 1, 60);
export const cfgIdleMs = (c: ManagerCfg) => num(c.idleMins, 2, 1, 30) * 60_000;

/** Up to 3 suggestions, most useful first. Each says why the member is seeing it. */
export function buildInsights(f: MgrFacts, c: ManagerCfg): Insight[] {
  const on = (k: MgrKind) => c.kinds?.[k] !== false;
  const out: Insight[] = [];
  if (on("requests") && f.requests > 0) {
    out.push({
      kind: "requests", key: `requests:${f.requests}`, rank: 90,
      title: `${plural(f.requests, "person wants", "people want")} to connect`,
      text: "Reply while the introduction is fresh. Accept, or just ignore the ones you don’t know.",
      why: "You have invitations waiting in My network.",
      act: ["See invitations", "/network/connections#invitations"],
      gain: "Each accepted invitation widens who you can be introduced to.",
    });
  }
  if (on("deadline") && f.deadline && f.deadline.days >= 0 && f.deadline.days <= cfgDeadlineDays(c)) {
    const d = f.deadline.days;
    out.push({
      kind: "deadline", key: `deadline:${f.deadline.title}`, rank: d <= 3 ? 95 : 80,
      title: d === 0 ? `${f.deadline.title} is due today` : `${f.deadline.title} is due in ${plural(d, "day", "days")}`,
      text: "Open My deadlines to see what’s needed, and tick it off when it’s done.",
      why: "From the deadlines you set up on SMB Circle.",
      act: ["Open My deadlines", "/deadlines"],
      gain: "No late-filing penalties or last-minute rush.",
    });
  }
  if (on("business")) {
    if (f.biz && f.biz.pct < 100 && f.biz.next) {
      out.push({
        kind: "business", key: `business:${f.biz.next.label}`, rank: 75,
        title: `${f.biz.name} is ${f.biz.pct}% complete`,
        text: `Next: ${f.biz.next.label.charAt(0).toLowerCase()}${f.biz.next.label.slice(1)}. A complete page gives customers what they need to choose you.`,
        why: "Your business page is missing a few details customers look for.",
        act: ["Finish my page", f.biz.next.href],
        gain: "Complete pages rank higher in the directory and get more enquiries.",
      });
    } else if (!f.biz && f.role === "owner") {
      out.push({
        kind: "business", key: "business:add", rank: 72,
        title: "Put your business in the directory",
        text: "A free page with your services, hours and photos, so members and customers can find you.",
        why: "You joined as a business owner and don’t have a business page yet.",
        act: ["Add my business", "/businesses/new"],
        gain: "Customers and members can find you, and Maple can refer people to you.",
      });
    }
  }
  if (on("profile")) {
    const miss = [!f.photo && "a photo", !f.headline && "a headline", !f.city && "your city", !f.bio && "a short bio"].filter(Boolean) as string[];
    if (miss.length) {
      out.push({
        kind: "profile", key: `profile:${miss.length}`, rank: 70,
        title: miss.length === 1 ? `Add ${miss[0]} to your profile` : "Finish your profile",
        text: miss.length === 1 ? "It takes a minute, and it’s what members see first." : `Add ${miss.slice(0, -1).join(", ")} and ${miss[miss.length - 1]}. It’s what members see first.`,
        why: "Search and the directory show your photo and headline first.",
        act: ["Edit profile", "/profile/edit"],
        gain: "Better-fit matches, and more people accept your connection requests.",
      });
    }
  }
  if (on("network") && f.conns < 5) {
    out.push({
      kind: "network", key: `network:${Math.min(f.conns, 5)}`, rank: f.ageDays < 14 ? 60 : 45,
      title: f.conns === 0 ? "Make your first connection" : `You have ${plural(f.conns, "connection", "connections")}`,
      text: f.role === "advisor" ? "Connect with owners in your field. Most advisor work starts with an introduction." : "Start with 3 people you’ve worked with. Their connections become your introductions.",
      why: "Members with a few connections see more of what’s happening in their field.",
      act: ["Find people", "/members"],
      gain: "Warm introductions and referrals through people you already know.",
    });
  }
  if (on("role")) {
    const [text, label, href] = c.tips?.[f.role] ?? MANAGER_DEFAULTS.tips[f.role];
    // Round 3 (item 1): a "who to meet" tip stops once the member has answered it, and is personal ("Sara, tell…")
    const done = isMeetLink(href ?? "") && !!f.meet?.trim();
    if (!done && text?.trim() && label?.trim() && href?.startsWith("/") && !href.startsWith("//")) {
      const personal = f.first && isMeetLink(href) ? `${f.first}, ${text.charAt(0).toLowerCase()}${text.slice(1)}` : text;
      out.push({
        kind: "role", key: `role:${f.role}:${text.length}`, rank: isMeetLink(href) && f.ageDays < 30 ? 65 : 30,
        title: f.role === "advisor" ? "A tip for advisors" : f.role === "owner" ? "A tip for owners" : "A tip for you", text: personal,
        why: `Tips are matched to how you use SMB Circle (${ROLE_LABEL[f.role].toLowerCase()})${isMeetLink(href) ? " and you haven’t said who you want to meet yet" : ""}.`,
        act: [label, href],
        gain: isMeetLink(href) ? "Better-fit matches, referrals and introductions to the people you name." : undefined,
      });
    }
  }
  return out.sort((a, b) => b.rank - a.rank).slice(0, 3);
}

export const ROLE_LABEL: Record<MgrRole, string> = { owner: "Business owner", advisor: "SMB Circle Advisor", pro: "Working professional" };

/** The new member's launch plan. The steps tick themselves from what the member has done. */
export function launchPlan(f: MgrFacts, role: MgrRole = f.role): LaunchStep[] {
  const steps: LaunchStep[] = [
    { key: "photo", label: "Add your photo", href: "/profile/edit", done: f.photo },
    { key: "headline", label: "Add your headline and city", href: "/profile/edit", done: f.headline && f.city },
    { key: "bio", label: "Say what you do in a few lines", href: "/profile/edit", done: f.bio },
  ];
  if (role === "owner") steps.push(f.biz ? { key: "biz", label: `Finish ${f.biz.name}`, href: f.biz.next?.href ?? "/businesses/mine", done: f.biz.pct >= 80 } : { key: "biz", label: "Add your business page", href: "/businesses/new", done: false });
  else steps.push({ key: "helps", label: role === "advisor" ? "List what you help owners with" : "List what you can help with", href: "/profile/edit", done: f.helps > 0 });
  steps.push({ key: "connect", label: "Connect with 3 people you know", href: "/members", done: f.conns >= 3 });
  return steps;
}

/** Round 3 (item 1): the Maple setup checklist the member can come back to (on Maple's page): the launch plan plus
 *  "Say who you want to meet", which is what Maple uses for matches and introductions. */
export function mapleSetup(f: MgrFacts): LaunchStep[] {
  const steps = launchPlan(f);
  steps.splice(steps.length - 1, 0, { key: "meet", label: "Say who you want to meet", href: "/maple/meet", done: !!f.meet?.trim() });
  return steps;
}

/** How ready the member's presence is, out of 100: the share of launch steps done. */
export const visibility = (steps: LaunchStep[]) => (steps.length ? Math.round((steps.filter((s) => s.done).length / steps.length) * 100) : 0);

/** Which kind of member this is: someone with a business page is an owner whatever type they picked. */
export function roleOf(profileType: string | null | undefined, hasBusiness: boolean): MgrRole {
  if (profileType === "advisor") return "advisor";
  if (hasBusiness || profileType === "owner" || profileType === "maker") return "owner";
  return "pro";
}

/** What the member did with a suggestion (counted for the impact numbers in the CMS). */
export type NudgeAct = "shown" | "opened" | "dismissed" | "why" | "completed";
export const NUDGE_ACTS: NudgeAct[] = ["shown", "opened", "dismissed", "why", "completed"];

/** Round 3 (item 2): a suggestion whose button opens the short "Who do you want to meet?" window instead of Edit profile. */
export const isMeetLink = (href: string) => /#looking$/.test(href) || href === "/maple/meet";
export const NUDGE_KINDS = [...MGR_KINDS, "welcome"] as const;
