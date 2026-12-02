import { chromium } from "playwright";
const base = "http://127.0.0.1:3300";
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const sub = "00000000-0000-4000-8000-000000000001";
const jwt = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub, role: "authenticated", aud: "authenticated", exp: 4102444800, iat: 1700000000 })}.test`;
const session = { access_token: jwt, refresh_token: "test", token_type: "bearer", expires_in: 3600, expires_at: 4102444800, user: { id: sub, aud: "authenticated", role: "authenticated" } };
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
for (const [w, h, tag] of [[1366, 900, "d"], [390, 844, "m"]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  await ctx.addCookies([{ name: "sb-127-auth-token", value: `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`, url: base }]);
  const p = await ctx.newPage();
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  const list = tag === "d" ? [["/businesses/maple-demo", "biz"], ["/businesses/maple-demo?tab=services", "svc"], ["/businesses/mine/maple-demo?tab=team", "team"]] : [["/businesses/maple-demo", "biz"]];
  for (const [u, f] of list) {
    await p.goto(base + u, { waitUntil: "networkidle" }); await p.waitForTimeout(600);
    await p.screenshot({ path: `/tmp/new-${tag}-${f}.png`, fullPage: tag === "m" || f === "team" });
  }
  console.log(tag, errs);
  await ctx.close();
}
await b.close();
