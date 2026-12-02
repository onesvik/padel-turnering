# Padelo: technical documentation

How Padelo is built, run and hosted, and why it works the way it does. The user guide is the [README](../README.md).

## Overview

A phone-first web app (PWA) for running padel tournaments. It installs from the browser, works offline courtside, and optionally syncs a club's data through a Cloudflare Worker.

**Stack:** React, Vite, TypeScript and Tailwind; Dexie (IndexedDB) on the device; a Cloudflare Worker with D1 for club sync; Vitest and Playwright.

### Features

- **Formats:** Americano, Mexicano, Team Americano, Team Mexicano, and Groups + playoffs (any number of groups; no playoffs, A only, or A + B; optional 3rd place match). The setup estimates rounds and playing time.
- **Scoring:** points or games (total or first to N), sets (best of 1/3/5), or time-based with a round clock.
- **Ranking:** Americano and Mexicano rank by average points per match, so players who sit out or join late aren't penalised. Level scores are a draw by default, or the organizer picks the winner; playoffs require one.
- **Swap players by hand:** in Americano and Mexicano, "Swap" on the current round lets the organizer tap two players to swap them, across courts or with someone sitting out. Courts that have a score stay locked, and the next Mexicano round is drawn from the standings as usual.
- **Mid-tournament changes:** add, remove or rename players; add, rename, substitute or withdraw teams. Walkovers are awarded automatically. Every change can be undone.
- **Groups + playoffs:** round robin in each group in a planned order, "Start playoffs now" at any time, an A playoff for the top N per group and a B playoff for the rest. Seed 1 meets the weakest qualifier, and playoff rounds fill the courts (earlier stages first, B before A).
- **Court booking:** from/until and changeover; the setup says how many group rounds fit and when to start the playoffs.
- **Players:** profiles with photo, nickname, email, department, playing hand, preferred side and racket. Players can be sorted and filtered by department, and each club can keep its own department list.
- **Stats:** per player an Elo chart, form, partners and opponents, the dynamic duo (most net wins together) and kryptonite (most net losses against); head-to-head; the leaderboard by Elo, win %, sessions or share of points won, where equal values share a place; and every tournament's winners.
- **Presets:** player groups and tournament templates. Names can be pasted or uploaded and are matched to saved players.
- **TV view:** a big-screen window with courts, clock and standings that updates live.
- **Results email:** written in Norwegian (winner, top 5, biggest Elo gains, and highlights: closest match, underdog, undefeated, biggest win). It opens the sender's own mail app with everyone who played and has an email in Bcc. Nothing is sent from the server.

## Elo rating

Every saved player has an Elo rating that moves after each finished match. It's a long-term indicator of level across tournaments and never decides pairings: Mexicano still pairs by results within its own tournament. The code is in [`src/domain/elo.ts`](../src/domain/elo.ts).

**Design choices**

- **Fixed rules:** everyone starts at 1000, and the same formula and K apply to everyone. There are no special rules for new players and no self-assessment.
- **Doubles:** each player has their own rating. A team is the average of its two players, and both partners get the same change, which suits rotating partners.
- **The result decides the direction, the margin the size:** the winners always gain and the losers always lose. A bigger margin moves more, and a close win still counts for well over half of a whitewash.
- **One scale for every format:** the margin is a share of what was counted, so 24-point Americano, first to 4 games, sets and time-based scoring all compare.
- **Derived, not stored:** ratings are replayed from every finished match, oldest first. Every synced device gets the same numbers, and correcting an old result fixes everything after it.
- **Only rated against rated:** a match counts only when each side has at least one rated player. Unrated players (guests, and players who left) count as 1000 in their team's average and never move.
- **Leaving isn't retroactive:** "Leave out of Elo and stats" takes a player out from that day. Their rating freezes, and they disappear from the leaderboard and from everyone else's partners, opponents and head-to-head. Matches already played keep counting. Unticking brings them back where their rating stood.

**The algorithm**, for each finished match in date order:

```
team      = (player1 + player2) / 2
expected  = 1 / (1 + 10 ^ ((opponents − team) / 400))
result    = 1 win, 0.5 draw, 0 loss
margin    = (winner − loser) / (winner + loser)    0..1, points or games
change    = 40 × (1 + margin) × (result − expected)
```

Rated players on a team get `+change` and rated opponents `−change`; when all four are rated, the club average stays at 1000.

- **Sets:** the winner is decided by sets and the margin by total games (6-4 6-3 is 12-7). A win on fewer games than the losers gets no margin.
- **A level score where the organizer picked a winner** is a win with margin 0.
- **Draw:** result 0.5 and margin 0, so only the favourites lose a little.
- **Walkovers** don't count.

| Match | Change |
|---|---|
| 1000 v 1000, 13-11 | ±22 |
| 1000 v 1000, 16-8 | ±27 |
| 1000 v 1000, 24-0 | ±40 |
| 1100 v 1000, favourite wins 16-8 | ±19 |
| 1100 v 1000, underdog wins 16-8 | ±34 |
| 1100 v 1000, 12-12 | favourite −6, underdog +6 |

A strong newcomer who keeps beating average teams reaches about 1200 in around ten wins. Ratings keep their decimals and are shown rounded.

## Run it locally

Needs Node 22.12 or newer and pnpm (`corepack enable` sets up the right version).

```sh
git clone https://github.com/onesvik/padelo.git
cd padelo
pnpm install
pnpm start      # builds and opens http://localhost:4173
```

- **As a desktop app:** in Chrome or Edge, use "Install Padelo" in the address bar. Data stays in that browser, so keep using the same browser and address.
- **Other devices on the same network:** `pnpm start:lan`, then open the `Network:` address it prints. Each device has its own data, and installing as an app needs https, so this is for trying it out.
- **Backups on the host:** while `pnpm start` runs, a copy of each tournament is written to `backups/` when it starts, at each new round, when the playoffs start, when it ends and before it's deleted. Players, groups and templates are copied whenever they change (the latest 50 per tournament and 20 for players are kept). Settings → Backups lists them. To keep them elsewhere, set `PADEL_BACKUP_DIR`.
- **On a TV:** connect the TV as an extended display, press the TV button in a tournament, move the window to the TV and go fullscreen.

## Host it on Cloudflare (club sync)

One Worker (`padelo`) serves the app and `/api/sync`; the data is in a D1 database. Pushing to `main` builds and deploys automatically through Workers Builds.

1. **D1:** Storage & Databases → D1 → Create, location Western Europe. Put the database ID in `database_id` in `wrangler.jsonc`.
2. **Table:** paste `schema.sql` into the database's Console and run it.
3. **Worker:** Workers & Pages → Create → Import a repository. Set the build command to `pnpm build` and the deploy command to `npx wrangler deploy`. The Worker name must match `name` in `wrangler.jsonc`.
4. **Club codes:** add one **Secret** per club named `CLUB_CODE_<CLUB>`, for example `CLUB_CODE_MYCLUB`. The code decides the club, and each club only sees its own data. Codes are upper case; the app upper-cases what's typed. Never put codes in git.
5. **Admin codes:** one more Secret per club, `CLUB_ADMIN_<CLUB>`. Until a club has one, nobody can do the admin-only things.

The D1 binding lives in `wrangler.jsonc`, not the dashboard; a deploy overwrites bindings added by hand. D1 Time Travel can restore the database to any point in the last 30 days (7 on the free plan).

### Sync

- Saves go to IndexedDB first and are queued in an outbox. They're sent about a second later, and changes from other devices are fetched every few seconds while the app is open, and again when it comes back online or into view. "Try again" appears only when syncing fails.
- Each record is a row in `club_records (club, kind, id, data, deleted, seq)`; `seq` grows with every change, so a device asks only for rows newer than the last one it saw. The last save wins.
- A device belongs to one club at a time. Entering another club's code swaps this device's data for that club's, after a confirm; the old club keeps its copy on the server.

### Permissions

The club code gives member access and the admin code admin access; there are no personal accounts. The Worker enforces the rules in [`worker/rules.ts`](../worker/rules.ts). Members can't:

- change, reopen or delete a finished tournament (its results feed everyone's Elo)
- delete players
- change club settings (the department list)

A refused change is answered with the server's version, so the device puts it back and shows a short notice. In the app, members don't see those actions, and backups (download, restore and the host's backup folder) are admin only. Local only counts as admin on its own device.

### Deleting and recovering

Nothing deleted is lost for good:

- Each device keeps its last 100 deleted records, its own and those synced from others, under Settings → Recently deleted. Restore puts a record back everywhere.
- D1 keeps a deleted record's last data, so it can be recovered even when no device has it:

```sql
SELECT kind, id, json_extract(data, '$.name') AS name, seq FROM club_records WHERE club = '<club>' AND deleted = 1 ORDER BY seq DESC;
UPDATE club_records SET deleted = 0, seq = (SELECT MAX(seq) + 1 FROM club_records) WHERE club = '<club>' AND kind = 'tournaments' AND id = '<id>';
```

## Develop

```sh
pnpm dev        # local dev server
pnpm test       # domain and Worker tests
pnpm typecheck
pnpm build      # production build + service worker
pnpm icons      # redraw the app icons in public/ (scripts/icons.mjs, needs Playwright's Chromium)
```

### Layout

- `src/domain/`: pure tournament logic with no UI or storage: scheduling, scoring, standings, stats, Elo, the results report
- `src/data/`: storage (Dexie). `store.ts` is what the UI uses; `sync.ts` is club sync
- `src/pages/`, `src/ui/`: React screens and shared components
- `worker/`: the Cloudflare Worker (`/api/sync`, then static files), its permission rules, and tests that run it over `node:sqlite` as a stand-in for D1
- `scripts/icons.mjs`: draws the app icons with the app's display font
