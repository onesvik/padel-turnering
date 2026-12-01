import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { type BackupEntry, listBackups, restoreBackup } from "../data/backup";
import { exportBackup, importBackup } from "../data/store";
import { checkCode, clubName, connect, disconnect, getClubCode, syncNow, useSyncState } from "../data/sync";
import { Button, Card, PageHeader, Section, Segmented, TextInput } from "../ui/kit";
import { SyncDot, syncLabel } from "../ui/sync";
import { getTheme, setTheme, type Theme } from "../ui/theme";

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function Settings() {
  const file = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<string>();
  const [persisted, setPersisted] = useState<boolean>();
  const [theme, pickTheme] = useState<Theme>(getTheme);
  const [macBackups, setMacBackups] = useState<{ dir: string; entries: BackupEntry[] }>();
  const navigate = useNavigate();

  useEffect(() => {
    void listBackups().then(setMacBackups);
  }, []);

  const restore = async (entry: BackupEntry) => {
    const what =
      entry.kind === "tournament"
        ? `Put "${entry.name}" back as it was at ${entry.label} (${when(entry.at)})? Its current version is replaced; Undo still works afterwards.`
        : `Merge players, groups and templates from ${when(entry.at)} back in? Nothing is deleted.`;
    if (!confirm(what)) return;
    try {
      const id = await restoreBackup(entry);
      if (id) navigate(`/t/${id}`);
      else setMessage("Players, groups and templates restored.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Couldn't restore that backup.");
    }
  };

  useEffect(() => {
    void navigator.storage?.persisted?.().then(setPersisted);
  }, []);

  const download = async () => {
    const blob = await exportBackup();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `padel-backup-${new Date().toLocaleDateString("sv-SE")}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <PageHeader back title="Settings" />

      <Section title="Look">
        <Segmented<Theme>
          value={theme}
          onChange={(t) => {
            pickTheme(t);
            setTheme(t);
          }}
          options={[
            { value: "auto", label: "Auto" },
            { value: "light", label: "Light" },
            { value: "dark", label: "Dark" },
          ]}
        />
        <p className="mt-2 text-xs text-mute">Auto follows your device. Dark usually looks best on a TV.</p>
      </Section>

      <ClubSync />

      <Section title="Your data">
        <Card className="p-4 text-sm text-mute">
          Players, photos and results are stored in this browser.{" "}
          {macBackups
            ? "Copies also go to the backup folder on this Mac (below)."
            : "Download a backup file now and then, or use one to move everything to another device."}
          {persisted === false && (
            <Button
              className="mt-3 w-full"
              onClick={() => void navigator.storage.persist().then((ok) => setPersisted(ok))}
            >
              Ask the browser to keep the data
            </Button>
          )}
          {persisted && <p className="mt-2 text-accent">The browser has agreed to keep this data.</p>}
        </Card>
      </Section>

      {macBackups && (
        <Section title="Backups on this Mac">
          <p className="mb-3 text-sm text-mute">
            Saved automatically when a tournament starts, at every new round, when the playoffs start and when it ends,
            and whenever players change. Folder: <span className="break-all text-ink">{macBackups.dir}</span>
          </p>
          {macBackups.entries.length === 0 ? (
            <Card className="p-4 text-sm text-mute">No backups yet.</Card>
          ) : (
            <div className="max-h-96 divide-y divide-line overflow-y-auto rounded-2xl bg-surface/60 px-4 ring-1 ring-line">
              {macBackups.entries.map((e) => (
                <div key={e.file} className="flex items-center gap-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{e.name}</div>
                    <div className="text-xs text-mute">
                      {e.label} · {when(e.at)}
                    </div>
                  </div>
                  <Button className="px-3 py-2" onClick={() => void restore(e)}>
                    Restore
                  </Button>
                </div>
              ))}
            </div>
          )}
        </Section>
      )}

      <Section title="Backup file">
        <div className="grid gap-2">
          <Button variant="primary" onClick={() => void download()}>
            Download backup
          </Button>
          <Button onClick={() => file.current?.click()}>Restore from backup</Button>
          <input
            ref={file}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              try {
                const n = await importBackup(f);
                setMessage(`Restored ${n.players} players and ${n.tournaments} tournaments.`);
              } catch (err) {
                setMessage(err instanceof Error ? err.message : "Couldn't read that file.");
              }
            }}
          />
          {message && <p className="text-sm text-mute">{message}</p>}
        </div>
      </Section>
    </>
  );
}

function ClubSync() {
  const sync = useSyncState();
  const [connected, setConnected] = useState<boolean>();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    void getClubCode().then((c) => setConnected(!!c));
  }, [sync.status]);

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
      setConnected(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't connect");
    } finally {
      setBusy(false);
    }
  };

  if (connected === undefined) return null;

  return (
    <Section title="Club sync">
      {connected ? (
        <Card className="p-4 text-sm">
          <div className="flex items-center gap-2 font-semibold">
            <SyncDot />
            {syncLabel(sync)}
          </div>
          <p className="mt-2 text-mute">
            Players, tournaments, groups and templates are shared with every device that has this club's code. Each
            club has its own code and only sees its own data. If two devices change the same tournament, the last save
            wins, so let one device keep score.
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button onClick={() => void syncNow()}>Sync now</Button>
            <Button
              variant="danger"
              onClick={() => {
                if (confirm("Stop syncing on this device? Everything stays here, but changes are no longer shared.")) {
                  void disconnect().then(() => setConnected(false));
                }
              }}
            >
              Disconnect
            </Button>
          </div>
        </Card>
      ) : (
        <Card className="grid gap-3 p-4 text-sm">
          <p className="text-mute">
            Enter a club code to share players and results with that club. Everything already on this device is
            uploaded too, and replaces the club's copy of the same records. Switching to another club later swaps this
            device's data for that club's.
          </p>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void join();
            }}
          >
            <TextInput
              type="password"
              autoComplete="off"
              placeholder="Club code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
            <Button type="submit" variant="primary" disabled={busy || !code.trim()}>
              Connect
            </Button>
          </form>
          {error && <p className="text-loss">{error}</p>}
        </Card>
      )}
    </Section>
  );
}
