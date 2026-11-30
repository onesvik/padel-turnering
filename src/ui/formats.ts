import type { Format } from "../domain/types";

/** Labels for a tournament's format (structure + partners). */
export const formats: Record<Format, { label: string; blurb: string }> = {
  americano: { label: "Americano", blurb: "New partner every round, everyone ranked on their own points." },
  mexicano: { label: "Mexicano", blurb: "New partner every round, pairings follow the table." },
  teams: { label: "Team Americano", blurb: "Fixed partners, every team meets every team." },
  teamMexicano: { label: "Team Mexicano", blurb: "Fixed partners, teams meet by the table." },
  groups: { label: "Groups + playoffs", blurb: "Fixed partners, round robin in groups, then playoffs." },
};

/** What the organizer picks first; partners (fixed or rotating) come second. */
export type Structure = "americano" | "mexicano" | "groups";

export const structures: Record<Structure, { label: string; blurb: string }> = {
  americano: { label: "Americano", blurb: "Everyone plays a new mix of opponents every round." },
  mexicano: { label: "Mexicano", blurb: "Each round pairs by the table, so matches stay close." },
  groups: { label: "Groups + playoffs", blurb: "Round robin in groups, then A (and B) playoffs." },
};

export function formatFor(structure: Structure, fixed: boolean): Format {
  if (structure === "groups") return "groups";
  if (structure === "americano") return fixed ? "teams" : "americano";
  return fixed ? "teamMexicano" : "mexicano";
}

export function structureOf(format: Format): { structure: Structure; fixed: boolean } {
  switch (format) {
    case "americano":
      return { structure: "americano", fixed: false };
    case "mexicano":
      return { structure: "mexicano", fixed: false };
    case "teams":
      return { structure: "americano", fixed: true };
    case "teamMexicano":
      return { structure: "mexicano", fixed: true };
    case "groups":
      return { structure: "groups", fixed: true };
  }
}

export function formatDate(iso: string) {
  return new Date(`${iso}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}

export const today = () => new Date().toLocaleDateString("sv-SE");
