// The bulk company import in the mock database (e2e/cms-import.spec.ts): the import tables, the admin Auth API
// (create, read, update, delete users with the service key), Storage removal, and the import and set-up-link functions.
// Just enough PostgREST: eq / neq / is / gt / lt / in filters, order, limit, counts, single rows and representation.
// The browser tests read and steer it through /__import (state) and /__import_fail?email=… (make one account fail).
import { randomUUID } from "node:crypto";

export const SERVICE_KEY = "e2e-service-key";
const DB = { import_jobs: [], import_rows: [], owner_setup_links: [], companies: [] };
const USERS = new Map();
const REMOVED = [];
let FAIL_EMAIL = "";
let EMAILS = 0; // Supabase Auth endpoints that send email: the import must never call them
const SPECIALITIES = [
  { industry: "Food & Drink", name: "Bakeries", sort: 1 },
  { industry: "Food & Drink", name: "Cafés and coffee shops", sort: 2 },
  { industry: "Retail & Shops", name: "Gift shops", sort: 1 },
];
const DEFAULTS = {
  import_jobs: () => ({ id: randomUUID(), created_at: new Date().toISOString(), status: "checked", draft: false, error: null, started_at: null, finished_at: null, created_by_name: "" }),
  import_rows: () => ({ user_id: null, company_id: null, logo_url: null, cover_url: null, status: "pending" }),
};

function body(req) {
  return new Promise((ok) => {
    let s = "";
    req.on("data", (c) => (s += c));
    req.on("end", () => {
      try { ok(s ? JSON.parse(s) : {}); } catch { ok({}); }
    });
  });
}

function filtersOf(url) {
  const skip = new Set(["select", "order", "limit", "offset", "on_conflict", "columns"]);
  const fs = [];
  for (const [col, raw] of url.searchParams) {
    if (skip.has(col)) continue;
    const [op, ...rest] = raw.split(".");
    const v = rest.join(".");
    if (op === "eq") fs.push((r) => String(r[col]) === v);
    else if (op === "neq") fs.push((r) => String(r[col]) !== v);
    else if (op === "is") fs.push((r) => (v === "null" ? r[col] == null : String(r[col]) === v));
    else if (op === "gt") fs.push((r) => String(r[col]) > v);
    else if (op === "lt") fs.push((r) => String(r[col]) < v);
    else if (op === "in") { const set = v.replace(/^\(|\)$/g, "").split(",").map((x) => x.replace(/^"|"$/g, "")); fs.push((r) => set.includes(String(r[col]))); }
    else if (op === "not") fs.push((r) => r[col] != null);
  }
  return (r) => fs.every((f) => f(r));
}

function ordered(rows, url) {
  const order = url.searchParams.get("order");
  let out = [...rows];
  if (order) {
    for (const part of order.split(",").reverse()) {
      const [col, dir] = part.split(".");
      out.sort((a, b) => {
        const x = a[col], y = b[col];
        const c = typeof x === "number" && typeof y === "number" ? x - y : String(x) < String(y) ? -1 : String(x) > String(y) ? 1 : 0;
        return dir === "desc" ? -c : c;
      });
    }
  }
  const limit = Number(url.searchParams.get("limit") || 0);
  return limit ? out.slice(0, limit) : out;
}

function send(req, res, rows, status = 200) {
  res.setHeader("content-type", "application/json");
  const wantsOne = String(req.headers.accept || "").includes("vnd.pgrst.object");
  if (String(req.headers.prefer || "").includes("count=exact")) res.setHeader("content-range", rows.length ? `0-${rows.length - 1}/${rows.length}` : "*/0");
  if (req.method === "HEAD") { res.statusCode = status; return res.end(); }
  if (wantsOne) {
    if (rows.length !== 1) { res.statusCode = 406; return res.end(JSON.stringify({ code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned", details: null, hint: null })); }
    res.statusCode = status;
    return res.end(JSON.stringify(rows[0]));
  }
  res.statusCode = status;
  return res.end(JSON.stringify(rows));
}

async function table(req, res, url, name) {
  const rows = DB[name];
  const match = filtersOf(url);
  const representation = String(req.headers.prefer || "").includes("return=representation");
  if (req.method === "GET" || req.method === "HEAD") return send(req, res, ordered(rows.filter(match), url));
  if (req.method === "POST") {
    const b = await body(req);
    const made = (Array.isArray(b) ? b : [b]).map((r) => ({ ...(DEFAULTS[name]?.() ?? {}), ...r }));
    rows.push(...made);
    return representation ? send(req, res, made, 201) : ((res.statusCode = 201), res.end());
  }
  if (req.method === "PATCH") {
    const b = await body(req);
    const hit = rows.filter(match);
    for (const r of hit) Object.assign(r, b);
    return representation ? send(req, res, hit) : ((res.statusCode = 204), res.end());
  }
  res.statusCode = 405;
  return res.end("{}");
}

const userJson = (u) => ({ id: u.id, aud: "authenticated", role: "authenticated", email: u.email, email_confirmed_at: u.email_confirmed_at, app_metadata: u.app_metadata, user_metadata: u.user_metadata, last_sign_in_at: u.last_sign_in_at, created_at: u.created_at, identities: [] });

function slugFor(name) {
  const base = String(name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "business";
  let s = base;
  for (let i = 2; DB.companies.some((c) => c.slug === s) || ["new", "mine", "category", "city"].includes(s); i++) s = `${base}-${i}`;
  return s;
}

const rpcs = {
  is_admin: (_b, who) => who.staff && !who.claims.mod,
  rate_hit: () => true,
  cms_import_conflicts: () => [],
  cms_log: () => null,
  cms_import_companies: (b, who) => {
    const job = DB.import_jobs.find((j) => j.id === b.p_job && j.status === "importing" && j.created_by === who.sub);
    if (!job) return { error: "This import is not ready or belongs to someone else." };
    const rows = DB.import_rows.filter((r) => r.job_id === job.id).sort((a, b2) => a.row_no - b2.row_no);
    for (const r of rows) {
      const id = randomUUID();
      DB.companies.push({ id, slug: slugFor(r.data.name), name: r.data.name, owner_id: r.user_id, status: job.draft ? "draft" : "published" });
      Object.assign(r, { company_id: id, status: "created" });
    }
    return rows.length;
  },
  setup_link_new: (b) => {
    DB.owner_setup_links = DB.owner_setup_links.filter((l) => !(l.user_id === b.p_user && !l.used_at));
    const expires_at = new Date(Date.now() + 14 * 86400e3).toISOString();
    DB.owner_setup_links.push({ token_hash: b.p_hash, user_id: b.p_user, job_id: b.p_job, created_by: b.p_by, created_at: new Date().toISOString(), expires_at, used_at: null });
    return expires_at;
  },
  setup_link_peek: (b) => {
    const l = DB.owner_setup_links.find((x) => x.token_hash === b.p_hash);
    const u = l && USERS.get(l.user_id);
    return l && u ? [{ user_id: u.id, email: u.email, full_name: u.user_metadata.full_name ?? "", ok: !l.used_at && l.expires_at > new Date().toISOString() }] : [];
  },
  setup_link_use: (b) => {
    const l = DB.owner_setup_links.find((x) => x.token_hash === b.p_hash && !x.used_at && x.expires_at > new Date().toISOString());
    if (!l) return null;
    l.used_at = new Date().toISOString();
    return l.user_id;
  },
  setup_link_unuse: (b) => {
    const l = DB.owner_setup_links.find((x) => x.token_hash === b.p_hash);
    if (l) l.used_at = null;
    return null;
  },
  cms_setup_status: (b, who) => {
    if (!who.staff || who.claims.mod) return { error: "not allowed" };
    return (b.p_users ?? []).flatMap((id) => {
      const l = DB.owner_setup_links.filter((x) => x.user_id === id).sort((x, y) => (x.created_at < y.created_at ? 1 : -1))[0];
      return l ? [{ user_id: id, state: l.used_at ? "done" : l.expires_at <= new Date().toISOString() ? "expired" : "waiting", expires_at: l.expires_at }] : [];
    });
  },
};

/** Returns true when it answered the request. `who` = { staff, sub, claims, service }. */
export function handleImport(req, res, url, who) {
  const p = url.pathname;
  if (p === "/__import") {
    res.setHeader("content-type", "application/json");
    if (url.searchParams.get("reset")) {
      for (const k of Object.keys(DB)) DB[k] = [];
      USERS.clear();
      REMOVED.length = 0;
      FAIL_EMAIL = "";
      EMAILS = 0;
    }
    res.end(JSON.stringify({ ...DB, users: [...USERS.values()].map((u) => ({ id: u.id, email: u.email, password: u.password ? "set" : null, app_metadata: u.app_metadata })), removed: REMOVED, emails: EMAILS }));
    return true;
  }
  if (p === "/__import_fail") {
    FAIL_EMAIL = url.searchParams.get("email") || "";
    res.end("{}");
    return true;
  }
  if (/^\/auth\/v1\/(invite|otp|recover|resend|magiclink|admin\/generate_link)$/.test(p)) {
    EMAILS++;
    res.end("{}");
    return true;
  }

  // the admin Auth API: only with the service key
  if (p.startsWith("/auth/v1/admin/users")) {
    if (!who.service) { res.statusCode = 403; res.end(JSON.stringify({ code: 403, msg: "User not allowed" })); return true; }
    res.setHeader("content-type", "application/json");
    const id = p.split("/")[5];
    (async () => {
      if (req.method === "POST" && !id) {
        const b = await body(req);
        const email = String(b.email || "").toLowerCase();
        if (email === FAIL_EMAIL || [...USERS.values()].some((u) => u.email === email)) {
          res.statusCode = 422;
          return res.end(JSON.stringify({ code: 422, error_code: "email_exists", msg: "A user with this email address has already been registered" }));
        }
        const u = { id: randomUUID(), email, password: b.password ?? null, email_confirmed_at: b.email_confirm ? new Date().toISOString() : null, user_metadata: b.user_metadata ?? {}, app_metadata: { provider: "email", ...(b.app_metadata ?? {}) }, last_sign_in_at: null, created_at: new Date().toISOString() };
        USERS.set(u.id, u);
        return res.end(JSON.stringify(userJson(u)));
      }
      const u = USERS.get(id);
      if (!u) { res.statusCode = 404; return res.end(JSON.stringify({ code: 404, error_code: "user_not_found", msg: "User not found" })); }
      if (req.method === "GET") return res.end(JSON.stringify(userJson(u)));
      if (req.method === "PUT") {
        const b = await body(req);
        if (b.password) u.password = b.password;
        if (b.user_metadata) u.user_metadata = b.user_metadata;
        if (b.app_metadata) u.app_metadata = { ...u.app_metadata, ...b.app_metadata };
        return res.end(JSON.stringify(userJson(u)));
      }
      if (req.method === "DELETE") {
        USERS.delete(id);
        return res.end(JSON.stringify(userJson(u)));
      }
      res.statusCode = 405;
      res.end("{}");
    })();
    return true;
  }

  // Storage: listing a job's picture folder (the import tests use no pictures)
  if (req.method === "POST" && p === "/storage/v1/object/list/media") {
    req.resume();
    req.on("end", () => { res.setHeader("content-type", "application/json"); res.end("[]"); });
    return true;
  }
  // Storage: removing the import's pictures
  if (req.method === "DELETE" && p === "/storage/v1/object/media") {
    body(req).then((b) => {
      REMOVED.push(...(b.prefixes ?? []));
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify((b.prefixes ?? []).map((name) => ({ name }))));
    });
    return true;
  }

  const rpc = p.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/)?.[1];
  if (rpc && rpcs[rpc]) {
    // the setup_link_* functions are for the service key only, as in the database
    if (rpc.startsWith("setup_link_") && !who.service) { res.statusCode = 403; res.end(JSON.stringify({ code: "42501", message: "permission denied" })); return true; }
    body(req).then((b) => {
      res.setHeader("content-type", "application/json");
      const out = rpcs[rpc](b, who);
      if (out && typeof out === "object" && !Array.isArray(out) && "error" in out) {
        res.statusCode = 400;
        return res.end(JSON.stringify({ code: "P0001", message: out.error, details: null, hint: null }));
      }
      res.end(JSON.stringify(out ?? null));
    });
    return true;
  }

  const t = p.match(/^\/rest\/v1\/(import_jobs|import_rows|owner_setup_links)$/)?.[1];
  if (t) {
    if (!who.service && !(who.staff && !who.claims.mod)) { send(req, res, []); return true; }
    table(req, res, url, t);
    return true;
  }
  if (p === "/rest/v1/companies" && (url.searchParams.get("id") || "").startsWith("in.") && (url.searchParams.get("select") || "").replace(/\s/g, "") === "id,slug") {
    send(req, res, DB.companies.filter(filtersOf(url)).map((c) => ({ id: c.id, slug: c.slug })));
    return true;
  }
  if (p === "/rest/v1/specialities") {
    send(req, res, SPECIALITIES);
    return true;
  }
  if (p === "/rest/v1/business_settings" && who.staff) {
    send(req, res, [{ create_mode: "all", member_limit: 3, pub_approval: true, review_approval: false, criteria: ["Quality"], categories: ["Food & Drink", "Retail & Shops"], tabs: { photos: true, events: true, jobs: true, shop: true } }]);
    return true;
  }
  return false;
}
