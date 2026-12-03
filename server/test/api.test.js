/* End-to-end tests: a real HTTP server on an in-memory database. Run with `npm test`. */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { openDb } from '../src/db.js';
import { createHandler } from '../src/routes.js';
import { report } from '../src/analytics.js';
import { EUCLID_EXAMPLE, seedDatabase } from '../scripts/seed-data.js';

const ADMIN_KEY = 'test-admin-key';
const PNG_1PX = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const SVG = `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>').toString('base64')}`;

const euclid = existsSync(EUCLID_EXAMPLE)
  ? JSON.parse(readFileSync(EUCLID_EXAMPLE, 'utf8'))
  : { app: 'gamatutor', version: 1, project: { version: 1, name: 'Fallback', w: 1080, h: 1920, fps: 30, dur: 47, bg: '#000000', bgMode: 'solid', objects: [], assets: [], counters: {} } };

function smallProject(name, assets = []) {
  return {
    app: 'gamatutor', version: 1,
    project: {
      version: 1, name, w: 640, h: 360, fps: 24, dur: 3, bg: '#FAF9F6', bgMode: 'solid', counters: { image: 1 },
      objects: [{ id: 'img1', type: 'image', name: 'dot', visible: true, fill: '#FF896C', w: 50, h: 50, ease: 'easeOutCubic', pivot: [0, 0], assetId: 'a1',
        base: { position: [320, 180], scale: 1, rotation: 0, skew: [0, 0], opacity: 1 },
        keys: { position: [], scale: [{ t: 0, v: 0, e: 'easeOutBack' }, { t: 1, v: 1, e: 'easeOutBack' }], rotation: [], skew: [], opacity: [] } }],
      assets,
    },
  };
}

let db;
const servers = [];
let api;

async function startServer(database, options) {
  const server = createServer(createHandler(database, { log: false, ...options }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  servers.push(server);
  const base = `http://127.0.0.1:${server.address().port}`;
  return async (method, path, { token, body, raw, headers = {} } = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: {
        ...(body !== undefined || raw !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
    });
    const buffer = Buffer.from(await res.arrayBuffer());
    let json = null;
    try { json = buffer.length ? JSON.parse(buffer.toString('utf8')) : null; } catch { /* not JSON */ }
    return { status: res.status, body: json, buffer, headers: res.headers };
  };
}

before(async () => {
  db = openDb(':memory:');
  api = await startServer(db, { adminKey: ADMIN_KEY });
});
after(() => {
  servers.forEach((s) => s.close());
  db.close();
});

const state = {};

test('GET /health', async () => {
  const r = await api('GET', '/health');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { ok: true });
});

test('register, log in, who am I, log out', async () => {
  let r = await api('POST', '/auth/register', { body: { email: ' Alice@Example.com ', name: 'Alice', password: 'correct horse' } });
  assert.equal(r.status, 201);
  assert.equal(r.body.user.email, 'alice@example.com');
  assert.ok(r.body.token);
  state.alice = r.body.token;

  r = await api('POST', '/auth/register', { body: { email: 'alice@example.com', name: 'Again', password: 'whatever123' } });
  assert.equal(r.status, 409);
  assert.equal((await api('POST', '/auth/register', { body: { email: 'nope', name: 'X', password: 'whatever123' } })).status, 400);
  assert.equal((await api('POST', '/auth/register', { body: { email: 'x@y.io', name: 'X', password: 'short' } })).status, 400);
  assert.equal((await api('POST', '/auth/register', { body: { email: 'x@y.io', name: '', password: 'whatever123' } })).status, 400);

  assert.equal((await api('POST', '/auth/login', { body: { email: 'alice@example.com', password: 'wrong password' } })).status, 401);
  assert.equal((await api('POST', '/auth/login', { body: { email: 'nobody@example.com', password: 'correct horse' } })).status, 401);

  r = await api('POST', '/auth/login', { body: { email: 'ALICE@example.com', password: 'correct horse' } });
  assert.equal(r.status, 200);
  const second = r.body.token;
  r = await api('GET', '/auth/me', { token: second });
  assert.equal(r.status, 200);
  assert.equal(r.body.user.name, 'Alice');
  assert.equal(r.body.user.password_hash, undefined);

  assert.equal((await api('POST', '/auth/logout', { token: second })).status, 204);
  assert.equal((await api('GET', '/auth/me', { token: second })).status, 401);
  assert.equal((await api('GET', '/auth/me', { token: state.alice })).status, 200, 'other sessions stay logged in');

  const stored = db.prepare('SELECT password_hash FROM users WHERE email = ?').get('alice@example.com').password_hash;
  assert.match(stored, /^scrypt\$/);
  assert.ok(!stored.includes('correct horse'));
});

test('project routes need a valid token', async () => {
  assert.equal((await api('GET', '/projects')).status, 401);
  assert.equal((await api('GET', '/projects', { token: 'not-a-real-token' })).status, 401);
});

test('create + load returns exactly the file the editor saved', async () => {
  let r = await api('POST', '/projects', { token: state.alice, body: { data: euclid } });
  assert.equal(r.status, 201);
  const p = r.body.project;
  assert.equal(p.name, euclid.project.name);
  assert.equal(p.latestVersion, 1);
  assert.equal(p.width, euclid.project.w);
  assert.equal(p.duration, euclid.project.dur);
  assert.equal(p.objectCount, euclid.project.objects.length);
  state.euclidId = p.id;

  r = await api('GET', `/projects/${p.id}`, { token: state.alice });
  assert.equal(r.status, 200);
  assert.equal(r.body.versionNo, 1);
  assert.deepEqual(r.body.data, euclid);

  r = await api('GET', '/projects', { token: state.alice });
  assert.deepEqual(r.body.projects.map((x) => x.id), [p.id]);
});

test('images move to the assets table (once each) and come back on load', async () => {
  const file = smallProject('With images', [
    { id: 'a1', name: 'dot.png', href: PNG_1PX, w: 1, h: 1 },
    { id: 'a2', name: 'dot copy.png', href: PNG_1PX, w: 1, h: 1 },   // same bytes as a1
    { id: 'a3', name: 'shape.svg', href: SVG, w: 10, h: 10 },
    { id: 'a4', name: 'remote.png', href: 'https://example.com/remote.png', w: 5, h: 5 }, // not a data URL: stays inline
  ]);
  let r = await api('POST', '/projects', { token: state.alice, body: { data: file } });
  assert.equal(r.status, 201);
  const id = r.body.project.id;
  state.imageId = id;

  r = await api('GET', `/projects/${id}/assets`, { token: state.alice });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.assets.map((a) => [a.name, a.type]), [['dot.png', 'image/png'], ['shape.svg', 'image/svg+xml']]);
  state.pngAssetId = r.body.assets[0].id;

  const stored = db.prepare('SELECT data FROM project_versions WHERE project_id = ?').get(id).data;
  assert.ok(!stored.includes('base64'), 'no image data inside the stored version');
  assert.match(stored, /"href":"asset:\d+"/);

  r = await api('GET', `/projects/${id}`, { token: state.alice });
  assert.deepEqual(r.body.data, file);

  r = await api('GET', `/projects/${id}/assets/${state.pngAssetId}`, { token: state.alice });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'image/png');
  assert.match(r.headers.get('content-security-policy'), /sandbox/);
  assert.deepEqual(r.buffer, Buffer.from(PNG_1PX.split(',')[1], 'base64'));

  // Saving the same image again in a new version doesn't store it again.
  r = await api('POST', `/projects/${id}/versions`, { token: state.alice, body: { data: file } });
  assert.equal(r.status, 201);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM assets WHERE project_id = ?').get(id).n, 2);
});

test('saving adds a version; old versions stay loadable; baseVersion detects conflicts', async () => {
  const v2 = structuredClone(euclid);
  v2.project.name = 'Euclid, take two';
  v2.project.dur = 30;
  let r = await api('POST', `/projects/${state.euclidId}/versions`, { token: state.alice, body: { data: v2, baseVersion: 1 } });
  assert.equal(r.status, 201);
  assert.equal(r.body.project.latestVersion, 2);
  assert.equal(r.body.project.name, 'Euclid, take two');

  assert.deepEqual((await api('GET', `/projects/${state.euclidId}`, { token: state.alice })).body.data, v2);
  r = await api('GET', `/projects/${state.euclidId}?version=1`, { token: state.alice });
  assert.equal(r.body.versionNo, 1);
  assert.deepEqual(r.body.data, euclid);

  r = await api('GET', `/projects/${state.euclidId}/versions`, { token: state.alice });
  assert.deepEqual(r.body.versions.map((v) => [v.versionNo, v.duration]), [[2, 30], [1, euclid.project.dur]]);

  r = await api('POST', `/projects/${state.euclidId}/versions`, { token: state.alice, body: { data: euclid, baseVersion: 1 } });
  assert.equal(r.status, 409);
  assert.equal(r.body.latestVersion, 2);
  assert.equal((await api('POST', `/projects/${state.euclidId}/versions`, { token: state.alice, body: { data: euclid, baseVersion: 'x' } })).status, 400);

  assert.equal((await api('GET', `/projects/${state.euclidId}?version=99`, { token: state.alice })).status, 404);
  assert.equal((await api('GET', `/projects/${state.euclidId}?version=abc`, { token: state.alice })).status, 400);
});

test('a bare project object (as in localStorage) is accepted and stored as the file form', async () => {
  const r = await api('POST', '/projects', { token: state.alice, body: { data: euclid.project } });
  assert.equal(r.status, 201);
  const loaded = await api('GET', `/projects/${r.body.project.id}`, { token: state.alice });
  assert.deepEqual(loaded.body.data, { app: 'gamatutor', version: 1, project: euclid.project });
  assert.equal((await api('DELETE', `/projects/${r.body.project.id}`, { token: state.alice })).status, 204);
});

test('invalid project data is rejected', async () => {
  for (const body of [{}, { data: [] }, { data: 'x' }, { data: { project: { objects: 'nope', w: 1, h: 1 } } }, { data: { objects: [], w: 0, h: 10 } }]) {
    const r = await api('POST', '/projects', { token: state.alice, body });
    assert.equal(r.status, 400, JSON.stringify(body));
    assert.ok(r.body.error);
  }
  assert.equal((await api('POST', '/projects', { token: state.alice, raw: '{not json' })).status, 400);
});

test('users cannot see or change each other\'s projects', async () => {
  const r = await api('POST', '/auth/register', { body: { email: 'bob@example.com', name: 'Bob', password: 'bobs password' } });
  state.bob = r.body.token;
  const id = state.euclidId;
  assert.deepEqual((await api('GET', '/projects', { token: state.bob })).body.projects, []);
  assert.equal((await api('GET', `/projects/${id}`, { token: state.bob })).status, 404);
  assert.equal((await api('GET', `/projects/${id}/versions`, { token: state.bob })).status, 404);
  assert.equal((await api('GET', `/projects/${state.imageId}/assets/${state.pngAssetId}`, { token: state.bob })).status, 404);
  assert.equal((await api('POST', `/projects/${id}/versions`, { token: state.bob, body: { data: euclid } })).status, 404);
  assert.equal((await api('DELETE', `/projects/${id}`, { token: state.bob })).status, 404);
  assert.equal((await api('POST', '/events', { token: state.bob, body: { type: 'preview_played', projectId: id } })).status, 400);
});

test('POST /events validates and stores usage events', async () => {
  const count = () => db.prepare(`SELECT COUNT(*) AS n FROM events
    WHERE type NOT IN ('project_created', 'project_saved', 'project_deleted')`).get().n;
  const before = count();

  let r = await api('POST', '/events', { token: state.alice, body: { type: 'preview_played', projectId: state.euclidId } });
  assert.equal(r.status, 201);
  assert.equal(r.body.recorded, 1);

  r = await api('POST', '/events', {
    token: state.alice,
    body: [
      { type: 'project_opened' },
      { type: 'export_video', projectId: state.euclidId, details: { format: 'webm', durationSec: 47, droppedFramesPct: 0 } },
      { type: 'export_html', projectId: state.euclidId, timestamp: '2026-11-01T10:00:00+07:00' },
    ],
  });
  assert.equal(r.status, 201);
  assert.equal(r.body.recorded, 3);
  assert.equal(count(), before + 4);
  const html = db.prepare("SELECT timestamp FROM events WHERE type = 'export_html'").get();
  assert.equal(html.timestamp, '2026-11-01T03:00:00.000Z', 'timestamps are stored in UTC');
  const video = db.prepare("SELECT details FROM events WHERE type = 'export_video'").get();
  assert.deepEqual(JSON.parse(video.details), { format: 'webm', durationSec: 47, droppedFramesPct: 0 });

  const bad = [
    { type: 'project_created' },          // the server records this one itself
    { type: 'Export Video' },
    { type: 'export_video', details: 'webm' },
    { type: 'export_video', projectId: 'abc' },
    { type: 'export_video', projectId: 999999 },
    { type: 'export_video', timestamp: '2999-01-01T00:00:00Z' },
    { type: 'export_video', timestamp: 'yesterday' },
    { type: 'export_video', details: { blob: 'x'.repeat(5000) } },
    [],
    Array.from({ length: 101 }, () => ({ type: 'preview_played' })),
  ];
  for (const body of bad) {
    r = await api('POST', '/events', { token: state.alice, body });
    assert.equal(r.status, 400, JSON.stringify(body).slice(0, 80));
  }
  r = await api('POST', '/events', { token: state.alice, body: [{ type: 'preview_played' }, { type: 'nope!' }] });
  assert.equal(r.status, 400);
  assert.match(r.body.error, /^events\[1\]/);
  assert.equal(count(), before + 4, 'a rejected batch stores nothing');
  assert.equal((await api('POST', '/events', { body: { type: 'preview_played' } })).status, 401);
});

test('deleting a project removes its versions and assets but keeps its events', async () => {
  const id = state.imageId;
  assert.equal((await api('DELETE', `/projects/${id}`, { token: state.alice })).status, 204);
  assert.equal((await api('GET', `/projects/${id}`, { token: state.alice })).status, 404);
  assert.equal((await api('DELETE', `/projects/${id}`, { token: state.alice })).status, 404);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM project_versions WHERE project_id = ?').get(id).n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM assets WHERE project_id = ?').get(id).n, 0);
  const types = db.prepare('SELECT type FROM events WHERE project_id = ? ORDER BY id').all(id).map((e) => e.type);
  assert.deepEqual(types, ['project_created', 'project_saved', 'project_deleted']);

  // An event that arrives late (e.g. an export that finished after the delete) is still accepted.
  assert.equal((await api('POST', '/events', { token: state.alice, body: { type: 'export_video', projectId: id } })).status, 201);
});

test('GET /analytics needs the admin key', async () => {
  assert.equal((await api('GET', '/analytics')).status, 403);
  assert.equal((await api('GET', '/analytics', { headers: { 'X-Admin-Key': 'wrong' } })).status, 403);
  const r = await api('GET', '/analytics?days=7', { headers: { 'X-Admin-Key': ADMIN_KEY } });
  assert.equal(r.status, 200);
  assert.equal(r.body.overview.users, 2);
  assert.equal(r.body.exportsPerDay.rows.length, 7);
  const alice = r.body.projectsPerUser.users.find((u) => u.email === 'alice@example.com');
  assert.deepEqual([alice.projects, alice.created, alice.deleted], [1, 3, 2]);
  assert.equal((await api('GET', '/analytics?days=0', { headers: { 'X-Admin-Key': ADMIN_KEY } })).status, 400);

  const noKey = await startServer(db, {});
  assert.equal((await noKey('GET', '/analytics', { headers: { 'X-Admin-Key': ADMIN_KEY } })).status, 404);
});

test('routing, CORS and body size limit', async () => {
  assert.equal((await api('GET', '/nope')).status, 404);
  const r = await api('PUT', '/projects');
  assert.equal(r.status, 405);
  assert.match(r.headers.get('allow'), /GET/);
  const pre = await api('OPTIONS', '/projects');
  assert.equal(pre.status, 204);
  assert.match(pre.headers.get('access-control-allow-headers'), /Authorization/);
  assert.equal(pre.headers.get('access-control-allow-origin'), '*');

  const tiny = await startServer(db, { maxBodyBytes: 1000 });
  const big = await tiny('POST', '/projects', { token: state.alice, body: { data: euclid } });
  assert.equal(big.status, 413);
});

test('seed data gives a sensible, repeatable analytics report', async () => {
  const now = new Date('2026-12-03T12:00:00Z');
  const run = async () => {
    const seeded = openDb(':memory:');
    await seedDatabase(seeded, { now });
    const result = report(seeded, { now, days: 30 });
    seeded.close();
    return result;
  };
  const a = await run();
  assert.equal(a.overview.users, 5);
  assert.equal(a.overview.assets, 1, 'the logo imported twice is stored once');
  const created = a.featureUsage.find((f) => f.type === 'project_created').count;
  const deleted = a.featureUsage.find((f) => f.type === 'project_deleted').count;
  assert.equal(a.overview.projects, created - deleted);
  assert.equal(a.projectsPerUser.usersWithoutProjects, 1);
  assert.equal(a.exportsPerDay.rows.length, 30);
  assert.equal(a.exportsPerDay.total, a.exportsPerDay.rows.reduce((s, r) => s + r.total, 0));
  assert.ok(a.exportsPerDay.total > 0);
  assert.equal(a.featureUsage[0].type, 'preview_played');
  if (existsSync(EUCLID_EXAMPLE)) assert.equal(a.projectLength.maxDurationSec, 47);

  const b = await run();
  assert.deepEqual(b, a, 'same `now` gives the same data');
});
