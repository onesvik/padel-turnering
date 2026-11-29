import { useRef, useState } from "react";
import { savePlayer } from "../data/store";
import { matchNames, parseNames } from "../domain/presets";
import { newId } from "../domain/tournament";
import type { Id, Player } from "../domain/types";
import { Button, Sheet } from "./kit";
import { Avatar, type Pick } from "./people";

/**
 * Paste or upload names ("Ola, Kari, Per" or one per line). Known names match saved
 * players; new names become saved players, or guests when allowed.
 */
export function PasteNames({
  open,
  onClose,
  players,
  exclude = new Set(),
  allowGuests,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  players: Player[];
  exclude?: Set<Id>;
  allowGuests?: boolean;
  onDone: (picks: Pick[]) => void;
}) {
  const [text, setText] = useState("");
  const [saveNew, setSaveNew] = useState(true);
  const file = useRef<HTMLInputElement>(null);
  const { matched, unknown } = matchNames(parseNames(text), players);
  const fresh = matched.filter((p) => !exclude.has(p.id));
  const count = fresh.length + unknown.length;

  const add = async () => {
    const created: Pick[] = [];
    for (const name of unknown) {
      if (saveNew || !allowGuests) {
        const p: Player = { id: newId(), name, createdAt: Date.now() };
        await savePlayer(p);
        created.push({ playerId: p.id, name });
      } else created.push({ name });
    }
    onDone([...fresh.map((p) => ({ playerId: p.id, name: p.name })), ...created]);
    setText("");
    onClose();
  };

  return (
    <Sheet open={open} onClose={onClose} title="Paste names">
      <textarea
        autoFocus
        rows={5}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Ola Nordmann, Kari Hansen, Per Berg"
        className="w-full resize-y rounded-xl bg-page/60 px-3.5 py-3 text-base text-ink ring-1 ring-line outline-none placeholder:text-mute/60 focus:ring-2 focus:ring-accent"
      />
      <div className="mt-2 flex items-center justify-between gap-2 text-xs text-mute">
        <span>Separate names with commas or new lines.</span>
        <Button variant="quiet" className="shrink-0 px-0 py-0 whitespace-nowrap" onClick={() => file.current?.click()}>
          Load .txt file
        </Button>
        <input
          ref={file}
          type="file"
          accept=".txt,text/plain"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            const content = await f.text();
            setText((t) => (t.trim() ? `${t}\n` : "") + content);
          }}
        />
      </div>

      {fresh.length > 0 && (
        <div className="mt-4">
          <div className="mb-2 text-xs font-bold tracking-wider text-mute uppercase">Saved players ({fresh.length})</div>
          <div className="flex flex-wrap gap-1.5">
            {fresh.map((p) => (
              <span key={p.id} className="flex items-center gap-1.5 rounded-full bg-glass py-0.5 pr-3 pl-0.5 text-sm ring-1 ring-line">
                <Avatar name={p.name} photo={p.photo} size={24} />
                {p.name}
              </span>
            ))}
          </div>
        </div>
      )}
      {unknown.length > 0 && (
        <div className="mt-4">
          <div className="mb-2 text-xs font-bold tracking-wider text-mute uppercase">New names ({unknown.length})</div>
          <div className="flex flex-wrap gap-1.5">
            {unknown.map((n) => (
              <span key={n} className="rounded-full bg-accent/10 px-3 py-1 text-sm ring-1 ring-accent/30">
                {n}
              </span>
            ))}
          </div>
          {allowGuests && (
            <label className="mt-3 flex items-center gap-2 text-sm text-mute">
              <input type="checkbox" checked={saveNew} onChange={(e) => setSaveNew(e.target.checked)} className="size-4 accent-accent" />
              Save new names as players (otherwise guests)
            </label>
          )}
        </div>
      )}

      <Button variant="primary" className="mt-5 w-full py-3.5" disabled={count === 0} onClick={() => void add()}>
        Add {count || ""} {count === 1 ? "player" : "players"}
      </Button>
    </Sheet>
  );
}
