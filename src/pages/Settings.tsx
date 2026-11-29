import { useEffect, useRef, useState } from "react";
import { exportBackup, importBackup } from "../data/store";
import { Button, Card, PageHeader, Section, Segmented } from "../ui/kit";
import { getTheme, setTheme, type Theme } from "../ui/theme";

export function Settings() {
  const file = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<string>();
  const [persisted, setPersisted] = useState<boolean>();
  const [theme, pickTheme] = useState<Theme>(getTheme);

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

      <Section title="Your data">
        <Card className="p-4 text-sm text-mute">
          Players, photos and results are stored on this device only. Back them up now and then, or move them to another
          phone with a backup file.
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

      <Section title="Backup">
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
