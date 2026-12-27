// Open Chords API — self-hosted Node HTTP server backed by SQLite.
// Replaces the Vercel serverless functions (same routes + response shapes).
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { scrypt, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import jwt from 'jsonwebtoken';
import * as store from './db.mjs';

const scryptAsync = promisify(scrypt);

const PORT = Number(process.env.PORT || 9311);
const HOST = process.env.HOST || '127.0.0.1';
const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET || JWT_SECRET.length < 16) {
  console.error('JWT_SECRET must be set (see /home/hermes/.config/open-chords.env)');
  process.exit(1);
}

// ---------- helpers ----------
const nowIso = () => new Date().toISOString();

async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const derivedKey = await scryptAsync(password, salt, 64);
  return `${salt}:${derivedKey.toString('hex')}`;
}

async function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, key] = storedHash.split(':');
  const derivedKey = await scryptAsync(password, salt, 64);
  const a = Buffer.from(key, 'hex');
  const b = Buffer.from(derivedKey.toString('hex'), 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

function generateToken(user) {
  return jwt.sign({ userId: user.userId, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: '7d' });
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function send(res, status, body) {
  const payload = body === undefined ? '' : JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 5 * 1024 * 1024) throw new HttpError(413, 'Payload too large');
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'Invalid JSON body');
  }
}

function tokenFromRequest(req) {
  const header = req.headers.authorization || req.headers.Authorization;
  if (!header) return null;
  const token = String(header).replace(/^Bearer\s+/i, '').trim();
  if (!token) return null;
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    return {
      userId: decoded.userId,
      email: decoded.email,
      role: decoded.role,
      isAdmin: decoded.role === 'admin',
    };
  } catch {
    return null;
  }
}

function requireAuth(req) {
  const header = req.headers.authorization || req.headers.Authorization;
  if (!header) throw new HttpError(401, 'No authorization header');
  const token = String(header).replace(/^Bearer\s+/i, '').trim();
  if (!token) throw new HttpError(401, 'No token provided');
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    return {
      userId: decoded.userId,
      email: decoded.email,
      role: decoded.role,
      isAdmin: decoded.role === 'admin',
    };
  } catch (error) {
    throw new HttpError(401, 'Invalid or expired token');
  }
}

function isOwner(user, auth) {
  if (!auth) return false;
  return user.userId === auth.userId || (user.ownerEmail && user.ownerEmail === auth.email);
}

/** Strip private fields (ownerEmail) unless the caller owns the record or is admin. */
function exposeSong(song, auth, { summary = false } = {}) {
  const out = { ...song };
  if (summary) delete out.content;
  if (!auth?.isAdmin && !isOwner(song, auth)) {
    delete out.ownerEmail;
  }
  return out;
}

function exposeCollection(c, auth) {
  const out = { ...c };
  if (!auth?.isAdmin && !isOwner(c, auth)) {
    delete out.ownerEmail;
  }
  return out;
}

// ---------- route handlers ----------
async function handleSongs(req, res, url, segs) {
  if (segs.length === 1) {
    if (req.method === 'GET') {
      const auth = tokenFromRequest(req);
      const summary = url.searchParams.get('summary') === '1';
      const songs = store.listSongs({ summary }).map((s) => exposeSong(s, auth, { summary }));
      return send(res, 200, songs);
    }
    if (req.method === 'POST') {
      const auth = tokenFromRequest(req);
      const body = await readJson(req);
      const id = body.id ? String(body.id) : null;
      if (!id || !body.title || !body.content) {
        throw new HttpError(400, 'Missing required fields: id, title, content');
      }
      const saved = store.insertSong({
        songId: id,
        userId: auth?.userId ?? 'anonymous',
        ownerEmail: auth?.email ?? 'anonymous',
        title: body.title,
        artist: body.artist ?? '',
        content: body.content,
        youtubeId: body.youtubeId,
        type: body.type,
        collection: body.collection,
        sourceUrl: body.sourceUrl,
        createdAt: nowIso(),
        updatedAt: nowIso(),
      });
      return send(res, 201, exposeSong(saved, auth));
    }
    throw new HttpError(405, 'Method not allowed');
  }

  if (segs.length === 2) {
    const id = decodeURIComponent(segs[1]);
    const existing = store.getSongById(id);
    if (req.method === 'GET') {
      if (!existing) throw new HttpError(404, 'Song not found');
      const auth = tokenFromRequest(req);
      return send(res, 200, exposeSong(existing, auth));
    }
    const auth = requireAuth(req);
    if (!existing) throw new HttpError(404, 'Song not found');

    if (req.method === 'PUT') {
      const body = await readJson(req);
      if (!body.id || !body.title || !body.content) {
        throw new HttpError(400, 'Missing required fields: id, title, content');
      }
      if (String(body.id) !== id) throw new HttpError(400, 'Song ID mismatch');
      if (!isOwner(existing, auth) && !auth.isAdmin) {
        throw new HttpError(403, 'You do not have permission to edit this song');
      }
      const updated = store.updateSong(id, { title: body.title, artist: body.artist, content: body.content });
      return send(res, 200, exposeSong(updated, auth));
    }
    if (req.method === 'DELETE') {
      const owner = existing.userId === auth.userId;
      if (!owner && !auth.isAdmin) {
        throw new HttpError(403, 'You do not have permission to delete this song');
      }
      store.deleteSong(id);
      return send(res, 200, { success: true, message: 'Song deleted' });
    }
    throw new HttpError(405, 'Method not allowed');
  }

  throw new HttpError(404, 'Not found');
}

async function handleCollections(req, res, url, segs) {
  if (segs.length === 1) {
    if (req.method === 'GET') {
      const auth = tokenFromRequest(req);
      const all = store.listCollections();
      const visible = all
        .filter((c) => c.visibility === 'public' || isOwner(c, auth) || auth?.isAdmin)
        .map((c) => exposeCollection(c, auth))
        .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
      return send(res, 200, visible);
    }
    if (req.method === 'POST') {
      const auth = requireAuth(req);
      const body = await readJson(req);
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      if (!name) throw new HttpError(400, 'Collection name is required');
      const id = body.id ? String(body.id) : String(Date.now());
      try {
        const saved = store.insertCollection({
          collectionId: id,
          userId: auth.userId,
          ownerEmail: auth.email,
          name,
          description: typeof body.description === 'string' ? body.description : '',
          visibility: body.visibility === 'public' ? 'public' : 'private',
          songIds: Array.isArray(body.songIds) ? body.songIds : [],
        });
        return send(res, 201, exposeCollection(saved, auth));
      } catch (error) {
        if (error.code === 'CONFLICT') return send(res, 409, { error: 'Collection id already exists' });
        throw error;
      }
    }
    throw new HttpError(405, 'Method not allowed');
  }

  if (segs.length === 2) {
    const id = decodeURIComponent(segs[1]);
    const collection = store.getCollectionById(id);
    if (!collection) throw new HttpError(404, 'Collection not found');

    if (req.method === 'GET') {
      const auth = tokenFromRequest(req);
      if (collection.visibility !== 'public' && !isOwner(collection, auth) && !auth?.isAdmin) {
        throw new HttpError(404, 'Collection not found');
      }
      return send(res, 200, exposeCollection(collection, auth));
    }

    const auth = requireAuth(req);
    if (!isOwner(collection, auth) && !auth.isAdmin) {
      throw new HttpError(403, 'You do not have permission to change this collection');
    }
    if (req.method === 'PUT') {
      const body = await readJson(req);
      const updated = store.updateCollection(id, {
        name: body.name,
        description: body.description,
        visibility: body.visibility,
        songIds: body.songIds,
      });
      return send(res, 200, exposeCollection(updated, auth));
    }
    if (req.method === 'DELETE') {
      store.deleteCollection(id);
      return send(res, 200, { success: true, id });
    }
    throw new HttpError(405, 'Method not allowed');
  }

  throw new HttpError(404, 'Not found');
}

async function handleAuth(req, res, url, segs) {
  const action = segs[1];

  if (action === 'signup') {
    if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
    const { email, password } = await readJson(req);
    if (!email || !password) throw new HttpError(400, 'Email and password required');
    if (String(password).length < 8) throw new HttpError(400, 'Password must be at least 8 characters');
    if (!String(email).includes('@')) throw new HttpError(400, 'Invalid email address');
    const passwordHash = await hashPassword(password);
    try {
      const user = store.createUser({ email: String(email).trim().toLowerCase(), passwordHash, role: 'user' });
      return send(res, 201, { token: generateToken(user), user: { email: user.email, userId: user.userId, role: user.role } });
    } catch (error) {
      if (error.code === 'CONFLICT') return send(res, 409, { error: 'User with this email already exists' });
      throw error;
    }
  }

  if (action === 'signin') {
    if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
    const { email, password } = await readJson(req);
    if (!email || !password) throw new HttpError(400, 'Email and password required');
    const user = store.getUserByEmail(String(email).trim().toLowerCase());
    if (!user) return send(res, 401, { error: 'Invalid email or password' });
    const ok = await verifyPassword(password, user.passwordHash);
    if (!ok) return send(res, 401, { error: 'Invalid email or password' });
    return send(res, 200, {
      token: generateToken(user),
      user: { email: user.email, userId: user.userId, role: user.role },
    });
  }

  if (action === 'me') {
    if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed');
    const header = req.headers.authorization;
    if (!header) throw new HttpError(401, 'No authorization header');
    const token = String(header).replace(/^Bearer\s+/i, '').trim();
    if (!token) throw new HttpError(401, 'No token provided');
    let decoded;
    try {
      decoded = jwt.verify(token, JWT_SECRET);
    } catch {
      throw new HttpError(401, 'Invalid token');
    }
    return send(res, 200, {
      email: decoded.email,
      userId: decoded.userId,
      role: decoded.role,
      isAdmin: decoded.role === 'admin',
    });
  }

  if (action === 'change-password') {
    if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
    const auth = requireAuth(req);
    const { currentPassword, newPassword } = await readJson(req);
    if (!currentPassword || !newPassword) throw new HttpError(400, 'Current password and new password are required');
    if (String(newPassword).length < 8) throw new HttpError(400, 'New password must be at least 8 characters');
    const user = store.getUserByEmail(auth.email);
    if (!user) throw new HttpError(404, 'User not found');
    if (!(await verifyPassword(currentPassword, user.passwordHash))) {
      return send(res, 401, { error: 'Current password is incorrect' });
    }
    store.setPasswordHash(auth.email, await hashPassword(newPassword));
    return send(res, 200, { message: 'Password changed successfully' });
  }

  if (action === 'forgot-password') {
    if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
    const { email } = await readJson(req);
    if (!email) throw new HttpError(400, 'Email required');
    const user = store.getUserByEmail(String(email).trim().toLowerCase());
    const generic = { message: 'If the email exists, a reset token has been generated' };
    if (!user) return send(res, 200, generic);
    // Self-service reset needs an email channel; until then an admin resets
    // passwords from the admin panel. Tokens are never returned by the API.
    const resetToken = randomBytes(32).toString('hex');
    const resetExpiry = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    store.setResetToken(user.email, resetToken, resetExpiry);
    return send(res, 200, generic);
  }

  if (action === 'reset-password') {
    if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
    const { email, resetToken, newPassword } = await readJson(req);
    if (!email || !resetToken || !newPassword) throw new HttpError(400, 'Email, reset token, and new password required');
    if (String(newPassword).length < 8) throw new HttpError(400, 'Password must be at least 8 characters');
    const user = store.getUserByEmail(String(email).trim().toLowerCase());
    if (!user) throw new HttpError(404, 'User not found');
    if (!user.resetToken || user.resetToken !== resetToken) {
      return send(res, 401, { error: 'Invalid or expired reset token' });
    }
    if (!user.resetExpiry || new Date(user.resetExpiry) < new Date()) {
      return send(res, 401, { error: 'Invalid or expired reset token' });
    }
    store.setPasswordHash(user.email, await hashPassword(newPassword));
    return send(res, 200, { message: 'Password reset successful' });
  }

  throw new HttpError(404, 'Unknown auth action');
}

async function handleAdmin(req, res, url, segs) {
  const action = segs[1];
  const auth = requireAuth(req);
  if (!auth.isAdmin) throw new HttpError(403, 'Admin access required');

  if (action === 'users') {
    if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed');
    const all = store.listSongs({ summary: true });
    const counts = {};
    for (const s of all) {
      if (s.ownerEmail) counts[s.ownerEmail] = (counts[s.ownerEmail] || 0) + 1;
    }
    const users = store.getAllUsers().map((u) => ({
      userId: u.userId, email: u.email, role: u.role, createdAt: u.createdAt, songCount: counts[u.email] || 0,
    }));
    users.sort((a, b) => b.songCount - a.songCount);
    return send(res, 200, users);
  }

  if (action === 'songs') {
    if (req.method === 'GET') {
      const songs = store.listSongs({ summary: true }).map((s) => ({
        id: s.songId, userId: s.userId, ownerEmail: s.ownerEmail || 'unknown',
        title: s.title, artist: s.artist, createdAt: s.createdAt, updatedAt: s.updatedAt,
      }));
      return send(res, 200, songs);
    }
    if (req.method === 'DELETE') {
      const songId = url.searchParams.get('id');
      if (!songId) throw new HttpError(400, 'Song ID is required');
      const song = store.getSongById(songId);
      if (!song) throw new HttpError(404, 'Song not found');
      store.deleteSong(songId);
      return send(res, 200, { message: 'Song deleted successfully', songId });
    }
    throw new HttpError(405, 'Method not allowed');
  }

  if (action === 'delete-user') {
    if (req.method !== 'DELETE') throw new HttpError(405, 'Method not allowed');
    const { email } = await readJson(req);
    if (!email) throw new HttpError(400, 'Email is required');
    if (email === auth.email) throw new HttpError(400, 'Cannot delete your own account');
    store.deleteUser(email);
    return send(res, 200, { message: 'User deleted successfully' });
  }

  if (action === 'update-role') {
    if (req.method !== 'PATCH') throw new HttpError(405, 'Method not allowed');
    const { email, role } = await readJson(req);
    if (!email || !role) throw new HttpError(400, 'Email and role are required');
    if (email === auth.email) throw new HttpError(400, 'Cannot change your own role');
    store.updateRole(email, role);
    return send(res, 200, { message: 'User role updated successfully' });
  }

  if (action === 'reset-password') {
    if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
    const { email, newPassword } = await readJson(req);
    if (!email || !newPassword) throw new HttpError(400, 'Email and new password are required');
    if (String(newPassword).length < 8) throw new HttpError(400, 'Password must be at least 8 characters');
    const user = store.getUserByEmail(email);
    if (!user) throw new HttpError(404, 'User not found');
    store.setPasswordHash(user.email, await hashPassword(newPassword));
    return send(res, 200, { message: 'Password reset successfully' });
  }

  throw new HttpError(404, 'Unknown admin action');
}

// ---------- server ----------
export function createServer() {
  return http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const segs = url.pathname.split('/').filter(Boolean);

  if (req.method === 'OPTIONS') {
    res.writeHead(200, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    });
    return res.end();
  }

  try {
    if (segs[0] !== 'api') throw new HttpError(404, 'Not found');
    const rest = segs.slice(1);

    if (rest[0] === 'health') {
      return send(res, 200, {
        status: 'ok',
        storage: 'sqlite',
        songs: store.db.prepare('SELECT COUNT(*) AS n FROM songs').get().n,
        users: store.db.prepare('SELECT COUNT(*) AS n FROM users').get().n,
        collections: store.db.prepare('SELECT COUNT(*) AS n FROM collections').get().n,
        uptime: Math.round(process.uptime()),
      });
    }
    if (rest[0] === 'songs') return await handleSongs(req, res, url, rest);
    if (rest[0] === 'collections') return await handleCollections(req, res, url, rest);
    if (rest[0] === 'auth') return await handleAuth(req, res, url, rest);
    if (rest[0] === 'admin') return await handleAdmin(req, res, url, rest);
    throw new HttpError(404, 'Not found');
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      if (status >= 500) console.error('API error:', error);
      return send(res, status, { error: error.message || 'Internal server error' });
    }
  });
}

const isMain = process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;
if (isMain) {
  const server = createServer();
  server.listen(PORT, HOST, () => {
    console.log(`Open Chords API listening on http://${HOST}:${PORT} (db: ${store.DB_PATH})`);
  });
}
