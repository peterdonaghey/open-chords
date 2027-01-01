import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import ChordDiagramModal from './ChordDiagramModal';
import { INSTRUMENT_STORAGE_KEY } from '../../services/chordDiagrams';

describe('ChordDiagramModal', () => {
  beforeEach(() => {
    window.localStorage.clear();
    cleanup();
  });

  it('shows the chord name and a guitar diagram by default', () => {
    render(<ChordDiagramModal chord="C" onClose={() => {}} />);
    expect(screen.getByRole('dialog', { name: 'C chord diagram' })).toBeTruthy();
    expect(screen.getByText('C')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'C chord diagram for guitar' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ukulele' })).toBeTruthy();
  });

  it('toggles to ukulele, updates the button label and remembers the choice', () => {
    render(<ChordDiagramModal chord="C" onClose={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Ukulele' }));

    expect(screen.getByRole('img', { name: 'C chord diagram for ukulele' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Guitar' })).toBeTruthy();
    expect(window.localStorage.getItem(INSTRUMENT_STORAGE_KEY)).toBe('ukulele');

    fireEvent.click(screen.getByRole('button', { name: 'Guitar' }));
    expect(screen.getByRole('img', { name: 'C chord diagram for guitar' })).toBeTruthy();
    expect(window.localStorage.getItem(INSTRUMENT_STORAGE_KEY)).toBe('guitar');
  });

  it('starts in the remembered instrument', () => {
    window.localStorage.setItem(INSTRUMENT_STORAGE_KEY, 'ukulele');
    render(<ChordDiagramModal chord="G" onClose={() => {}} />);
    expect(screen.getByRole('img', { name: 'G chord diagram for ukulele' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Guitar' })).toBeTruthy();
  });

  it('closes on backdrop click, close button and Escape but not on card clicks', () => {
    const onClose = vi.fn();
    render(<ChordDiagramModal chord="G" onClose={onClose} />);
    fireEvent.click(screen.getByRole('dialog'));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('chord-modal-backdrop'));
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Close chord diagram' }));
    expect(onClose).toHaveBeenCalledTimes(2);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('shows a friendly message for an unknown chord', () => {
    render(<ChordDiagramModal chord="Hm7" onClose={() => {}} />);
    expect(screen.getByText(/No diagram for/)).toBeTruthy();
  });
});
