# CMS Bulk Company Import from Excel: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An SMB Circle admin uploads one .xlsx file of up to 50 companies. The CMS checks every row and saves nothing until all pass. It then creates one member account and one published business page per row, and shows each owner's one-time set-up link once, for the admin to share themselves. The owner opens it and chooses their own password.

**Architecture:** Two-step flow inside the existing CMS (`app/cms/(console)/businesses/import`), run as Server Actions with no job queue. Check first and stage the cleaned rows in `import_jobs`/`import_rows`. Then import: Auth accounts are created in 10-row calls with the service key; all pages are written in one database transaction by `cms_import_companies()`; set-up links are made last and returned once. If anything fails before pages commit, everything is undone (Auth users deleted, uploaded logos removed).

**Tech Stack:** Next.js 15.5 App Router + Server Actions, TypeScript, Supabase (Postgres, Auth admin API, Storage `media` bucket), AWS Amplify. New packages: `exceljs`, `zod`, `yauzl` (+ `@types/yauzl`). `sharp` is already installed.

**Spec:** `docs/superpowers/specs/2026-11-29-bulk-company-import-guide.pdf` ("SMB Circle CMS: bulk company import from Excel", 29 Nov 2026). This plan follows it except where **Corrections to the guide** says otherwise.

## Corrections to the guide (current v2 code, 30 Nov 2026)

These override the guide. Each one would break the import, or leave a gap, on today's code.

1. **Migration number is `0101`**, not 0097. v2 now ends at `0100_hub_guard.sql`.
2. **Don't insert the `business_team` owner row.** The `company_owner_on_team` trigger (migration 0021) adds it on every company insert. The guide's explicit insert would hit the primary key and roll back every import.
3. **Subcategory must come from the list.** The `companies_sub_check` trigger (0057) refuses a `sub` that isn't in `specialities` for that category. Free text would fail in step 4 and roll back the whole job. Validate `sub` against `specialities` at check time, and give the template a Subcategory dropdown per category.
4. **Accept old category names.** Category accepts the exact name or a known alias via `catMain()` (`lib/categories.ts`). The guide's own sample "Finance & Accounting" is an alias of "Finance, Accounting & Insurance". Save the canonical name.
5. **Reserved slugs.** `/businesses/new`, `/businesses/mine`, `/businesses/category/…` and `/businesses/city/…` are routes. The guide's `name`, `name-2` slugs could create `new`, `mine`, `category` or `city`. Skip those four bases, the same way a taken slug is skipped.
6. **Terms and newsletter consent.** Imported owners never accepted the Terms, and Canada's anti-spam law (CASL) needs their own consent for the newsletter. The set-up page also asks for Terms acceptance and an optional, unticked newsletter box (`TERMS_WORDING` / `NEWSLETTER_WORDING` in `lib/auth/finish.ts`), saved the way `finishProfile` saves them.
7. **(No longer needed with set-up links.) The mobile app bypasses the middleware rule.** Middleware only covers the website. `memberFromRequest` (`lib/auth/bearer.ts`) must refuse members with `must_change_password` (403, "Choose your password on smehub.ca first."). This closes the app and every `/api/mobile/*` route until the owner has chosen a password on the website.
8. **Audit log and personal data.** New tables get the CMS audit triggers through `cms_audit_attach()` (0096). `import_rows` is added to its exclusion list: the guide clears row data after 90 days, and the audit log must not keep a permanent copy of it. `import_jobs` is audited.
9. **Emails on first sign-in are expected.** The import sends no email, as the guide says. When the owner signs in themselves, the existing welcome email (`sendWelcomeOnce`) and, on a new device, the sign-in code email still go to them. That's correct behaviour; the "no email" test covers the import only.

Unchanged and verified: `is_admin()` exists (0003/0013); `rate_hit(key, max, window)` exists (0043); `cms_log(action, entity, entity_id, data)` exists (0011). Logo and cover columns accept only `https://kjxbjqcmtjopamxyojzs.supabase.co/storage/v1/object/public/media/…` (0005/0021). `company_rules` lets staff insert `published` pages. The hub guard (0100) doesn't cover `companies`, `business_private` or `profiles`, so the import is unaffected.

## Change agreed on 30 Nov: set-up links instead of temporary passwords

The guide's temporary passwords are replaced. **No password is ever made or seen by anyone but the owner.**

- **The link:** for each owner the import makes a one-time set-up link, `https://<site>/auth/setup?t=<token>`. The token is 32 random bytes (base64url); only its SHA-256 is stored, in `owner_setup_links`.
- **Single use:** the link works once and expires after 14 days.
- **The page:** the owner picks a password (same rules and meter as sign-up), ticks the Terms (and, optionally, the newsletter), and is then sent to sign in normally, so every sign-in check still applies.
- **The account:** it has no password until then, so nobody (admin included) can sign in as the owner.
- **What's dropped:** `must_change_password`, the middleware rule, the expired-password message on the login page and the mobile-API block (correction 7 is no longer needed).
- **A new link:** "Create new link" (CMS) replaces any unused link for that member.
- **Signing in with Google:** an owner who signs in with Google before using the link goes through the existing "Finish your profile" page, which already asks for the Terms (`needsFinish`).

## Decisions (agreed 30 Nov; can be changed later)

- An owner email that already has an account rejects the row.
- Pages publish at once, with a "Save as drafts" switch.
- Imported owners get the Free plan.
- Set-up links expire after 14 days.
- Logos are downloaded from the file's links and stored in the Hub's `media` bucket.

## Global Constraints

- Admins only (`is_admin()`), checked by the page, every server action and both database functions. Moderators see "Admins only".
- Limits: 50 non-empty rows per file, 2 MB file, .xlsx only. Zip guard: 200 entries, 20 MB unpacked, 100× per-entry ratio, no `vbaProject.bin`.
- All-or-nothing: if any row fails, no company is created, and accounts and images from the job are deleted.
- Set-up token: 32 bytes from `crypto.randomBytes`, base64url. Only its SHA-256 is stored. Never logged or emailed; shown once. Expiry 14 days, single use, used atomically (`update … where used_at is null and expires_at > now() returning`).
- `app_metadata.imported_by_job` on imported accounts. Accounts are created with no password.
- The set-up page is rate limited: `setup:<ip>` 20 per hour.
- Rate limits via `rate_hit`: `import-check:<admin>` 10 per hour, `import-run:<admin>` 3 per hour; "Create new link" shares the run limit.
- Formula safety: refuse cells that are formulas or start with `= + - @`, a tab or a CR. Exported CSV values starting with those get a leading `'`.
- Logs carry the job id, row number and error code only, never names, emails, phones or passwords.
- Copy rules: plain sentence case, as in the guide's messages (they are the exact copy).
- No secrets in code. The service key is used only for Auth create/update/delete and Storage upload/remove.

## Review Focus

- **The same file uploaded twice, or a double-click on Import.** Expect one set of accounts. `startImport` locks the job (`status = 'checked'` → `'importing'` in one update with a `where status = 'checked'` guard). Test: two concurrent `startImport` calls, one succeeds.
- **Excel turning numbers into numbers.** A phone typed as `4165550134` arrives as a number, and a postal code or row with leading zeros as a number or date. Expect them read as text. Test: numeric phone cell → `"4165550134"` passes.
- **An owner who never opens the link, or opens it twice.** Expect the link refused after 14 days or after first use with "This link has expired or was already used. Ask the SMB Circle team for a new one.", and "Create new link" working. Test in Task 6.
- **A logo link that redirects to a private address, or to something that isn't an image.** Expect a warning and initials, never a fetch inside the network. Test in Task 4 (redirect to `127.0.0.1`, `169.254.169.254`, `text/html`).
- **The admin closes the tab mid-import.** Expect Continue or Cancel and undo on return, and the daily cleanup to undo jobs left `importing` over an hour. Test in Task 5 (`undoImport` on a half-done job leaves no users or files).

---

### Task 1: Database: tables, checks and the one-transaction import

**Files:**
- Create: `supabase/migrations/0101_bulk_company_import.sql`
- Create: `supabase/tests/bulk-import.sql`, `supabase/tests/run-bulk-import.sh` (copy `run-botd.sh`, swap the test file)

**Interfaces:**
- Produces:
  - tables `import_jobs`, `import_rows` (columns as in the guide's "Logging and audit trail", plus `import_jobs.created_by_name text`);
  - `cms_import_conflicts(p_emails text[], p_names jsonb) returns table(kind text, value text, detail text)`;
  - `cms_import_companies(p_job uuid) returns int`;
  - `import_stale_jobs() returns setof uuid` (service role only: jobs `importing` over 1 hour);
  - `import_clear_old_rows() returns int` (sets `data = null` on rows of jobs over 90 days old);
  - table `owner_setup_links(token_hash text primary key, user_id uuid not null references auth.users on delete cascade, job_id uuid, created_by uuid, created_at, expires_at, used_at)` with RLS on and no grants to anon or authenticated (server only);
  - `setup_link_new(p_user uuid, p_hash text, p_job uuid, p_by uuid) returns timestamptz` (deletes that user's unused links, inserts a new one, returns its expiry);
  - `setup_link_peek(p_hash text) returns table(user_id uuid, email text, full_name text, ok boolean)`;
  - `setup_link_use(p_hash text) returns uuid` (atomic);
  - `setup_link_unuse(p_hash text)` (to retry after a failed password save);
  - `cms_setup_status(p_users uuid[]) returns table(user_id uuid, state text, expires_at timestamptz)`, where state is `waiting`, `expired` or `done` (admins only).
  The `setup_link_*` functions are granted to `service_role` only.

- [ ] **Step 1: Write the failing DB tests** (in `bulk-import.sql`, printing `PASS`/`FAIL` like `botd.sql`):
  - `a member or moderator calling either function gets not allowed`;
  - `an admin can't run another admin's job, or a job that isn't importing`;
  - `3 rows make 3 companies, 3 business_private rows and exactly 3 owner team rows` (proves correction 2);
  - `profiles get full name, headline and city; import_rows get company_id and status created`;
  - `two rows named Maple Bakery get slugs maple-bakery and maple-bakery-2`;
  - `a company named New gets slug new-2, not new; Category gets category-2` (correction 5);
  - `a logo URL from outside the bucket rolls back every row, and the error names the row`;
  - `a sub not on the specialities list rolls back with the row named`;
  - `members and anon can't read import_jobs or import_rows`;
  - `province QC gets tz America/Toronto, BC America/Vancouver, AB America/Edmonton, MB America/Winnipeg, SK America/Regina, NS/NB/PE America/Halifax, NL America/St_Johns, YT America/Whitehorse, NT America/Yellowknife, NU America/Iqaluit`;
  - `import_rows has no cms_admin_track trigger; import_jobs has one` (correction 8);
  - `setup_link_use works once; a second use and an expired link return null; members and anon can't call setup_link_* or read owner_setup_links`;
  - `setup_link_new replaces an unused link but keeps a used one`.
- [ ] **Step 2: Run them and check they fail.** Run: `bash supabase/tests/run-bulk-import.sh`. Expected: errors (functions missing).
- [ ] **Step 3: Write the migration.**
  - Tables and RLS as in the guide.
  - `cms_import_conflicts` as in the guide; it also returns `kind = 'name_blocked'` when `safety_name_taken(name)` is not null (shown as a warning).
  - `cms_import_companies` as in the guide, with these differences:
    - no `business_team` insert;
    - the slug loop also skips `new`, `mine`, `category` and `city`;
    - `tz` comes from a `case` on province, as listed above;
    - `phone` is saved as `'+1' || digits`;
    - status comes from `import_jobs.draft`;
    - every row error is re-raised as `Row %: <message>` (`exception when others then raise exception 'Row %: %', r.row_no, sqlerrm`).
  - Redefine `cms_audit_attach()` with `import_rows` added to its exclusions, then `select cms_audit_attach();`.
  - Grants: both `cms_*` functions to `authenticated` (they check `is_admin()` inside); `import_stale_jobs` and `import_clear_old_rows` to `service_role` only.
- [ ] **Step 4: Run the tests until they pass,** and run every other suite. Run: `for t in supabase/tests/run-*.sh; do bash $t; done` and `bash /home/claude/tools/migcheck.sh`. Expected: all PASS, `EXIT=0`.
- [ ] **Step 5: Commit.** `git commit -m "Bulk import: database tables, conflict check and one-transaction import (0101)"`

### Task 2: Column list and the Excel template

**Files:**
- Create: `lib/import/template.ts`, `app/cms/(console)/businesses/import/template/route.ts`
- Test: `tests/unit/company-import.test.ts` (first block), `tests/unit/fixtures/xlsx.ts`
- Modify: `package.json` (`npm i exceljs zod yauzl && npm i -D @types/yauzl`)

**Interfaces:**
- Produces:
  - `type ColumnKey = "name" | "ownerFirst" | "ownerLast" | "ownerEmail" | "ownerTitle" | "category" | "sub" | "kind" | "description" | "about" | "city" | "province" | "street" | "postal" | "showAddress" | "bizEmail" | "showEmail" | "phone" | "showPhone" | "website" | "bookingUrl" | "serviceArea" | "instagram" | "facebook" | "linkedin" | "logoUrl" | "coverUrl"`;
  - `COLUMNS: { key: ColumnKey; header: string; required: boolean; example: string; help: string }[]`, with headers exactly as in the guide's table and required ones ending in ` *`;
  - `buildTemplate(lists: { categories: string[]; specialities: Record<string, string[]> }): Promise<Buffer>`;
  - test helper `makeWorkbook(rows: Record<string, unknown>[], opts?: { headers?: string[]; sheetName?: string; extraEntries?: Record<string, Buffer> }): Promise<Buffer>`.

- [ ] **Step 1: Write the failing tests:**
  - `the template has Read me, Companies and a hidden Lists sheet`;
  - `Companies row 1 equals COLUMNS headers`;
  - `Category, Province, Business type and the three Show… columns have list validation`;
  - `Subcategory validation uses INDIRECT on the chosen category's named range` (correction 3);
  - `the Lists sheet holds every live category`.
- [ ] **Step 2: Run them and check they fail.** Run: `npx vitest run tests/unit/company-import.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement `COLUMNS` and `buildTemplate`.** Categories come from `getBusinessSettings().categories`. Specialities come from the `specialities` table (`industry, name`), one named range per category (name: category with non-letters replaced by `_`). The route is admin-only (`requireImportAdmin` from Task 5; until then `requireCms` plus `is_admin`) and returns `Content-Disposition: attachment; filename="sme-hub-company-import-template.xlsx"`.
- [ ] **Step 4: Run the tests and check they pass.**
- [ ] **Step 5: Commit.** `git commit -m "Bulk import: column list and Excel template download"`

### Task 3: Reading and checking the file

**Files:**
- Create: `lib/import/zip-guard.ts`, `lib/import/companies.ts`
- Test: `tests/unit/company-import.test.ts`

**Interfaces:**
- Consumes: `COLUMNS`, `ColumnKey`, `makeWorkbook` (Task 2).
- Produces:
  - `class ImportFileError extends Error`;
  - `assertSafeZip(buf: Buffer): Promise<void>`;
  - `MAX_ROWS = 50`, `MAX_BYTES = 2 * 1024 * 1024`;
  - `readCompanySheet(buf: Buffer): Promise<{ rows: RawRow[]; warnings: string[] }>`;
  - `type RawRow = { rowNo: number; cells: Partial<Record<ColumnKey, string>>; formulaIn: ColumnKey[] }`;
  - `type RowIssue = { rowNo: number; column: ColumnKey | null; level: "error" | "warning"; message: string }`;
  - `checkRows(rows: RawRow[], lists: { categories: string[]; specialities: Record<string, string[]> }): { records: { rowNo: number; data: CompanyRow }[]; issues: RowIssue[] }`;
  - `nameKey(name: string): string` (lower-case, letters and digits only);
  - `problemsCsv(issues: RowIssue[], rows: RawRow[]): string`;
  - `type CompanyRow`, with fields matching `ColumnKey` and the types from the guide's `rowSchema`.

- [ ] **Step 1: Write the failing tests:** every case in the guide's unit-test table, with its exact messages, plus:
  - `a phone typed as a number (4165550134) reads as text and passes` (Review Focus);
  - `category "Finance & Accounting" is saved as "Finance, Accounting & Insurance"` (correction 4);
  - `sub "Bakeries" passes for Food & Drink; sub "Plumbers" for Food & Drink fails with "Subcategory must be one from the list for Food & Drink"` (correction 3);
  - `problemsCsv writes '=SUM(1) for a value starting with =`.
- [ ] **Step 2: Run them and check they fail.**
- [ ] **Step 3: Implement** `assertSafeZip`, `readCompanySheet` and `checkRows`, following the guide's code. Duplicate owner emails and duplicate name+city pairs produce an error on every copy. Number cells become `String(v)`, never scientific notation (use `Number.isInteger(v) ? v.toFixed(0) : String(v)`).
- [ ] **Step 4: Run the tests and check they pass.**
- [ ] **Step 5: Commit.** `git commit -m "Bulk import: safe xlsx reading and row checks"`

### Task 4: Logo copying and set-up tokens

**Files:**
- Create: `lib/import/images.ts`, `lib/import/setup-token.ts`
- Test: `tests/unit/import-images.test.ts`, `tests/unit/company-import.test.ts` (token block)

**Interfaces:**
- Produces:
  - `copyImage(admin: SupabaseClient, url: string, path: string, opts?: { fetchImpl?: typeof fetch; lookup?: (host: string) => Promise<string[]> }): Promise<{ url: string } | { warning: string }>`, which returns a full public `media` URL;
  - `probeImage(url, opts)` with the same result shape and no upload (used by the check step for warnings);
  - `newSetupToken(): { token: string; hash: string }`;
  - `hashSetupToken(token: string): string | null` (null unless 43 base64url characters);
  - `SETUP_DAYS = 14`;
  - `setupUrl(site: string, token: string): string`.

- [ ] **Step 1: Write the failing tests:**
  - `refuses http://, private IPv4/IPv6, 127.0.0.1, 169.254.169.254, and a redirect to any of them`;
  - `stops after 3 redirects`;
  - `refuses more than 5 MB while streaming`;
  - `refuses text/html served as image/png (checked by first bytes)`;
  - `re-encodes a PNG with sharp and uploads to media/companies/<job>/<row>-logo.png`;
  - `newSetupToken gives 43 base64url chars, its hash is sha256 hex, and 1,000 tokens are all different`;
  - `hashSetupToken refuses wrong lengths and characters`.
- [ ] **Step 2: Run them and check they fail.**
- [ ] **Step 3: Implement** them following the guide's Security table. DNS: `dns.promises.lookup(host, { all: true })` checked before each request (injectable for tests). Fetch uses `redirect: "manual"` and a 10-second `AbortSignal.timeout`.
- [ ] **Step 4: Run the tests and check they pass.**
- [ ] **Step 5: Commit.** `git commit -m "Bulk import: safe logo copying and set-up tokens"`

### Task 5: Server actions: check, import in chunks, undo, new link

**Files:**
- Create: `lib/import/guard.ts`, `app/cms/(console)/businesses/import/actions.ts`, `app/api/cron/import-cleanup/route.ts`, `.github/workflows/import-cleanup.yml` (daily, same secrets pattern as `story-cleanup.yml`)
- Modify: `next.config.ts` (`experimental.serverActions.bodySizeLimit: "3mb"`)
- Test: `tests/unit/import-actions.test.ts` (Supabase and the service client mocked with `vi.mock`)

**Interfaces:**
- Consumes: Tasks 1, 3 and 4.
- Produces:
  - `requireImportAdmin(): Promise<{ supabase; userId; profile }>` (`requireCms()` + `rpc("is_admin")`; otherwise throws "Admins only");
  - `checkImport(form: FormData): Promise<{ jobId: string | null; records: number; issues: RowIssue[]; fileError?: string; seenBefore?: { at: string; by: string } }>`;
  - `startImport(jobId: string): Promise<{ ok: true } | { error: string }>`;
  - `runImportChunk(jobId: string): Promise<{ status: "running"; left: number } | { status: "accounts_done" } | { status: "rolled_back"; reason: string }>`;
  - `finishImport(jobId: string): Promise<{ status: "done"; signIns: SignIn[] } | { status: "rolled_back"; reason: string }>`, which makes a set-up link per owner after the pages commit;
  - `cancelImport(jobId: string): Promise<{ ok: true }>`;
  - `newOwnerLink(userId: string): Promise<{ link: string; expiresAt: string }>`;
  - `type SignIn = { rowNo: number; company: string; companySlug: string; owner: string; email: string; link: string | null; expiresAt: string | null }`.

- [ ] **Step 1: Write the failing tests:**
  - `a moderator calling any action gets Admins only`;
  - `checkImport stages rows only when there are no errors, and saves the file's SHA-256`;
  - `a file hash seen on a done job returns seenBefore`;
  - `the 11th check in an hour is refused`;
  - `startImport twice at once: one ok, one "This import has already started"` (Review Focus);
  - `startImport refuses a job over 30 minutes old`;
  - `runImportChunk creates at most 10 users with email_confirm true, no password and user_metadata first_name, last_name, full_name, business_name, province, website, and saves user_id right after each`;
  - `a createUser failure on row 2 deletes row 1's user and its uploaded logo, and marks the job rolled_back`;
  - `finishImport returns one link per row, the database receives only the token hash, and no token appears in any database write or console call` (spy on both);
  - `the cleanup route undoes import_stale_jobs() and clears old row data, and needs Bearer CRON_SECRET`.
- [ ] **Step 2: Run them and check they fail.**
- [ ] **Step 3: Implement** the actions following the guide's code. `checkImport` also runs `probeImage` on each logo and cover link (6 at a time), which only adds warnings, and runs `cms_import_conflicts` (errors for an email that has an account or a company that exists in the same city; warnings for the same name elsewhere and for `name_blocked`). Its `undoImport` becomes a private function that `cancelImport`, the chunk and finish failures, and the cron route all share. The cron route uses `serviceClient()` and `import_stale_jobs()`.
- [ ] **Step 4: Run the tests and check they pass.**
- [ ] **Step 5: Commit.** `git commit -m "Bulk import: server actions, undo and daily cleanup"`

### Task 6: The set-up page for imported owners

**Files:**
- Create: `app/auth/setup/page.tsx`, `components/sa/setup-form.tsx`
- Modify: `app/auth/actions.ts` (new `setUpAccount`)
- Test: `tests/unit/setup-account.test.ts`

**Interfaces:**
- Consumes: `hashSetupToken` (Task 4); `finishFor`, `TERMS_WORDING`, `NEWSLETTER_WORDING` (`lib/auth/finish.ts`); the sign-up password checker.
- Produces: `setUpAccount(input: { token: string; password: string; confirm: string; terms: boolean; newsletter: boolean }): Promise<{ ok: true; email: string } | { ok: false; error: string; field?: "password" | "confirm" | "terms" }>`.

- [ ] **Step 1: Write the failing tests:**
  - `a bad, used or expired token shows "This link has expired or was already used. Ask the SMB Circle team for a new one." and no form`;
  - `a weak password, a mismatch or no Terms tick are refused without using the link`;
  - `a good submit uses the link once, sets the password with the service key, saves terms_at/terms_wording (and the newsletter consent only when ticked) through finishFor, and returns the email`;
  - `if setting the password fails, the link is released (setup_link_unuse) so it can be tried again`;
  - `the 21st try from one address in an hour is refused`.
- [ ] **Step 2: Run them and check they fail.**
- [ ] **Step 3: Implement.** The page greets the owner by first name, shows their email (read-only), the password and confirm fields with the sign-up meter, the Terms box and the optional newsletter box (unticked). Its metadata is `robots: noindex` and `referrer: no-referrer`, so the token doesn't leak in a Referer header. On success it redirects to `/auth/login?setup=done&email=<email>`, and the login form shows "Your password is set. Sign in to see your business page." `finishFor` is passed the service client and a `saveMeta` that merges into `user_metadata` with `auth.admin.updateUserById`.
- [ ] **Step 4: Run the tests and check they pass.**
- [ ] **Step 5: Commit.** `git commit -m "Bulk import: owners set up their account from a one-time link"`

### Task 7: CMS screens

**Files:**
- Create: `app/cms/(console)/businesses/import/page.tsx`, `components/cms/import-client.tsx`
- Modify:
  - `app/cms/(console)/businesses/page.tsx` ("Import from Excel" button, admins only);
  - the CMS member page (set-up link status: "Waiting (expires 13 Dec)", "Expired" or "Set up", plus "Create new link", which shows the link once in a dialog);
  - `lib/cms-format.ts` (`AUDIT_NOUN`/filters: `import_jobs` → "Company import"; `cms_log` actions `business.bulk_import`, `member.setup_link`).

**Interfaces:**
- Consumes: every action from Task 5; `COLUMNS` for preview headers.

- [ ] **Step 1: Build the four screens exactly as the guide's UI/UX section describes,** with its exact copy:
  - Upload;
  - Preview: summary line, "Show only rows with problems", outlined problem cells with `aria-describedby`, problems CSV;
  - Importing: confirm text, `role="progressbar"` with stage text, `beforeunload`, "Cancel and undo" until pages start;
  - Results: a yellow notice ("These set-up links are shown only now. Copy or download them before you leave this page. Each works once, within 14 days."), Copy per row, Copy all, a set-up links .xlsx built in the browser with ExcelJS, "Copy a message for this owner" (greeting, company, the link, "choose your own password; the link works once and expires on <date>"), and a leave-page confirm.

  Also the import history (last 20 jobs, with Continue / Cancel and undo for unfinished ones). Passwords live in React state only. Use the existing CMS components (`PageHeader`, `Card`, `BTN_PRIMARY` and others) and the CMS light theme.
- [ ] **Step 2: Check it by hand against the mock** (`node e2e/mock-supabase.mjs` + `next start`) at 1280 px and 390 px.
- [ ] **Step 3: Commit.** `git commit -m "Bulk import: CMS import page, history and member set-up status"`

### Task 8: Browser tests, mock support and release

**Files:**
- Modify: `e2e/mock-supabase.mjs` (admin Auth: `POST /auth/v1/admin/users`, `PUT` and `DELETE /auth/v1/admin/users/:id`; Storage upload and remove on `media`; the two RPCs; a switch that makes `createUser` fail on a chosen row; a counter of emails sent)
- Create: `e2e/cms-import.spec.ts`
- Create: Help Centre article "Import companies from Excel and share sign-in details" (admins), as a migration insert into `help_articles` like `0097_help_why_emails.sql`, in migration `0102`

- [ ] **Step 1: Write the browser tests** from the guide's integration list, plus:
  - `an imported owner opens their link, must tick the Terms, sets a password, signs in and can edit their business page; the same link then shows the expired message`;
  - `zero emails are recorded for a whole import`;
  - `the import page passes the axe check at 1280 and 390 px`.
- [ ] **Step 2: Run them and make them pass.** Run: `E2E_PORT=3123 npx playwright test e2e/cms-import.spec.ts`. Expected: all pass.
- [ ] **Step 3: Run everything.** Run: `npx tsc --noEmit`, `npm run lint`, `npm test`, all `supabase/tests/run-*.sh`, `npm run build`. Expected: 0 errors, all pass.
- [ ] **Step 4: Commit, push and open the PR.**
- [ ] **Step 5: Release (SK).**
  1. Run 0101 (and 0102) in Supabase **before** merging. The build's schema check enforces this.
  2. Check that `SUPABASE_SERVICE_ROLE_KEY` is set in Amplify, and set the Supabase Auth password rules (Authentication → Policies: minimum 10 characters, letters and digits), as the guide asks.
  3. Merge.
  4. On test.smehub.ca: import 2 test companies, sign in as each owner, choose a password, edit the page; then a 50-row file and a forced rollback (one broken logo link). Confirm the audit log and import tables hold no token.
