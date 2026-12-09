import { describe, expect, it } from "vitest";
import { evWhen } from "@/lib/events";
import { eventSlug, localInputs, readEventForm, readSpeakers, registrationStats, whenPreview } from "@/lib/cms-events";

const PREFIX = "https://x.supabase.co/storage/v1/object/public/media/";
const U = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

function form(over: Record<string, string> = {}) {
  const f = new FormData();
  const base: Record<string, string> = {
    title: "Cash flow clinic", type: "Webinar", topic: "Money and tax", description: "About cash.", tz: "ET",
    date: "2027-01-15", start: "12:00", end: "13:00", fmt: "online", meeting_link: "https://zoom.us/j/1",
    price_mode: "free", cap: "150", host_kind: "csme", speakers: "[]", cover_url: "",
  };
  for (const [k, v] of Object.entries({ ...base, ...over })) f.set(k, v);
  return f;
}

describe("CMS event editor: times", () => {
  it("turns a local Toronto time into UTC and back", () => {
    const r = readEventForm(form(), PREFIX);
    expect("ok" in r && r.ok.row.starts_at).toBe("2027-01-15T17:00:00.000Z");
    expect("ok" in r && r.ok.row.ends_at).toBe("2027-01-15T18:00:00.000Z");
    expect(localInputs("2027-01-15T17:00:00.000Z", "ET")).toEqual({ date: "2027-01-15", time: "12:00" });
  });
  it("handles summer time", () => {
    const r = readEventForm(form({ date: "2027-07-15" }), PREFIX);
    expect("ok" in r && r.ok.row.starts_at).toBe("2027-07-15T16:00:00.000Z");
  });
  it("shows the hub's line and the Pacific time", () => {
    const p = whenPreview("2027-01-15", "12:00", "13:00", "ET")!;
    expect(p.shown).toBe("Fri, Jan 15, 2027 · 12:00 pm–1:00 pm ET");
    // the Pacific line comes from the same time-zone data the hub uses (BC's clock rules included)
    expect(p.pacific).toBe(evWhen({ starts_at: "2027-01-15T17:00:00.000Z", ends_at: "2027-01-15T18:00:00.000Z", tz: "PT" }));
    expect(p.pacific).toMatch(/ PT$/);
    expect(whenPreview("2027-01-15", "12:00", "", "PT")!.pacific).toBeNull();
    expect(whenPreview("", "12:00", "", "ET")).toBeNull();
  });
  it("an empty date means “Date to be announced”", () => {
    const r = readEventForm(form({ date: "", start: "", end: "" }), PREFIX);
    expect("ok" in r && r.ok.row.starts_at).toBeNull();
  });
  it("refuses an end before the start, and a time without a date", () => {
    const a = readEventForm(form({ end: "11:00" }), PREFIX);
    expect("fields" in a && a.fields.end).toMatch(/after the start/);
    const b = readEventForm(form({ date: "" }), PREFIX);
    expect("fields" in b && b.fields.date).toBeTruthy();
  });
  it("always clears the old “When (as shown)” text", () => {
    const r = readEventForm(form(), PREFIX);
    expect("ok" in r && r.ok.row.when_label).toBe("");
  });
});

describe("CMS event editor: place, price, picture", () => {
  it("keeps the meeting link only for online events, and only https links", () => {
    const r = readEventForm(form({ fmt: "inperson", city: "Toronto", prov: "ON" }), PREFIX);
    expect("ok" in r && r.ok.link).toBe("");
    expect("ok" in r && r.ok.row.city).toBe("Toronto");
    const bad = readEventForm(form({ meeting_link: "http://zoom.us/j/1" }), PREFIX);
    expect("fields" in bad && bad.fields.meeting_link).toMatch(/https/);
  });
  it("online events have no venue or city", () => {
    const r = readEventForm(form({ city: "Toronto" }), PREFIX);
    expect("ok" in r && r.ok.row.city).toBe("");
  });
  it("reads Free, Paid and To be announced", () => {
    const free = readEventForm(form(), PREFIX);
    expect("ok" in free && free.ok.row.price).toBe(0);
    const paid = readEventForm(form({ price_mode: "paid", price: "49" }), PREFIX);
    expect("ok" in paid && paid.ok.row.price).toBe(49);
    const tba = readEventForm(form({ price_mode: "tba" }), PREFIX);
    expect("ok" in tba && tba.ok.row.price).toBeNull();
    const bad = readEventForm(form({ price_mode: "paid", price: "0" }), PREFIX);
    expect("fields" in bad && bad.fields.price).toBeTruthy();
  });
  it("empty capacity means no limit", () => {
    const r = readEventForm(form({ cap: "" }), PREFIX);
    expect("ok" in r && r.ok.row.cap).toBeNull();
  });
  it("accepts only our own uploaded cover photos", () => {
    const good = `${PREFIX}${U}/cover-${U}.jpg`;
    const r = readEventForm(form({ cover_url: good }), PREFIX);
    expect("ok" in r && r.ok.row.cover_url).toBe(good);
    const bad = readEventForm(form({ cover_url: "https://evil.example/cover.jpg" }), PREFIX);
    expect("fields" in bad && bad.fields.cover_url).toBeTruthy();
  });
  it("keeps a member host as it is", () => {
    const r = readEventForm(form({ host_kind: "member" }), PREFIX);
    expect("ok" in r && "host_kind" in r.ok.row).toBe(false);
  });
});

describe("CMS event editor: speakers", () => {
  it("reads members and guests in order", () => {
    expect(readSpeakers(JSON.stringify([{ user_id: U, name: " Sara  Haddad ", title: "Bookkeeper" }, { name: "Guest", user_id: "nope" }]))).toEqual([
      { user_id: U, name: "Sara Haddad", title: "Bookkeeper" },
      { user_id: null, name: "Guest", title: "" },
    ]);
  });
  it("needs a name for each speaker and at most 12", () => {
    expect(readSpeakers(JSON.stringify([{ name: " " }]))).toMatch(/needs a name/);
    expect(readSpeakers(JSON.stringify(Array.from({ length: 13 }, () => ({ name: "A" }))))).toMatch(/at most 12/);
    expect(readSpeakers("{oops")).toMatch(/couldn't be read/);
  });
});

describe("CMS event editor: the rest", () => {
  it("makes web addresses from the title", () => {
    expect(eventSlug("Cash flow: clinic é!", () => 0)).toBe("cash-flow-clinic-e-aaaaa");
    expect(eventSlug("!!!", () => 0.99)).toBe("event-99999");
  });
  it("counts registrations, check-ins and places left", () => {
    const r = (c: string | null) => ({ user_id: U, full_name: "A", email: "", headline: "", registered_at: "", checked_in_at: c });
    expect(registrationStats([r("x"), r(null), r(null)], 10)).toEqual({ registered: 3, checked: 1, checkedPct: 33, left: 7 });
    expect(registrationStats([], null)).toEqual({ registered: 0, checked: 0, checkedPct: 0, left: null });
  });
});
