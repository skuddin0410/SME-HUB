import { describe, expect, it } from "vitest";
import { BIZ_STATUSES, bizStatus, statusFilter } from "@/lib/cms-business-status";

describe("CMS business listings: status label, filter and Publish", () => {
  it("labels every status, and only unpublished pages can be published", () => {
    expect(bizStatus("draft")).toEqual({ label: "Draft", tone: "amber", canPublish: true });
    expect(bizStatus("pending")).toEqual({ label: "Waiting for approval", tone: "blue", canPublish: true });
    expect(bizStatus("published")).toEqual({ label: "Published", tone: "green", canPublish: false });
    expect(bizStatus("rejected").canPublish).toBe(true);
    expect(bizStatus("deleted").canPublish).toBe(false);
    expect(bizStatus("something-new").label).toBe("something-new");
  });
  it("reads the filter from the address, ignoring anything else", () => {
    expect(statusFilter("draft")).toBe("draft");
    expect(statusFilter("published")).toBe("published");
    expect(statusFilter("")).toBe("");
    expect(statusFilter(undefined)).toBe("");
    expect(statusFilter("draft;drop")).toBe("");
    expect(BIZ_STATUSES.map((s) => s.value)).toEqual(["draft", "pending", "published", "rejected"]);
  });
});

import { BULK_FROM, bulkIds } from "@/lib/cms-business-status";
describe("bulk status changes", () => {
  it("publishing only touches pages that aren't live; moving to draft only touches pages that aren't drafts", () => {
    expect(BULK_FROM.published).toEqual(["draft", "pending", "rejected"]);
    expect(BULK_FROM.draft).toEqual(["published", "pending", "rejected"]);
    expect((BULK_FROM as Record<string, unknown>).deleted).toBeUndefined();
  });
  it("keeps only real ids, once each, and at most 500", () => {
    const a = "3f2b6c1e-1a2b-4c3d-8e9f-0a1b2c3d4e5f";
    expect(bulkIds([a, a, "x'; drop", "", 5])).toEqual([a]);
    expect(bulkIds(Array.from({ length: 600 }, (_, i) => `3f2b6c1e-1a2b-4c3d-8e9f-${String(i).padStart(12, "0")}`)).length).toBe(500);
  });
});
