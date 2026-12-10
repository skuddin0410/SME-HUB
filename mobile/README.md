# SMB Circle mobile app (iPhone and Android)

Expo (React Native, TypeScript) app for the CanadianSME Small Business Hub. Expo SDK 58, Expo Router, Supabase.

## Why this stack

The website (repo `SME-HUB`, branch `v2`) is Next.js + Supabase. All its rules live in the database: row-level security, triggers and functions such as `story_create`, `mark_lesson_done`, `search_businesses`. So the app talks to the **same Supabase project** with `supabase-js`, signed in with the member's own account. Every read and write goes through the same rules as the website. There is no second API to keep in step. Expo gives camera, file storage, push and in-app purchases on both platforms from one codebase, and EAS builds and signs without a Mac.

## Run it

```bash
npm install
cp .env.example .env          # fill in the Supabase URL and publishable key (the same values as the website)
npx expo start                # scan the QR code with a development build (see below)
```

Expo Go can't run this app because it uses in-app purchases. Make a development build once: `npx eas-cli@latest build --profile development --platform ios|android` (add a `development` profile with `"developmentClient": true`), or run `npx expo run:android` / `npx expo run:ios` on a machine with Android Studio or Xcode.

Sample-data preview (no account needed, used for the screenshots): `EXPO_PUBLIC_DEMO=1 npx expo start --web`.

Checks:

```bash
npm test             # offline progress rules, link routing, team settings, formatting (12 tests)
npm run typecheck    # TypeScript, strict
npx expo lint        # 0 errors (26 hook-dependency warnings)
```

## Where things are

| Path | What it is |
|---|---|
| `src/app/(tabs)/` | The five tabs: Home (feed + Stories row), Discover, Learn, Messages, More |
| `src/app/businesses/[slug].tsx` | Business profile: Follow, Message the team (writes `business_inquiries` + `business_inquiry_messages`, the same as the website) |
| `src/app/stories/new.tsx` | Camera or photos → preview → audience → `story_create` (the website's rules: who may post, video length, review, expiry) |
| `src/app/courses/...` | Course outline with downloads; lesson player that works offline |
| `src/lib/offline.ts`, `src/lib/progress-core.ts` | Downloads (sizes, remove) and the offline progress queue, synced once on reconnection through `sync_lesson_progress` |
| `src/lib/push.ts` | Permission asked only when a member turns a notification kind on; taps open the exact screen, also after a fresh launch |
| `src/lib/store.ts` | Apple and Google purchases, checked by the website's server (`/api/store/verify`) before anything opens |
| `src/lib/links.ts` | App screens use the website's own paths (`/posts/<id>`, `/businesses/<slug>`, `/events/<slug>`, `/courses/<slug>/learn/<lesson>`, `/messages?with=`) |
| `src/i18n/strings.ts` | Every word in English and French |
| `src/lib/api-demo.ts` | Sample data for preview builds only (`EXPO_PUBLIC_DEMO=1`) |

Screens never decide access themselves. They load through the database's row rules, so a private group post, a meeting link or a locked lesson only shows when the database says so. That holds when a screen is opened from a notification after a fresh launch too.

## What stays on the website (opened in the browser from the app)

Joining with email and password, password reset, account and privacy settings, paid event registration (Stripe), graded quizzes and assignments, job applications, and the certificate page. These have server-side steps on the website; the app links to them rather than duplicating them.

## Release steps (CanadianSME's own Apple and Google accounts)

Nothing is submitted to the stores without SK's approval.

1. **Expo:** create an Expo account for CanadianSME, then `npx eas-cli@latest init` (fills `extra.eas.projectId` in app.json; push notifications need it). Add the three `EXPO_PUBLIC_` values in Expo > Environment variables.
2. **Apple** (Apple Developer Program, CanadianSME as the organization, D-U-N-S number needed):
   - Create the app record `ca.canadiansme.smehub` in App Store Connect.
   - Make an App Store Connect API key for EAS, plus an In-App Purchase key (Issuer ID, Key ID, .p8) for the website's `/api/store/verify` (Amplify settings).
   - Turn on Associated Domains. Set `APPLE_TEAM_ID` on the website (Amplify) so `https://smbcircle.com/.well-known/apple-app-site-association` answers.
3. **Google** (Play Console, organization account):
   - Create the app `ca.canadiansme.smehub`.
   - Make a service account with "View financial data" and "Manage orders" for the website's `/api/store/verify`.
   - Copy the app signing SHA-256 into `ANDROID_CERT_SHA256` on the website.
   - For renewals, create a Pub/Sub topic with a push subscription to `https://smbcircle.com/api/store/notify?src=google&key=<GOOGLE_RTDN_KEY>`.
4. **Test builds:** `npx eas-cli@latest build --profile preview --platform all`. This gives an Android APK to install and an iPhone build for registered test devices. For TestFlight, use `--profile production` then `eas submit --platform ios`.
5. **Store listings** (only after SK approves): screenshots, privacy answers (the app collects name, email, photos and messages, all linked to the account; no tracking), and the support URL `https://smbcircle.com/help`. Then `npx eas-cli@latest submit --profile production`.

Before the store versions: the app icon here is upscaled from the website's 243 px mark. Supply a 1024×1024 master of the SMB Circle mark.

## Google, LinkedIn and Apple sign-in

`src/lib/social.ts`, `src/app/sign-in.tsx`, `src/app/finish.tsx`, `src/app/auth/callback.tsx`.
- Google and LinkedIn open in the phone's secure sign-in sheet and return to `smehub://auth/callback` with a one-time code (PKCE). Apple uses the iPhone's own Sign in with Apple (`signInWithIdToken` with a nonce).
- Buttons show only for providers switched on in Supabase. On iPhone, Google and LinkedIn show only when Apple is on too (App Review 4.8).
- After sign-in the app calls the website's `/api/mobile/auth/after` (name, photo, welcome email once). New Google, LinkedIn or Apple members fill in "Finish your profile" once; it saves through `/api/mobile/auth/finish`, the same checks as the website (`lib/auth/finish.ts`).
- Setup: Supabase → Authentication → URL Configuration → add `smehub://auth/callback` to Redirect URLs. Supabase → Providers → Apple: on, with `ca.canadiansme.smehub` in Client IDs. Google and LinkedIn as for the website.
