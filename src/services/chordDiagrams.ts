/**
 * Chord diagram lookup + instrument preference.
 *
 * Shape data comes from @tombatossals/chords-db (MIT) pruned by
 * scripts/build-chord-data.mjs into src/data/chords.*.json.
 */
import guitarData from '../data/chords.guitar.json';
import ukuleleData from '../data/chords.ukulele.json';

export type Instrument = 'guitar' | 'ukulele';

export interface ChordShape {
  /** Per string, low to high: -1 mute, 0 open, n fret (relative to baseFret when baseFret > 1) */
  frets: number[];
  fingers: number[];
  baseFret: number;
  barres: number[];
}

export interface ChordDiagramResult {
  shape: ChordShape | null;
  /** Name of the shape actually drawn (differs from the requested chord on fallbacks) */
  matched: string | null;
  strings: number;
  fretsOnChord: number;
}

export const INSTRUMENT_STORAGE_KEY = 'open-chords:chord-instrument';

type InstrumentData = {
  strings: number;
  frets: number;
  chords: Record<string, Record<string, [number[], number[], number, number[]]>>;
};

const DATA: Record<Instrument, InstrumentData> = {
  guitar: guitarData as unknown as InstrumentData,
  ukulele: ukuleleData as unknown as InstrumentData,
};

// The guitar dataset names its sharp roots "Csharp"/"Fsharp" while the
// ukulele dataset uses "Db"/"Gb" — each instrument maps its own keys.
const GUITAR_ROOT_KEYS: Record<string, string> = {
  C: 'C', 'C#': 'Csharp', Db: 'Csharp', D: 'D', 'D#': 'Eb', Eb: 'Eb', E: 'E', Fb: 'E',
  'E#': 'F', F: 'F', 'F#': 'Fsharp', Gb: 'Fsharp', G: 'G', 'G#': 'Ab', Ab: 'Ab',
  A: 'A', 'A#': 'Bb', Bb: 'Bb', B: 'B', Cb: 'B', 'B#': 'C',
};

const FLAT_ROOT_KEYS: Record<string, string> = {
  C: 'C', 'C#': 'Db', Db: 'Db', D: 'D', 'D#': 'Eb', Eb: 'Eb', E: 'E', Fb: 'E',
  'E#': 'F', F: 'F', 'F#': 'Gb', Gb: 'Gb', G: 'G', 'G#': 'Ab', Ab: 'Ab',
  A: 'A', 'A#': 'Bb', Bb: 'Bb', B: 'B', Cb: 'B', 'B#': 'C',
};

const DISPLAY_ROOT: Record<string, string> = {
  C: 'C', Csharp: 'C#', Db: 'C#', D: 'D', Eb: 'Eb', E: 'E', F: 'F', Fsharp: 'F#',
  Gb: 'F#', G: 'G', Ab: 'Ab', A: 'A', Bb: 'Bb', B: 'B',
};

const SUFFIX_ALIASES: Record<string, string> = {
  '': 'major', maj: 'major', m: 'minor', min: 'minor', '-': 'minor', M: 'major',
};

function parseChord(name: string): { root: string; suffix: string } | null {
  const match = /^([A-G][#b]?)(.*)$/.exec(name.trim());
  if (!match) return null;
  return { root: match[1], suffix: match[2].trim() };
}

function displayName(key: string, suffix: string): string {
  const root = DISPLAY_ROOT[key] ?? key;
  if (suffix === 'major') return root;
  if (suffix === 'minor') return `${root}m`;
  return `${root}${suffix}`;
}

/** Candidate (key, suffix) pairs to try, most specific first. */
function candidates(root: string, rawSuffix: string, instrument: Instrument): Array<[string, string]> {
  const rootMap = instrument === 'guitar' ? GUITAR_ROOT_KEYS : FLAT_ROOT_KEYS;
  const key = rootMap[root];
  if (!key) return [];
  const suffix = SUFFIX_ALIASES[rawSuffix] ?? rawSuffix;
  const out: Array<[string, string]> = [];

  if (suffix.includes('/')) {
    const [baseRaw, bass] = suffix.split('/', 2);
    const base = SUFFIX_ALIASES[baseRaw] ?? baseRaw;
    out.push([key, (base === 'major' ? '' : base === 'minor' ? 'm' : base) + '/' + bass]);
    out.push([key, base]);
    out.push([key, `m/${bass}`]);
  } else {
    out.push([key, suffix]);
  }

  // Modifiers the dataset doesn't carry: drop them and try sensible relatives.
  if (suffix === 'add11' || suffix === '5') out.push([key, 'add9'], [key, 'sus4'], [key, 'major']);
  if (suffix.startsWith('maj')) out.push([key, 'maj7']);
  if (suffix.startsWith('m') && suffix !== 'major' && suffix !== 'maj7') out.push([key, 'minor']);
  if (suffix.startsWith('sus')) out.push([key, 'sus4']);
  if (suffix.includes('7')) out.push([key, '7']);
  out.push([key, 'major'], [key, 'minor']);
  return out;
}

/** Look up a chord shape for an instrument. Returns nulls when unknown. */
export function getChordDiagram(chordName: string, instrument: Instrument): ChordDiagramResult {
  const data = DATA[instrument];
  const parsed = parseChord(chordName);
  if (!parsed) return { shape: null, matched: null, strings: data.strings, fretsOnChord: data.frets };

  for (const [key, suffix] of candidates(parsed.root, parsed.suffix, instrument)) {
    const entry = data.chords[key]?.[suffix];
    if (!entry) continue;
    const [frets, fingers, baseFret, barres] = entry;
    return {
      shape: { frets, fingers, baseFret, barres },
      matched: displayName(key, suffix),
      strings: data.strings,
      fretsOnChord: data.frets,
    };
  }
  return { shape: null, matched: null, strings: data.strings, fretsOnChord: data.frets };
}

export function readStoredInstrument(): Instrument {
  try {
    const raw = window.localStorage.getItem(INSTRUMENT_STORAGE_KEY);
    return raw === 'ukulele' ? 'ukulele' : 'guitar';
  } catch {
    return 'guitar';
  }
}

export function storeInstrument(instrument: Instrument): void {
  try {
    window.localStorage.setItem(INSTRUMENT_STORAGE_KEY, instrument);
  } catch {
    /* storage unavailable */
  }
}
