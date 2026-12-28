// API tests for the self-hosted Open Chords server (node --test server/api.test.mjs)
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

let server;
let base;
let tmp;

before(async () => {
  tmp = mkdtempSync(path.join(tmpdir(), 'open-chords-test-'));
  process.env.OPEN_CHORDS_DB = path.join(tmp, 'test.sqlite');
  process.env.JWT_SECRET = 'test-secret-for-unit-tests-0123456789';
  const { createServer } = await import('./app.mjs');
  server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server?.close();
  if (tmp) rmSync(tmp, { recursive: true, force: true });
});

async function call(method, p, { body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(base + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

test('health reports sqlite storage', async () => {
  const { status, body } = await call('GET', '/api/health');
  assert.equal(status, 200);
  assert.equal(body.status, 'ok');
  assert.equal(body.storage, 'sqlite');
  assert.equal(body.songs, 0);
});

test('signup, signin and me round-trip', async () => {
  const email = 'tester@example.com';
  const signup = await call('POST', '/api/auth/signup', { body: { email, password: 'password123' } });
  assert.equal(signup.status, 201);
  assert.ok(signup.body.token);
  assert.equal(signup.body.user.email, email);

  const dup = await call('POST', '/api/auth/signup', { body: { email, password: 'password123' } });
  assert.equal(dup.status, 409);

  const wrong = await call('POST', '/api/auth/signin', { body: { email, password: 'nope-nope' } });
  assert.equal(wrong.status, 401);

  const signin = await call('POST', '/api/auth/signin', { body: { email, password: 'password123' } });
  assert.equal(signin.status, 200);
  const me = await call('GET', '/api/auth/me', { token: signin.body.token });
  assert.equal(me.status, 200);
  assert.equal(me.body.email, email);
});

test('songs CRUD with ownership and ownerEmail hiding', async () => {
  const { body: auth } = await call('POST', '/api/auth/signup', { body: { email: 'owner@example.com', password: 'password123' } });
  const token = auth.token;

  const created = await call('POST', '/api/songs', {
    token,
    body: { id: '1001', title: 'Song A', artist: 'Artist', content: 'C G\nwords' },
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.id, '1001');
  assert.equal(created.body.ownerEmail, 'owner@example.com');

  const anon = await call('GET', '/api/songs/1001');
  assert.equal(anon.status, 200);
  assert.equal('ownerEmail' in anon.body, false);
  assert.equal(anon.body.title, 'Song A');

  const summary = await call('GET', '/api/songs?summary=1');
  assert.equal(summary.status, 200);
  assert.equal(summary.body.length, 1);
  assert.equal('content' in summary.body[0], false);
  assert.equal('ownerEmail' in summary.body[0], false);

  const noAuth = await call('PUT', '/api/songs/1001', { body: { id: '1001', title: 'x', content: 'y' } });
  assert.equal(noAuth.status, 401);

  const updated = await call('PUT', '/api/songs/1001', {
    token,
    body: { id: '1001', title: 'Song A v2', artist: 'Artist', content: 'D A\nwords' },
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.title, 'Song A v2');

  const stranger = await call('POST', '/api/auth/signup', { body: { email: 'stranger@example.com', password: 'password123' } });
  const forbidden = await call('DELETE', '/api/songs/1001', { token: stranger.body.token });
  assert.equal(forbidden.status, 403);

  const deleted = await call('DELETE', '/api/songs/1001', { token });
  assert.equal(deleted.status, 200);
  assert.equal((await call('GET', '/api/songs/1001')).status, 404);
});

test('collections: private hidden from anon, public readable', async () => {
  const { body: auth } = await call('POST', '/api/auth/signup', { body: { email: 'coll@example.com', password: 'password123' } });
  const token = auth.token;

  const noAuth = await call('POST', '/api/collections', { body: { name: 'x' } });
  assert.equal(noAuth.status, 401);

  const made = await call('POST', '/api/collections', {
    token,
    body: { id: '2001', name: 'Private one', visibility: 'private', songIds: ['1'] },
  });
  assert.equal(made.status, 201);
  assert.equal(made.body.id, '2001');

  assert.equal((await call('GET', '/api/collections/2001')).status, 404);
  assert.equal((await call('GET', '/api/collections/2001', { token })).status, 200);

  const listed = await call('GET', '/api/collections');
  assert.equal(listed.body.length, 0);

  const pub = await call('PUT', '/api/collections/2001', { token, body: { visibility: 'public' } });
  assert.equal(pub.status, 200);
  assert.equal(pub.body.visibility, 'public');
  const anonList = await call('GET', '/api/collections');
  assert.equal(anonList.body.length, 1);
  assert.equal('ownerEmail' in anonList.body[0], false);
});

test('forgot-password never returns a reset token; admin routes need admin', async () => {
  const fp = await call('POST', '/api/auth/forgot-password', { body: { email: 'owner@example.com' } });
  assert.equal(fp.status, 200);
  assert.equal('resetToken' in fp.body, false);
  assert.equal('resetUrl' in fp.body, false);

  const unknown = await call('POST', '/api/auth/forgot-password', { body: { email: 'nobody@example.com' } });
  assert.equal(unknown.status, 200);
  assert.deepEqual(Object.keys(unknown.body), ['message']);

  assert.equal((await call('GET', '/api/admin/users')).status, 401);
  const { body: auth } = await call('POST', '/api/auth/signup', { body: { email: 'plain@example.com', password: 'password123' } });
  assert.equal((await call('GET', '/api/admin/users', { token: auth.token })).status, 403);
});

test('recordings: upload, list, stream with range, owner-only delete', async () => {
  const { body: auth } = await call('POST', '/api/auth/signup', { body: { email: 'rec@example.com', password: 'password123' } });
  const token = auth.token;
  const song = await call('POST', '/api/songs', { token, body: { id: '3001', title: 'Chant', artist: 'Rainbow', content: 'C\nwords' } });
  assert.equal(song.status, 201);

  const wav = Buffer.from('UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=', 'base64');
  const anon = await call('POST', '/api/songs/3001/recordings', { body: { title: 'x', mime: 'audio/wav', data: wav.toString('base64') } });
  assert.equal(anon.status, 401);

  const bad = await call('POST', '/api/songs/3001/recordings', { token, body: { title: 'x', mime: 'text/html', data: wav.toString('base64') } });
  assert.equal(bad.status, 400);

  const up = await call('POST', '/api/songs/3001/recordings', { token, body: { title: 'My take', mime: 'audio/wav', data: wav.toString('base64') } });
  assert.equal(up.status, 201);
  assert.equal(up.body.title, 'My take');
  assert.equal(up.body.canDelete, true);
  const recId = up.body.id;

  const listAnon = await call('GET', '/api/songs/3001/recordings');
  assert.equal(listAnon.status, 200);
  assert.equal(listAnon.body.length, 1);
  assert.equal(listAnon.body[0].canDelete, false);
  assert.equal('ownerEmail' in listAnon.body[0], false);

  const file = await fetch(`${base}/api/recordings/${recId}/file`);
  assert.equal(file.status, 200);
  assert.equal(file.headers.get('content-type'), 'audio/wav');
  assert.deepEqual(Buffer.from(await file.arrayBuffer()), wav);

  const part = await fetch(`${base}/api/recordings/${recId}/file`, { headers: { Range: 'bytes=0-3' } });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('content-range'), `bytes 0-3/${wav.length}`);
  assert.equal(Buffer.from(await part.arrayBuffer()).toString(), 'RIFF');

  const stranger = await call('POST', '/api/auth/signup', { body: { email: 'other@example.com', password: 'password123' } });
  assert.equal((await call('DELETE', `/api/recordings/${recId}`, { token: stranger.body.token })).status, 403);
  assert.equal((await call('DELETE', `/api/recordings/${recId}`, { token })).status, 200);
  assert.equal((await call('GET', '/api/songs/3001/recordings')).body.length, 0);
  assert.equal((await fetch(`${base}/api/recordings/${recId}/file`)).status, 404);
});
