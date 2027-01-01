import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import SongViewer from './SongViewer';

const SONG = `[Verse 1]
C       G
Hello world, this is a line
Am      F
Second line here
`;

describe('SongViewer chord diagrams', () => {
  beforeEach(() => {
    window.localStorage.clear();
    cleanup();
  });

  it('renders chords as clickable tokens and opens the diagram modal', () => {
    render(<SongViewer songText={SONG} title="Test" artist="Tester" />);
    const cChord = screen.getByRole('button', { name: 'C' });
    fireEvent.click(cChord);

    expect(screen.getByRole('dialog', { name: 'C chord diagram' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'C chord diagram for guitar' })).toBeTruthy();

    fireEvent.click(screen.getByTestId('chord-modal-backdrop'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens the diagram for the chord that was clicked', () => {
    render(<SongViewer songText={SONG} title="Test" artist="Tester" />);
    fireEvent.click(screen.getByRole('button', { name: 'Am' }));
    expect(screen.getByRole('dialog', { name: 'Am chord diagram' })).toBeTruthy();
  });
});
