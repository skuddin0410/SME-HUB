import type { NextConfig } from "next";
import { execSync } from "node:child_process";
import { PAUSED, REMOVED_TO } from "./lib/paused";

// Sent with every page. They stop the hub being framed by other sites, stop browsers guessing
// file types, keep full addresses out of outbound referrers, and switch off device features the hub never uses.
const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'" },
];

// Addresses these pages had on the old smehub.ca site, so existing links and search results keep working.
const OLD_GUIDES = ["alberta", "british-columbia", "manitoba", "new-brunswick", "newfoundland-and-labrador", "northwest-territories", "nova-scotia", "nunavut", "ontario", "prince-edward-island", "quebec", "saskatchewan", "yukon"];
const OLD_RESOURCES: [string, string][] = [
  ["indigenous-entrepreneurs", "indigenous-entrepreneurs"],
  ["resources-for-lgbtq", "lgbtq"],
  ["women-entrepreneurs", "women-entrepreneurs"],
  ["black-entrepreneurs", "black-entrepreneurs"],
  ["immigrant-entrepreneurs", "immigrant-entrepreneurs"],
];

// Each build gets its own id, so open tabs know when a new version is out (components/version-watch.tsx).
// On Amplify it's the build job; elsewhere the git commit. It must be the same in every build worker,
// so never a time (the server and the browser code would then disagree and tabs would keep reloading).
function buildId(): string {
  if (process.env.AWS_JOB_ID) return `${process.env.AWS_BRANCH ?? "app"}-${process.env.AWS_JOB_ID}`;
  try {
    return `git-${execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim()}`;
  } catch {
    return "dev";
  }
}
const BUILD_ID = buildId();

const nextConfig: NextConfig = {
  poweredByHeader: false,
  env: { NEXT_PUBLIC_BUILD_ID: BUILD_ID },
  // Speed: a page opened in the last 30 seconds is shown again at once from the browser's memory (fresh data is
  // fetched after any change a member makes), and pages that are prefetched keep their loading shape for 5 minutes.
  // server actions take up to 3 MB: the bulk company import uploads an .xlsx of up to 2 MB as form data
  // speed phase 3: a page loaded early on hover (a "full" prefetch) is reused for up to 60 s, so it is never old
  experimental: {
    staleTimes: { dynamic: 30, static: 60 }, serverActions: { bodySizeLimit: "3mb" } },
  // Update 4: the sample course videos, captions and worksheet are served by /api/course-media after an access check
  outputFileTracingIncludes: { "/api/course-media": ["./content/course-media/**"] },
  async redirects() {
    // Dec 7 (SK): Jobs, Businesses for sale and Courses are removed; old links go to Home with a short note (components/removed-note.tsx)
    const removed: [boolean, string[], string][] = [
      [PAUSED.jobs, ["/jobs", "/jobs/:path*"], REMOVED_TO.jobs],
      [PAUSED.forSale, ["/for-sale", "/for-sale/:path*", "/team/for-sale", "/team/for-sale/:path*"], REMOVED_TO.forSale],
      [PAUSED.courses, ["/courses", "/courses/:path*"], REMOVED_TO.courses],
    ];
    return [
      ...removed.flatMap(([on, sources, to]) => (on ? sources.map((source) => ({ source, destination: to, permanent: false })) : [])),
      { source: "/how-sme-hub-works", destination: "/how-smb-circle-works", permanent: true },
      // Dec 9 (SK): help pages without the old name in the address
      { source: "/help/what-is-smb-hub", destination: "/help/what-is-smb-circle", permanent: true },
      { source: "/help/ask-hub-ai", destination: "/help/ask-maple", permanent: true },
      ...OLD_GUIDES.map((g) => ({ source: `/business-guide-${g}`, destination: `/guides/${g}`, permanent: true })),
      // Update 12: the hand-off's guide addresses (/guide-alberta and so on) open the same pages
      ...OLD_GUIDES.map((g) => ({ source: `/guide-${g}`, destination: `/guides/${g}`, permanent: true })),
      ...OLD_RESOURCES.map(([from, to]) => ({ source: `/${from}`, destination: `/resources/${to}`, permanent: true })),
      // the rest of smehub.ca's menu, so old links and bookmarks keep working
      ...[
        ["/frequently-asked-questions", "/help"],
        ["/faq", "/help"],
        ["/general-terms-conditions", "/policies/terms"],
        ["/small-business-hub-community-guidelines", "/policies/community-guidelines"],
        ["/smb-hub-discrimination-policy", "/policies/discrimination-policy"],
        ["/explore-businesses", "/businesses"],
        ["/small-business-podcast", "/podcast"],
        ["/login", "/auth/login"],
        ["/register", "/auth/sign-up"],
      ].map(([source, destination]) => ({ source, destination, permanent: true })),
      // Update 7: the Help Centre moved inside the site, with one address per topic and per article
      // Update 23: the CanadianSME Magazine page is replaced by How SMB Circle works
      { source: "/magazine", destination: "/how-sme-hub-works", permanent: true },
      { source: "/hubguide", destination: "/how-sme-hub-works", permanent: true },
      { source: "/help/a/:id", destination: "/help/:id", permanent: true },
      { source: "/help/c/:id", destination: "/help/:id", permanent: true },
      { source: "/help/search", destination: "/help", permanent: true },
    ];
  },
  async headers() {
    // The CMS shows each email in a frame on our own site, so the sample emails may be framed by us (and only us).
    const ownFrame = securityHeaders.map((h) =>
      h.key === "X-Frame-Options" ? { ...h, value: "SAMEORIGIN" } : h.key === "Content-Security-Policy" ? { ...h, value: h.value.replace("frame-ancestors 'none'", "frame-ancestors 'self'") } : h,
    );
    // the test site (test.smehub.ca) stays out of search results, files and images included
    const testSite = /^https?:\/\/(test|staging|stage|dev|preview|qa|uat)[.-]/i.test(process.env.NEXT_PUBLIC_SITE_URL ?? "");
    const noindex = testSite ? [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] : [];
    return [
      { source: "/email-preview/:path*", headers: [...ownFrame, ...noindex] },
      { source: "/((?!email-preview/).*)", headers: [...securityHeaders, ...noindex] },
    ];
  },
};

export default nextConfig;
