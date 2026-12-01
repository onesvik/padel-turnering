import { describe, expect, it } from "vitest";
import { denied } from "./rules";

describe("what members may change", () => {
  it("can score, finish and delete tournaments that aren't finished yet", () => {
    expect(denied("tournaments", false, undefined)).toBeUndefined();
    expect(denied("tournaments", false, { deleted: false, status: "active" })).toBeUndefined();
    expect(denied("tournaments", true, { deleted: false, status: "active" })).toBeUndefined();
  });

  it("can't edit, reopen or delete a finished tournament", () => {
    expect(denied("tournaments", false, { deleted: false, status: "finished" })).toBe("finished");
    expect(denied("tournaments", true, { deleted: false, status: "finished" })).toBe("finished");
  });

  it("can restore a deleted tournament, finished or not", () => {
    expect(denied("tournaments", false, { deleted: true, status: "finished" })).toBeUndefined();
  });

  it("can edit players but not delete them", () => {
    expect(denied("players", false, { deleted: false })).toBeUndefined();
    expect(denied("players", true, { deleted: false })).toBe("delete-player");
  });

  it("can't change club settings", () => {
    expect(denied("club", false, undefined)).toBe("club");
  });

  it("can change groups and templates freely", () => {
    expect(denied("groups", true, { deleted: false })).toBeUndefined();
    expect(denied("templates", false, undefined)).toBeUndefined();
  });
});
