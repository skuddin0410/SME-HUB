import { describe, expect, it } from "vitest";
import { mayReload, recoveryFor } from "@/lib/recover";
import { probesFrom } from "../../scripts/check-schema.mjs";

describe("error recovery", () => {
  it("reloads to the new version after a deploy", () => {
    expect(recoveryFor({ message: 'Server Action "7f3a" was not found on the server. \nRead more: https://nextjs.org/docs/messages/failed-to-find-server-action' })).toBe("reload");
    expect(recoveryFor({ name: "ChunkLoadError", message: "Loading chunk 812 failed." })).toBe("reload");
    expect(recoveryFor({ message: "An unexpected response was received from the server." })).toBe("reload");
    expect(recoveryFor({ message: "Server action not found." })).toBe("reload");
  });
  it("shows a dropped connection, so the member knows the save failed", () => {
    expect(recoveryFor({ name: "TypeError", message: "Failed to fetch" })).toBeNull();
    expect(recoveryFor({ message: "Load failed" })).toBeNull();
  });
  it("shows real errors as they are", () => {
    expect(recoveryFor({ message: "Cannot read properties of undefined (reading 'map')" })).toBeNull();
    expect(recoveryFor({ message: "An error occurred in the Server Components render.", digest: "123" })).toBeNull();
    expect(recoveryFor(null)).toBeNull();
  });
  it("never reloads the same page twice within 30 seconds", () => {
    expect(mayReload("/feed", 100_000, null)).toBe(true);
    expect(mayReload("/feed", 100_000, "/feed|90000")).toBe(false);
    expect(mayReload("/feed", 200_000, "/feed|90000")).toBe(true);
    expect(mayReload("/groups", 100_000, "/feed|90000")).toBe(true);
  });
});

describe("schema check before deploy", () => {
  it("finds new tables and added columns, and ignores comments", () => {
    const p = probesFrom(`-- create table nope (x int);
      create table if not exists public.unfollows (id uuid);
      create table business_of_day (day date primary key);
      alter table stories add column if not exists pinned_at timestamptz;
      alter table only public.connections add column reminded_at timestamptz;`);
    expect(p).toEqual([{ table: "unfollows" }, { table: "business_of_day" }, { table: "stories", column: "pinned_at" }, { table: "connections", column: "reminded_at" }]);
  });
});
