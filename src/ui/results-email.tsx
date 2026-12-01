import { useMemo, useState } from "react";
import { usePlayers, useTournaments } from "../data/store";
import { useClubName } from "../data/sync";
import { tournamentReport } from "../domain/report";
import type { Tournament } from "../domain/types";
import { useRatings } from "./elo";
import { Button, Sheet } from "./kit";
import { reportEmail } from "./report";

/** Outlook and others cut long mailto links; past this the body is left for pasting. */
const maxMailto = 1900;

/**
 * Writes the results email and hands it to the device's own mail app, with everyone who played
 * (and has an email) in Bcc. Nothing is sent from the server.
 */
export function ResultsEmail({ t, open, onClose }: { t: Tournament; open: boolean; onClose: () => void }) {
  const players = usePlayers();
  const tournaments = useTournaments();
  const ratings = useRatings(players, tournaments);
  const club = useClubName();
  const [copied, setCopied] = useState(false);

  const email = useMemo(
    () => (ratings ? reportEmail(t, tournamentReport(t, ratings), { club, url: `${location.origin}/t/${t.id}` }) : undefined),
    [t, ratings, club],
  );

  const byId = new Map((players ?? []).map((p) => [p.id, p]));
  const played = t.participants.flatMap((p) => (p.playerId && byId.get(p.playerId) ? [byId.get(p.playerId)!] : []));
  const to = [...new Set(played.flatMap((p) => (p.email ? [p.email] : [])))];
  const missing = [...t.participants.filter((p) => !p.playerId), ...played.filter((p) => !p.email)].map((p) => p.name);

  const copy = async () => {
    if (!email) return false;
    try {
      await navigator.clipboard.writeText(email.body);
      setCopied(true);
      return true;
    } catch {
      return false;
    }
  };

  const openMail = async () => {
    if (!email) return;
    await copy();
    const q = (body?: string) =>
      `mailto:?bcc=${to.map(encodeURIComponent).join(",")}&subject=${encodeURIComponent(email.subject)}${body ? `&body=${encodeURIComponent(body)}` : ""}`;
    const full = q(email.body);
    location.href = full.length <= maxMailto ? full : q();
  };

  return (
    <Sheet open={open} onClose={onClose} title="Email results">
      <p className="mb-3 text-sm text-mute">
        Opens your own email app with the results filled in and{" "}
        {to.length ? `${to.length} ${to.length === 1 ? "player" : "players"} in Bcc` : "nobody in Bcc yet"}. Check it and press send.
        {missing.length > 0 &&
          (missing.length <= 5
            ? ` No email for ${missing.join(", ")}.`
            : ` ${missing.length} who played have no email in their profile and won't get it.`)}
      </p>
      {email && (
        <pre className="mb-4 max-h-80 overflow-y-auto rounded-xl bg-page/60 p-3 font-sans text-sm whitespace-pre-wrap text-ink ring-1 ring-line">
          <span className="font-semibold">{email.subject}</span>
          {"\n\n"}
          {email.body}
        </pre>
      )}
      <div className="grid gap-2">
        <Button variant="primary" icon="mail" className="py-3.5" disabled={!email} onClick={() => void openMail()}>
          Open in email
        </Button>
        <Button disabled={!email} onClick={() => void copy()}>
          {copied ? "Copied" : "Copy text"}
        </Button>
      </div>
      {copied && <p className="mt-2 text-xs text-mute">The text is on the clipboard too, in case your email app leaves it out.</p>}
    </Sheet>
  );
}
