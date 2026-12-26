/**
 * Collection types - a named, optionally shared group of songs
 */

export type CollectionVisibility = 'public' | 'private';

export interface Collection {
  id: string;
  name: string;
  description?: string;
  visibility: CollectionVisibility;
  songIds: string[];
  userId?: string;
  ownerEmail?: string;
  createdAt?: string;
  updatedAt?: string;
}
