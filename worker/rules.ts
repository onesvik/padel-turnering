/**
 * What a member (club code) may change; an admin (admin code) may change anything.
 * Finished tournaments are locked because their results feed everyone's Elo.
 */
export interface Stored {
  deleted: boolean;
  /** `status` of a stored tournament, when it has one. */
  status?: string;
}

export type Denied = "finished" | "delete-player" | "club";

export function denied(kind: string, isDelete: boolean, stored: Stored | undefined): Denied | undefined {
  if (kind === "club") return "club";
  if (kind === "players" && isDelete) return "delete-player";
  if (kind === "tournaments" && stored && !stored.deleted && stored.status === "finished") return "finished";
  return undefined;
}
