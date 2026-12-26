/**
 * Collections Service - CRUD for song collections via the API
 */
import { getIdToken } from './auth';
import type { Collection, CollectionVisibility } from '../types/collection';

const API_BASE = import.meta.env.DEV ? 'https://open-chords.org/api' : '/api';

async function optionalAuthHeader(): Promise<Record<string, string>> {
  try {
    const token = await getIdToken();
    return { Authorization: `Bearer ${token}` };
  } catch {
    return {};
  }
}

async function requiredAuthHeader(): Promise<Record<string, string>> {
  try {
    const token = await getIdToken();
    return { Authorization: `Bearer ${token}` };
  } catch {
    throw new Error('Authentication required');
  }
}

async function readError(response: Response): Promise<string> {
  const data = await response.json().catch(() => ({}));
  return data.error || data.message || response.statusText;
}

/** List collections visible to the current visitor: public ones + own (incl. private) */
export async function getCollections(): Promise<Collection[]> {
  const response = await fetch(`${API_BASE}/collections`, {
    headers: await optionalAuthHeader(),
  });
  if (!response.ok) {
    throw new Error(`Failed to fetch collections: ${await readError(response)}`);
  }
  return await response.json();
}

export async function getCollection(id: string): Promise<Collection | null> {
  const response = await fetch(`${API_BASE}/collections/${encodeURIComponent(id)}`, {
    headers: await optionalAuthHeader(),
  });
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new Error(`Failed to fetch collection: ${await readError(response)}`);
  }
  return await response.json();
}

export interface CollectionInput {
  name: string;
  description?: string;
  visibility?: CollectionVisibility;
  songIds?: string[];
}

export async function createCollection(input: CollectionInput): Promise<Collection> {
  const headers = { ...(await requiredAuthHeader()), 'Content-Type': 'application/json' };
  const response = await fetch(`${API_BASE}/collections`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      id: String(Date.now()),
      visibility: 'private',
      songIds: [],
      ...input,
    }),
  });
  if (!response.ok) {
    throw new Error(`Failed to create collection: ${await readError(response)}`);
  }
  return await response.json();
}

export async function updateCollection(id: string, patch: Partial<CollectionInput>): Promise<Collection> {
  const headers = { ...(await requiredAuthHeader()), 'Content-Type': 'application/json' };
  const response = await fetch(`${API_BASE}/collections/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers,
    body: JSON.stringify(patch),
  });
  if (!response.ok) {
    throw new Error(`Failed to update collection: ${await readError(response)}`);
  }
  return await response.json();
}

export async function deleteCollection(id: string): Promise<void> {
  const headers = await requiredAuthHeader();
  const response = await fetch(`${API_BASE}/collections/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers,
  });
  if (!response.ok) {
    throw new Error(`Failed to delete collection: ${await readError(response)}`);
  }
}
