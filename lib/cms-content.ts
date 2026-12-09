/**
 * The CMS content screens (app/cms/(console)/content): one description per kind of content, read by the list,
 * the edit form and the save action. Only the fields listed here can be changed, each checked by its kind;
 * the database's own rules (row security and checks) decide the rest. Plain data, so the browser form can use it.
 */
export type FieldKind = "text" | "textarea" | "html" | "select" | "bool" | "number" | "datetime" | "date" | "lines" | "id";
export type Field = {
  key: string;
  label: string;
  kind: FieldKind;
  options?: [string, string][];
  /** options read from another table when the form opens */
  optionsFrom?: { table: string; value: string; label: string };
  max?: number;
  min?: number;
  required?: boolean;
  hint?: string;
};
/** `labels` turns a stored value into words for a column no form field describes (Dec 9, SK). */
export type Col = { key: string; label: string; kind?: "datetime" | "date" | "bool" | "money" | "status" | "checked" | "grant"; labels?: [string, string][] };
export type ContentKind = {
  slug: string;
  title: string;
  noun: string;
  text: string;
  table: string;
  idCol: string;
  select: string;
  cols: Col[];
  search: string[];
  status?: { key: string; options: string[] };
  order: { key: string; ascending: boolean };
  fields: Field[];
  /** true: the CMS form adds new ones; a string: new ones are made on that hub page */
  create: boolean | string;
  remove: boolean;
  /** who made it, shown beside it */
  owner?: string;
  /** the public page: {slug} and {id} are filled in */
  view?: string;
  /** status buttons through a database function, instead of editing fields (jobs) */
  rpcStatus?: { fn: string; idArg: string; statusArg: string; options: [string, string][] };
  /** shown above the list */
  note?: string;
  /** a field whose options become a filter above the list (CMS review R2: the help topic) */
  filter?: string;
};

const PROV: [string, string][] = ["AB", "BC", "MB", "NB", "NL", "NS", "NT", "NU", "ON", "PE", "QC", "SK", "YT"].map((p) => [p, p]);
const opts = (...v: string[]): [string, string][] => v.map((x) => [x, x]);

export const CONTENT: ContentKind[] = [
  {
    slug: "events", title: "Events", noun: "event", text: "Hub, CanadianSME and member events.",
    table: "hub_events", idCol: "id", select: "id, slug, title, type, status, starts_at, host_kind, host_id, city, fmt, flagship, cancelled_at",
    cols: [{ key: "title", label: "Event" }, { key: "type", label: "Type" }, { key: "starts_at", label: "Starts", kind: "datetime" }, { key: "host_kind", label: "Host", labels: [["csme", "CanadianSME"], ["hub", "SMB Circle"], ["member", "A member"]] }, { key: "status", label: "Status", kind: "status" }],
    search: ["title", "city"], status: { key: "status", options: ["draft", "published"] }, order: { key: "starts_at", ascending: false },
    fields: [
      { key: "title", label: "Title", kind: "text", max: 200, required: true },
      { key: "status", label: "Status", kind: "select", options: opts("draft", "published"), required: true },
      { key: "type", label: "Type", kind: "select", options: opts("Webinar", "Workshop", "Networking", "Live Q&A", "Conference"), required: true },
      { key: "topic", label: "Topic", kind: "select", options: opts("Money and tax", "Marketing", "Selling and export", "Hiring and people", "Tech and AI", "Made in Canada", "Community"), required: true },
      { key: "fmt", label: "Format", kind: "select", options: [["online", "Online"], ["inperson", "In person"]], required: true },
      { key: "starts_at", label: "Starts (Toronto time)", kind: "datetime" },
      { key: "ends_at", label: "Ends (Toronto time)", kind: "datetime" },
      { key: "tz", label: "Time zone shown", kind: "select", options: opts("PT", "MT", "CT", "ET", "AT"), required: true },
      { key: "when_label", label: "When (as shown)", kind: "text", max: 120 },
      { key: "location", label: "Location", kind: "text", max: 160 },
      { key: "venue", label: "Venue", kind: "text", max: 160 },
      { key: "city", label: "City", kind: "text", max: 80 },
      { key: "prov", label: "Province", kind: "select", options: [["", "None"], ...PROV] },
      { key: "description", label: "Description", kind: "textarea", max: 2000 },
      { key: "price", label: "Price (CAD, empty = free)", kind: "number", min: 0, max: 10000 },
      { key: "cap", label: "Capacity (empty = no limit)", kind: "number", min: 1, max: 100000 },
      { key: "flagship", label: "Flagship event", kind: "bool" },
    ],
    // CMS Phase 5a: events are made, edited and run in the CMS (components/cms/event-admin.tsx)
    create: true, remove: true, view: "/events/{slug}",
  },
  {
    slug: "jobs", title: "Jobs", noun: "job", text: "Jobs posted by business pages.",
    table: "jobs", idCol: "id", select: "id, title, status, job_type, work_where, closes_at, created_at, posted_by",
    cols: [{ key: "title", label: "Job" }, { key: "job_type", label: "Type" }, { key: "closes_at", label: "Closes", kind: "date" }, { key: "created_at", label: "Posted", kind: "date" }, { key: "status", label: "Status", kind: "status" }],
    search: ["title"], status: { key: "status", options: ["open", "closed", "held", "removed"] }, order: { key: "created_at", ascending: false },
    fields: [], create: false, remove: false, owner: "posted_by", view: "/jobs/{id}",
    rpcStatus: { fn: "job_set_status", idArg: "p_job", statusArg: "p_status", options: [["open", "Reopen"], ["closed", "Close"], ["removed", "Remove"]] },
    note: "Jobs belong to the business that posted them. The team can reopen, close or remove a job.",
  },
  {
    slug: "courses", title: "Courses", noun: "course", text: "Courses and their publishing status.",
    table: "courses", idCol: "id", select: "id, slug, title, topic, level, status, access, price, updated_at",
    cols: [{ key: "title", label: "Course" }, { key: "topic", label: "Topic" }, { key: "access", label: "Access" }, { key: "price", label: "Price", kind: "money" }, { key: "status", label: "Status", kind: "status" }],
    search: ["title"], status: { key: "status", options: ["draft", "published"] }, order: { key: "updated_at", ascending: false },
    fields: [
      { key: "title", label: "Title", kind: "text", max: 80, required: true },
      { key: "summary", label: "Summary", kind: "textarea", max: 300 },
      { key: "status", label: "Status", kind: "select", options: opts("draft", "published"), required: true },
      { key: "topic", label: "Topic", kind: "select", options: opts("Cash flow & finance", "Marketing", "Hiring & people", "AI for small business", "Exporting"), required: true },
      { key: "level", label: "Level", kind: "select", options: opts("Beginner", "Intermediate", "Advanced"), required: true },
      { key: "access", label: "Access", kind: "select", options: [["free", "Free"], ["paid", "Paid"]], required: true },
      { key: "price", label: "Price (CAD)", kind: "number", min: 0, max: 10000 },
    ],
    // CMS Phase 5b: courses are made and run in the CMS (components/cms/course-admin.tsx)
    create: true, remove: true, view: "/courses/{slug}",
    note: "Open a course to edit its details, lessons, quizzes and instructors, and to see who enrolled. Only drafts with nobody enrolled can be deleted.",
  },
  {
    slug: "grants", title: "Grants", noun: "grant program", text: "The Grant Finder's programs.",
    table: "grant_programs", idCol: "id", select: "id, name, by_org, type, prov, deadline, checked, closes_on, active, sort, updated_at",
    // Dec 9 (SK): deadline and last checked in the list; red after 90 days; closed programs hide by themselves
    cols: [{ key: "name", label: "Program" }, { key: "deadline", label: "Deadline" }, { key: "closes_on", label: "Closes on", kind: "date" }, { key: "checked", label: "Last checked", kind: "checked" }, { key: "active", label: "Status", kind: "grant" }],
    search: ["name", "by_org"], order: { key: "sort", ascending: true },
    fields: [
      { key: "id", label: "Web address name", kind: "id", max: 40, required: true, hint: "Lowercase letters, numbers and dashes, e.g. canada-digital-adoption. It can't be changed later." },
      { key: "name", label: "Program name", kind: "text", max: 160, required: true },
      { key: "by_org", label: "Offered by", kind: "text", max: 200, required: true },
      { key: "type", label: "Type", kind: "select", options: [["grant", "Grant"], ["loan", "Loan"], ["tax", "Tax credit"], ["wage", "Wage subsidy"], ["train", "Training"]], required: true },
      { key: "prov", label: "Where", kind: "select", options: [["CA", "All of Canada"], ...PROV], required: true },
      { key: "amount", label: "Amount", kind: "text", max: 160, required: true },
      { key: "use_for", label: "Use it for", kind: "text", max: 200, required: true },
      { key: "deadline", label: "Deadline", kind: "text", max: 160, required: true, hint: "As members read it, e.g. Ongoing or Opens in spring." },
      { key: "closes_on", label: "Closes on (optional)", kind: "date", hint: "The program hides from members by itself after this day. Leave empty for ongoing programs." },
      { key: "checked", label: "Last checked", kind: "text", max: 40, required: true, hint: "Month and year, e.g. Dec 2026. Turns red in the list after 90 days." },
      { key: "fit", label: "Best fit", kind: "text", max: 200, required: true },
      { key: "who", label: "Who can apply (one per line)", kind: "lines", max: 12 },
      { key: "how", label: "How to apply (one step per line)", kind: "lines", max: 12 },
      { key: "url", label: "Official page (https://…)", kind: "text", max: 300 },
      { key: "active", label: "Shown in the Grant Finder", kind: "bool" },
      { key: "sort", label: "Order (smaller first)", kind: "number", min: 0, max: 100000, required: true },
    ],
    create: true, remove: true, view: "/grants/{id}",
  },
  {
    slug: "for-sale", title: "Businesses for sale", noun: "for-sale listing", text: "Listings in Businesses for sale.",
    table: "sale_listings", idCol: "id", select: "id, slug, title, status, city, province, price, price_on_request, created_at, seller_id",
    cols: [{ key: "title", label: "Listing" }, { key: "city", label: "City" }, { key: "price", label: "Price", kind: "money" }, { key: "created_at", label: "Listed", kind: "date" }, { key: "status", label: "Status", kind: "status" }],
    search: ["title", "city"], status: { key: "status", options: ["live", "offer", "sold", "paused", "hidden"] }, order: { key: "created_at", ascending: false },
    fields: [
      { key: "title", label: "Title", kind: "text", max: 120, required: true },
      { key: "status", label: "Status", kind: "select", options: [["live", "Live"], ["offer", "Offer accepted"], ["sold", "Sold"], ["paused", "Paused"], ["hidden", "Hidden by the team"]], required: true },
    ],
    create: false, remove: false, owner: "seller_id", view: "/for-sale/{slug}",
    note: "Listings belong to their sellers. Hide one to take it off SMB Circle; the seller keeps their copy.",
  },
  {
    slug: "pavilion", title: "Made in Canada Pavilion", noun: "Pavilion listing", text: "Pavilion listings and featured spots.",
    table: "pavilion_listings", idCol: "id", select: "id, name, by_name, section, city, province, status, featured, created_at, owner_id",
    cols: [{ key: "name", label: "Listing" }, { key: "section", label: "Section" }, { key: "city", label: "City" }, { key: "featured", label: "Featured", kind: "bool" }, { key: "status", label: "Status", kind: "status" }],
    search: ["name", "by_name"], status: { key: "status", options: ["pending", "published", "removed"] }, order: { key: "created_at", ascending: false },
    fields: [
      { key: "name", label: "Name", kind: "text", max: 80, required: true },
      { key: "by_name", label: "By", kind: "text", max: 80 },
      { key: "section", label: "Section", kind: "select", options: [["make", "Makers"], ["serv", "Services"], ["soft", "Software"]], required: true },
      { key: "what", label: "What they make or do", kind: "textarea", max: 200, required: true },
      { key: "note", label: "Note", kind: "text", max: 160 },
      { key: "status", label: "Status", kind: "select", options: opts("pending", "published", "removed"), required: true },
      { key: "featured", label: "Featured", kind: "bool" },
    ],
    create: false, remove: true, owner: "owner_id", view: "/pavilion",
  },
  {
    slug: "blogs", title: "Member blogs", noun: "member blog", text: "Blog posts written by members.",
    table: "member_blogs", idCol: "id", select: "id, title, cat, status, published_at, created_at, author_id",
    cols: [{ key: "title", label: "Post" }, { key: "cat", label: "Category" }, { key: "created_at", label: "Written", kind: "date" }, { key: "status", label: "Status", kind: "status" }],
    search: ["title"], status: { key: "status", options: ["draft", "review", "scheduled", "published", "sent_back"] }, order: { key: "created_at", ascending: false },
    fields: [
      { key: "title", label: "Title", kind: "text", max: 160, required: true },
      { key: "cat", label: "Category", kind: "text", max: 60 },
      { key: "status", label: "Status", kind: "select", options: [["draft", "Draft"], ["review", "Waiting for approval"], ["scheduled", "Scheduled"], ["published", "Published"], ["sent_back", "Sent back"]], required: true },
    ],
    create: false, remove: true, owner: "author_id", view: "/member-blogs/{id}",
    note: "The post's text is edited by its author. Approve or send back posts in Settings › Member blogs.",
  },
  {
    slug: "threads", title: "Weekly threads", noun: "weekly thread", text: "Monday, Wednesday and Friday threads.",
    table: "weekly_threads", idCol: "id", select: "id, kind, title, week_start, opens_at, closes_at",
    cols: [{ key: "title", label: "Thread" }, { key: "kind", label: "Day", labels: [["mon", "Monday"], ["wed", "Wednesday"], ["fri", "Friday"], ["group", "Group thread"]] }, { key: "week_start", label: "Week of", kind: "date" }, { key: "closes_at", label: "Closes", kind: "datetime" }],
    search: ["title"], order: { key: "week_start", ascending: false },
    fields: [
      { key: "title", label: "Title", kind: "text", max: 160, required: true },
      { key: "sub", label: "Line under the title", kind: "textarea", max: 400 },
      { key: "rules", label: "Rules (one per line)", kind: "lines", max: 12 },
      { key: "opens_at", label: "Opens (Toronto time)", kind: "datetime", required: true },
      { key: "closes_at", label: "Closes (Toronto time)", kind: "datetime", required: true },
    ],
    create: false, remove: true, view: "/thread/{id}",
  },
  {
    slug: "help-articles", title: "Help articles", noun: "help article", text: "Articles in the Help Centre.",
    table: "help_articles", idCol: "id", select: "id, topic, title, popular, position, updated_on, status",
    cols: [{ key: "title", label: "Article" }, { key: "topic", label: "Topic" }, { key: "status", label: "Status", kind: "status" }, { key: "popular", label: "Popular", kind: "bool" }, { key: "updated_on", label: "Updated", kind: "date" }],
    status: { key: "status", options: ["published", "draft"] },
    search: ["title", "tags"], order: { key: "position", ascending: true },
    fields: [
      { key: "id", label: "Web address name", kind: "id", max: 80, required: true, hint: "Lowercase letters, numbers and dashes. It can't be changed later." },
      { key: "title", label: "Title", kind: "text", max: 160, required: true },
      { key: "topic", label: "Topic", kind: "select", optionsFrom: { table: "help_topics", value: "id", label: "title" }, required: true },
      { key: "summary", label: "Summary", kind: "textarea", max: 400, required: true },
      { key: "tags", label: "Search words", kind: "text", max: 300 },
      { key: "html", label: "Article", kind: "html", max: 200000, required: true },
      // Dec 9 (SK): drafts are hidden from members; the editor's two Save buttons set this
      { key: "status", label: "Status", kind: "select", options: [["published", "Published"], ["draft", "Draft"]], required: true },
      { key: "popular", label: "Show as popular", kind: "bool" },
      { key: "position", label: "Order (smaller first)", kind: "number", min: 0, max: 100000, required: true },
    ],
    create: true, remove: true, view: "/help/{id}", filter: "topic",
  },
  {
    slug: "help-topics", title: "Help topics", noun: "help topic", text: "The Help Centre's topics.",
    table: "help_topics", idCol: "id", select: "id, title, description, icon, position",
    cols: [{ key: "title", label: "Topic" }, { key: "description", label: "Description" }, { key: "position", label: "Order" }],
    search: ["title"], order: { key: "position", ascending: true },
    fields: [
      { key: "id", label: "Web address name", kind: "id", max: 40, required: true, hint: "Lowercase letters, numbers and dashes. It can't be changed later." },
      { key: "title", label: "Title", kind: "text", max: 80, required: true },
      { key: "description", label: "Description", kind: "textarea", max: 300, required: true },
      { key: "icon", label: "Icon name", kind: "text", max: 40, required: true, hint: "One of the Help Centre's icon names, e.g. spark, user, people." },
      { key: "position", label: "Order (smaller first)", kind: "number", min: 0, max: 1000, required: true },
    ],
    create: true, remove: true,
    note: "A topic with articles in it can't be deleted. Move or delete its articles first.",
  },
];

export const contentKind = (slug: string) => CONTENT.find((k) => k.slug === slug) ?? null;

/** "2026-11-29T14:30" as typed in Toronto → an exact moment (handles daylight saving). */
export function torontoLocalToIso(local: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) return null;
  const guess = new Date(`${local}:00Z`);
  const part = new Intl.DateTimeFormat("en-US", { timeZone: "America/Toronto", timeZoneName: "longOffset" }).formatToParts(guess).find((p) => p.type === "timeZoneName")?.value ?? "GMT-05:00";
  const m = /GMT([+-])(\d{2}):?(\d{2})?/.exec(part);
  const off = m ? `${m[1]}${m[2]}:${m[3] ?? "00"}` : "-05:00";
  const d = new Date(`${local}:00${off}`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** An exact moment → "2026-11-29T14:30" in Toronto, for the form's date-and-time box. */
export function isoToTorontoLocal(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
