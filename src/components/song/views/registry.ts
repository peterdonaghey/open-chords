import type { ComponentType } from 'react';
import CardsView, { type SongViewProps } from './CardsView';
import ListView from './ListView';

export type SongViewId = 'cards' | 'list';

export interface SongViewDefinition {
  id: SongViewId;
  label: string;
  icon: string;
  component: ComponentType<SongViewProps>;
}

/**
 * Registry of main-page song views.
 * To add a new view: write a component matching SongViewProps and append it here.
 */
export const SONG_VIEWS: SongViewDefinition[] = [
  { id: 'cards', label: 'Cards', icon: '▦', component: CardsView },
  { id: 'list', label: 'List', icon: '☰', component: ListView },
];

export const DEFAULT_SONG_VIEW: SongViewId = 'cards';

export function getSongView(id: SongViewId): SongViewDefinition {
  return SONG_VIEWS.find((v) => v.id === id) ?? SONG_VIEWS[0];
}

export type { SongViewProps };
