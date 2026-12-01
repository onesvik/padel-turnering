import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { type BackupEntry, listBackups, restoreBackup } from "../data/backup";
import type { SyncKind } from "../data/db";
import { exportBackup, importBackup, restoreTrashed, saveDepartmentList, useDepartmentList, useTrash } from "../data/store";
import { changeCode, disconnect, getClubCode, syncNow, useIsAdmin, useSyncState } from "../data/sync";
import { Button, Card, IconButton, PageHeader, Section, Segmented, TextInput } from "../ui/kit";
import { ClubCodeForm, SyncDot, syncLabel, useJoinClub } from "../ui/sync";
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
  const admin = useIsAdmin();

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

      <Departments />

      <RecentlyDeleted />

      <Section title="Your data">
        <Card className="p-4 text-sm text-mute">
          Players, photos and results are stored in this browser.{" "}
          {!admin
            ? "Backups are kept by the club's admins."
            : macBackups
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

      {/* Admin only: a restore reaches the whole club, and a backup holds everyone's personal data. */}
      {admin && macBackups && (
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

      {admin && (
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
      )}
    </>
  );
}

const kindLabel: Record<SyncKind, string> = {
  tournaments: "Tournament",
  players: "Player",
  groups: "Group",
  templates: "Template",
  club: "Club setting",
};

function RecentlyDeleted() {
  const trash = useTrash();
  if (!trash?.length) return null;
  return (
    <Section title="Recently deleted">
      <p className="mb-3 text-sm text-mute">
        Deleted here or on another device in the club. Restoring puts it back everywhere, and Elo and stats count its
        matches again.
      </p>
      <div className="max-h-96 divide-y divide-line overflow-y-auto rounded-2xl bg-surface/60 px-4 ring-1 ring-line">
        {trash.map((t) => (
          <div key={t.key} className="flex items-center gap-3 py-2.5">
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold">{t.name}</div>
              <div className="text-xs text-mute">
                {kindLabel[t.kind]} · deleted {when(new Date(t.deletedAt).toISOString())}
              </div>
            </div>
            <Button className="px-3 py-2" onClick={() => void restoreTrashed(t)}>
              Restore
            </Button>
          </div>
        ))}
      </div>
    </Section>
  );
}

/** The club's department list. Players pick from it, so the Players and Stats filters group everyone right. */
function Departments() {
  const list = useDepartmentList();
  const admin = useIsAdmin();
  if (!list || admin === undefined || (!admin && list.length === 0)) return null;

  return (
    <Section title="Departments">
      <p className="mb-3 text-sm text-mute">
        {list.length
          ? "Players choose their department from this list, so everyone in the same department is grouped together."
          : "Add the club's departments so players choose from a list instead of typing. Without a list, they type it themselves."}
      </p>
      {list.length > 0 && (
        <div className="mb-3 divide-y divide-line rounded-2xl bg-surface/60 px-4 ring-1 ring-line">
          {list.map((d) => (
            <div key={d} className="flex min-h-13 items-center gap-3 py-1.5">
              <span className="min-w-0 flex-1 truncate font-semibold">{d}</span>
              {admin && (
                <IconButton
                  icon="trash"
                  label={`Remove ${d}`}
                  className="text-mute"
                  onClick={() => {
                    if (confirm(`Remove ${d} from the club's list, for everyone? Players already in it keep it, but nobody new can pick it.`)) {
                      void saveDepartmentList(list.filter((x) => x !== d));
                    }
                  }}
                />
              )}
            </div>
          ))}
        </div>
      )}
      {admin ? <AddDepartment list={list} /> : <p className="text-xs text-mute">Only an admin can change the list.</p>}
    </Section>
  );
}

function AddDepartment({ list }: { list: string[] }) {
  const [name, setName] = useState("");
  const taken = list.some((d) => d.toLowerCase() === name.trim().toLowerCase());
  return (
    <>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim() || taken) return;
          void saveDepartmentList([...list, name]);
          setName("");
        }}
      >
        <TextInput placeholder="New department" aria-label="New department" value={name} onChange={(e) => setName(e.target.value)} />
        <Button type="submit" icon="plus" disabled={!name.trim() || taken}>
          Add
        </Button>
      </form>
      {taken && <p className="mt-2 text-sm text-mute">Already on the list.</p>}
      <p className="mt-2 text-xs text-mute">Shared with every device in the club.</p>
    </>
  );
}

function AdminCodeForm() {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const submit = async () => {
    setBusy(true);
    setError(undefined);
    try {
      if (!(await changeCode(code))) setError("That's the club code, not the admin code.");
      else setCode("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't check the code");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <TextInput type="password" autoComplete="off" placeholder="Admin code" aria-label="Admin code" value={code} onChange={(e) => setCode(e.target.value)} />
        <Button type="submit" disabled={busy || !code.trim()}>
          {busy ? "Checking…" : "Use"}
        </Button>
      </form>
      {error && <p className="mt-2 text-loss">{error}</p>}
    </>
  );
}

function ClubSync() {
  const sync = useSyncState();
  const [connected, setConnected] = useState<boolean>();
  useEffect(() => {
    void getClubCode().then((c) => setConnected(!!c));
  }, [sync.status]);

  const join = useJoinClub(() => setConnected(true));
  const admin = useIsAdmin();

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
            Players, tournaments, groups, templates and the department list are shared with every device that has this club's code. Each
            club has its own code and only sees its own data. If two devices change the same tournament, the last save
            wins, so let one device keep score.
          </p>
          <p className="mt-2 text-mute">
            {admin
              ? "Admin on this device: can also reopen, edit and delete finished tournaments, delete players, change the department list, and download or restore backups."
              : "Member: finished tournaments are locked, and deleting players, the department list and backups are up to an admin."}
          </p>
          {!admin && <AdminCodeForm />}
          <div className="mt-3 grid gap-2">
            {/* Syncing runs by itself every few seconds; a button only helps when it isn't working. */}
            {(sync.status === "offline" || sync.status === "error") && <Button onClick={() => void syncNow()}>Try again</Button>}
            <Button
              variant="danger"
              onClick={() => {
                if (confirm("Leave the club on this device? Everything stays here, but changes are no longer shared, and the app asks for a club code again.")) {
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
          <ClubCodeForm join={join} />
        </Card>
      )}
    </Section>
  );
}
