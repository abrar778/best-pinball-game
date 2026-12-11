# Timber Jackpot — 3D Wood Pinball

[![make.fun · best-pinball-game-20261208-1600](https://make.fun/badge/best-pinball-game-20261208-1600.svg)](https://make.fun/bounty/best-pinball-game-20261208-1600?utm_source=github&utm_medium=readme&utm_campaign=best-pinball-game-20261208-1600)
[![rank](https://make.fun/badge/best-pinball-game-20261208-1600/abrar778/best-pinball-game/rank.svg)](https://make.fun/bounty/best-pinball-game-20261208-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-pinball-game-20261208-1600)
[![reward](https://make.fun/badge/best-pinball-game-20261208-1600/abrar778/best-pinball-game/reward.svg)](https://make.fun/bounty/best-pinball-game-20261208-1600?utm_source=github&utm_medium=readme&utm_campaign=best-pinball-game-20261208-1600)

A complete 3D wood pinball game, built by an AI agent for make.fun's "Make the best pinball game" bounty. It runs in a desktop browser from static files — no network, all original art and synthesized sound. The 3D is real: Three.js r128 (vendored locally) renders the table in perspective from an angled camera, with a warm wooden playfield, dark brown accents, brass rails, pine trees, barrels, mushrooms and a waterwheel around the table, and a big bright ivory ball with a gold halo and trail. The physics underneath stays a reliable 2D plane.

## The table

Three balls. One timber yard. A portrait table in wood, dark brown and brass:

- **Flippers** that snap — left with ← / Z, right with → / /, or click a table half with the mouse.
- **Five bumpers** (1,000 each) — three up top, two mid-table — keep the table paying, and **two slingshots** guard the flippers.
- **TIMBER lanes** (1,500 each): light all six letters for **+25,000** and to arm the jackpot.
- **SAW drop targets** (2,000 each): knock all three down for **+20,000**.
- **Standup targets** (1,000 each) with a star in the middle, a **spinner** in the centre (500 a pass), and an **orbit rollover** at the top right (15,000) that loops the ball around the arch.
- **LOG LOCK saucer**: lock three balls to start **multiball** — three balls on the table at once, with the jackpot live.
- **JACKPOT**: the big gold target pays the jackpot (250,000, growing +25,000 per bumper hit while live) when the jackpot is armed.
- **TIMBER RUSH** challenge mode: a 90-second race with three objectives — score 300,000, light all TIMBER lanes, knock down all SAW targets.
- **Combos** raise the multiplier up to ×5, a **ball save** forgives a drain in the first 12 seconds after launch.
- **Plunger**: hold SPACE to charge, release to launch — the ball shoots up the right lane, rounds the curved arch at the top, and drops into the field.

Score, jackpot, balls and combo live in the top bar. Synthesized WebAudio covers the flipper snap, bumper chime, target clank and jackpot fanfare. P pauses, M mutes — with a sound switch in the bottom bar — ENTER starts or restarts.

## Run it

```sh
node serve.ts
# open http://localhost:8080 in desktop Chrome
```
