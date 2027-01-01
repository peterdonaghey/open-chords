#!/usr/bin/env node
// Builds the slim chord-shape data used by the chord diagram modal.
// Source: @tombatossals/chords-db (MIT, https://github.com/tombatossals/chords-db)
// Only the first (easiest) position of each chord is kept, and only common
// suffixes plus slash chords, to keep the bundle small.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const lib = join(root, 'node_modules/@tombatossals/chords-db/lib');

const SUFFIXES = new Set([
  'major', 'minor', '7', 'm7', 'maj7', '6', 'm6', 'dim', 'dim7', 'sus2', 'sus4',
  '7sus4', 'add9', 'madd9', '9', 'm9', 'maj9', '11', '13', 'aug', 'aug7', '7b5',
  '7b9', 'm7b5', 'mmaj7',
]);

function slim(file, out) {
  const src = JSON.parse(readFileSync(join(lib, file), 'utf8'));
  const chords = {};
  for (const [key, list] of Object.entries(src.chords)) {
    for (const entry of list) {
      const suffix = entry.suffix;
      if (!SUFFIXES.has(suffix) && !suffix.includes('/')) continue;
      const pos = entry.positions[0];
      if (!pos) continue;
      // [frets, fingers, baseFret, barres]
      (chords[key] ||= {})[suffix] = [pos.frets, pos.fingers, pos.baseFret, pos.barres || []];
    }
  }
  const result = { strings: src.main.strings, frets: src.main.fretsOnChord, chords };
  mkdirSync(join(root, 'src/data'), { recursive: true });
  writeFileSync(join(root, out), JSON.stringify(result));
  const count = Object.values(chords).reduce((n, s) => n + Object.keys(s).length, 0);
  console.log(out, count, 'chords,', JSON.stringify(result).length, 'bytes');
}

slim('guitar.json', 'src/data/chords.guitar.json');
slim('ukulele.json', 'src/data/chords.ukulele.json');
