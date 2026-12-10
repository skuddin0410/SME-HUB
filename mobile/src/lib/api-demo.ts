/**
 * Sample data for preview builds only (EXPO_PUBLIC_DEMO=1). Never used in a store build.
 * The same sample members, businesses, posts, stories and courses as the SMB Circle website preview, with their photos
 * (files in public/demo, served beside the preview).
 */
import type * as L from "./api-live";
import { mapleHubAnswer, mapleUnknown } from "./maple-rules";
import { checkProfile, type ProfileEdit } from "./profile-rules";
import { checkPost, readPostSettings, type NewPost } from "./post-rules";
import { checkCardPatch, type CardSettings } from "./card";

const IMG = (f: string) => `./demo/${f}`;
const ago = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();
const ahead = (d: number, hourUtc: number) => { const x = new Date(Date.now() + d * 86400_000); x.setUTCHours(hourUtc, 0, 0, 0); return x.toISOString(); };
const uid = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;

// ---------- members (Hub preview sample members) ----------
const M: [string, string, string, string][] = [
  ["priya", "Priya Raman", "Founder, Maple Bakery", "Toronto, ON"],
  ["luc", "Luc Bouchard", "Director, Atelier Bouchard", "Montréal, QC"],
  ["sara", "Sara Haddad", "Founder, Clearwater Bookkeeping", "Ottawa, ON"],
  ["daniel", "Daniel Okafor", "Owner, Northside Logistics", "Mississauga, ON"],
  ["mei", "Mei Tanaka", "Co-founder, Harbour Analytics", "Vancouver, BC"],
  ["arjun", "Arjun Mehta", "CEO, Brightline Solar", "Calgary, AB"],
  ["chloe", "Chloe Tremblay", "Owner, Fern & Fable Boutique", "Halifax, NS"],
  ["kwame", "Kwame Asante", "Managing Partner, Asante Legal", "Toronto, ON"],
  ["hana", "Hana Kim", "Founder, Kim & Co. Accounting", "Edmonton, AB"],
  ["ravi", "Ravi Patel", "Co-founder, Loop Software", "Kitchener, ON"],
  ["nadia", "Nadia Rahman", "Owner, Prairie Roots Catering", "Winnipeg, MB"],
  ["owen", "Owen Clarke", "Founder, Rock Coast Outfitters", "St. John’s, NL"],
  ["isabelle", "Isabelle Gagnon", "President, Studio Gagnon Design", "Québec City, QC"],
  ["tyler", "Tyler Whitecloud", "Owner, Whitecloud Construction", "Saskatoon, SK"],
  ["marcus", "Marcus Bell", "Owner, Bell Cycle Works", "Victoria, BC"],
  ["amara", "Amara Diallo", "Founder, Diallo Imports", "Moncton, NB"],
];
type P = L.Person & { location: string; key: string };
const PEOPLE: P[] = M.map(([key, full_name, headline, location], i) => ({ id: uid(100 + i), key, full_name, headline, location, avatar_url: IMG(`p-${key}.jpg`) }));
const who = (key: string) => PEOPLE.find((p) => p.key === key)!;
const ME_ID = uid(99);
export const DEMO_ME = { id: ME_ID, full_name: "Alex Morgan", avatar_url: IMG("p-me.jpg"), headline: "Owner, Morgan Home Renovations", plan: "free", role: "member" };

// ---------- businesses ----------
const B: [string, string, string, string, string, string, string][] = [
  ["maple", "maple-bakery", "Maple Bakery", "Food & Drink", "Toronto", "ON", "priya"],
  ["asante", "asante-legal", "Asante Legal", "Law", "Toronto", "ON", "kwame"],
  ["brightline", "brightline-solar", "Brightline Solar", "Construction", "Calgary", "AB", "arjun"],
  ["clearwater", "clearwater-bookkeeping", "Clearwater Bookkeeping", "Finance", "Ottawa", "ON", "sara"],
  ["harbour", "harbour-analytics", "Harbour Analytics", "Technology", "Vancouver", "BC", "mei"],
  ["northside", "northside-logistics", "Northside Logistics", "Logistics", "Mississauga", "ON", "daniel"],
];
const DESC: Record<string, string> = {
  maple: "Family bakery in Toronto since 2011. Sourdough, maple pastries and wholesale bread for cafés and grocers.",
  asante: "Contracts, leases and employment law for owner-run businesses.",
  brightline: "Residential and small commercial solar installs.",
  clearwater: "Monthly bookkeeping, HST filing and year-end for small businesses.",
  harbour: "Dashboards and sales analytics for independent retailers.",
  northside: "Same-day and scheduled delivery across the GTA.",
};
const BIZ: (L.BizResult & { key: string; owner: string })[] = B.map(([key, slug, name, category, city, province, owner], i) => ({
  id: uid(200 + i), key, owner, slug, name, category, description: DESC[key], logo_url: IMG(`logo-${key}.jpg`), city, province,
  rating: [4.9, 4.8, 4.6, 4.9, 4.7, 4.5][i], reviews: [42, 18, 11, 27, 9, 15][i], followers: [318, 96, 74, 140, 61, 88][i],
}));
const mini = (key: string): L.BizMini => { const b = BIZ.find((x) => x.key === key)!; return { id: b.id, name: b.name, slug: b.slug, logo_url: b.logo_url }; };
const SERVICES: Record<string, { name: string; description: string; price_type: string; price: number | null }[]> = {
  maple: [
    { name: "Office breakfast catering", description: "Pastry and fruit trays for 10 to 80 people. Order 48 hours ahead.", price_type: "from", price: 120 },
    { name: "Wholesale bread for cafés", description: "Daily or weekly delivery in Toronto.", price_type: "quote", price: null },
    { name: "Maple shortbread gift box", description: "Twelve cookies in a gift box.", price_type: "fixed", price: 28 },
  ],
};

// ---------- posts (Hub preview sample posts) ----------
type Pp = [string, string, string, number, string, string | null, string | null, number, number];
const PP: Pp[] = [
  ["p1", "priya", "win", 3 * 24, "We just closed our first wholesale account with a national grocer. It took 14 months and three rejected samples. The thing that finally worked: a one-page sell sheet with shelf-life data up front. Happy to share the structure with anyone going through the same process.", "post-grants.jpg", null, 15, 2],
  ["p2", "luc", "question", 5 * 24, "After 20 years of word of mouth we finally launched online ordering. First week: 4 orders, all from people who already knew us. Any advice on reaching new customers without burning money on ads?", "post-retail.jpg", null, 6, 3],
  ["p9", "isabelle", "offer", 5, "Day 1 at the Small Business Show. Come say hi at booth 214! We are offering a free 15-minute brand review to every owner who stops by.", "post-design.jpg", null, 21, 4],
  ["p3", "chloe", "question", 26, "Has anyone switched point-of-sale systems in the middle of a busy season? Thinking of doing it before the holidays and want to hear what went wrong for you.", null, null, 4, 5],
  ["p4", "sara", "offer", 30, "Hub members: I am offering a free 30-minute year-end bookkeeping check this month. Bring last year’s numbers and one question.", null, "clearwater", 12, 2],
  ["p6", "mei", "question", 50, "Looking for introductions to two or three independent retailers in BC who want to try a simple sales dashboard. Free for the first three months.", "post-ai.jpg", null, 7, 1],
  ["p5", "daniel", "hiring", 72, "Hiring a part-time dispatcher in Mississauga, three days a week. Experience with routing software helps. Message me.", null, "northside", 5, 0],
  ["p7", "kwame", "intro", 96, "New here. I run Asante Legal in Toronto and work mostly with owner-run businesses on contracts and leases. Happy to answer quick questions.", null, null, 9, 2],
];
const POSTS: L.Post[] = PP.map(([id, by, kind, h, body, photo, biz, likes, comments], i) => ({
  id: uid(300 + i), body, kind, created_at: ago(h), visibility: "members", group_id: null, business_id: biz ? mini(biz).id : null,
  image_url: photo ? IMG(photo) : null, author: who(by), business: biz ? mini(biz) : null, group: null,
  reactions: [{ count: likes }], comments: [{ count: comments }], reposts: [{ count: [3, 1, 6, 0, 4, 2, 1, 0][i] ?? 0 }],
}));
// one post of Alex's own, so Notifications has something to point at
const MY_POST: L.Post = {
  id: uid(399), body: "Finished a full kitchen renovation in Streetsville this week. Three weeks, on budget, and the owners stayed in the house the whole time. The trick: we built a temporary kitchen in the dining room on day one. Happy to share the checklist with other trades.",
  kind: "win", created_at: ago(30), visibility: "members", group_id: null, business_id: null, image_url: IMG("bizcover-morgan.jpg"),
  author: { id: uid(99), full_name: "Alex Morgan", avatar_url: IMG("p-me.jpg"), headline: "Owner, Morgan Home Renovations" }, business: null, group: null,
  reactions: [{ count: 34 }], comments: [{ count: 6 }], reposts: [{ count: 2 }],
};
POSTS.splice(4, 0, MY_POST);
// a sample poll, so the feed shows how polls look
const POS = POSTS.find((x) => x.body.startsWith("Has anyone switched point-of-sale"))!;
POS.poll = { closes_at: new Date(Date.now() + 2 * 86400_000).toISOString() };
POS.poll_options = [["Switch before the holidays", 9], ["Wait until January", 23], ["Run both for a month", 6]].map(([label, votes], i) => ({ id: `po${i}`, label: String(label), position: i + 1, votes: Number(votes) }));
const MY_VOTES: Record<string, string> = {};
const MORGAN: L.BizMini = { id: uid(299), name: "Morgan Home Renovations", slug: "morgan-home-renovations", logo_url: IMG("logo-morgan.jpg") };
const COMMENTS: Record<string, [string, string][]> = {
  [POSTS[0].id]: [["sara", "Congratulations. Would you share the sell sheet layout in the Retail Roundtable?"], ["priya", "Yes, I will post it there this week."]],
  [POSTS[2].id]: [["luc", "Booth 214 is right by the main stage. See you there!"]],
};

// ---------- stories (Hub preview sample stories) ----------
const st = (id: string, by: string, h: number, caption: string, items: [string, "image" | "video", string, string?][], biz?: string): L.Story => ({
  id, caption, published_at: ago(h), author: who(by), company: biz ? mini(biz) : null,
  items: items.map(([iid, kind, f, poster], position) => ({ id: iid, kind, path: IMG(f), poster_path: poster ? IMG(poster) : null, position })),
});
const STORIES: L.Story[] = [
  st("s1", "priya", 2, "New this week: Maple Oat Sourdough. Wholesale samples go out Friday.", [["i1", "image", "story-bakery.jpg"]], "maple"),
  st("s2", "isabelle", 5, "Day 1 at the Small Business Show. Come say hi at booth 214!", [["i2", "video", "story-show.mp4", "story-show.jpg"], ["i3", "image", "post-design.jpg"]]),
  st("s3", "luc", 3, "Sketches for a café counter. Connections only for now.", [["i4", "image", "support.jpg"]]),
  st("s4", "sara", 20, "My year-end bookkeeping checklist is ready. Message me for a copy.", [["i5", "image", "post-grants.jpg"]]),
  st("s5", "daniel", 9, "Loading the morning run.", [["i6", "image", "post-retail.jpg"]], "northside"),
];

// ---------- events ----------
const EVENTS: L.HubEvent[] = [
  { id: uid(403), slug: "small-business-show-live", title: "Small Business Show: opening keynote", starts_at: new Date(Date.now() - 40 * 60_000).toISOString(), ends_at: new Date(Date.now() + 80 * 60_000).toISOString(), tz: "ET", when_label: "", fmt: "online", city: "", prov: "", venue: "", price: 0, type: "Live stream", description: "Watch the opening keynote live from the show floor.", cancelled_at: null, img: IMG("story-show.jpg"), host: { full_name: "Isabelle Gagnon" } },
  { id: uid(400), slug: "founding-members-welcome-call", title: "Founding members welcome call", starts_at: ahead(10, 17), ends_at: null, tz: "ET", when_label: "", fmt: "online", city: "", prov: "", venue: "", price: 0, type: "Networking", description: "Meet the team and the first members.", cancelled_at: null, img: IMG("community.jpg"), host: { full_name: "Alex Morgan" } },
  { id: uid(401), slug: "ask-an-expert-wholesale", title: "Ask an expert: landing your first wholesale account", starts_at: ahead(11, 17), ends_at: null, tz: "ET", when_label: "", fmt: "online", city: "", prov: "", venue: "", price: 0, type: "Live Q&A", description: "With Priya Raman. Bring one question. Sessions run every Wednesday.", cancelled_at: null, img: IMG("story-bakery.jpg"), host: { full_name: "Priya Raman" } },
  { id: uid(402), slug: "small-business-show-2027", title: "Small Business Show 2027", starts_at: null, ends_at: null, tz: "ET", when_label: "Date to be announced", fmt: "inperson", city: "Toronto", prov: "ON", venue: "", price: 0, type: "Conference", description: "Members get early access and a discount.", cancelled_at: null, img: IMG("post-design.jpg"), host: null },
];

// ---------- courses (Hub preview sample courses) ----------
const C: [string, string, string, string][] = [
  ["cashflow", "build-your-first-cash-flow-forecast", "Build Your First Cash Flow Forecast", "See next month’s cash before it arrives."],
  ["marketing200", "local-marketing-on-a-200-budget", "Local Marketing on a $200 Budget", "Win your first local customers without an agency."],
  ["ai5", "ai-tools-that-save-five-hours-a-week", "AI Tools That Save Five Hours a Week", "Practical AI for owners, step by step."],
];
const COURSES: L.Course[] = C.map(([key, slug, title, summary], i) => ({ id: uid(500 + i), slug, title, summary, cover_url: IMG(`course-${key}.jpg`) }));
const LESSONS: L.Lesson[] = [
  { id: uid(601), title: "Welcome: why cash flow matters", type: "video", minutes: 4, position: 1, section: { title: "Start", position: 1 } },
  { id: uid(602), title: "Cash coming in and going out", type: "video", minutes: 10, position: 2, section: { title: "Start", position: 1 } },
  { id: uid(603), title: "Your 13-week forecast", type: "text", minutes: 12, position: 3, section: { title: "Build", position: 2 } },
  { id: uid(604), title: "Check your understanding", type: "quiz", minutes: 5, position: 4, section: { title: "Build", position: 2 } },
];
const CONTENT: Record<string, { body: string[]; video_path: string }> = {
  [uid(601)]: { body: ["Profit and cash are not the same thing. This short welcome explains why a forecast gives you time to act."], video_path: "cf-l1.mp4" },
  [uid(602)]: { body: ["Sort every dollar into two lists. Record customer payments on the day you expect the money, not the day you send the invoice."], video_path: "cf-l2.mp4" },
  [uid(603)]: { body: ["A 13-week cash forecast lists every dollar you expect in and out, week by week.", "Start with what is certain: payroll, rent, loan payments and HST remittances."], video_path: "" },
};

// ---------- Maple: the website's own answer rules (maple-rules.ts), with sample members as the people it suggests ----------
const ADVISORS = ["sara", "hana", "kwame", "priya", "isabelle"];
let used = 3;
async function demoAsk(question: string): Promise<L.MapleMsg> {
  await new Promise((r) => setTimeout(r, 900));
  used = Math.min(10, used + 1);
  const ctx = { first: "Alex", city: "Mississauga, ON", industry: "Renovation", ontario: true, isNew: false };
  const a = { ...(mapleHubAnswer(question, ctx, { posts: 2, members: 3 }) ?? mapleUnknown(question)) } as L.MapleAnswer;
  const need = a.need;
  if (need?.advisors?.n || need?.members?.n) {
    const kw = [...(need.advisors?.kw ?? []), need.members?.match ?? "", question].join(" ").toLowerCase();
    let pool = need.advisors ? PEOPLE.filter((p) => ADVISORS.includes(p.key)) : PEOPLE;
    const hits = pool.filter((p) => kw.split(/\W+/).some((w) => w.length > 4 && !["helps", "find", "could"].includes(w) && (p.headline ?? "").toLowerCase().includes(w.slice(0, 6))));
    pool = (hits.length ? hits : pool).slice(0, need.advisors?.n || need.members?.n || 3);
    a.people = pool.map((p) => ({ id: p.id, name: p.full_name, avatar: p.avatar_url, sub: p.headline ?? "", advisor: Boolean(need.advisors) }));
    if (!a.t?.length || a.kind === "people") a.t = [`I found ${a.people.length} ${need.advisors ? "SMB Circle Advisor" : "member"}${a.people.length === 1 ? "" : "s"} who can help with that.`, ...(a.t ?? [])].slice(0, 3);
  }
  delete a.need;
  return { id: `d${Date.now()}`, by: "maple", t: a.t.join(" "), a, at: new Date().toISOString() };
}

// ---------- my network and notifications ----------
const CONNECTED = ["priya", "sara", "kwame", "luc"].map((k) => who(k).id);
const net = (key: string): L.NetPerson => ({ ...who(key), cover_url: IMG(`cover-${key}.jpg`) });
const NOTES: [string, string, number, boolean, string?][] = [
  ["isabelle", "event", 0.2, false], ["nadia", "connection_request", 0.4, false], ["isabelle", "like", 1.2, false, "p1"], ["sara", "comment", 2.5, false, "p1"],
  ["ravi", "connection_request", 5, true], ["kwame", "connection_accepted", 20, true], ["priya", "sale_enquiry", 28, true],
  ["mei", "like", 44, true, "p1"], ["chloe", "group_question", 70, true],
];

// ---------- full profiles (what the website's profile page shows) ----------
type Extra = { bio: string; helps: string[]; needs: string[]; industry: string; founded: string; team: string; history: [string, string, string][];
  biz?: string; groups: string[]; recs: [string, string, string][]; conns: number; followers: number; mutual: number; advisor?: boolean; site?: string };
const EXTRA: Record<string, Extra> = {
  priya: {
    bio: "I started Maple Bakery in my parents’ kitchen in 2011 with one oven and a farmers’ market stall. Today we bake for 14 cafés and two grocers across Toronto, with a team of 18.\n\nI care about three things: bread that tastes like it should, paying bakers properly, and helping other food founders get into retail without the mistakes I made. Ask me about wholesale pricing, sell sheets, shelf-life testing or hiring your first production lead.",
    helps: ["Wholesale pricing", "Grocery sell sheets", "Food safety plans", "Hiring bakers", "Farmers’ markets"],
    needs: ["Commercial lease advice", "Delivery partner in the GTA", "Packaging supplier"],
    industry: "Food & Drink", founded: "2011", team: "21 to 50 people",
    history: [["Founder & Head Baker", "Maple Bakery", "2011 – now"], ["Pastry Cook", "Pâtisserie Royale, Montréal", "2007 – 2011"], ["Diploma, Baking & Pastry Arts", "George Brown College", "2005 – 2007"]],
    biz: "maple", groups: ["Retail Roundtable", "Funding & Grants", "Women in Food"],
    recs: [["sara", "Sara worked with Priya as her bookkeeper", "Priya runs the tightest numbers of any food business I work with. She knows her cost per loaf to the cent, and she shares what she learns with every new founder who asks."],
      ["luc", "Luc and Priya were at the Small Business Show together", "Generous with her time and blunt in the best way. Her sell-sheet advice got us into our first two grocers."]],
    conns: 512, followers: 1284, mutual: 12, advisor: true, site: "maplebakery.ca",
  },
  sara: { bio: "Bookkeeper for owner-run businesses in Ottawa and online. I like clean books, on-time HST filings and owners who sleep at night.", helps: ["Bookkeeping", "HST filing", "Year-end", "Cash-flow forecasts"], needs: ["Referral partners"], industry: "Finance, Accounting & Insurance", founded: "2016", team: "2 to 5 people",
    history: [["Founder", "Clearwater Bookkeeping", "2016 – now"], ["Senior Bookkeeper", "Lambert & Co. CPA", "2010 – 2016"]], biz: "clearwater", groups: ["Funding & Grants"], recs: [["priya", "Priya is Sara’s client", "Sara found $9,000 of input tax credits we had missed. Calm, clear and always on time."]], conns: 340, followers: 410, mutual: 8, advisor: true, site: "clearwaterbooks.ca" },
  kwame: { bio: "Contracts, leases and employment law for owner-run businesses in Ontario. Plain-language advice, fixed fees where possible.", helps: ["Commercial leases", "Contracts", "Employment law"], needs: [], industry: "Legal", founded: "2014", team: "2 to 5 people",
    history: [["Managing Partner", "Asante Legal", "2014 – now"], ["Associate", "Bay Street firm", "2008 – 2014"]], biz: "asante", groups: ["Retail Roundtable"], recs: [], conns: 288, followers: 302, mutual: 5, advisor: true },
};
const extraFor = (p: P): Extra => EXTRA[p.key] ?? {
  bio: `${p.headline}. Member of SMB Circle since 2026, based in ${p.location}.`, helps: [], needs: [], industry: "", founded: "", team: "",
  history: [[p.headline?.split(", ")[0] ?? "Owner", p.headline?.split(", ")[1] ?? "", "now"]], groups: [], recs: [], conns: 96 + p.full_name.length * 7, followers: 120 + p.full_name.length * 11, mutual: 3,
};
// Alex's own profile: starts with sample answers and keeps whatever is saved in the preview's Edit profile screen
let MY: ProfileEdit = {
  full_name: DEMO_ME.full_name, headline: DEMO_ME.headline, location: "Mississauga, ON", website: "morganreno.ca", avatar_url: DEMO_ME.avatar_url, cover_url: IMG("cover-me.jpg"),
  bio: "Renovations across Peel Region: kitchens, bathrooms and basements, done on time and on budget. Family-run since 2019, fully insured, and happy to give honest advice even when you are not hiring us.",
  profile_type: "owner", helps: ["Kitchen renovations", "Permits", "Basement finishing"], needs: ["Bookkeeper", "Commercial lease advice"], availability: ["Weekday mornings", "Evenings"],
  social: { linkedin: "https://linkedin.com/in/alexmorgan", instagram: "https://instagram.com/morganreno" }, industry: "Construction & Trades", founded: "2019", team: "2 to 5 people",
  email: "", phone: "", history: [{ role: "Owner", org: "Morgan Home Renovations", years: "2019 – now" }, { role: "Site Supervisor", org: "Peel Builders", years: "2012 – 2019" }],
};
function myDemoProfile(): L.ProfileFull {
  return {
    id: ME_ID, full_name: MY.full_name, headline: MY.headline, avatar_url: MY.avatar_url, bio: MY.bio, location: MY.location, website: MY.website, cover_url: MY.cover_url,
    profile_type: MY.profile_type, created_at: ago(24 * 200), founding_number: 42, connections: 148, followers: 210, mutual: 0, link: "self", following: false, advisor: false,
    helps: MY.helps, needs: MY.needs, social: MY.social, facts: { industry: MY.industry || undefined, founded: MY.founded || undefined, team: MY.team || undefined, email: MY.email || undefined, phone: MY.phone || undefined },
    history: MY.history, businesses: [{ slug: "morgan-home-renovations", name: "Morgan Home Renovations", category: "Construction & Trades", logo_url: IMG("logo-morgan.jpg") }],
    groups: [{ slug: "funding-and-grants", name: "Funding & Grants", members: 1280 }], recs: [{ id: "rm", relationship: "Daniel hired Alex for his office fit-out", body: "On time, on budget, and he cleaned up every night. I would hire Alex again tomorrow.", created_at: ago(24 * 60), author: who("daniel") }],
  };
}
function demoProfile(id: string): L.ProfileFull | null {
  const p = PEOPLE.find((x) => x.id === id);
  const self = id === ME_ID;
  if (!p && !self) return null;
  const base = p!;
  if (self) return myDemoProfile();
  const x: Extra = extraFor(p!);
  const biz = x.biz ? BIZ.find((b) => b.key === x.biz) : undefined;
  return {
    id, full_name: base.full_name, headline: base.headline, avatar_url: base.avatar_url, bio: x.bio, location: base.location, website: x.site ?? "",
    cover_url: IMG(`cover-${base.key}.jpg`), profile_type: "owner", created_at: ago(24 * 200), founding_number: p?.key === "priya" ? 7 : null,
    connections: x.conns, followers: x.followers, mutual: self ? 0 : x.mutual, link: self ? "self" : CONNECTED.includes(id) ? "connected" : "none", following: false,
    advisor: Boolean(x.advisor), helps: x.helps, needs: x.needs, social: x.site ? { linkedin: "https://linkedin.com", instagram: "https://instagram.com" } : {},
    facts: { industry: x.industry || undefined, founded: x.founded || undefined, team: x.team || undefined },
    history: x.history.map(([role, org, years]) => ({ role, org, years })),
    businesses: biz ? [{ slug: biz.slug, name: biz.name, category: biz.category, logo_url: biz.logo_url }] : [],
    groups: x.groups.map((name, i) => ({ slug: name.toLowerCase().replace(/[^a-z]+/g, "-"), name, members: [412, 1280, 236][i] ?? 90 })),
    recs: x.recs.map(([by, relationship, body], i) => ({ id: `r${i}`, relationship, body, created_at: ago(24 * (20 + i * 40)), author: who(by) })),
  };
}

// ---------- business cards ----------
const slugOf = (name: string) => name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
let MY_CARD: CardSettings = { style: "classic", show_title: true, show_business: true, show_city: true, show_phone: true, show_email: false, show_website: true,
  title: null, phone: "905 555 0142", email: null, website: null, searchable: true, active: true };
const CARD_STYLE_OF: Record<string, CardSettings["style"]> = { priya: "maple", sara: "minimal", kwame: "midnight", isabelle: "classic" };

// ---------- safety: blocks hide that member's posts, comments, stories and suggestions (the database does this live) ----------
const BLOCKED = new Set<string>();
let MAPLE_PROFILE = true;
// Alex's leads for Morgan Home Renovations (the preview keeps changes until reload)
const LEADS: L.Lead[] = ([
  ["daniel", "quote", "Office fit-out for 12 people, starting in January", "new", null, 2, "q1"],
  ["mei", "message", "Bathroom renovation, accessible shower", "quoted", ago(20), 30, null],
  ["owen", "page", "Basement finishing, about 800 sq ft", "won", ago(100), 160, null],
  ["hana", "request", "Kitchen backsplash repair", "lost", ago(200), 260, null],
] as const).map(([by, source, need, status, replied, h, inq], i) => ({
  id: `l${i}`, source, need, status, lost_reason: status === "lost" ? "Went with a cheaper quote" : null, note: status === "quoted" ? "Sent quote for $14,800. Follow up Friday." : null,
  contact_email: by === "daniel" ? "daniel@example.ca" : null, contact_phone: by === "daniel" ? "416 555 0170" : null, follow_up_at: status === "new" ? ahead(1, 9) : null,
  replied_at: replied, created_at: ago(h), last_contact_at: ago(h), inquiry_id: inq,
  contact: { id: who(by).id, full_name: who(by).full_name, avatar_url: who(by).avatar_url, location: PEOPLE.find((p) => p.key === by)?.location ?? null },
  company: { slug: "morgan-home-renovations", name: "Morgan Home Renovations" },
  events: [{ body: status === "won" ? "Marked as won" : status === "lost" ? "Marked as lost" : `New ${source === "quote" ? "quote request" : "enquiry"} on SMB Circle`, created_at: ago(h) }],
}));
const seen = (authorId?: string | null) => !authorId || !BLOCKED.has(authorId);

export const demoApi: Partial<Record<keyof typeof L, unknown>> = {
  reportMember: async () => {},
  canDeleteAccount: async () => "yes",
  leads: async () => LEADS.map((l) => ({ ...l })),
  leadsWaiting: async () => LEADS.filter((l) => l.status === "new" && !l.replied_at).length,
  updateLead: async (id: string, patch: Partial<L.Lead>) => { const l = LEADS.find((x) => x.id === id); if (l) Object.assign(l, patch); return null; },
  mapleUseProfile: async () => MAPLE_PROFILE,
  setMapleUseProfile: async (_me: string, on: boolean) => { MAPLE_PROFILE = on; },
  deleteAccount: async () => null,
  reportStory: async () => {},
  blockMember: async (_me: string, id: string) => { BLOCKED.add(id); },
  unblockMember: async (_me: string, id: string) => { BLOCKED.delete(id); },
  blockedMembers: async () => [...BLOCKED].map((id) => ({ blocked_id: id, who: PEOPLE.find((p) => p.id === id) ?? null })),
  myCard: async (): Promise<L.MyCard> => ({
    handle: "alex-morgan", settings: { ...MY_CARD },
    profile: { name: MY.full_name, avatar: MY.avatar_url, title: MY.headline.split(", ")[0] ?? "", business: "Morgan Home Renovations", city: MY.location, phone: "", email: "alex@morganreno.ca", website: MY.website },
    stats: { opens: 23, saves: 9 },
  }),
  saveCard: async (_me: string, patch: Partial<CardSettings>) => { const bad = checkCardPatch(patch); if (bad) return bad; MY_CARD = { ...MY_CARD, ...patch }; return null; },
  cardPublic: async (handle: string): Promise<L.PublicCard | null> => {
    const p = PEOPLE.find((x) => slugOf(x.full_name) === handle);
    if (!p) return null;
    const [title, business] = (p.headline ?? "").split(", ");
    const biz = BIZ.find((b) => b.owner === p.key);
    return { id: p.id, handle, name: p.full_name, avatar: p.avatar_url, style: CARD_STYLE_OF[p.key] ?? "classic", title, business, city: p.location,
      phone: p.key === "priya" ? "416 555 0199" : undefined, email: `${p.key}@example.ca`, website: biz ? `${biz.slug}.ca` : undefined,
      bizSlug: biz?.slug, bizName: biz?.name, bizRating: biz?.rating ?? undefined, bizReviews: biz?.reviews };
  },
  cardCount: async () => {},
  profile: async (id: string) => demoProfile(id),
  following: async (): Promise<L.Followed[]> => [
    ...["priya", "sara", "kwame", "luc", "isabelle", "mei", "daniel"].map((k) => ({ kind: "person" as const, id: who(k).id, name: who(k).full_name, sub: who(k).headline ?? "", photo: who(k).avatar_url })),
    ...BIZ.slice(0, 3).map((b) => ({ kind: "business" as const, id: b.id, name: b.name, sub: b.category, photo: b.logo_url, slug: b.slug })),
  ],
  postSettings: async () => readPostSettings(null, { plan: DEMO_ME.plan, role: DEMO_ME.role }),
  publishPost: async (_me: string, d: NewPost) => {
    await new Promise((r) => setTimeout(r, 600));
    const c = checkPost(d, readPostSettings(null, { plan: DEMO_ME.plan, role: DEMO_ME.role }));
    if ("error" in c) return c;
    const p = c.ok;
    const id = uid(900 + POSTS.length);
    const biz = p.asBusiness === MORGAN.id ? MORGAN : undefined;
    POSTS.unshift({
      id, body: p.body, title: p.title || null, kind: p.kind === "update" ? null : p.kind, created_at: new Date().toISOString(), visibility: p.audience, group_id: p.group,
      business_id: biz?.id ?? null, is_anonymous: p.anonymous, image_url: p.photos[0] ?? null, images: p.photos,
      author: { id: ME_ID, full_name: MY.full_name, avatar_url: MY.avatar_url, headline: MY.headline }, business: biz ?? null, group: null,
      reactions: [{ count: 0 }], comments: [{ count: 0 }], reposts: [{ count: 0 }],
      ...(p.poll ? { poll: { closes_at: new Date(Date.now() + p.poll.days * 86400_000).toISOString() }, poll_options: p.poll.options.map((label, i) => ({ id: `${id}-o${i}`, label, position: i + 1, votes: 0 })) } : {}),
    });
    return { id, held: false };
  },
  myPollVote: async (postId: string) => MY_VOTES[postId] ?? null,
  votePoll: async (postId: string, optionId: string) => {
    MY_VOTES[postId] = optionId;
    const post = POSTS.find((x) => x.id === postId);
    if (post?.poll_options) post.poll_options = post.poll_options.map((o) => (o.id === optionId ? { ...o, votes: o.votes + 1 } : o));
  },
  myProfileEdit: async () => structuredClone(MY),
  saveProfile: async (_me: string, e: ProfileEdit) => {
    await new Promise((r) => setTimeout(r, 400));
    const c = checkProfile(e);
    if ("error" in c) return c.error;
    MY = c.ok;
    return null;
  },
  uploadImage: async (_me: string, uri: string) => uri,
  followMember: async () => {},
  repost: async () => {},
  report: async () => {},
  network: async (): Promise<L.Network> => ({
    invites: [net("nadia"), net("ravi")], connected: CONNECTED, sent: [], connections: 148, groups: 3, following: 6, city: "",
    people: ["daniel", "mei", "arjun", "hana", "chloe", "isabelle", "owen", "tyler", "marcus", "amara"].map(net),
    businesses: BIZ.slice(1).map((b) => ({ ...b, cover_url: IMG(`bizcover-${b.key}.jpg`) })),
  }),
  myConnections: async (): Promise<L.NetPerson[]> => ["priya", "sara", "kwame", "luc", "isabelle", "chloe", "marcus", "amara", "tyler", "arjun"].map(net).sort((p, q) => p.full_name.localeCompare(q.full_name)),
  connect: async () => "ok",
  acceptInvite: async () => {},
  ignoreInvite: async () => {},
  relations: async () => ({ people: Object.fromEntries(CONNECTED.map((id) => [id, "connected"])), biz: [] }),
  notifications: async (): Promise<L.Note[]> => NOTES.map(([by, type, h, read, post], i) => ({
    id: `n${i}`, type, note: type === "sale_enquiry" ? "Catering quote for 40 people" : type === "group_question" ? "Retail Roundtable" : type === "event" ? "Small Business Show: opening keynote" : null, href: null,
    post_id: post ? MY_POST.id : null, read_at: read ? ago(h) : null, created_at: ago(h), actor: who(by), post: post ? { body: MY_POST.body } : null,
  })),
  markNotificationsRead: async () => {},
  unread: async () => ({ notes: 3, messages: 1 }),
  mapleLeft: async () => ({ used, limit: 10 }),
  mapleHistory: async () => [],
  askMaple: demoAsk,
  rateMaple: async () => {},
  matches: async () => [
    { member_id: who("sara").id, full_name: "Sara Haddad", avatar_url: who("sara").avatar_url, headline: "Founder, Clearwater Bookkeeping", location: "Ottawa, ON", why: ["Helps with bookkeeping, which you said you need"] },
    { member_id: who("kwame").id, full_name: "Kwame Asante", avatar_url: who("kwame").avatar_url, headline: "Managing Partner, Asante Legal", location: "Toronto, ON", why: ["Helps with lease advice, which you said you need"] },
    { member_id: who("daniel").id, full_name: "Daniel Okafor", avatar_url: who("daniel").avatar_url, headline: "Owner, Northside Logistics", location: "Mississauga, ON", why: ["Also in Mississauga, looking for renovation quotes"] },
  ],
  feed: async (_b?: unknown, o: { groupId?: string; authorId?: string; businessId?: string } = {}) =>
    POSTS.filter((p) => seen(p.author?.id) && (!o.authorId || p.author?.id === o.authorId) && (!o.businessId || p.business_id === o.businessId)),
  post: async (id: string) => POSTS.find((p) => p.id === id) ?? null,
  myReactions: async () => new Set([uid(300)]),
  comments: async (id: string) => (COMMENTS[id] ?? []).map(([by, body], i) => ({ id: `${id}-c${i}`, body, created_at: ago(1 + i), author: who(by) })).filter((x) => seen(x.author?.id)),
  savedPosts: async () => [POSTS[0], POSTS[3]],
  stories: async () => STORIES.filter((x) => seen(x.author?.id)),
  storySettings: async () => ({ hours: 24, maxVideo: 30, perStory: 5 }),
  storyMediaUrl: async (it: L.StoryItem) => it.path,
  markStorySeen: async () => {},
  searchBusinesses: async (q: string, prov: string, city: string) => BIZ.filter((b) =>
    (!q || `${b.name} ${b.category} ${b.description}`.toLowerCase().includes(q.replace(/[:*&|]/g, " ").trim().split(/\s+/)[0] ?? "")) &&
    (!prov || b.province === prov) && (!city || b.city.toLowerCase().startsWith(city.toLowerCase()))),
  searchPeople: async (q: string) => PEOPLE.filter((p) => !q || `${p.full_name} ${p.headline} ${p.location}`.toLowerCase().includes(q.toLowerCase())),
  searchGroups: async () => [
    { id: uid(700), slug: "ai-for-small-business", name: "AI for Small Business", description: "What is saving time and money, and what is hype.", is_private: false },
    { id: uid(701), slug: "funding-and-grants", name: "Funding & Grants", description: "Grants, loans and investors for Canadian small businesses.", is_private: false },
    { id: uid(702), slug: "importers-and-exporters", name: "Importers & Exporters", description: "Tariffs, freight, customs and suppliers.", is_private: false },
    { id: uid(703), slug: "retail-roundtable", name: "Retail Roundtable", description: "Independent retailers swapping what works.", is_private: true },
  ],
  searchPosts: async (q: string) => POSTS.filter((p) => q && p.body.toLowerCase().includes(q.toLowerCase())),
  business: async (slug: string) => {
    const b = BIZ.find((x) => x.slug === slug) ?? BIZ[0];
    return { id: b.id, slug: b.slug, name: b.name, logo_url: b.logo_url, category: b.category, description: b.description, website: "", cover_url: IMG(`bizcover-${b.key}.jpg`),
      status: "published", followers: b.followers, city: b.city, province: b.province, rating: b.rating, reviews: b.reviews,
      services: (SERVICES[b.key] ?? []).map((s, i) => ({ id: `${b.key}-s${i}`, ...s })) };
  },
  isFollowing: async () => false,
  follow: async () => {},
  sendInquiry: async () => "q1",
  myInquiries: async () => [{ id: "q1", status: "answered", last_at: ago(0.3), company: mini("maple") }],
  inquiryThread: async () => ({ id: "q1", status: "answered", sender_id: ME_ID, company: mini("maple"), messages: [
    { id: "m1", body: "Hi, I’m at your booth. Do you cater breakfast for 40 people?", created_at: ago(0.6), author_id: ME_ID, as_business: false, author: { id: ME_ID, full_name: DEMO_ME.full_name, avatar_url: DEMO_ME.avatar_url } },
    { id: "m2", body: "Yes! Our office breakfast trays start at $120. Want a quote for next Friday?", created_at: ago(0.3), author_id: who("priya").id, as_business: true, author: who("priya") },
  ] }),
  person: async (id: string) => { const p = PEOPLE.find((x) => x.id === id); return p ? { ...p, bio: `${p.headline}. Member of SMB Circle.`, website: "", cover_url: IMG(`cover-${p.key}.jpg`) } : id === ME_ID ? { ...DEMO_ME, bio: "Renovations across Peel Region.", location: "Mississauga, ON", website: "", cover_url: IMG("cover-me.jpg") } : null; },
  conversations: async () => [
    { with: who("sara"), last: { id: "x1", sender_id: who("sara").id, recipient_id: ME_ID, body: "Here’s the year-end checklist I mentioned.", created_at: ago(0.7), read_at: null, unread: 1 } },
    { with: who("priya"), last: { id: "x2", sender_id: ME_ID, recipient_id: who("priya").id, body: "Thanks, see you at the show.", created_at: ago(26), read_at: ago(25), unread: 0 } },
    { with: who("kwame"), last: { id: "x3", sender_id: who("kwame").id, recipient_id: ME_ID, body: "Happy to look at the lease on Thursday.", created_at: ago(50), read_at: ago(49), unread: 0 } },
  ],
  thread: async (_me: string, other: string) => [
    { id: "t1", sender_id: other, recipient_id: ME_ID, body: "Hi Alex, good to meet you at the show.", created_at: ago(3), read_at: ago(2) },
    { id: "t2", sender_id: ME_ID, recipient_id: other, body: "Likewise! Can we talk about the year-end checklist?", created_at: ago(2), read_at: ago(1) },
    { id: "t3", sender_id: other, recipient_id: ME_ID, body: "Here’s the year-end checklist I mentioned.", created_at: ago(0.7), read_at: null },
  ],
  sendMessage: async () => {},
  markRead: async () => {},
  group: async (slug: string) => ({ id: uid(700), slug, name: "AI for Small Business", description: "What is saving time and money, and what is hype.", is_private: false, member: true, requested: false }),
  events: async () => EVENTS,
  event: async (slug: string) => ({ ...(EVENTS.find((e) => e.slug === slug) ?? EVENTS[0]), going: slug !== "small-business-show-2027", link: "" }),
  rsvp: async () => {},
  myLearning: async () => [
    { course_id: COURSES[0].id, last_lesson_id: LESSONS[1].id, last_opened_at: ago(20), completed_at: null, course: COURSES[0] },
    { course_id: COURSES[1].id, last_lesson_id: null, last_opened_at: ago(200), completed_at: null, course: COURSES[1] },
    { course_id: COURSES[2].id, last_lesson_id: null, last_opened_at: ago(400), completed_at: ago(300), course: COURSES[2] },
  ],
  courseProgress: async (id: string) => (id === COURSES[0].id ? { done: 2, total: 4 } : id === COURSES[2].id ? { done: 5, total: 5 } : { done: 1, total: 6 }),
  course: async (slug: string) => ({ ...(COURSES.find((c) => c.slug === slug) ?? COURSES[0]), lessons: LESSONS }),
  serverProgress: async () => [
    { lesson_id: LESSONS[0].id, done_at: ago(30), video_pos: 0, updated_at: ago(30) },
    { lesson_id: LESSONS[2].id, done_at: ago(2), video_pos: 0, updated_at: ago(2) },
  ],
  lessonAccess: async () => ({ ok: true }),
  lessonContent: async (id: string) => ({ body: CONTENT[id]?.body ?? [], video_path: CONTENT[id]?.video_path ?? "", captions_path: "", poster_url: "" }),
  lessonVideoUrl: async (path: string) => (path ? IMG(path) : null),
  canDownload: async () => false,
  memberSettings: async () => ({ push_messages: true, push_replies: false, push_events: true, push_learning: true }),
  setMemberSetting: async () => {},
  myBusinesses: async () => [MORGAN],
  jobs: async () => [
    { id: "j1", title: "Part-time dispatcher", job_type: "Part-time", work_where: "onsite", company: mini("northside") },
    { id: "j2", title: "Weekend bakery assistant", job_type: "Part-time", work_where: "onsite", company: mini("maple") },
    { id: "j3", title: "Junior bookkeeper", job_type: "Full-time", work_where: "hybrid", company: mini("clearwater") },
  ],
  mobileSettingsRaw: async () => null,
  siteContent: async () => ({
    blog: [
      { title: "How a Toronto bakery landed a national grocer", url: "https://smbcircle.com/blog", image: IMG("post-grants.jpg") },
      { title: "Five ways to win local customers on $200", url: "https://smbcircle.com/blog", image: IMG("course-marketing200.jpg") },
    ],
    news: [], podcast: [{ title: "AI tools that save five hours a week", url: "https://smbcircle.com/podcast", image: IMG("course-ai5.jpg") }],
  }),
};
