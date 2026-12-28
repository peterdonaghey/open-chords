/**
 * Recordings Service — audio takes attached to a song (stored on the self-hosted API)
 */
import { getIdToken } from './auth';

const API_BASE = '/api';

export interface Recording {
  id: string;
  songId: string;
  title: string;
  mime: string;
  size: number;
  createdAt: string;
  canDelete: boolean;
}

async function readError(response: Response): Promise<string> {
  const data = await response.json().catch(() => ({}));
  return (data as { error?: string; message?: string }).error || (data as { message?: string }).message || response.statusText;
}

export function recordingUrl(id: string): string {
  return `${API_BASE}/recordings/${encodeURIComponent(id)}/file`;
}

export async function listRecordings(songId: string): Promise<Recording[]> {
  const response = await fetch(`${API_BASE}/songs/${encodeURIComponent(songId)}/recordings`);
  if (!response.ok) throw new Error(`Failed to fetch recordings: ${await readError(response)}`);
  return await response.json();
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error('Could not read audio file'));
    reader.onload = () => {
      const result = String(reader.result ?? '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.readAsDataURL(blob);
  });
}

export async function uploadRecording(songId: string, audio: Blob, mime: string, title: string): Promise<Recording> {
  let token: string;
  try {
    token = await getIdToken();
  } catch {
    throw new Error('Sign in to add a recording');
  }
  const data = await blobToBase64(audio);
  const response = await fetch(`${API_BASE}/songs/${encodeURIComponent(songId)}/recordings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ title, mime, data }),
  });
  if (!response.ok) throw new Error(await readError(response));
  return await response.json();
}

export async function deleteRecording(id: string): Promise<void> {
  let token: string;
  try {
    token = await getIdToken();
  } catch {
    throw new Error('Authentication required');
  }
  const response = await fetch(`${API_BASE}/recordings/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new Error(await readError(response));
}
