import { describe, expect, it } from "vitest";
import { departmentKey, departments } from "./types";

describe("departments", () => {
  it("groups the same department written differently, keeping the first spelling", () => {
    expect(departments([{ department: "Sales" }, { department: " sales " }, { department: "IT" }, {}, { department: "  " }])).toEqual([
      { key: "it", name: "IT" },
      { key: "sales", name: "Sales" },
    ]);
  });

  it("has no key for an empty department", () => {
    expect(departmentKey(undefined)).toBeUndefined();
    expect(departmentKey("   ")).toBeUndefined();
    expect(departmentKey(" Sales ")).toBe("sales");
  });
});
