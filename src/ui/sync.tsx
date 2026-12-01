import { Link } from "react-router";
import { clubName, type SyncState, useSyncState } from "../data/sync";

const time = (at?: number) => (at ? new Date(at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : undefined);

export function syncLabel(s: SyncState) {
  switch (s.status) {
    case "off":
      return "Not connected";
    case "syncing":
      return "Syncing...";
    case "ok":
      return `Connected to ${s.club ? clubName(s.club) : "club"} · last synced ${time(s.at)}`;
    case "offline":
      return s.at ? `Offline · last synced ${time(s.at)}` : "Offline";
    case "error":
      return s.message;
  }
}

const colours: Record<SyncState["status"], string> = {
  off: "bg-mute/40",
  syncing: "bg-ink/70 animate-pulse",
  ok: "bg-accent",
  offline: "bg-mute",
  error: "bg-loss",
};

export function SyncDot({ className = "" }: { className?: string }) {
  const s = useSyncState();
  return <span className={`inline-block size-2.5 shrink-0 rounded-full ${colours[s.status]} ${className}`} />;
}

/** Small status dot in the corner, linking to Settings. Hidden when sync is off. */
export function SyncBadge() {
  const s = useSyncState();
  if (s.status === "off") return null;
  return (
    <Link
      to="/settings"
      title={syncLabel(s)}
      aria-label={syncLabel(s)}
      className="fixed top-2 right-2 z-40 grid size-6 place-items-center rounded-full pt-safe"
    >
      <SyncDot />
    </Link>
  );
}
