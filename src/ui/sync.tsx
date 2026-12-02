import { useEffect, useState } from "react";
import { Link } from "react-router";
import { checkCode, clubName, connect, skipClub, type SyncState, useConnectedClub, useSyncNotice, useSyncState } from "../data/sync";
import { Button, IconButton, TextInput } from "./kit";
import { CourtLogo } from "./logo";
import { setTheme, shownTheme } from "./theme";

/** Code entry shared by the club screen and Settings: checks the code, confirms a club switch, connects. */
export function useJoinClub(onJoined?: () => void) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const join = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const { club, other } = await checkCode(code);
      if (
        other &&
        !confirm(
          `This device has ${clubName(other)}'s players and tournaments. Switching to ${clubName(club)} removes them from this device and downloads ${clubName(club)}'s instead. ${clubName(other)} keeps its copy on the server, so entering its code again brings it back. Continue?`,
        )
      ) {
        return;
      }
      await connect(code);
      setCode("");
      onJoined?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't connect");
    } finally {
      setBusy(false);
    }
  };

  return { code, setCode, busy, error, join };
}

export function ClubCodeForm({ join }: { join: ReturnType<typeof useJoinClub> }) {
  return (
    <>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void join.join();
        }}
      >
        <TextInput
          autoComplete="off"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          placeholder="Club code"
          aria-label="Club code"
          value={join.code}
          onChange={(e) => join.setCode(e.target.value.toUpperCase())}
        />
        <Button type="submit" variant="primary" disabled={join.busy || !join.code.trim()}>
          {join.busy ? "Checking…" : "Join"}
        </Button>
      </form>
      {join.error && <p className="mt-2 text-sm text-loss">{join.error}</p>}
    </>
  );
}

/** First screen until this device has a club (or chose to stay local). */
export function ClubGate() {
  const join = useJoinClub();
  const [theme, setShown] = useState(shownTheme);
  const flip = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    setShown(next);
  };
  return (
    <div className="relative mx-auto grid min-h-dvh max-w-md place-items-center px-4 pt-safe pb-safe">
      <IconButton
        icon={theme === "dark" ? "sun" : "moon"}
        label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
        onClick={flip}
        className="absolute top-[max(1rem,env(safe-area-inset-top))] right-4"
      />
      <div className="w-full animate-rise">
        <h1 className="mb-8">
          <CourtLogo />
        </h1>
        <ClubCodeForm join={join} />
        <div className="my-6 flex items-center gap-3 text-xs font-semibold tracking-wider text-mute uppercase" role="separator">
          <span className="h-px flex-1 bg-line" />
          or
          <span className="h-px flex-1 bg-line" />
        </div>
        <Button className="w-full" onClick={() => void skipClub()}>
          Local only
        </Button>
        <p className="mt-2 text-center text-xs text-mute">
          Doesn't sync data with anyone: for personal use on this device. You can join a club later in Settings.
        </p>
      </div>
    </div>
  );
}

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

/**
 * Asks before deleting. In a club the delete reaches every device, which is easy to forget
 * on a phone, so it says so in so many words.
 */
export function useConfirmDelete() {
  const club = useConnectedClub();
  return (what: string, detail?: string) =>
    confirm(
      [
        `Delete ${what}?`,
        club !== undefined && `This deletes it for everyone in ${club ? clubName(club) : "the club"}, on every device.`,
        detail,
        "You can put it back from Settings → Recently deleted.",
      ]
        .filter(Boolean)
        .join("\n\n"),
    );
}

/** Says, for a few seconds, when the server put back a change this device wasn't allowed to make. */
export function SyncNotice() {
  const notice = useSyncNotice();
  const [shown, setShown] = useState<number>();
  useEffect(() => {
    if (!notice) return;
    setShown(notice.at);
    const timer = setTimeout(() => setShown(undefined), 6000);
    return () => clearTimeout(timer);
  }, [notice]);
  if (!notice || shown !== notice.at) return null;
  return (
    <div role="status" className="fixed inset-x-4 top-3 z-50 mx-auto max-w-md pt-safe">
      <button
        type="button"
        onClick={() => setShown(undefined)}
        className="w-full animate-rise rounded-2xl bg-ink px-4 py-3 text-left text-sm font-semibold text-page shadow-lg"
      >
        {notice.text}
      </button>
    </div>
  );
}

/**
 * Shown only when the club sync is in trouble (offline, or the server said no), floating above
 * the tab bar and linking to Settings. When all is well there's nothing to see.
 */
export function SyncBadge({ aboveTabs }: { aboveTabs: boolean }) {
  const s = useSyncState();
  if (s.status !== "offline" && s.status !== "error") return null;
  return (
    <Link
      to="/settings"
      role="status"
      title={syncLabel(s)}
      style={{ bottom: `calc(env(safe-area-inset-bottom) + ${aboveTabs ? 5 : 1}rem)` }}
      className="fixed left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-full bg-loss whitespace-nowrap px-3.5 py-1.5 text-xs font-bold text-page shadow-lg"
    >
      <span className="size-2 rounded-full bg-page" />
      {s.status === "offline" ? "Offline · changes sync later" : "Not syncing · tap for details"}
    </Link>
  );
}
