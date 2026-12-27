// One-off migration: DynamoDB export JSON -> SQLite
// Usage: node server/migrate.mjs <dynamodb-export.json>
import fs from 'node:fs';
import * as store from './db.mjs';

const src = process.argv[2] || '/home/hermes/documents/open-chords-migration/dynamodb-export.json';
const dump = JSON.parse(fs.readFileSync(src, 'utf8'));
const val = (cell) => (cell == null ? undefined : (cell.S ?? cell.N ?? (cell.L ? cell.L.map((x) => x.S ?? x.N) : undefined)));

let nSongs = 0; let nUsers = 0; let nCols = 0;

for (const u of dump['open-chords-users'] || []) {
  const email = val(u.email);
  if (store.getUserByEmail(email)) continue;
  store.db.prepare('INSERT INTO users (email, userId, passwordHash, role, createdAt, resetToken, resetExpiry) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(email, val(u.userId), val(u.passwordHash), val(u.role) || 'user', val(u.createdAt) || store.nowIso(), val(u.resetToken) ?? null, val(u.resetExpiry) ?? null);
  nUsers += 1;
}

for (const s of dump['open-chords-songs'] || []) {
  const song = {
    songId: val(s.songId),
    userId: val(s.userId),
    ownerEmail: val(s.ownerEmail),
    title: val(s.title) || '',
    artist: val(s.artist) || '',
    content: val(s.content) ?? '',
    youtubeId: val(s.youtubeId),
    type: val(s.type),
    collection: val(s.collection),
    sourceUrl: val(s.sourceUrl),
    createdAt: val(s.createdAt),
    updatedAt: val(s.updatedAt),
  };
  if (s.key) song.key = val(s.key);
  store.insertSong(song);
  nSongs += 1;
}

for (const c of dump['open-chords-collections'] || []) {
  const collectionId = val(c.collectionId);
  if (store.getCollectionById(collectionId)) continue;
  store.db.prepare('INSERT INTO collections (collectionId, userId, ownerEmail, name, description, visibility, songIds, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(collectionId, val(c.userId), val(c.ownerEmail), val(c.name), val(c.description) || '', val(c.visibility) || 'private',
      JSON.stringify(val(c.songIds) || []), val(c.createdAt) || store.nowIso(), val(c.updatedAt) || store.nowIso());
  nCols += 1;
}

console.log(`migrated: ${nUsers} users, ${nSongs} songs, ${nCols} collections`);
console.log('totals now:', {
  users: store.db.prepare('SELECT COUNT(*) AS n FROM users').get().n,
  songs: store.db.prepare('SELECT COUNT(*) AS n FROM songs').get().n,
  collections: store.db.prepare('SELECT COUNT(*) AS n FROM collections').get().n,
});
