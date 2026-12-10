// Unit tests run the same on a laptop, in GitHub CI and inside the Amplify build, whose environment sets
// the live site's addresses. Clear those so each test sees the code's own defaults (tests stub what they need).
for (const k of ["EMAIL_DOMAIN", "HUB_TEAM_EMAIL", "BILLING_TEAM_EMAIL", "NEXT_PUBLIC_SITE_URL", "SITE_ACCESS_CODE"]) delete process.env[k];
