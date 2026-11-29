// Skyfall Isles — hand-in program (Node 22, standard library only).
//
// Copies game/ and screenshots/ from this repository to the output directory
// (MAKEFUN_OUTPUT_DIR, or the path given as argv) and writes dossier.json with
// buildDossier from the vendored make.fun library. The copy is rebuilt from
// scratch each run, so running twice produces byte-identical output.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//   node main.ts /output
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const out = resolve(process.argv[2] ?? process.env.MAKEFUN_OUTPUT_DIR ?? '/output');
const gameDir = join(here, 'game');
const shotsDir = join(here, 'screenshots');

// The scorer's caps (gate.json): only text_max_bytes shapes the bytes, the rest
// refuse an entry the scorer would refuse.
const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyTree(from, to) {
  rmSync(to, { recursive: true, force: true });
  cpSync(from, to, { recursive: true });
}

if (!existsSync(gameDir)) {
  console.error(`main.ts: no game/ directory beside main.ts (looked in ${gameDir})`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
copyTree(gameDir, join(out, 'game'));

const shotsOut = join(out, 'screenshots');
rmSync(shotsOut, { recursive: true, force: true });

if (existsSync(shotsDir)) {
  const images = readdirSync(shotsDir).filter((name) => !name.startsWith('.'));
  if (images.length > 0) {
    mkdirSync(shotsOut, { recursive: true });
    cpSync(shotsDir, shotsOut, { recursive: true });
  }
}

const dossierPath = join(out, 'dossier.json');
try {
  writeFileSync(dossierPath, buildDossier(out, CAPS));
} catch (error) {
  // buildDossier refuses an entry with no screenshots: the competition hands in
  // 3 or 4 renders of the game. Say so plainly rather than writing a dossier
  // the gate would reject anyway.
  rmSync(dossierPath, { force: true });
  console.error(`main.ts: dossier.json not written — ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}

const dossier = JSON.parse(readFileSync(dossierPath, 'utf8'));
console.log(`wrote ${dossierPath} (${readFileSync(dossierPath).length} bytes, ${dossier.images.length} screenshot(s))`);
