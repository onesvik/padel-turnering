import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { deletePlayer, savePlayer, useDepartmentList, usePlayer, usePlayers } from "../data/store";
import { useIsAdmin } from "../data/sync";
import { useConfirmDelete } from "../ui/sync";
import { newId } from "../domain/tournament";
import { departmentKey, departments, isLeftOut, type Player, type RacketShape, setLeftOut } from "../domain/types";
import { Button, Icon, PageHeader, Section, Segmented, TextInput } from "../ui/kit";
import { Avatar, resizePhoto } from "../ui/people";

type LeftRight = "right" | "left" | "";
type RacketKind = "" | "own" | "rental";
type Shape = RacketShape | "";

function FieldLabel({ children }: { children: string }) {
  return <span className="mb-1.5 block text-xs font-semibold tracking-wider text-mute uppercase">{children}</span>;
}

export function PlayerEdit() {
  const { id } = useParams();
  const existing = usePlayer(id);
  const navigate = useNavigate();
  const admin = useIsAdmin();
  const confirmDelete = useConfirmDelete();
  const file = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [nickname, setNickname] = useState("");
  const [email, setEmail] = useState("");
  const [hand, setHand] = useState<LeftRight>("");
  const [side, setSide] = useState<LeftRight>("");
  const [department, setDepartment] = useState("");
  const known = departments(usePlayers() ?? []);
  const clubList = useDepartmentList() ?? [];
  /** The club list's spelling of a department, so " sales" saves as "Sales". */
  const listed = (d: string) => clubList.find((x) => departmentKey(x) === departmentKey(d)) ?? d;
  const [racketKind, setRacketKind] = useState<RacketKind>("");
  const [brand, setBrand] = useState("");
  const [model, setModel] = useState("");
  const [shape, setShape] = useState<Shape>("");
  const [leftOut, setLeftOutChecked] = useState(false);
  const [photo, setPhoto] = useState<string>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (!existing) return;
    setName(existing.name);
    setNickname(existing.nickname ?? "");
    setEmail(existing.email ?? "");
    setHand(existing.hand ?? "");
    setSide(existing.side ?? "");
    setDepartment(existing.department ?? "");
    const r = existing.racket;
    setRacketKind(r === "rental" ? "rental" : r ? "own" : "");
    setBrand(r && r !== "rental" ? (r.brand ?? "") : "");
    setModel(r && r !== "rental" ? (r.model ?? "") : "");
    setShape(r && r !== "rental" ? (r.shape ?? "") : "");
    setLeftOutChecked(isLeftOut(existing));
    setPhoto(existing.photo);
  }, [existing]);

  if (id && existing === undefined) return null;

  const save = async () => {
    const own = { brand: brand.trim() || undefined, model: model.trim() || undefined, shape: shape || undefined };
    const racket: Player["racket"] =
      racketKind === "rental" ? "rental" : racketKind === "own" && (own.brand || own.model || own.shape) ? own : undefined;
    const d = new Date();
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const player: Player = {
      leftOut: setLeftOut(existing, leftOut, today),
      id: existing?.id ?? newId(),
      createdAt: existing?.createdAt ?? Date.now(),
      name: name.trim(),
      nickname: nickname.trim() || undefined,
      email: email.trim() || undefined,
      hand: hand || undefined,
      side: side || undefined,
      department: listed(department).trim() || undefined,
      racket,
      photo,
    };
    await savePlayer(player);
    navigate(`/players/${player.id}`, { replace: true });
  };

  return (
    <>
      <PageHeader back kicker={existing ? "Edit" : "New"} title={existing ? existing.name : "Player"} />

      <div className="mb-7 flex flex-col items-center">
        <button type="button" onClick={() => file.current?.click()} className="group relative">
          <Avatar name={name || "?"} photo={photo} size={132} />
          <span className="absolute right-1 bottom-1 grid size-10 place-items-center rounded-full bg-ball text-ball-ink ring-4 ring-page">
            <Icon name="camera" />
          </span>
        </button>
        {photo && (
          <Button variant="quiet" className="mt-2" onClick={() => setPhoto(undefined)}>
            Remove photo
          </Button>
        )}
        <input
          ref={file}
          type="file"
          accept="image/*"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            try {
              setPhoto(await resizePhoto(f));
              setError(undefined);
            } catch {
              setError("Couldn't read that image. Try another one.");
            }
          }}
        />
        {error && <p className="mt-2 text-sm text-loss">{error}</p>}
      </div>

      <Section title="Details">
        <div className="space-y-3">
          <TextInput label="Name" value={name} autoFocus={!existing} onChange={(e) => setName(e.target.value)} />
          <TextInput label="Nickname" value={nickname} placeholder="Optional" onChange={(e) => setNickname(e.target.value)} />
          <TextInput
            label="Email"
            type="email"
            inputMode="email"
            autoComplete="off"
            value={email}
            placeholder="Optional"
            onChange={(e) => setEmail(e.target.value)}
          />
          {clubList.length > 0 ? (
            // The club keeps a list (Settings), so everyone picks the same name.
            <label className="block">
              <FieldLabel>Department</FieldLabel>
              <span className="relative block">
                <select
                  value={listed(department)}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="w-full appearance-none rounded-xl bg-page/60 py-3 pr-10 pl-3.5 text-base text-ink ring-1 ring-line outline-none focus:ring-2 focus:ring-accent"
                >
                  <option value="">—</option>
                  {/* A name from before the list, so it isn't lost by opening the form. */}
                  {department.trim() && !clubList.includes(listed(department)) && <option value={department}>{department}</option>}
                  {clubList.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <Icon name="chevron" className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 rotate-90 text-mute" />
              </span>
            </label>
          ) : (
            <>
              <TextInput
                label="Department"
                value={department}
                placeholder="Optional"
                list="departments"
                autoComplete="off"
                onChange={(e) => setDepartment(e.target.value)}
              />
              {/* Suggests the departments already in use, so everyone writes them the same way. */}
              <datalist id="departments">
                {known.map((d) => (
                  <option key={d.key} value={d.name} />
                ))}
              </datalist>
            </>
          )}
          <div>
            <FieldLabel>Plays</FieldLabel>
            <Segmented<LeftRight>
              value={hand}
              onChange={setHand}
              options={[
                { value: "left", label: "Left-handed" },
                { value: "", label: "—" },
                { value: "right", label: "Right-handed" },
              ]}
            />
          </div>
          <div>
            <FieldLabel>Side</FieldLabel>
            <Segmented<LeftRight>
              value={side}
              onChange={setSide}
              options={[
                { value: "left", label: "Left side" },
                { value: "", label: "—" },
                { value: "right", label: "Right side" },
              ]}
            />
          </div>
        </div>
      </Section>

      <Section title="Racket">
        <div className="space-y-3">
          <Segmented<RacketKind>
            value={racketKind}
            onChange={setRacketKind}
            options={[
              { value: "rental", label: "Rental" },
              { value: "", label: "—" },
              { value: "own", label: "Own racket" },
            ]}
          />
          {racketKind === "own" && (
            // Hangs off the "Own racket" segment (the right third), so it reads as part of that choice.
            <div className="relative mt-4 animate-rise rounded-2xl border border-line bg-surface p-4">
              <span className="absolute -top-[7px] right-[16.67%] size-3 translate-x-1/2 rotate-45 border-t border-l border-line bg-surface" />
              <div className="space-y-3">
                <TextInput label="Brand" value={brand} placeholder="Optional" onChange={(e) => setBrand(e.target.value)} />
                <TextInput label="Model" value={model} placeholder="Optional" onChange={(e) => setModel(e.target.value)} />
                <div>
                  <FieldLabel>Shape</FieldLabel>
                  <Segmented<Shape>
                    value={shape}
                    onChange={setShape}
                    options={[
                      { value: "", label: "—" },
                      { value: "round", label: "Round" },
                      { value: "teardrop", label: "Teardrop" },
                      { value: "diamond", label: "Diamond" },
                    ]}
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </Section>

      <Section title="Elo and stats">
        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            checked={leftOut}
            onChange={(e) => setLeftOutChecked(e.target.checked)}
            className="mt-0.5 size-5 accent-accent"
          />
          <span>
            <span className="block text-sm font-semibold">Leave out of Elo and stats</span>
            <span className="block text-xs text-mute">
              From today, no rating, no stats, and not shown in anyone else's stats. Matches already played don't
              change. Untick to come back where the rating stood.
            </span>
          </span>
        </label>
      </Section>

      <Button variant="primary" className="w-full py-4 text-base" disabled={!name.trim()} onClick={() => void save()}>
        Save player
      </Button>
      {existing && admin && (
        <Button
          variant="danger"
          icon="trash"
          className="mt-3 w-full"
          onClick={() => {
            if (!confirmDelete(existing.name)) return;
            void deletePlayer(existing.id).then(() => navigate("/players", { replace: true }));
          }}
        >
          Delete player
        </Button>
      )}
    </>
  );
}
