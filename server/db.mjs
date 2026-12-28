// SQLite storage for Open Chords (self-hosted)
// Mirrors the previous DynamoDB tables: songs, users, collections.
import { DatabaseSync } from 'node:sqlite';
import { randomUUID as cryptoRandomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const DB_PATH = process.env.OPEN_CHORDS_DB || '/home/hermes/data/open-chords/open-chords.sqlite';

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS songs (
  songId TEXT PRIMARY KEY,
  userId TEXT NOT NULL,
  ownerEmail TEXT,
  title TEXT NOT NULL,
  artist TEXT,
  content TEXT,
  youtubeId TEXT,
  type TEXT,
  collection TEXT,
  sourceUrl TEXT,
  extra TEXT,
  createdAt TEXT,
  updatedAt TEXT
);
CREATE INDEX IF NOT EXISTS idx_songs_user ON songs(userId);
CREATE INDEX IF NOT EXISTS idx_songs_updated ON songs(updatedAt);

CREATE TABLE IF NOT EXISTS users (
  email TEXT PRIMARY KEY,
  userId TEXT NOT NULL,
  passwordHash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user',
  createdAt TEXT,
  resetToken TEXT,
  resetExpiry TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_userid ON users(userId);

CREATE TABLE IF NOT EXISTS collections (
  collectionId TEXT PRIMARY KEY,
  userId TEXT NOT NULL,
  ownerEmail TEXT,
  name TEXT NOT NULL,
  description TEXT,
  visibility TEXT NOT NULL DEFAULT 'private',
  songIds TEXT NOT NULL DEFAULT '[]',
  createdAt TEXT,
  updatedAt TEXT
);
CREATE INDEX IF NOT EXISTS idx_collections_user ON collections(userId);

CREATE TABLE IF NOT EXISTS recordings (
  id TEXT PRIMARY KEY,
  songId TEXT NOT NULL,
  userId TEXT,
  ownerEmail TEXT,
  title TEXT,
  mime TEXT,
  size INTEGER,
  createdAt TEXT
);
CREATE INDEX IF NOT EXISTS idx_recordings_song ON recordings(songId);
`);

export const RECORDINGS_DIR = path.join(path.dirname(DB_PATH), 'recordings');
fs.mkdirSync(RECORDINGS_DIR, { recursive: true });

export const nowIso = () => new Date().toISOString();

// ---------- songs ----------
const SONG_KNOWN = new Set([
  'songId', 'userId', 'ownerEmail', 'title', 'artist', 'content',
  'youtubeId', 'type', 'collection', 'sourceUrl', 'createdAt', 'updatedAt', 'id',
]);

export function rowToSong(row) {
  if (!row) return null;
  let extra = {};
  if (row.extra) {
    try { extra = JSON.parse(row.extra); } catch { extra = {}; }
  }
  const out = { ...extra, ...row };
  delete out.extra;
  // drop null/undefined optional columns for a clean API shape
  for (const k of Object.keys(out)) {
    if (out[k] === null || out[k] === undefined) delete out[k];
  }
  out.id = out.songId;
  return out;
}

export function listSongs({ summary = false } = {}) {
  const sql = summary
    ? 'SELECT songId, userId, ownerEmail, title, artist, youtubeId, type, collection, sourceUrl, extra, createdAt, updatedAt FROM songs ORDER BY createdAt DESC'
    : 'SELECT * FROM songs ORDER BY createdAt DESC';
  return db.prepare(sql).all().map(rowToSong);
}

export function getSongById(songId) {
  return rowToSong(db.prepare('SELECT * FROM songs WHERE songId = ?').get(songId));
}

export function insertSong(song) {
  const extra = {};
  for (const [k, v] of Object.entries(song)) {
    if (!SONG_KNOWN.has(k) && v !== undefined) extra[k] = v;
  }
  db.prepare(`
    INSERT INTO songs (songId, userId, ownerEmail, title, artist, content, youtubeId, type, collection, sourceUrl, extra, createdAt, updatedAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(songId) DO UPDATE SET
      userId = excluded.userId, ownerEmail = excluded.ownerEmail, title = excluded.title,
      artist = excluded.artist, content = excluded.content, youtubeId = excluded.youtubeId,
      type = excluded.type, collection = excluded.collection, sourceUrl = excluded.sourceUrl,
      extra = excluded.extra, updatedAt = excluded.updatedAt
  `).run(
    String(song.songId ?? song.id),
    song.userId ?? 'anonymous',
    song.ownerEmail ?? 'anonymous',
    song.title,
    song.artist ?? '',
    song.content ?? '',
    song.youtubeId ?? null,
    song.type ?? null,
    song.collection ?? null,
    song.sourceUrl ?? null,
    Object.keys(extra).length ? JSON.stringify(extra) : null,
    song.createdAt ?? nowIso(),
    song.updatedAt ?? nowIso(),
  );
  return getSongById(String(song.songId ?? song.id));
}

export function updateSong(songId, fields) {
  const current = db.prepare('SELECT * FROM songs WHERE songId = ?').get(songId);
  if (!current) return null;
  db.prepare('UPDATE songs SET title = ?, artist = ?, content = ?, updatedAt = ? WHERE songId = ?')
    .run(fields.title ?? current.title, fields.artist ?? current.artist, fields.content ?? current.content, nowIso(), songId);
  return getSongById(songId);
}

export function deleteSong(songId) {
  for (const rec of listRecordings(songId)) deleteRecording(rec.id);
  db.prepare('DELETE FROM songs WHERE songId = ?').run(songId);
}

// ---------- recordings ----------
export function listRecordings(songId) {
  return db.prepare('SELECT * FROM recordings WHERE songId = ? ORDER BY createdAt DESC').all(songId);
}

export function getRecording(id) {
  return db.prepare('SELECT * FROM recordings WHERE id = ?').get(id) ?? null;
}

export function insertRecording(rec) {
  db.prepare(`INSERT INTO recordings (id, songId, userId, ownerEmail, title, mime, size, createdAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(rec.id, rec.songId, rec.userId ?? 'anonymous', rec.ownerEmail ?? 'anonymous', rec.title ?? '',
      rec.mime ?? 'audio/webm', rec.size ?? 0, rec.createdAt ?? nowIso());
  return getRecording(rec.id);
}

export function recordingFilePath(id) {
  return path.join(RECORDINGS_DIR, id);
}

export function deleteRecording(id) {
  db.prepare('DELETE FROM recordings WHERE id = ?').run(id);
  try { fs.unlinkSync(recordingFilePath(id)); } catch { /* file already gone */ }
}

// ---------- users ----------
export function rowToUser(row) {
  if (!row) return null;
  return { ...row };
}

export function getUserByEmail(email) {
  return rowToUser(db.prepare('SELECT * FROM users WHERE email = ?').get(email));
}

export function getUserById(userId) {
  return rowToUser(db.prepare('SELECT * FROM users WHERE userId = ?').get(userId));
}

export function createUser({ email, passwordHash, role = 'user' }) {
  const exists = db.prepare('SELECT email FROM users WHERE email = ?').get(email);
  if (exists) {
    const err = new Error('User with this email already exists');
    err.code = 'CONFLICT';
    throw err;
  }
  const userId = cryptoRandomUUID();  // imported at top
  const createdAt = nowIso();
  db.prepare('INSERT INTO users (email, userId, passwordHash, role, createdAt) VALUES (?, ?, ?, ?, ?)')
    .run(email, userId, passwordHash, role, createdAt);
  return { email, userId, role, createdAt };
}

export function getAllUsers() {
  return db.prepare('SELECT email, userId, role, createdAt FROM users').all();
}

export function setPasswordHash(email, passwordHash) {
  const res = db.prepare('UPDATE users SET passwordHash = ?, resetToken = NULL, resetExpiry = NULL WHERE email = ?').run(passwordHash, email);
  if (res.changes === 0) throw new Error('User not found');
}

export function setResetToken(email, token, expiry) {
  const res = db.prepare('UPDATE users SET resetToken = ?, resetExpiry = ? WHERE email = ?').run(token, expiry, email);
  if (res.changes === 0) throw new Error('User not found');
}

export function clearResetToken(email) {
  db.prepare('UPDATE users SET resetToken = NULL, resetExpiry = NULL WHERE email = ?').run(email);
}

export function updateRole(email, role) {
  if (!['user', 'admin'].includes(role)) {
    const err = new Error('Invalid role. Must be "user" or "admin"');
    err.code = 'BAD_ROLE';
    throw err;
  }
  const res = db.prepare('UPDATE users SET role = ? WHERE email = ?').run(role, email);
  if (res.changes === 0) throw new Error('User not found');
}

export function deleteUser(email) {
  const res = db.prepare('DELETE FROM users WHERE email = ?').run(email);
  if (res.changes === 0) throw new Error('User not found');
}

// ---------- collections ----------
export function rowToCollection(row) {
  if (!row) return null;
  let songIds = [];
  try { songIds = JSON.parse(row.songIds || '[]'); } catch { songIds = []; }
  const out = {
    collectionId: row.collectionId,
    userId: row.userId,
    ownerEmail: row.ownerEmail,
    name: row.name,
    description: row.description ?? '',
    visibility: row.visibility,
    songIds,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    id: row.collectionId,
  };
  return out;
}

export function listCollections() {
  return db.prepare('SELECT * FROM collections ORDER BY updatedAt DESC').all().map(rowToCollection);
}

export function getCollectionById(collectionId) {
  return rowToCollection(db.prepare('SELECT * FROM collections WHERE collectionId = ?').get(collectionId));
}

export function insertCollection(c) {
  const exists = db.prepare('SELECT collectionId FROM collections WHERE collectionId = ?').get(c.collectionId);
  if (exists) {
    const err = new Error('Collection id already exists');
    err.code = 'CONFLICT';
    throw err;
  }
  const now = nowIso();
  db.prepare(`INSERT INTO collections (collectionId, userId, ownerEmail, name, description, visibility, songIds, createdAt, updatedAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(c.collectionId, c.userId, c.ownerEmail ?? 'anonymous', c.name, c.description ?? '',
      c.visibility === 'public' ? 'public' : 'private', JSON.stringify(c.songIds ?? []), now, now);
  return getCollectionById(c.collectionId);
}

export function updateCollection(collectionId, fields) {
  const current = db.prepare('SELECT * FROM collections WHERE collectionId = ?').get(collectionId);
  if (!current) return null;
  const normName = fields.name !== undefined ? String(fields.name).trim().slice(0, 120) : current.name;
  const normDesc = fields.description !== undefined ? String(fields.description).trim().slice(0, 500) : current.description;
  const normVis = fields.visibility === 'public' || fields.visibility === 'private' ? fields.visibility : current.visibility;
  let normIds = current.songIds;
  if (Array.isArray(fields.songIds)) {
    const seen = new Set();
    normIds = JSON.stringify(fields.songIds
      .filter((id) => typeof id === 'string' && id)
      .filter((id) => { if (seen.has(id)) return false; seen.add(id); return true; })
      .slice(0, 5000));
  }
  db.prepare('UPDATE collections SET name = ?, description = ?, visibility = ?, songIds = ?, updatedAt = ? WHERE collectionId = ?')
    .run(normName, normDesc, normVis, normIds, nowIso(), collectionId);
  return getCollectionById(collectionId);
}

export function deleteCollection(collectionId) {
  db.prepare('DELETE FROM collections WHERE collectionId = ?').run(collectionId);
}
