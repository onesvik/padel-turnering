# Padel Night

A phone-first web app for running padel tournaments. Install it from the browser ("Add to Home Screen") and it works offline courtside.

- **Formats:** Americano, Mexicano, fixed teams round robin, groups + knockout
- **Scoring:** points or games (total or first to N), sets (best of 1/3/5), or time-based with a round clock
- **Mid-tournament changes:** add, remove or rename players; add, rename, substitute or withdraw teams (walkovers are awarded automatically)
- **Players:** saved profiles with photo, nickname and playing hand
- **Stats:** per-player win rate, form, trend, best partner, toughest opponent, head-to-head, all-time leaderboard

Americano and Mexicano rank by average points per match, so players who sit out or join late aren't penalised.

## Develop

```sh
pnpm install
pnpm dev        # local dev server
pnpm test       # domain tests (scheduling, standings, stats)
pnpm typecheck
pnpm build      # production build + service worker
```

## Layout

- `src/domain/`: pure tournament logic, no UI or storage: scheduling, scoring, standings, stats
- `src/data/`: storage. IndexedDB (Dexie) for now; `store.ts` is the only module the UI uses, so a cloud backend can replace it
- `src/pages/`, `src/ui/`: React screens and shared components

Data lives in the browser for now. Use Settings → Download backup to keep a copy.
