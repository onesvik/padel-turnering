import { describe, expect, it } from "vitest";
import { matchNames, parseNames } from "./presets";
import type { Player } from "./types";

describe("parseNames", () => {
  it("splits on commas and new lines, trims and drops duplicates", () => {
    expect(parseNames("Ola Nordmann, Kari  Hansen,\nPer Berg;ola nordmann,, \r\n Ingrid Lie ")).toEqual([
      "Ola Nordmann",
      "Kari Hansen",
      "Per Berg",
      "Ingrid Lie",
    ]);
  });
});

describe("matchNames", () => {
  const players: Player[] = [
    { id: "1", name: "Ola Nordmann", createdAt: 0 },
    { id: "2", name: "Kari Hansen", nickname: "KH", createdAt: 0 },
  ];
  it("matches by name or nickname, ignoring case, and returns the rest", () => {
    const r = matchNames(["ola nordmann", "kh", "New Person"], players);
    expect(r.matched.map((p) => p.id)).toEqual(["1", "2"]);
    expect(r.unknown).toEqual(["New Person"]);
  });
});
