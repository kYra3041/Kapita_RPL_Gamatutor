import { createHash } from 'node:crypto';
import { HttpError } from './http.js';
import { toIso, transaction } from './db.js';
import { logEvent } from './events.js';

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const notFound = (id) => new HttpError(404, `Project ${id} not found`);

/* ------------------------------------------------------------------ input */

/**
 * Accepts what the editor's "Save a copy (.json)" produces ({app, version, project})
 * or a bare project object (what the editor keeps in localStorage), and returns the
 * file form. Checks the same things the editor's File > Open does.
 */
export function toProjectFile(input) {
  if (!isObject(input)) {
    throw new HttpError(400, 'Send the project as "data": the JSON from File > Save a copy (.json)');
  }
  const file = isObject(input.project) ? input : { app: 'gamatutor', version: 1, project: input };
  const p = file.project;
  if (!Array.isArray(p.objects) || !(Number(p.w) > 0) || !(Number(p.h) > 0)) {
    throw new HttpError(400, 'That is not a gamatutor project: project.objects, project.w and project.h are required');
  }
  if (p.assets != null && !Array.isArray(p.assets)) throw new HttpError(400, 'project.assets must be an array');
  return file;
}

const projectName = (file) =>
  (typeof file.project.name === 'string' && file.project.name.trim().slice(0, 200)) || 'Untitled animation';

/* ----------------------------------------------------------------- assets */

const DATA_URL_PREFIX = /^data:(image\/[\w.+-]+);base64,/;
const ASSET_REF = /^asset:(\d+)$/;

/** "data:image/png;base64,..." -> { type, bytes }, or null if it should stay inline. */
function parseDataUrl(href) {
  if (typeof href !== 'string') return null;
  const m = DATA_URL_PREFIX.exec(href.slice(0, 120));
  if (!m) return null;
  const base64 = href.slice(m[0].length);
  const bytes = Buffer.from(base64, 'base64');
  // Only take it out if putting it back gives the identical string.
  if (!bytes.length || bytes.toString('base64') !== base64) return null;
  return { type: m[1], bytes };
}

/** Moves embedded images into the assets table; returns a copy of the file with href "asset:<id>". */
function extractAssets(db, projectId, file, savedAt) {
  const assets = file.project.assets;
  if (!Array.isArray(assets) || !assets.length) return file;
  const find = db.prepare('SELECT id, type FROM assets WHERE project_id = ? AND sha256 = ?');
  const insert = db.prepare(`INSERT INTO assets (project_id, name, type, data, size_bytes, sha256, created_at)
                             VALUES (?, ?, ?, ?, ?, ?, ?)`);
  const stored = assets.map((asset) => {
    const parsed = isObject(asset) && parseDataUrl(asset.href);
    if (!parsed) return asset;
    const sha = createHash('sha256').update(parsed.bytes).digest('hex');
    const existing = find.get(projectId, sha);
    if (existing && existing.type !== parsed.type) return asset; // same bytes, other type: keep inline
    const name = (typeof asset.name === 'string' && asset.name.slice(0, 255)) || 'image';
    const id = existing
      ? existing.id
      : insert.run(projectId, name, parsed.type, parsed.bytes, parsed.bytes.length, sha, savedAt).lastInsertRowid;
    return { ...asset, href: `asset:${id}` };
  });
  return { ...file, project: { ...file.project, assets: stored } };
}

/** The reverse of extractAssets. Only looks up assets of this project. */
function restoreAssets(db, projectId, file) {
  const assets = file?.project?.assets;
  if (!Array.isArray(assets)) return file;
  const get = db.prepare('SELECT type, data FROM assets WHERE id = ? AND project_id = ?');
  const cache = new Map();
  file.project.assets = assets.map((asset) => {
    const m = isObject(asset) && typeof asset.href === 'string' && ASSET_REF.exec(asset.href);
    if (!m) return asset;
    if (!cache.has(m[1])) {
      const row = get.get(Number(m[1]), projectId);
      cache.set(m[1], row ? `data:${row.type};base64,${Buffer.from(row.data).toString('base64')}` : null);
    }
    const href = cache.get(m[1]);
    return href ? { ...asset, href } : asset;
  });
  return file;
}

/* --------------------------------------------------------------- projects */

const PROJECT_SELECT = `
  SELECT p.id, p.name, p.created_at, p.updated_at, v.version_no AS latest_version,
         json_extract(v.data, '$.project.w')   AS width,
         json_extract(v.data, '$.project.h')   AS height,
         json_extract(v.data, '$.project.fps') AS fps,
         json_extract(v.data, '$.project.dur') AS duration,
         json_array_length(v.data, '$.project.objects') AS object_count
  FROM projects p JOIN latest_versions v ON v.project_id = p.id`;

const projectOut = (r) => ({
  id: r.id,
  name: r.name,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  latestVersion: r.latest_version,
  width: r.width,
  height: r.height,
  fps: r.fps,
  duration: r.duration,
  objectCount: r.object_count,
});

export function listProjects(db, userId) {
  return db.prepare(`${PROJECT_SELECT} WHERE p.user_id = ? ORDER BY p.updated_at DESC, p.id DESC`)
    .all(userId).map(projectOut);
}

/** A project's summary. 404 if it doesn't exist or belongs to someone else. */
export function getProject(db, userId, projectId) {
  const row = db.prepare(`${PROJECT_SELECT} WHERE p.id = ? AND p.user_id = ?`).get(projectId, userId);
  if (!row) throw notFound(projectId);
  return projectOut(row);
}

function insertVersion(db, projectId, versionNo, file, savedAt) {
  const stored = extractAssets(db, projectId, file, savedAt);
  db.prepare('INSERT INTO project_versions (project_id, version_no, data, saved_at) VALUES (?, ?, ?, ?)')
    .run(projectId, versionNo, JSON.stringify(stored), savedAt);
}

/** Creates a project whose version 1 is `data`. */
export function createProject(db, { userId, data, now = new Date() }) {
  const file = toProjectFile(data);
  const ts = toIso(now);
  return transaction(db, () => {
    const id = Number(db.prepare('INSERT INTO projects (user_id, name, created_at, updated_at) VALUES (?, ?, ?, ?)')
      .run(userId, projectName(file), ts, ts).lastInsertRowid);
    insertVersion(db, id, 1, file, ts);
    logEvent(db, { userId, projectId: id, type: 'project_created', timestamp: ts, details: { version: 1 } });
    return getProject(db, userId, id);
  });
}

/**
 * Saves `data` as the next version. If baseVersion is given and another save has
 * happened since (e.g. in a second tab), nothing is saved and a 409 is returned.
 */
export function saveVersion(db, { userId, projectId, data, baseVersion = null, now = new Date() }) {
  const file = toProjectFile(data);
  const ts = toIso(now);
  return transaction(db, () => {
    const { latestVersion } = getProject(db, userId, projectId);
    if (baseVersion !== null && baseVersion !== latestVersion) {
      throw new HttpError(409, `Version ${latestVersion} was saved after version ${baseVersion}. Load it first, or save without baseVersion to overwrite.`, { latestVersion });
    }
    const versionNo = latestVersion + 1;
    insertVersion(db, projectId, versionNo, file, ts);
    db.prepare('UPDATE projects SET name = ?, updated_at = ? WHERE id = ?').run(projectName(file), ts, projectId);
    logEvent(db, { userId, projectId, type: 'project_saved', timestamp: ts, details: { version: versionNo } });
    return getProject(db, userId, projectId);
  });
}

/** Loads the latest version (or `versionNo`) as the editor's .json file, images included. */
export function loadProject(db, { userId, projectId, versionNo = null }) {
  const project = getProject(db, userId, projectId);
  const row = versionNo === null
    ? db.prepare('SELECT version_no, data, saved_at FROM latest_versions WHERE project_id = ?').get(projectId)
    : db.prepare('SELECT version_no, data, saved_at FROM project_versions WHERE project_id = ? AND version_no = ?')
      .get(projectId, versionNo);
  if (!row) throw new HttpError(404, `Project ${projectId} has no version ${versionNo}`);
  return {
    project,
    versionNo: row.version_no,
    savedAt: row.saved_at,
    data: restoreAssets(db, projectId, JSON.parse(row.data)),
  };
}

export function listVersions(db, { userId, projectId }) {
  getProject(db, userId, projectId);
  return db.prepare(`
    SELECT version_no, saved_at,
           json_extract(data, '$.project.dur') AS duration,
           json_array_length(data, '$.project.objects') AS object_count
    FROM project_versions WHERE project_id = ? ORDER BY version_no DESC`).all(projectId)
    .map((r) => ({ versionNo: r.version_no, savedAt: r.saved_at, duration: r.duration, objectCount: r.object_count }));
}

/** Deletes a project with all its versions and assets. Its events are kept. */
export function deleteProject(db, { userId, projectId, now = new Date() }) {
  transaction(db, () => {
    const project = getProject(db, userId, projectId);
    db.prepare('DELETE FROM projects WHERE id = ?').run(projectId);
    logEvent(db, {
      userId, projectId, type: 'project_deleted', timestamp: now,
      details: { name: project.name, versions: project.latestVersion },
    });
  });
}

export function listAssets(db, { userId, projectId }) {
  getProject(db, userId, projectId);
  return db.prepare(`SELECT id, name, type, size_bytes, sha256, created_at FROM assets
                     WHERE project_id = ? ORDER BY id`).all(projectId)
    .map((r) => ({ id: r.id, name: r.name, type: r.type, sizeBytes: r.size_bytes, sha256: r.sha256, createdAt: r.created_at }));
}

export function getAsset(db, { userId, projectId, assetId }) {
  getProject(db, userId, projectId);
  const row = db.prepare('SELECT name, type, data FROM assets WHERE id = ? AND project_id = ?').get(assetId, projectId);
  if (!row) throw new HttpError(404, `Asset ${assetId} not found in project ${projectId}`);
  return row;
}
