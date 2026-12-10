import { describe, expect, it } from "@jest/globals";
import { afterSync, pending, record, view, type ProgressMap } from "../src/lib/progress-core";
import { toAppTarget } from "../src/lib/links";
import { DEFAULT_MOBILE, normalizeMobile } from "../src/lib/mobile-settings";
import { bytes, eventTimes } from "../src/lib/format";

const L1 = "00000000-0000-0000-0000-0000000001e1", L2 = "00000000-0000-0000-0000-0000000001e2", L3 = "00000000-0000-0000-0000-0000000001e3";

describe("offline progress", () => {
  it("lesson two done offline after lesson three on the web: both stay complete", () => {
    // the phone last heard from the server before lesson three was finished on the web
    let cache: ProgressMap = {};
    let queue: ProgressMap = {};
    queue = record(queue, { lesson_id: L2, done_at: "2026-11-27T21:00:00Z", video_pos: 0 }, new Date("2026-11-27T21:00:00Z"));
    const sent = pending(queue);
    // the server's merged answer (sync_lesson_progress) includes both lessons
    const rows = [
      { lesson_id: L2, done_at: "2026-11-27T21:00:00Z", video_pos: 0, skipped: null },
      { lesson_id: L3, done_at: "2026-11-27T20:00:00Z", video_pos: 0, skipped: null },
    ];
    ({ queue, cache } = afterSync(queue, sent, rows, cache));
    expect(view(cache, queue, L2)?.done_at).toBeTruthy();
    expect(view(cache, queue, L3)?.done_at).toBeTruthy();
    expect(Object.keys(queue)).toHaveLength(0);
  });

  it("done is never undone and the earliest time is kept", () => {
    let q: ProgressMap = {};
    q = record(q, { lesson_id: L1, done_at: "2026-11-27T10:00:00Z", video_pos: 0 }, new Date("2026-11-27T10:00:00Z"));
    q = record(q, { lesson_id: L1, done_at: null, video_pos: 120 }, new Date("2026-11-27T11:00:00Z"));
    q = record(q, { lesson_id: L1, done_at: "2026-11-27T12:00:00Z", video_pos: 0 }, new Date("2026-11-27T12:00:00Z"));
    expect(q[L1].done_at).toBe("2026-11-27T10:00:00Z");
    expect(q[L1].video_pos).toBe(0);
  });

  it("the newer video position wins, whatever order it arrives in", () => {
    let q: ProgressMap = {};
    q = record(q, { lesson_id: L1, done_at: null, video_pos: 300, updated_at: "2026-11-27T12:00:00Z" });
    q = record(q, { lesson_id: L1, done_at: null, video_pos: 10, updated_at: "2026-11-27T09:00:00Z" });
    expect(q[L1].video_pos).toBe(300);
  });

  it("something recorded while a sync is in flight is not lost", () => {
    let q: ProgressMap = record({}, { lesson_id: L1, done_at: null, video_pos: 50 }, new Date("2026-11-27T10:00:00Z"));
    const sent = pending(q);
    q = record(q, { lesson_id: L1, done_at: null, video_pos: 90 }, new Date("2026-11-27T10:05:00Z"));
    const out = afterSync(q, sent, [{ lesson_id: L1, done_at: null, video_pos: 50, skipped: null }], {});
    expect(out.queue[L1].video_pos).toBe(90);
  });

  it("a locked lesson is dropped from the queue", () => {
    const q = record({}, { lesson_id: L1, done_at: "2026-11-27T10:00:00Z", video_pos: 0 });
    const out = afterSync(q, pending(q), [{ lesson_id: L1, done_at: null, video_pos: null, skipped: "locked" }], {});
    expect(out.queue[L1]).toBeUndefined();
    expect(out.cache[L1]).toBeUndefined();
  });
});

describe("links between the website and the app", () => {
  it("opens website paths as the same screens", () => {
    expect(toAppTarget("https://smbcircle.com/posts/" + L1)?.pathname).toBe("/posts/" + L1);
    expect(toAppTarget("/businesses/maple-bakery")?.pathname).toBe("/businesses/maple-bakery");
    expect(toAppTarget(`/courses/cash-flow/learn/${L2}`)?.pathname).toBe(`/courses/cash-flow/learn/${L2}`);
    expect(toAppTarget("/messages?with=" + L3)?.pathname).toBe("/messages/" + L3);
    expect(toAppTarget("/businesses/messages?i=" + L3)?.params.i).toBe(L3);
    expect(toAppTarget("/courses/my-learning")?.pathname).toBe("/learn");
    expect(toAppTarget("/notifications")?.pathname).toBe("/notifications");
    expect(toAppTarget("/network/connections")?.pathname).toBe("/network");
    expect(toAppTarget("https://smbcircle.com/profile/edit")?.pathname).toBe("/profile/edit");
    expect(toAppTarget("https://smbcircle.com/c/priya-raman?s=qr")?.pathname).toBe("/c/priya-raman");
    expect(toAppTarget("/mycard")?.pathname).toBe("/card");
    expect(toAppTarget("https://smbcircle.com/leads")?.pathname).toBe("/leads");
    expect(toAppTarget("https://smbcircle.com/c/priya-raman/contact.vcf")).toEqual({ pathname: "/c/priya-raman", params: { save: "1" } });
  });
  it("refuses other hosts and unknown paths", () => {
    expect(toAppTarget("https://evil.example/posts/" + L1)).toBeNull();
    expect(toAppTarget("/admin")).toBeNull();
    expect(toAppTarget("javascript:alert(1)")).toBeNull();
    expect(toAppTarget("/posts/../admin")).toBeNull();
  });
});

describe("the team's mobile settings", () => {
  it("falls back to the defaults", () => {
    expect(normalizeMobile(null)).toEqual(DEFAULT_MOBILE);
    expect(normalizeMobile("x").tabs).toEqual(["home", "network", "post", "maple", "notifications"]);
  });
  it("keeps all five tabs in the team's order, with Post in the middle", () => {
    expect(normalizeMobile({ tabs: ["maple", "more", "home", "learn"] }).tabs).toEqual(["maple", "home", "post", "network", "notifications"]);
    // older settings: "discover" is the network tab, and Post always stays in the middle
    expect(normalizeMobile({ tabs: ["notifications", "post", "discover", "messages"] }).tabs).toEqual(["notifications", "network", "post", "home", "maple"]);
  });
  it("drops unsafe links and bad sections", () => {
    const s = normalizeMobile({
      more: [{ label: "Magazine", url: "https://canadiansme.ca" }, { label: "Bad", url: "javascript:alert(1)" }],
      pages: [{ id: "show", title: "Show", sections: [{ type: "events", title: "Events", limit: 99 }, { type: "nope", title: "X" }] }],
    });
    expect(s.more).toEqual([{ label: "Magazine", label_fr: undefined, url: "https://canadiansme.ca" }]);
    expect(s.pages[0].sections).toHaveLength(1);
    expect(s.pages[0].sections[0].limit).toBe(20);
  });
});

describe("formatting", () => {
  it("shows the event's own time and the phone's local time", () => {
    const e = eventTimes("2026-12-03T17:00:00Z", "ET", "en", "America/Regina")!;
    expect(e.time).toMatch(/12:00\s?p\.m\. ET/);
    expect(e.local).toMatch(/11:00\s?a\.m\./);
    expect(eventTimes("2026-12-03T17:00:00Z", "ET", "en", "America/Toronto")!.local).toBeNull();
  });
  it("sizes downloads", () => {
    expect(bytes(5 * 1024 * 1024)).toBe("5.0 MB");
    expect(bytes(250 * 1024 * 1024)).toBe("250 MB");
  });
});

import { checkProfile, cleanSocialUrl, splitList, type ProfileEdit } from "../src/lib/profile-rules";
const blank: ProfileEdit = { full_name: "Alex Morgan", headline: "", bio: "", location: "", website: "", avatar_url: null, cover_url: null, profile_type: "owner",
  helps: [], needs: [], availability: [], social: {}, industry: "", founded: "", team: "", email: "", phone: "", history: [] };
describe("editing a profile in the app (the website's rules)", () => {
  it("needs a name and cleans lists and links", () => {
    expect(checkProfile({ ...blank, full_name: "  " })).toEqual({ error: "Add your name so people can find you." });
    expect(splitList("Pricing, pricing, , Hiring")).toEqual(["Pricing", "pricing", "Hiring"]);
    expect(cleanSocialUrl("linkedin.com/in/alex")).toBe("https://linkedin.com/in/alex");
    expect(cleanSocialUrl("javascript:alert(1)")).toBeNull();
    const r = checkProfile({ ...blank, social: { linkedin: "linkedin.com/in/alex" }, industry: "Not a real one", team: "6 to 20 people",
      history: [{ role: " Owner ", org: "Morgan", years: "2019 – now" }, { role: "", org: "x", years: "" }] });
    expect("ok" in r && r.ok.social.linkedin).toBe("https://linkedin.com/in/alex");
    expect("ok" in r && r.ok.industry).toBe("");
    expect("ok" in r && r.ok.history).toEqual([{ role: "Owner", org: "Morgan", years: "2019 – now" }]);
  });
  it("refuses a bad year, email, phone or link with a plain message", () => {
    expect(checkProfile({ ...blank, founded: "3010" })).toEqual({ error: "Year founded needs to be a year, like 2012." });
    expect(checkProfile({ ...blank, email: "alex@" })).toEqual({ error: "That contact email does not look right." });
    expect(checkProfile({ ...blank, phone: "call me" })).toEqual({ error: "That phone number does not look right." });
    expect(checkProfile({ ...blank, social: { instagram: "mailto:x" } })).toEqual({ error: "Instagram needs to be a web address, like linkedin.com/in/yourname." });
  });
});

import { checkPost, readPostSettings, type NewPost } from "../src/lib/post-rules";
const draft: NewPost = { body: "Hello Hub", title: "", kind: "update", audience: "members", asBusiness: null, group: null, photos: [], poll: null, anonymous: false };
const on = readPostSettings(null, { plan: "free", role: "member" });
describe("a new post (the website's rules)", () => {
  it("needs words or a photo, and keeps offers for Plus members", () => {
    expect(checkPost({ ...draft, body: "  " }, on)).toEqual({ error: "Write something before posting." });
    expect("ok" in checkPost({ ...draft, body: "", photos: ["a.jpg"] }, on)).toBe(true);
    expect(checkPost({ ...draft, kind: "offer" }, on)).toEqual({ error: "Offers are for Plus members and Advisors." });
    expect("ok" in checkPost({ ...draft, kind: "offer" }, readPostSettings(null, { plan: "plus", role: "member" }))).toBe(true);
    expect(checkPost(draft, readPostSettings({ title: "required" }, null))).toEqual({ error: "Add a title to your post." });
    expect(checkPost(draft, readPostSettings({ access: "paid" }, { plan: "free", role: "member" }))).toHaveProperty("error");
  });
  it("checks polls and anonymous questions", () => {
    expect(checkPost({ ...draft, poll: { options: ["Yes", " "], days: 3 } }, on)).toHaveProperty("error");
    const r = checkPost({ ...draft, poll: { options: [" Yes ", "No", ""], days: 99 } }, on);
    expect("ok" in r && r.ok.poll).toEqual({ options: ["Yes", "No"], days: 30 });
    expect(checkPost({ ...draft, anonymous: true }, on)).toEqual({ error: "Only questions can be asked anonymously." });
    expect(checkPost({ ...draft, kind: "question", anonymous: true, photos: ["a.jpg"] }, on)).toHaveProperty("error");
    const b = checkPost({ ...draft, asBusiness: "biz", audience: "connections", group: "g" }, on);
    expect("ok" in b && [b.ok.audience, b.ok.group]).toEqual(["public", null]);
  });
});

import { cardUrl, checkCardPatch, handleFromScan, qrModules } from "../src/lib/card";
describe("business card", () => {
  it("opens only SMB Circle card links from a scan", () => {
    expect(handleFromScan("https://smbcircle.com/c/priya-raman?s=qr", "https://smbcircle.com")).toBe("priya-raman");
    expect(handleFromScan("https://www.smbcircle.com/c/Alex-Morgan", "https://smbcircle.com")).toBe("alex-morgan");
    expect(handleFromScan("https://test.smbcircle.com/c/sara-h/", "https://test.smbcircle.com")).toBe("sara-h");
    expect(handleFromScan("https://evil.example/c/priya", "https://smbcircle.com")).toBeNull();
    expect(handleFromScan("https://smbcircle.com.evil.example/c/priya", "https://smbcircle.com")).toBeNull();
    expect(handleFromScan("WIFI:S:cafe;;", "https://smbcircle.com")).toBeNull();
  });
  it("makes a QR code for the card link only, and checks card details like the website", () => {
    expect(cardUrl("alex-morgan", "https://smbcircle.com", "qr")).toBe("https://smbcircle.com/c/alex-morgan?s=qr");
    expect(qrModules(cardUrl("alex-morgan", "https://smbcircle.com", "qr")).length).toBeGreaterThan(20);
    expect(checkCardPatch({ phone: "call me" })).toBe("That phone number doesn’t look right.");
    expect(checkCardPatch({ email: "a@b.ca", website: "morganreno.ca" })).toBeNull();
  });
});

import { inLang } from "../src/lib/messages-fr";
import { checkProfile as cp2 } from "../src/lib/profile-rules";
import { checkPost as cpost, readPostSettings as rps } from "../src/lib/post-rules";
describe("check messages in French", () => {
  it("has a French version of every message the checks give", () => {
    const base = { full_name: "A", headline: "", bio: "", location: "", website: "", avatar_url: null, cover_url: null, profile_type: "owner", helps: [], needs: [], availability: [], social: {}, industry: "", founded: "", team: "", email: "", phone: "", history: [] };
    const msgs = [
      cp2({ ...base, full_name: "" }), cp2({ ...base, founded: "3000" }), cp2({ ...base, email: "x" }), cp2({ ...base, phone: "x" }),
      cp2({ ...base, website: "javascript:x" }), cp2({ ...base, social: { linkedin: "mailto:x" } }),
      cpost({ body: "", title: "", kind: "update", audience: "members", asBusiness: null, group: null, photos: [], poll: null, anonymous: false }, rps(null, null)),
      cpost({ body: "x", title: "", kind: "update", audience: "members", asBusiness: null, group: null, photos: [], poll: { options: ["a"], days: 3 }, anonymous: false }, rps(null, null)),
    ].map((r) => ("error" in r ? r.error : ""));
    for (const m of msgs) { expect(m).not.toBe(""); expect(inLang(m, "fr")).not.toBe(m); }
    expect(inLang("Add your name so people can find you.", "en")).toBe("Add your name so people can find you.");
  });
});
