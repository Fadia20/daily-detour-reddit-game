# 🧭 Daily Detour

**A bite-sized daily trail puzzle for Reddit, built on Devvit Web.**
Entry for Reddit's *Game of the Day* Hackathon on Devpost.

Every day at midnight UTC a brand-new trail opens — and it's the *same*
trail for every player in the world. Hike from the trailhead 🏕️ to the
flag 🚩, collect all 3 gems 💎 on the way, dodge the rocks 🪨, and try to
match **par**: the mathematically optimal number of moves.

## How to play

1. Tap **"Start today's hike"** in the post.
2. Tap a glowing tile next to your hiker 🥾 (or use the arrow keys / WASD
   on desktop) to move one step. Rocks are impassable.
3. Stepping back onto your previous tile undoes a step — no dead ends, no
   frustration.
4. Collect all **3 gems**, then step on the flag to finish.
5. Scoring: finish in **par or fewer moves = ⭐⭐⭐**, within 1.5× par =
   ⭐⭐, any finish = ⭐.
6. Your result is recorded once per day. Keep your **daily streak 🔥**
   alive, then copy your result line (e.g. `Daily Detour #28 ⭐⭐⭐
   🧭💎💎💎 17 moves — streak 🔥6`) into the comments and compare trails
   with the community.
7. Done for today? **Practice trails** (endless random boards) are one tap
   away on the result card. Weekend dailies are bigger 7×7 "expeditions";
   weekday trails are 6×6.

## Why it's fair

The board generator (`src/shared/detour.ts`) is deterministic — the UTC
date *is* the seed — and a board is only accepted after a state-space
solver proves it can be completed and computes the true optimal route.
Unit tests verify solvability and fairness for every day of the
submission and judging window. No unwinnable days, ever.

## Features

- **One shared daily puzzle** worldwide (new board at 00:00 UTC)
- **Streaks & personal records** per Reddit account (server-side, Redis)
- **Community stats** on the result card: how many hikers summited today
  and what share of them made par
- **Comment-ready result lines** designed for the post's comment thread
- **Practice mode** for unlimited play after the daily attempt
- Contextual onboarding hints — no instruction walls

## Tech

- Devvit Web (`@devvit/web` 0.15.4), React 19 + Tailwind CSS 4 client
  (inline splash view + expanded game view)
- Hono server on Devvit's runtime; Redis for streaks and daily community
  counters; the server recomputes stars from the deterministic board
  instead of trusting client-reported scores
- TypeScript throughout; puzzle engine covered by `node:test` unit tests

## Develop

```sh
npm install
npm run test:unit   # puzzle-engine tests (in tests/)
npm run test:types  # TypeScript check
npm run build       # production build via Vite
npm run dev         # devvit playtest (requires a Devvit account + app registration)
```

The app name/slug in `devvit.json` is `daily-detour`. Upload with
`npx devvit upload` when playtesting is done — for the hackathon the app
is intentionally **not** submitted for publishing.

## License

BSD-3-Clause (see LICENSE).
