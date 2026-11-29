import { useState } from "react";
import { savePlayer } from "../data/store";
import { newId } from "../domain/tournament";
import type { Id, Player } from "../domain/types";
import { Icon, TextInput } from "./kit";

/** Tints of the court palette: ball, line white and court blues. */
const tones = ["#d7ff3d", "#dce7f3", "#8fbcf0", "#e8fb9c", "#c9dcf5", "#5f9be0"];

function tone(name: string) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return tones[h % tones.length];
}

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("") || "?";

export function Avatar({ name, photo, size = 40, dim }: { name: string; photo?: string; size?: number; dim?: boolean }) {
  return (
    <span
      className={`inline-grid shrink-0 place-items-center overflow-hidden rounded-full ring-2 ring-page ${dim ? "opacity-40 grayscale" : ""}`}
      style={{ width: size, height: size, background: photo ? undefined : tone(name) }}
    >
      {photo ? (
        <img src={photo} alt="" className="size-full object-cover" />
      ) : (
        <span className="font-display font-extrabold text-fence" style={{ fontSize: size * 0.42 }}>
          {initials(name)}
        </span>
      )}
    </span>
  );
}

/** Square-crops and shrinks a photo so it stays small in storage. */
export async function resizePhoto(file: File, size = 400): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas not available");
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.82);
}

export interface Pick {
  playerId?: Id;
  name: string;
}

/** Search the roster, or type a new name to add a guest or save a new player. */
export function PersonPicker({
  players,
  exclude,
  onPick,
  autoFocus,
  savedOnly,
}: {
  players: Player[];
  exclude: Set<Id>;
  onPick: (p: Pick) => void;
  autoFocus?: boolean;
  /** Hide the guest option, e.g. when building a group of saved players. */
  savedOnly?: boolean;
}) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const available = players.filter((p) => !exclude.has(p.id));
  const matches = q
    ? available.filter((p) => p.name.toLowerCase().includes(q) || p.nickname?.toLowerCase().includes(q))
    : available;
  const exact = players.some((p) => p.name.toLowerCase() === q);
  const name = query.trim();

  const pick = (p: Pick) => {
    onPick(p);
    setQuery("");
  };
  const saveNew = async () => {
    const player: Player = { id: newId(), name, createdAt: Date.now() };
    await savePlayer(player);
    pick({ playerId: player.id, name });
  };

  return (
    <div>
      <TextInput
        placeholder="Search players or type a new name"
        value={query}
        autoFocus={autoFocus}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          const first = matches[0];
          if (first) pick({ playerId: first.id, name: first.name });
          else if (name) void (savedOnly ? saveNew() : pick({ name }));
        }}
      />
      {name && !exact && (
        <div className={`mt-2 grid gap-2 ${savedOnly ? "grid-cols-1" : "grid-cols-2"}`}>
          <button
            type="button"
            onClick={() => void saveNew()}
            className="rounded-xl bg-accent/15 px-3 py-2.5 text-left text-sm font-semibold text-accent ring-1 ring-accent/30"
          >
            <span className="block text-[11px] tracking-wider uppercase opacity-80">Save player</span>
            <span className="block truncate">{name}</span>
          </button>
          {!savedOnly && <button
            type="button"
            onClick={() => pick({ name })}
            className="rounded-xl bg-glass px-3 py-2.5 text-left text-sm font-semibold ring-1 ring-line"
          >
            <span className="block text-[11px] tracking-wider text-mute uppercase">Guest, this time only</span>
            <span className="block truncate">{name}</span>
          </button>}
        </div>
      )}
      {matches.length > 0 && (
        <div className="mt-3 flex max-h-72 flex-wrap gap-2 overflow-y-auto">
          {matches.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => pick({ playerId: p.id, name: p.name })}
              className="flex items-center gap-2 rounded-full bg-glass py-1 pr-3.5 pl-1 text-sm font-semibold ring-1 ring-line transition hover:bg-ink/10"
            >
              <Avatar name={p.name} photo={p.photo} size={30} />
              {p.name}
              <Icon name="plus" className="size-4 text-mute" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
