import type { ChordDiagramResult, Instrument } from '../../services/chordDiagrams';
import './ChordDiagram.css';

interface ChordDiagramProps {
  chordName: string;
  instrument: Instrument;
  result: ChordDiagramResult;
}

const FRET_ROWS_MIN = 4;
const STRING_GAP = 18;
const FRET_GAP = 22;
const PAD_LEFT = 22;
const PAD_RIGHT = 10;
const PAD_TOP = 30;
const PAD_BOTTOM = 10;

/** SVG fretboard diagram for a single chord shape. */
export default function ChordDiagram({ chordName, instrument, result }: ChordDiagramProps) {
  const { shape, strings, matched } = result;
  if (!shape) {
    return (
      <div className="chord-diagram chord-diagram-missing">
        <p>No diagram for <strong>{chordName}</strong> on {instrument} yet.</p>
      </div>
    );
  }

  const { frets, fingers, baseFret, barres } = shape;
  const positive = frets.filter((f) => f > 0);
  const maxFret = positive.length ? Math.max(...positive) : 1;
  const rows = Math.min(6, Math.max(FRET_ROWS_MIN, maxFret));
  const width = PAD_LEFT + (strings - 1) * STRING_GAP + PAD_RIGHT;
  const height = PAD_TOP + rows * FRET_GAP + PAD_BOTTOM;
  const xOf = (stringIndex: number) => PAD_LEFT + stringIndex * STRING_GAP;
  const yOfRow = (row: number) => PAD_TOP + (row - 0.5) * FRET_GAP;
  const gridTop = PAD_TOP;

  return (
    <div className="chord-diagram" data-instrument={instrument}>
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`${chordName} chord diagram for ${instrument}`}
      >
        {/* fret rows */}
        {Array.from({ length: rows + 1 }, (_, i) => (
          <line
            key={`fret-${i}`}
            x1={PAD_LEFT}
            x2={PAD_LEFT + (strings - 1) * STRING_GAP}
            y1={gridTop + i * FRET_GAP}
            y2={gridTop + i * FRET_GAP}
            className={i === 0 && baseFret === 1 ? 'chord-nut' : 'chord-fret'}
          />
        ))}

        {/* strings */}
        {Array.from({ length: strings }, (_, i) => (
          <line
            key={`string-${i}`}
            x1={xOf(i)}
            x2={xOf(i)}
            y1={gridTop}
            y2={gridTop + rows * FRET_GAP}
            className="chord-string"
          />
        ))}

        {/* base fret indicator when the shape sits up the neck */}
        {baseFret > 1 && (
          <text x={PAD_LEFT - 6} y={yOfRow(1) + 4} textAnchor="end" className="chord-fret-label">
            {baseFret}
          </text>
        )}

        {/* open / muted markers */}
        {frets.map((f, i) => {
          if (f > 0) return null;
          return (
            <text
              key={`marker-${i}`}
              x={xOf(i)}
              y={gridTop - 9}
              textAnchor="middle"
              className="chord-marker"
            >
              {f === 0 ? '○' : '×'}
            </text>
          );
        })}

        {/* barres */}
        {(barres || []).map((barre, idx) => {
          const indexes = frets
            .map((f, i) => (f === barre ? i : -1))
            .filter((i) => i >= 0);
          if (indexes.length < 2) return null;
          const first = Math.min(...indexes);
          const last = Math.max(...indexes);
          return (
            <line
              key={`barre-${idx}`}
              x1={xOf(first)}
              x2={xOf(last)}
              y1={yOfRow(barre)}
              y2={yOfRow(barre)}
              className="chord-barre"
            />
          );
        })}

        {/* fretted dots with finger numbers */}
        {frets.map((f, i) => {
          if (f <= 0) return null;
          const barre = (barres || []).includes(f);
          const barreIndexes = barre
            ? frets.map((v, idx) => (v === f ? idx : -1)).filter((idx) => idx >= 0)
            : [];
          const barreFirst = barreIndexes.length ? Math.min(...barreIndexes) : -1;
          const finger = fingers?.[i] ?? 0;
          return (
            <g key={`dot-${i}`}>
              {!barre && <circle cx={xOf(i)} cy={yOfRow(f)} r={6.5} className="chord-dot" />}
              {finger > 0 && (!barre || i === barreFirst) && (
                <text
                  x={xOf(i)}
                  y={yOfRow(f) + 3}
                  textAnchor="middle"
                  className="chord-finger"
                >
                  {finger}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {matched && matched !== chordName && (
        <p className="chord-diagram-note">Showing {matched}</p>
      )}
    </div>
  );
}
