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
