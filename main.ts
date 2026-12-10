// Mahogany Royale — Midnight Gala, the make.fun entry for
// "Make the best pinball game" (competition best-pinball-game-20261208-1600).
//
// A tall 3D grand-hall pinball table in mahogany, brass and gold — five
// brass-royal bumpers, four brass bumpers, a great spinning Grand Wheel
// centerpiece with orbiting brass orbs, a Grand Ramp and a Royal Ramp,
// two spinners, star lanes, rollover lanes, gilt targets on both walls,
// a brass-rimmed cellar drain, four modes, a live order system with a
// 45s timer, a Royal Mark ladder, a kickback — and the GALA HOUR: every
// 45 seconds the hall lights up for 15 seconds of double points. Played
// in a desktop browser from static files, no network, all original art
// and synthesized sound. The 3D is real: Three.js r128, vendored as
// game/vendor/three.min.js, renders the tilted table in perspective with
// lighting, shadows and a glowing gold trail on the ball, while the
// physics stays a reliable 2D plane underneath. The whole table speaks
// one warm visual language — mahogany, brass, gold, amber — so the game
// reads premium in a still, with the bright chrome-gold ball always
// easy to find.
// Motion follows Emil Kowalski's rules: ease-out entrances from
// scale(0.95) never scale(0), springy bumper swells, a choreographed
// jackpot fanfare, press states, transform/opacity only so the game
// holds 60fps, and reduced-motion support throughout.
//
// This program is the hand-in. It copies the game and the screenshots from
// beside this file into the output directory and writes the dossier there,
// the summary the judge reads, using the kit's make.fun library. It runs on
// Node 22 with the standard library only, and it runs twice in the grader,
// so it writes the same bytes both times.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output; without
// it the program writes to /output.

import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

// ---------------------------------------------------------------------------
// The entry and where it goes
// ---------------------------------------------------------------------------

// This file lives at the root of the entry: game/ and screenshots/ sit
// beside it, and the claim file names the wallet the prize would go to.
const entryRoot = fileURLToPath(new URL('.', import.meta.url));
const outputRoot = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const GAME_NAME = 'Mahogany Royale — Midnight Gala';
const COMPETITION = 'best-pinball-game-20261208-1600';

// ---------------------------------------------------------------------------
// The scorer's caps for this competition
// ---------------------------------------------------------------------------

// The dossier text cap shapes the bytes the judge reads; the rest are the
// refusals the scorer would hand the entry if it broke them.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

const SHOTS_MIN = 3;
const SHOTS_MAX = caps.screenshots?.max ?? DOSSIER_MAX_IMAGES;

// ---------------------------------------------------------------------------
// Small file helpers
// ---------------------------------------------------------------------------

// Every file under a directory, paths relative to that directory, sorted.
function filesUnder(dir: string, base: string = dir): string[] {
  const found: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) found.push(...filesUnder(full, base));
    else found.push(full.slice(base.length + 1));
  }
  return found.sort();
}

// Files and bytes of a tree, for the summary line at the end.
function measureTree(dir: string): { files: number; bytes: number } {
  let files = 0;
  let bytes = 0;
  for (const rel of filesUnder(dir)) {
    files += 1;
    bytes += statSync(join(dir, rel)).size;
  }
  return { files, bytes };
}

// The screenshot images, by name, skipping dotfiles.
function imageNames(dir: string): string[] {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) return [];
  return readdirSync(dir)
    .filter((name) => !name.startsWith('.'))
    .filter((name) => lstatSync(join(dir, name)).isFile())
    .sort();
}

// ---------------------------------------------------------------------------
// Pre-flight: refuse to hand in an entry that is not complete
// ---------------------------------------------------------------------------

// An incomplete entry wastes a grading run, so fail fast here with a plain
// message: the game needs its index page, 3 or 4 real screenshots, the
// kit's library untouched, and the wallet claim beside main.ts.
function preflight(): { shots: string[] } {
  const indexPage = join(entryRoot, 'game', 'index.html');
  if (!existsSync(indexPage) || !statSync(indexPage).isFile()) {
    console.error(`${GAME_NAME}: will not hand in: no game/index.html beside main.ts (looked at ${indexPage})`);
    process.exit(1);
  }

  const library = join(entryRoot, 'vendor', 'makefun-game.ts');
  if (!existsSync(library) || !statSync(library).isFile()) {
    console.error(`${GAME_NAME}: will not hand in: vendor/makefun-game.ts is missing (looked at ${library})`);
    process.exit(1);
  }

  // The 3D engine is vendored too: Three.js r128 as game/vendor/three.min.js.
  // A *.min.js file is listed as vendored by the dossier and never shown
  // as the entry's own source, which is why the library ships minified.
  const engine = join(entryRoot, 'game', 'vendor', 'three.min.js');
  if (!existsSync(engine) || !statSync(engine).isFile()) {
    console.error(`${GAME_NAME}: will not hand in: game/vendor/three.min.js is missing (looked at ${engine})`);
    process.exit(1);
  }

  const claim = join(entryRoot, '.makefun', 'owner.json');
  if (!existsSync(claim) || !statSync(claim).isFile()) {
    console.error(`${GAME_NAME}: will not hand in: .makefun/owner.json is missing (looked at ${claim})`);
    process.exit(1);
  }
  const claimText = readFileSync(claim, 'utf8');
  if (!/"wallet"\s*:\s*"0x[0-9a-fA-F]+"/.test(claimText) && !/"wallet"\s*:\s*"[1-9A-HJ-NP-Za-km-z]{32,}"/.test(claimText)) {
    console.error(`${GAME_NAME}: will not hand in: .makefun/owner.json names no wallet`);
    process.exit(1);
  }

  const shots = imageNames(join(entryRoot, 'screenshots'));
  if (shots.length < SHOTS_MIN || shots.length > SHOTS_MAX) {
    console.error(
      `${GAME_NAME}: will not hand in: screenshots/ holds ${shots.length} image(s), ` +
        `an entry hands in ${SHOTS_MIN} to ${SHOTS_MAX}`,
    );
    process.exit(1);
  }
  return { shots };
}

// ---------------------------------------------------------------------------
// Cap audit: every refusal at once, when the library stops at its first
// ---------------------------------------------------------------------------

// buildDossier stops at its first refusal, so when it refuses, walk the
// output again and list every broken cap, each with the path and the cap
// it is over. A local run is where this list is read first.
function auditOutput(dir: string): string[] {
  const problems: string[] = [];
  const gameDir = join(dir, 'game');
  const gameFiles = filesUnder(gameDir);
  let gameBytes = 0;
  let entries = gameFiles.length;
  for (const rel of gameFiles) {
    gameBytes += statSync(join(gameDir, rel)).size;
    const pathBytes = Buffer.byteLength(rel, 'utf8');
    if (pathBytes > (caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES)) {
      problems.push(`game/${rel}: path is ${pathBytes} UTF-8 bytes, over game_path_max_bytes ${caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES}`);
    }
  }
  const countDirs = (d: string): number => {
    let n = 1;
    for (const name of readdirSync(d)) {
      const full = join(d, name);
      if (statSync(full).isDirectory()) n += countDirs(full);
    }
    return n;
  };
  entries += countDirs(gameDir) - 1;
  if (entries > (caps.game_max_files ?? Infinity)) {
    problems.push(`game/: ${entries} files and directories, over game_max_files ${caps.game_max_files}`);
  }
  if (gameBytes > (caps.game_max_bytes ?? Infinity)) {
    problems.push(`game/: ${gameBytes} bytes, over game_max_bytes ${caps.game_max_bytes}`);
  }
  const indexBytes = statSync(join(gameDir, 'index.html')).size;
  if (indexBytes > INDEX_HTML_MAX_BYTES) {
    problems.push(`game/index.html: ${indexBytes} bytes, over INDEX_HTML_MAX_BYTES ${INDEX_HTML_MAX_BYTES}`);
  }
  const shotsDir = join(dir, 'screenshots');
  const shots = imageNames(shotsDir);
  if (shots.length > SHOTS_MAX) {
    problems.push(`screenshots/: ${shots.length} images, over screenshots.max ${SHOTS_MAX}`);
  }
  for (const name of shots) {
    const size = statSync(join(shotsDir, name)).size;
    if (size > (caps.screenshots?.max_bytes ?? Infinity)) {
      problems.push(`screenshots/${name}: ${size} bytes, over screenshots.max_bytes ${caps.screenshots?.max_bytes}`);
    }
  }
  return problems;
}

// ---------------------------------------------------------------------------
// Hand the entry in
// ---------------------------------------------------------------------------

const { shots } = preflight();

mkdirSync(outputRoot, { recursive: true });
cpSync(join(entryRoot, 'game'), join(outputRoot, 'game'), { recursive: true });
const shotsSource = join(entryRoot, 'screenshots');
mkdirSync(join(outputRoot, 'screenshots'), { recursive: true });
cpSync(shotsSource, join(outputRoot, 'screenshots'), { recursive: true });

let dossier: Uint8Array;
try {
  dossier = buildDossier(outputRoot, caps);
} catch (err) {
  if (err instanceof DossierError) {
    // The library stopped at its first refusal; list them all, then fail.
    console.error(`${GAME_NAME}: dossier refused (${err.message}):`);
    for (const problem of auditOutput(outputRoot)) console.error(`  ${problem}`);
    process.exitCode = 1;
    throw err;
  }
  throw err;
}

writeFileSync(join(outputRoot, 'dossier.json'), dossier);

// ---------------------------------------------------------------------------
// Summary: what went in, and whether it fits
// ---------------------------------------------------------------------------

const gameCount = measureTree(join(outputRoot, 'game'));
const dossierBytes = readFileSync(join(outputRoot, 'dossier.json')).length;
const dossierOk = dossierBytes <= DOSSIER_MAX_BYTES;
console.log(
  `${GAME_NAME} (${COMPETITION}) handed in: dossier.json ${dossierBytes} bytes ` +
    `(cap ${DOSSIER_MAX_BYTES}, ${dossierOk ? 'fits' : 'OVER CAP'}), ` +
    `${gameCount.files} game files (${gameCount.bytes} bytes) and ${shots.length} screenshots copied to ${outputRoot}.`,
);
if (!dossierOk) process.exitCode = 1;
