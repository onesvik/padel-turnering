import type { ReactNode } from "react";
import { PageHeader, Section } from "../ui/kit";

/** Short definitions of the terms in the app. Only what isn't obvious from the screen itself. */
const sections: { title: string; items: [string, ReactNode][] }[] = [
  {
    title: "Formats",
    items: [
      ["Americano", "New partner every round. You play with and against as many different people as possible."],
      ["Mexicano", "New partner every round, and from round 2 you play with and against people near you in the standings."],
      ["Team Americano", "Fixed partners, everyone plays everyone."],
      ["Team Mexicano", "Fixed partners. From round 2 you meet teams near you in the standings."],
      ["Groups + playoffs", "Round robin in groups, then A and B playoffs. Pick each team's group at setup, or shuffle the groups."],
    ],
  },
  {
    title: "During a tournament",
    items: [
      ["Swap", "Tap two players, or two teams, to swap them in the current round. In groups, teams swap only within their group and never into a match already played."],
      ["Redraw", "Draw the current round again, before any score is in."],
      ["Undo", "Every change can be undone."],
      ["TV", "Courts, clock and standings on a big screen."],
    ],
  },
  {
    title: "Elo",
    items: [
      ["Elo", "Rating that follows you between tournaments. Everyone starts at 1000."],
      ["Change", "Big wins and wins against stronger teams give more. Close losses and losses to stronger teams cost less."],
      ["Zero-sum", "What your team gains, the other team loses. The club average stays around 1000."],
      ["Peak", "Your highest rating ever."],
      [
        "Formula",
        <>
          <code className="my-1.5 block rounded-lg bg-page/60 px-3 py-2 overflow-x-auto font-mono text-[11px] leading-relaxed whitespace-pre text-ink">
            {"change   = 40 × (1 + margin)\n           × (result − expected)\nexpected = 1 / (1 + 10^((them − us) / 400))"}
          </code>
          Margin runs from 0 (level) to 1 (won everything). Result is 1 for a win, 0.5 for a draw, 0 for a loss. Us and them are each
          team's average rating.
        </>,
      ],
    ],
  },
  {
    title: "Stats",
    items: [
      ["Sessions", "Tournaments played."],
      ["Dynamic duo", "The partner you have the most net wins with."],
      ["Kryptonite", "The opponent you have the most net losses against."],
      ["Form", "Your last 10 matches."],
      ["Win %", "Share of matches won."],
      ["Points %", "Share of points won."],
      ["Fewer than 5 matches", "Listed below the rest on Win % and Points %."],
    ],
  },
  {
    title: "Club",
    items: [
      ["Club code", "Shares players and tournaments with everyone who has it."],
      ["Admin", "Can also edit finished tournaments, delete players and take backups."],
      ["Recently deleted", "In Settings. Put back anything deleted by mistake."],
    ],
  },
];

export function Help() {
  return (
    <>
      <PageHeader back title="How it works" />
      <p className="mb-6 rounded-2xl bg-accent/10 px-4 py-3 text-sm ring-1 ring-accent/30">
        Want to add or change something? Send a message to Oliver or open a pull request on{" "}
        <a href="https://github.com/onesvik/padelo" target="_blank" rel="noreferrer" className="font-semibold text-accent underline">
          GitHub
        </a>
        .
      </p>
      {sections.map((s) => (
        <Section key={s.title} title={s.title}>
          <dl className="divide-y divide-line rounded-2xl bg-surface/60 px-4 text-sm ring-1 ring-line">
            {s.items.map(([term, text]) => (
              <div key={term} className="py-2.5">
                <dt className="font-semibold">{term}</dt>
                <dd className="text-mute">{text}</dd>
              </div>
            ))}
          </dl>
        </Section>
      ))}
    </>
  );
}
