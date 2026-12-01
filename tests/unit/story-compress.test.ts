import { describe, expect, it } from "vitest";
import { STORY_PHOTO_EDGE, STORY_VIDEO_EDGE, fitLongEdge } from "@/lib/story-compress";

describe("fitLongEdge", () => {
  it("shrinks a 4K portrait video to 720p, keeping its shape in even pixels", () => {
    expect(fitLongEdge(2160, 3840, STORY_VIDEO_EDGE)).toEqual({ w: 720, h: 1280 });
  });
  it("shrinks a landscape phone photo so its long side is 1920", () => {
    expect(fitLongEdge(4032, 3024, STORY_PHOTO_EDGE)).toEqual({ w: 1920, h: 1440 });
  });
  it("never enlarges a small file", () => {
    expect(fitLongEdge(640, 360, STORY_VIDEO_EDGE)).toEqual({ w: 640, h: 360 });
  });
  it("returns zero for a file with no size", () => {
    expect(fitLongEdge(0, 0, STORY_VIDEO_EDGE)).toEqual({ w: 0, h: 0 });
  });
});
