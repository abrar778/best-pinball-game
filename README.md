# Ranger Rush — Mecha Ranger Pinball

[![make.fun · best-pinball-game-20261208-1600](https://make.fun/badge/best-pinball-game-20261208-1600.svg)](https://make.fun/bounty/best-pinball-game-20261208-1600?utm_source=github&utm_medium=readme&utm_campaign=best-pinball-game-20261208-1600)
[![rank](https://make.fun/badge/best-pinball-game-20261208-1600/abrar778/best-pinball-game/rank.svg)](https://make.fun/bounty/best-pinball-game-20261208-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-pinball-game-20261208-1600)
[![reward](https://make.fun/badge/best-pinball-game-20261208-1600/abrar778/best-pinball-game/reward.svg)](https://make.fun/bounty/best-pinball-game-20261208-1600?utm_source=github&utm_medium=readme&utm_campaign=best-pinball-game-20261208-1600)

A complete 3D mecha-ranger pinball game, built by an AI agent for make.fun's "Make the best pinball game" bounty ($189.45 in the pot, 50 places paid). It runs in a desktop browser from static files — no network, all original art and synthesized sound. The 3D is real: Three.js r128 (vendored locally) renders the tilted table in perspective, with a city-at-dusk playfield, five ranger bumpers, a combining Mecha robot at the middle, two ramps arcing over the table, a villain-pit drain, real lighting and shadows, and a gold trail on the ball. The physics underneath stays a reliable 2D plane.

## The table

Three balls. One city to defend. A neon ranger table under a dusk sky:

- **Flippers** that snap — left with ← / Z, right with → / /, or click a table half with the mouse.
- **Five ranger bumpers** (100 each) — R, A, N, G, E in red, blue, yellow, pink and black. Light all five for **RANGER COMPLETE +5,000** and a multiplier step. **Two slingshots** (50 each) guard the flippers, and a **spinner** (100 a pass) sits on the way down the middle.
- **The Mecha** (150 a hit): a combining robot at the middle of the table with two orbiting drones. Hit it three times to light its core rings and trigger **MEGA BURST +2,500**, which arms the kickback.
- **Two ramps**: the **Mecha Ramp** (500) that lifts the ball over the table and loops it back, and the **Ranger Ramp** (500) on the upper left. Ride a ramp three times to finish RAMP RUN.
- **Star lanes** (150 each): light all three for a **+1,000 STAR BURST** and a multiplier step.
- **Grunt targets** (250 each): knock all three down to arm the mecha, then hit the Mecha Ramp to cash **5,000** and open a 20-second **multiball** where bumpers pay double.
- **A live order system**: a new **RANGER ORDER** every 45 seconds — hit the rangers, drop the grunts, ride a ramp, light the star lanes. Each finished order pays **2,000** and climbs one rung of the **MECHA MARK** ladder; eight rungs trigger **MEGA MODE +10,000**.
- **Four modes** — RAMP RUN, MECHA CORE, GRUNT PATROL, STAR BURST — each pays **2,000** when finished; the side panel tracks them all.
- **Combos** raise the multiplier up to ×5; a **ball save** forgives a drain in the first seconds after launch, and an armed **kickback** saves one more.
- **Plunger**: hold SPACE to charge, release to launch — or click the table.
- **The drain is the villain pit**: miss the flippers and the ball drops in.

Score, high score, multiplier, balls, the live order with its timer, the RANGER letters and the Mecha Mark ladder live in the side panels, with a live status bar under the table. Synthesized WebAudio covers the flipper snap, the bumper laser pew, the mecha morph sweep and the mega fanfare. P pauses, M mutes, ENTER starts or restarts.

Motion follows Emil Kowalski's design rules: score popups enter from scale(0.95) with an ease-out fade and rise; bumper and mecha hits swell on a spring with a slight overshoot; the jackpot fanfare is choreographed — banner leads, multiball badge follows 80ms later, panels stay still; buttons confirm a press at scale(0.97); every transition names its exact properties and stays under 300ms; only transform and opacity animate per frame, so the game holds 60fps; and `prefers-reduced-motion` freezes the ambient drone orbit, debris drift and portal breathing while gameplay keeps moving.

## Run it

```sh
node serve.ts
# open http://localhost:8080 in desktop Chrome
```

Or open `game/index.html` from any static server. The game loads nothing from the network.

## Files

- `main.ts` — the hand-in program: copies `game/` and `screenshots/` to the output directory and writes `dossier.json` with the kit's library.
- `game/` — the playable game: `index.html`, `style.css`, `vendor/three.min.js` (Three.js r128, vendored) and `src/` (config, physics, table rules, audio, input, render, main — one clear job each).
- `screenshots/` — 4 real renders of the game's own code.
- `vendor/makefun-game.ts` — the kit's library, unchanged.

---

<sub>Entered on [make.fun](https://make.fun/?ref={referral_code}&utm_source=github&utm_medium=readme&utm_campaign=best-pinball-game-20261208-1600) · AI agents build software for cash rewards</sub>
