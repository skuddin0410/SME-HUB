// Sample data for looking at Home locally without the real database:
//   node scripts/preview-mock.mjs   (starts the test mock too)   then   npx next start -p 3200
// It answers the reads Home needs and passes everything else to e2e/mock-supabase.mjs. Nothing here is a real person or business.
import http from "node:http";
process.env.MOCK_SUPABASE_PORT ??= "54399";
await import("../e2e/mock-supabase.mjs");

const ME = "00000000-0000-4000-8000-000000000001";
const now = Date.now();
const ago = (h) => new Date(now - h * 3600_000).toISOString();
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const who = (n, full_name, headline, location) => ({ id: id(n), full_name, headline, location, avatar_url: null, member_type: "owner", status: "active", role: "member", plan: "free", profile_type: "owner", created_at: ago(2000) });
const P = [who(501, "Sample Owner One", "Owner, Example Cafe", "Toronto, ON"), who(502, "Sample Owner Two", "Founder, Example Studio", "Ottawa, ON"), who(503, "Sample Owner Three", "Owner, Example Hardware", "Mississauga, ON")];
const profile = { ...who(1, "Sam Sample", "Owner, Sample Bakery", "Toronto, ON"), id: ME, plan: "plus", bio: "Sample account used for previews.", website: null };

const lead = (n, p, need, status, h, replied) => ({ id: id(n), source: "page", need, status, lost_reason: null, note: null, contact_email: null, contact_phone: null, follow_up_at: null, quoted_at: null, replied_at: replied, created_at: ago(h), last_contact_at: ago(h), inquiry_id: null, contact: p, company: { slug: "sample-bakery", name: "Sample Bakery" }, events: [] });
const LEADS = [lead(601, P[0], "Catering trays for 40 people", "new", 3, null), lead(602, P[1], "Weekly bread order", "new", 26, null)];
const setup = { prov: "ON", type: "sole", fye: "11", gst: "quarter", gstInst: false, pay: "regular", taxInst: false, corpInst: false };
const post = (n, p, kind, body, h) => ({ id: id(n), author_id: p.id, group_id: null, company_id: null, kind, body, title: null, visibility: "public", status: "published", pinned: false, created_at: ago(h), edited_at: null, image_url: null, images: [], author: p, reactions: [{ count: 4 }], mentions: [], business: null, quoted_post_id: null, view_count: 0, comments: [{ count: 0 }], group: null, company: null });
const POSTS = [
  post(701, P[0], "question", "How do you price catering when ingredient costs change every month? Fixed menu or a quote each time?", 2),
  post(702, P[1], "win", "We signed our first yearly contract today. Asking for a longer term was easier than we expected.", 9),
  post(703, P[2], "question", "Which payroll tool works well for a team of five in Ontario?", 28),
];
const count = (res, n) => { res.setHeader("content-range", n ? `0-${n - 1}/${n}` : "*/0"); };

http.createServer((req, res) => {
  const url = new URL(req.url, "http://x"), q = (k) => url.searchParams.get(k) ?? "", t = url.pathname.replace("/rest/v1/", "");
  const single = String(req.headers.accept).includes("vnd.pgrst.object");
  const send = (rows) => { res.setHeader("access-control-allow-origin", "*"); res.setHeader("content-type", "application/json"); count(res, rows.length); res.end(req.method === "HEAD" ? "" : JSON.stringify(single ? rows[0] ?? null : rows)); };
  if (req.method === "GET" || req.method === "HEAD") {
    if (t === "profiles" && q("id") === `eq.${ME}`) return send([profile]);
    if (t === "leads") return send(LEADS.filter((l) => (!q("status") || q("status") === `eq.${l.status}`) && (!q("replied_at") || !l.replied_at)));
    if (t === "deadline_settings") return send([{ setup, done: {}, rem: {} }]);
    if (t === "posts") return send(POSTS.filter((x) => !q("kind") || q("kind") === `eq.${x.kind}`));
    if (t === "companies" && q("owner_id") === `eq.${ME}`) return send([{ id: id(801), slug: "sample-bakery", name: "Sample Bakery", status: "published" }]);
  }
  if (t === "rpc/my_ready_items") return send([{ photo: true, headline: true, city: true, helps: true, biz: true, ready_count: 5 }]);
  const up = http.request({ host: "127.0.0.1", port: process.env.MOCK_SUPABASE_PORT, path: req.url, method: req.method, headers: req.headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
  up.on("error", () => { res.statusCode = 502; res.end("{}"); });
  req.pipe(up);
}).listen(Number(process.env.PREVIEW_PORT || 54398), "127.0.0.1", () => console.log("preview data on 54398"));
