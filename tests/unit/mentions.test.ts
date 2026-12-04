import { describe, expect, it } from "vitest";
import { keepMentions, mentionQuery, parseMentions, splitMentions } from "@/lib/mentions";

const priya = { id: "11111111-1111-4111-8111-111111111111", name: "Priya Shah" };
const priyaK = { id: "22222222-2222-4222-8222-222222222222", name: "Priya" };
const sam = { id: "33333333-3333-4333-8333-333333333333", name: "Sam Lee" };

describe("mentionQuery (the @ the member is typing)", () => {
  it("finds @ at the start or after a space", () => {
    expect(mentionQuery("@pri", 4)).toEqual({ start: 0, q: "pri" });
    expect(mentionQuery("Thanks @Priya Sh", 16)).toEqual({ start: 7, q: "Priya Sh" });
    expect(mentionQuery("Hi\n@sa", 6)).toEqual({ start: 3, q: "sa" });
    expect(mentionQuery("(@sa", 4)).toEqual({ start: 1, q: "sa" });
  });
  it("opens on a bare @", () => { expect(mentionQuery("Hi @", 4)).toEqual({ start: 3, q: "" }); });
  it("ignores emails and @ in the middle of a word", () => {
    expect(mentionQuery("me@site", 7)).toBeNull();
    expect(mentionQuery("mail a@b", 8)).toBeNull();
  });
  it("closes after a new line, two spaces, punctuation or a long run", () => {
    expect(mentionQuery("@sam\nhi", 7)).toBeNull();
    expect(mentionQuery("@sam  ", 6)).toBeNull();
    expect(mentionQuery("@sam, hi", 8)).toBeNull();
    expect(mentionQuery(`@${"a".repeat(41)}`, 42)).toBeNull();
    expect(mentionQuery("@a b c d", 8)).toBeNull(); // more than 3 words
  });
  it("only looks before the caret", () => { expect(mentionQuery("@sam later", 4)).toEqual({ start: 0, q: "sam" }); });
});

describe("keepMentions (what is sent with a post)", () => {
  it("keeps people whose @name is still in the text, once each, in order", () => {
    expect(keepMentions("Thanks @Sam Lee and @Priya Shah, @Sam Lee", [priya, sam, sam])).toEqual([priya, sam]);
  });
  it("drops people whose name was deleted from the text", () => { expect(keepMentions("Thanks Priya", [priya])).toEqual([]); });
  it("needs a word break after the name", () => {
    expect(keepMentions("@Priya Shahs", [priya])).toEqual([]);
    expect(keepMentions("@Priya Shah's idea", [priya])).toEqual([priya]);
  });
  it("keeps at most 10", () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`, name: `Person ${String.fromCharCode(65 + i)}` }));
    expect(keepMentions(many.map((m) => `@${m.name}`).join(" "), many)).toHaveLength(10);
  });
});

describe("parseMentions (what arrives from the browser)", () => {
  it("accepts a JSON list of {id, name}", () => { expect(parseMentions(JSON.stringify([priya]))).toEqual([priya]); });
  it("drops anything malformed", () => {
    expect(parseMentions("nope")).toEqual([]);
    expect(parseMentions(JSON.stringify([{ id: "x", name: "A" }, { id: priya.id }, priya]))).toEqual([priya]);
    expect(parseMentions(null)).toEqual([]);
  });
});

describe("splitMentions (showing a post)", () => {
  it("turns each @name into a link piece", () => {
    expect(splitMentions("Hi @Priya Shah!", [priya])).toEqual([{ text: "Hi " }, { text: "@Priya Shah", id: priya.id }, { text: "!" }]);
  });
  it("prefers the longer name when one starts the other", () => {
    expect(splitMentions("@Priya Shah and @Priya", [priyaK, priya])).toEqual([
      { text: "@Priya Shah", id: priya.id }, { text: " and " }, { text: "@Priya", id: priyaK.id },
    ]);
  });
  it("leaves text alone with no mentions", () => { expect(splitMentions("plain", [])).toEqual([{ text: "plain" }]); });
});
