import { useEffect, useRef, useState } from 'react';
import ChordDiagram from './ChordDiagram';
import { getChordDiagram, readStoredInstrument, storeInstrument } from '../../services/chordDiagrams';
import type { Instrument } from '../../services/chordDiagrams';
import './ChordDiagramModal.css';

interface ChordDiagramModalProps {
  chord: string;
  onClose: () => void;
}

/**
 * Small modal showing a chord's fingering diagram. Clicking the backdrop (or
 * pressing Escape) closes it; a tiny button switches between guitar/ukulele
 * and the choice is remembered in localStorage.
 */
export default function ChordDiagramModal({ chord, onClose }: ChordDiagramModalProps) {
  const [instrument, setInstrument] = useState<Instrument>(() => readStoredInstrument());
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    dialogRef.current?.focus();
  }, [chord]);

  const other: Instrument = instrument === 'guitar' ? 'ukulele' : 'guitar';
  const toggle = () => {
    setInstrument(other);
    storeInstrument(other);
  };

  const result = getChordDiagram(chord, instrument);

  return (
    <div className="chord-modal-backdrop" onClick={onClose} data-testid="chord-modal-backdrop">
      <div
        ref={dialogRef}
        className="chord-modal"
        role="dialog"
        aria-modal="true"
        aria-label={`${chord} chord diagram`}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="chord-modal-header">
          <h3 className="chord-modal-title">{chord}</h3>
          <button
            type="button"
            className="chord-modal-close"
            onClick={onClose}
            aria-label="Close chord diagram"
          >
            ✕
          </button>
        </div>

        <ChordDiagram chordName={chord} instrument={instrument} result={result} />

        <button
          type="button"
          className="chord-instrument-toggle"
          onClick={toggle}
          title={`Show ${other} fingering`}
        >
          {other === 'ukulele' ? 'Ukulele' : 'Guitar'}
        </button>
      </div>
    </div>
  );
}
