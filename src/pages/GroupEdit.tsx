import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { deleteGroup, saveGroup, useGroup, usePlayers } from "../data/store";
import { newId } from "../domain/tournament";
import type { Id } from "../domain/types";
import { Button, IconButton, PageHeader, Section, TextInput } from "../ui/kit";
import { PasteNames } from "../ui/paste";
import { Avatar, PersonPicker } from "../ui/people";
import { useConfirmDelete } from "../ui/sync";

export function GroupEdit() {
  const confirmDelete = useConfirmDelete();
  const { id } = useParams();
  const existing = useGroup(id);
  const players = usePlayers() ?? [];
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [members, setMembers] = useState<Id[]>([]);
  const [pasting, setPasting] = useState(false);

  useEffect(() => {
    if (!existing) return;
    setName(existing.name);
    setMembers(existing.playerIds);
  }, [existing]);

  if (id && existing === undefined) return null;

  const add = (ids: Id[]) => setMembers((ms) => [...ms, ...ids.filter((x) => !ms.includes(x))]);
  const save = async () => {
    await saveGroup({ id: existing?.id ?? newId(), createdAt: existing?.createdAt ?? Date.now(), name: name.trim(), playerIds: members });
    navigate("/players", { replace: true });
  };

  return (
    <>
      <PageHeader back kicker={existing ? "Edit group" : "New group"} title={name || "Group"} />

      <Section title="Name">
        <TextInput value={name} autoFocus={!existing} placeholder="Thursday crew" onChange={(e) => setName(e.target.value)} />
      </Section>

      <Section
        title={`${members.length} players`}
        aside={
          <Button variant="quiet" className="px-0 py-0" onClick={() => setPasting(true)}>
            Paste names
          </Button>
        }
      >
        <PersonPicker savedOnly players={players} exclude={new Set(members)} onPick={(p) => p.playerId && add([p.playerId])} />
        {members.length > 0 && (
          <div className="mt-3 divide-y divide-line rounded-2xl bg-surface/60 px-3 ring-1 ring-line">
            {members.map((pid) => {
              const p = players.find((pl) => pl.id === pid);
              if (!p) return null;
              return (
                <div key={pid} className="flex items-center gap-3 py-1.5">
                  <Avatar name={p.name} photo={p.photo} size={32} />
                  <span className="flex-1 truncate font-semibold">{p.name}</span>
                  <IconButton icon="x" label={`Remove ${p.name}`} onClick={() => setMembers((ms) => ms.filter((x) => x !== pid))} />
                </div>
              );
            })}
          </div>
        )}
      </Section>

      <Button variant="primary" className="w-full py-4 text-base" disabled={!name.trim() || members.length === 0} onClick={() => void save()}>
        Save group
      </Button>
      {existing && (
        <Button
          variant="danger"
          icon="trash"
          className="mt-3 w-full"
          onClick={() => {
            if (!confirmDelete(`the group "${existing.name}"`, "The players themselves stay.")) return;
            void deleteGroup(existing.id).then(() => navigate("/players", { replace: true }));
          }}
        >
          Delete group
        </Button>
      )}

      <PasteNames
        open={pasting}
        onClose={() => setPasting(false)}
        players={players}
        exclude={new Set(members)}
        onDone={(picks) => add(picks.flatMap((p) => (p.playerId ? [p.playerId] : [])))}
      />
    </>
  );
}
