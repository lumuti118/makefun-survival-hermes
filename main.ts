// Ashfall Isle — hand-in program (Node 22, standard library only).
//
// What it does, in plain words: it takes the game/ folder and the
// screenshots/ folder sitting beside this file, copies both into the
// output directory, and writes dossier.json there — the summary the
// judge reads, built by the vendored make.fun library from the copied
// files. The grader runs this program twice and both runs must write
// the same bytes; there is no network, no install step, no build step.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for
// /output, so a local check looks like this:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

// The repository root is the folder this file lives in; the output
// directory is the grader's /output, or the local override.
const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Copy first, dossier second: buildDossier reads the copied tree, so
// the dossier always describes exactly the files being handed in.
mkdirSync(outDir, { recursive: true });
cpSync(join(repoRoot, 'game'), join(outDir, 'game'), { recursive: true });
mkdirSync(join(outDir, 'screenshots'), { recursive: true });
if (existsSync(join(repoRoot, 'screenshots'))) {
  cpSync(join(repoRoot, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
}

// The scorer's own caps (reference/gate.json in the kit). Only
// text_max_bytes shapes the dossier's bytes; the rest refuse an entry
// the scorer would refuse anyway — more than 4 screenshots, or one
// over 256 KiB; more than 993 files in game/, or 48 MiB of game files
// in all, or a path under game/ over 1000 bytes.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(outDir, 'dossier.json'), buildDossier(outDir, caps));
} catch (err) {
  if (err instanceof DossierError) {
    // The dossier was refused: say why, in the error's own words, and
    // fail the run so the refusal is visible before anyone submits.
    console.error(`main.ts: no dossier.json written: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
