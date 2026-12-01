# padELO

A phone-first web app for running padel tournaments. Install it from the browser ("Add to Home Screen") and it works offline courtside.

- **Formats:** pick Americano, Mexicano or Groups + playoffs, then fixed partners or a new partner each round (Team Americano, Team Mexicano; groups always use fixed partners). Groups + playoffs: any number of groups, playoffs none, A only or A + B, optional 3rd place match. The setup shows an estimate of rounds and playing time
- **Scoring:** points or games (total or first to N), sets (best of 1/3/5), or time-based with a round clock
- **Mid-tournament changes:** add, remove or rename players; add, rename, substitute or withdraw teams (walkovers are awarded automatically)
- **Players:** saved profiles with photo, nickname, department, playing hand and racket (brand, model and shape, or rental); sort by name, matches, Elo, win rate or newest, and filter by department (also on the Stats leaderboard). Each club can keep its own department list in Settings, shared over sync; players then pick from it instead of typing
- **Results email:** a finished tournament's menu has Email results. It writes the results in Norwegian (winner, top 5, biggest Elo gains, and highlights: closest match, underdog, undefeated, biggest win) and opens the device's own email app with everyone who played and has an email in Bcc. Nothing is sent from the server
- **Stats:** per-player win rate, form, trend, best partner, toughest opponent, head-to-head, all-time leaderboard by Elo (or win %, sessions, or share of points/games won, which compares across scoring types)
- **Groups + playoffs:** round robin inside each group in a planned order, "Start playoffs now" whenever you want, A playoff for the top N per group and B playoff for the rest, 3rd place matches; seed 1 meets the weakest qualifier, and playoff rounds fill the courts (earlier stages first, B before A)
- **Level scores:** a draw by default, or pick the winner; in playoffs a winner is required
- **Undo:** every change in a tournament can be undone
- **Court booking:** enter from/until (and the changeover) and the setup tells you how many group rounds fit and by when to start the playoffs; during the day the Matches tab and the TV show it, and the playoffs button takes over when it's time
- **Presets:** player groups ("Thursday crew") and tournament templates (format, scoring, courts, players)
- **Paste or upload names:** comma- or line-separated, or a `.txt` file; known names match saved players
- **TV view:** a big-screen window with courts, clock and standings that updates live
- **Light and dark:** follows the device, or pick one in Settings

Americano and Mexicano rank by average points per match, so players who sit out or join late aren't penalised.

## Elo rating

Every saved player has an Elo rating that moves after each finished match. It's a long-term indicator of level across tournaments. It never decides pairings: Mexicano still pairs by results inside its own tournament. The player profile shows it large, with club rank, peak and the change over the last session. The code is in [`src/domain/elo.ts`](src/domain/elo.ts).

**Design choices**

- **Fixed rules:** everyone starts at 1000 and the same formula and K apply to everyone, with no special rules for new players or self-assessment.
- **Doubles:** each player has their own rating; a team is the average of its two players, and both partners get the same change. This suits rotating partners in Americano.
- **The result decides the direction, the margin the size:** the winners always gain and the losers always lose. A bigger margin moves more, and a close win still counts for well over half of a whitewash.
- **One scale for every format:** the margin is a share of what was counted, so 24-point Americano, first to 4 games, sets and time-based scoring all compare.
- **Derived, not stored:** ratings are replayed from every finished match, oldest first. Every synced device gets the same numbers, and correcting an old result fixes everything after it.
- **Only rated against rated:** a match counts only when each side has at least one rated player. Unrated players (guests, and players who left the system) count as 1000 in their team's average and never move. Playing a team where nobody is rated changes nobody's Elo.
- **Leaving is not retroactive:** in the player's settings (the gear on their profile), "Leave out of Elo and stats" takes them out from that day. Their rating freezes, their profile shows no Elo or stats, and they disappear from the leaderboard and from everyone else's partners, opponents and head-to-head. Matches already played keep counting as they did. Unticking brings them back from where their rating stood.

**The algorithm**

For each finished match, in date order:

```
team      = (player1 + player2) / 2
expected  = 1 / (1 + 10 ^ ((opponents − team) / 400))
result    = 1 win, 0.5 draw, 0 loss
margin    = (winner − loser) / (winner + loser)    0..1, points or games
change    = 40 × (1 + margin) × (result − expected)
```

Rated players on a team get `+change`, rated opponents `−change`; when all four are rated the club average stays at 1000.

- **Sets:** the winner is decided by sets, the margin by total games (6-4 6-3 is 12-7). A win on fewer games than the losers gets no margin.
- **Level score where the organizer picked a winner:** a win with margin 0.
- **Draw:** result 0.5 and margin 0, so only the favourites lose a little.
- **Walkovers** don't count.

**In practice**

| Match | Change |
|---|---|
| 1000 v 1000, 13-11 | ±22 |
| 1000 v 1000, 16-8 | ±27 |
| 1000 v 1000, 24-0 | ±40 |
| 1100 v 1000, favourite wins 16-8 | ±19 |
| 1100 v 1000, underdog wins 16-8 | ±34 |
| 1100 v 1000, 12-12 | favourite −6, underdog +6 |

A strong newcomer who keeps beating average teams reaches about 1200 in around ten wins. Ratings keep decimals and are shown rounded.

## Run it on another machine

Needs Node 22.12 or newer and pnpm (`corepack enable` sets up the right pnpm version).

```sh
git clone https://github.com/onesvik/padelo.git
cd padelo
pnpm install
pnpm start
```

Each machine keeps its own data in its own browser; move it with Settings → Download backup / Restore from backup.

**From other devices on the same network:** run `pnpm start:lan` on the host and open the `Network:` address it prints (e.g. `http://192.168.1.20:4173`). Each device still has its own data, so this is for trying it out, not for sharing one tournament. Installing as an app needs https, so on other devices it runs in the browser tab.

## Run it on your Mac

```sh
pnpm install
pnpm start      # builds and opens http://localhost:4173
```

In Chrome or Edge, use "Install padELO" in the address bar to get it as a Mac app. It keeps working offline. Data stays in that browser on this Mac, so keep using the same browser and address.

**Backups:** while `pnpm start` runs, the app writes a copy of each tournament to `backups/` when it starts, at every new round, when the playoffs start, when it ends and before it's deleted, plus players, groups and templates whenever they change (latest 50 per tournament, 20 for players). Settings → Backups on this Mac lists them with Restore. To keep them elsewhere, e.g. iCloud Drive: `PADEL_BACKUP_DIR=~/Library/Mobile\ Documents/com~apple~CloudDocs/Padel pnpm start`.

**On a TV:** connect the TV by HDMI or AirPlay as an extended display. In a tournament, press the TV button at the top, drag the new window to the TV and press Fullscreen (or double-click). Scores you enter in the main window show up on the TV straight away.

## Host it on Cloudflare (club sync)

One Cloudflare Worker (`padelo`) serves the app and `/api/sync`; the data is in a D1 database. Every device with the club code shares players, tournaments, groups and templates. The last save wins, so let one device keep score and the rest watch. Without a code the app stays local only.

1. **D1:** Storage & Databases → D1 → Create, name `cap-padel`, location Western Europe. Copy the database ID into `database_id` in `wrangler.jsonc`.
2. **Table:** open the database's Console, paste `schema.sql` and run it.
3. **Worker:** Workers & Pages → Create → Import a repository → `onesvik/padelo`. Build command `pnpm build`, deploy command `npx wrangler deploy`. The Worker name must match `name` in `wrangler.jsonc` (`padelo`).
4. **Club codes:** in the Worker, Settings → Variables and Secrets → add one **Secret** per club, named `CLUB_CODE_<CLUB>` (for example `CLUB_CODE_CAP`, `CLUB_CODE_GUTTA`). The code decides the club, and each club only sees its own data. Adding a club is adding a secret. Never put codes in git.
5. **Admin codes:** one more Secret per club, `CLUB_ADMIN_<CLUB>` (for example `CLUB_ADMIN_CAPGEMINI`). Admins can do everything; members, on the club code, can't reopen, edit or delete a finished tournament, delete players, or change the department list. The Worker enforces this and sends refused changes back, so the device puts them back too. Without an admin secret nobody can do those things.
6. In the app: the first screen asks for the club code (or "Local only", which syncs nothing; on its own device that is admin). Later it is under Settings → Club sync, where a member can also enter the admin code.

A device belongs to one club at a time. Entering another club's code swaps this device's data for that club's (after a confirm); the old club keeps its copy on the server.

The D1 binding lives in `wrangler.jsonc`, not the dashboard; a deploy overwrites bindings added by hand. D1 Time Travel can restore the database to any point in the last 30 days (7 on the free plan).

## Develop

```sh
pnpm install
pnpm dev        # local dev server
pnpm test       # domain tests (scheduling, standings, stats)
pnpm typecheck
pnpm build      # production build + service worker
pnpm icons      # redraw the app icons in public/ (scripts/icons.mjs, needs Playwright's Chromium)
```

## Layout

- `src/domain/`: pure tournament logic, no UI or storage: scheduling, scoring, standings, stats
- `src/data/`: storage. IndexedDB (Dexie) for now; `store.ts` is the only module the UI uses, so a cloud backend can replace it
- `src/data/sync.ts`: club sync. Saves are queued in an outbox and sent a moment later; changes from other devices are polled every few seconds
- `src/pages/`, `src/ui/`: React screens and shared components
- `worker/`: the Cloudflare Worker (`/api/sync`, then static files)

Data lives in the browser, and with a club code also in D1. Settings → Download backup still works.

Deleting never loses anything for good. Each device keeps the last 100 deleted records (its own deletes and those synced from other devices) under Settings → Recently deleted, where Restore puts them back everywhere. D1 also keeps a deleted record's last data, so it can be recovered even when no device still has it:

```sql
SELECT kind, id, json_extract(data, '$.name') AS name, seq FROM club_records WHERE club = 'capgemini' AND deleted = 1 ORDER BY seq DESC;
UPDATE club_records SET deleted = 0, seq = (SELECT MAX(seq) + 1 FROM club_records) WHERE club = 'capgemini' AND kind = 'tournaments' AND id = '<id>';
```
