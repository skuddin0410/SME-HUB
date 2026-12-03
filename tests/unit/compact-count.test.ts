import { describe, expect, it } from "vitest";
import { compactCount } from "@/components/hub-client";

describe("compactCount (post views)", () => {
  it("keeps small numbers as they are", () => { expect(compactCount(0)).toBe("0"); expect(compactCount(999)).toBe("999"); });
  it("shortens thousands with one decimal under 10K, rounded down", () => { expect(compactCount(1284)).toBe("1.2K"); expect(compactCount(1200)).toBe("1.2K"); expect(compactCount(2000)).toBe("2K"); });
  it("drops the decimal from 10K up", () => { expect(compactCount(12_840)).toBe("12K"); expect(compactCount(999_000)).toBe("999K"); });
  it("uses M for millions", () => { expect(compactCount(1_200_000)).toBe("1.2M"); expect(compactCount(1_290_000)).toBe("1.2M"); });
});
