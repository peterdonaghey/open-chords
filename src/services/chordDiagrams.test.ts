import { describe, it, expect, beforeEach } from 'vitest';
import {
  getChordDiagram,
  readStoredInstrument,
  storeInstrument,
  INSTRUMENT_STORAGE_KEY,
} from './chordDiagrams';

describe('chord diagram lookup', () => {
  it('finds guitar and ukulele shapes for common open chords', () => {
    const g = getChordDiagram('G', 'guitar');
    expect(g.shape?.frets).toEqual([3, 2, 0, 0, 0, 3]);
    expect(g.strings).toBe(6);

    const u = getChordDiagram('G', 'ukulele');
    expect(u.strings).toBe(4);
    expect(u.shape?.frets.length).toBe(4);
  });

  it('handles minor, seventh and major seventh suffixes', () => {
    expect(getChordDiagram('Am', 'guitar').shape).not.toBeNull();
    expect(getChordDiagram('Am7', 'guitar').shape).not.toBeNull();
    expect(getChordDiagram('Cmaj7', 'guitar').shape).not.toBeNull();
    expect(getChordDiagram('F#m', 'guitar').shape?.frets).toEqual([2, 4, 4, 2, 2, 2]);
    expect(getChordDiagram('C#m7', 'ukulele').shape).not.toBeNull();
  });

  it('resolves slash chords when the dataset has them', () => {
    const res = getChordDiagram('D/F#', 'guitar');
    expect(res.shape).not.toBeNull();
    expect(res.matched).toBe('D/F#');
    expect(getChordDiagram('G/B', 'guitar').shape).not.toBeNull();
    expect(getChordDiagram('C/E', 'guitar').shape).not.toBeNull();
  });

  it('falls back to a simpler shape when the exact voicing is unknown', () => {
    const add11 = getChordDiagram('Dadd11', 'guitar');
    expect(add11.shape).not.toBeNull();
    expect(add11.matched).toBe('Dadd9');

    const c5 = getChordDiagram('C5', 'guitar');
    expect(c5.shape).not.toBeNull();
    expect(c5.matched).toBe('Cadd9');

    expect(getChordDiagram('Em/B', 'guitar').shape).not.toBeNull();
  });

  it('returns no shape for nonsense input', () => {
    const bogus = getChordDiagram('Hm7', 'guitar');
    expect(bogus.shape).toBeNull();
    expect(bogus.matched).toBeNull();
    expect(getChordDiagram('', 'ukulele').shape).toBeNull();
  });
});

describe('instrument preference', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('defaults to guitar', () => {
    expect(readStoredInstrument()).toBe('guitar');
  });

  it('stores and reads the chosen instrument', () => {
    storeInstrument('ukulele');
    expect(window.localStorage.getItem(INSTRUMENT_STORAGE_KEY)).toBe('ukulele');
    expect(readStoredInstrument()).toBe('ukulele');
    storeInstrument('guitar');
    expect(readStoredInstrument()).toBe('guitar');
  });

  it('treats unknown stored values as guitar', () => {
    window.localStorage.setItem(INSTRUMENT_STORAGE_KEY, 'banjo');
    expect(readStoredInstrument()).toBe('guitar');
  });
});
