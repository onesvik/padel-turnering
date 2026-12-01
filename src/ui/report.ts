import type { MatchNote, Report } from "../domain/report";
import { type Format, isTeamFormat, type Tournament } from "../domain/types";

/** The results email is written in Norwegian, for the club; the app itself is in English. */
const formatName: Record<Format, string> = {
  americano: "Americano",
  mexicano: "Mexicano",
  teams: "Team Americano",
  teamMexicano: "Team Mexicano",
  groups: "grupper og sluttspill",
};

const date = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString("nb-NO", { weekday: "long", day: "numeric", month: "long" });
const shortDate = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("nb-NO", { day: "numeric", month: "short" });

const record = (l: { won: number; drawn: number; lost: number }) => (l.drawn ? `${l.won}–${l.drawn}–${l.lost}` : `${l.won}–${l.lost}`);
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "±0");

function where(t: Tournament, n: MatchNote) {
  const m = n.match;
  if (m.stage === "knockout") return " i sluttspillet";
  const parts = [t.courts[m.court], m.round >= 0 && `runde ${m.round + 1}`].filter(Boolean);
  return parts.length ? ` (${parts.join(", ")})` : "";
}

const score = (n: MatchNote) => `${n.score[0]}–${n.score[1]}`;

export function reportEmail(t: Tournament, r: Report, opts: { club?: string; url: string }) {
  const team = isTeamFormat(t.format);
  const subject = `Resultater: ${t.name} ${shortDate(t.date)}${opts.club ? ` · ${opts.club}` : ""}`;

  const out: string[] = ["Hei alle sammen,", "", `Takk for i dag! Her er resultatene fra ${t.name}, ${date(t.date)} (${formatName[t.format]}).`];

  if (r.winner) out.push("", `🏆 VINNER: ${r.winner}`);

  if (r.standings.length) {
    out.push("", t.format === "groups" ? "GRUPPESPILL" : "SLUTTSTILLING");
    r.standings.forEach((l, i) => {
      const detail = team
        ? `${record(l)}, ${signed(l.pointsFor - l.pointsAgainst)} i poengforskjell`
        : `${l.pointsFor} poeng (${record(l)})`;
      out.push(`${i + 1}. ${l.name} – ${detail}`);
    });
    if (r.more) out.push(`… og ${r.more} til`);
  }

  if (r.eloGains.length) {
    out.push("", "STØRST ELO-FRAMGANG");
    for (const g of r.eloGains) out.push(`▲ +${g.gain}  ${g.name} (nå ${g.rating})`);
  }

  const highlights: string[] = [];
  if (r.closest) {
    const c = r.closest;
    highlights.push(
      c.draw
        ? `Jevneste kamp: ${c.us} mot ${c.them} endte uavgjort ${score(c)}${where(t, c)}`
        : `Jevneste kamp: ${c.us} slo ${c.them} ${score(c)}${where(t, c)}`,
    );
  }
  if (r.upset) {
    const u = r.upset;
    highlights.push(`Ukens underdog: ${u.us} slo ${u.them} ${score(u)}, med bare ${Math.round(u.chance * 100)} % vinnersjanse på forhånd`);
  } else if (r.nearUpset) {
    const n = r.nearUpset;
    highlights.push(
      `Nesten en overraskelse: ${n.us} (${Math.round(n.chance * 100)} % vinnersjanse) tapte bare ${score(n)} mot ${n.them}`,
    );
  }
  if (r.undefeated.length) {
    const names = r.undefeated.length > 1 ? `${r.undefeated.slice(0, -1).join(", ")} og ${r.undefeated.at(-1)}` : r.undefeated[0];
    highlights.push(`Ubeseiret: ${names} vant alle kampene sine`);
  }
  if (r.biggest) highlights.push(`Største seier: ${r.biggest.us} slo ${r.biggest.them} ${score(r.biggest)}${where(t, r.biggest)}`);
  if (highlights.length) out.push("", "HØYDEPUNKTER", ...highlights.map((h) => `• ${h}`));

  out.push("", "Hele tabellen og statistikk for hver spiller:", opts.url, "", "Sendt fra Padelo");
  return { subject, body: out.join("\n") };
}
