import type { Format } from "../domain/types";

export const formats: Record<Format, { label: string; blurb: string }> = {
  americano: { label: "Americano", blurb: "New partner every round. Everyone ranked on their own points." },
  mexicano: { label: "Mexicano", blurb: "Pairings follow the table, so matches stay close." },
  teams: { label: "Fixed teams", blurb: "Set pairs, everyone plays everyone." },
  groups: { label: "Groups + knockout", blurb: "Round robin groups, then a playoff bracket." },
};

export function formatDate(iso: string) {
  return new Date(`${iso}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}

export const today = () => new Date().toLocaleDateString("sv-SE");
