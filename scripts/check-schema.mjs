#!/usr/bin/env node
/**
 * Stops a deploy when the live database is missing tables or columns the code needs.
 *
 * Why: on 29 Nov the code for Updates 59-66 went live a day before its migrations were run, and members' pages
 * hit "column stories.pinned_at does not exist" and missing tables (2,000+ failed requests) until the SQL was run.
 * Run in the Amplify build: if a recent migration hasn't been run on the database yet, the build fails with the
 * list of files to run, and the version already live keeps working.
 *
 * It reads the newest migrations, finds the tables they create and the columns they add, and asks the database
 * (read-only, `limit=0`, nothing is changed) whether each one is there. Needs NEXT_PUBLIC_SUPABASE_URL and
 * SUPABASE_SERVICE_ROLE_KEY; without them it only warns. Set SKIP_SCHEMA_CHECK=1 to skip it in an emergency.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const DIR = "supabase/migrations";
const RECENT = Number(process.env.SCHEMA_CHECK_RECENT || 15);

/** Tables created and columns added in a migration file (public schema only). */
export function probesFrom(sql) {
  const clean = sql.replace(/--[^\n]*/g, "");
  const out = [];
  for (const m of clean.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?"?([a-z_][a-z0-9_]*)"?\s*\(/gi)) out.push({ table: m[1].toLowerCase() });
  for (const m of clean.matchAll(/alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?(?:public\.)?"?([a-z_][a-z0-9_]*)"?\s+add\s+column\s+(?:if\s+not\s+exists\s+)?"?([a-z_][a-z0-9_]*)"?/gi)) {
    out.push({ table: m[1].toLowerCase(), column: m[2].toLowerCase() });
  }
  return out;
}

async function main() {
  if (process.env.SKIP_SCHEMA_CHECK === "1") return console.log("schema check: skipped (SKIP_SCHEMA_CHECK=1)");
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!/^https:\/\//.test(url) || !key) return console.log("schema check: skipped (no Supabase URL or service key in this build)");

  const files = readdirSync(DIR).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort().slice(-RECENT);
  const missing = new Map(); // file -> [what]
  // a table dropped or renamed later doesn't count as missing
  const dropped = new Set();
  for (const f of files) for (const m of readFileSync(join(DIR, f), "utf8").matchAll(/drop\s+table\s+(?:if\s+exists\s+)?(?:public\.)?"?([a-z_][a-z0-9_]*)/gi)) dropped.add(m[1].toLowerCase());

  for (const f of files) {
    for (const p of probesFrom(readFileSync(join(DIR, f), "utf8"))) {
      if (dropped.has(p.table)) continue;
      const q = `${url}/rest/v1/${p.table}?select=${p.column ?? "*"}&limit=0`;
      let status = 0;
      try {
        const r = await fetch(q, { headers: { apikey: key, authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(10_000) });
        status = r.status;
      } catch {
        console.log("schema check: database not reachable from the build, skipped");
        return;
      }
      // 404: no such table; 400: no such column. Anything else (200, or 401/403 for a table not exposed) is fine.
      if (status === 404 || status === 400) {
        const what = p.column ? `column ${p.table}.${p.column}` : `table ${p.table}`;
        missing.set(f, [...(missing.get(f) ?? []), what]);
      }
    }
  }

  if (!missing.size) return console.log(`schema check: OK (${files[0]} to ${files.at(-1)})`);
  console.error("\nSCHEMA CHECK FAILED: the live database is missing changes this code needs.");
  console.error("Run these files in the Supabase SQL Editor, in this order, then redeploy:\n");
  for (const [f, what] of missing) console.error(`  ${f}   (missing: ${what.join(", ")})`);
  console.error("\nThe version that is live now keeps running until then.\n");
  process.exit(1);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
