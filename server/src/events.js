import { HttpError } from './http.js';
import { toIso, transaction } from './db.js';

/** Written by the server itself when the projects API is used. Clients must not send these. */
export const SERVER_EVENT_TYPES = ['project_created', 'project_saved', 'project_deleted'];

/** What the editor is expected to send to POST /events. Other snake_case types are accepted too. */
export const CLIENT_EVENT_TYPES = [
  'project_opened', 'preview_played', 'export_video', 'export_html', 'export_svg', 'export_json',
];

const TYPE_RE = /^[a-z][a-z0-9_]{1,49}$/;
const MAX_DETAILS_BYTES = 4096;
const MAX_BATCH = 100;
const CLOCK_SKEW_MS = 5 * 60 * 1000;

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function logEvent(db, { userId, projectId = null, type, details = null, timestamp = new Date() }) {
  db.prepare('INSERT INTO events (user_id, project_id, type, timestamp, details) VALUES (?, ?, ?, ?, ?)')
    .run(userId, projectId, type, toIso(timestamp), details == null ? null : JSON.stringify(details));
}

/**
 * Validates and stores events sent by a client: one event object or an array of them.
 * The whole request is rejected if any event is invalid. Returns the number stored.
 */
export function recordClientEvents(db, userId, body, now = new Date()) {
  const list = Array.isArray(body) ? body : [body];
  if (!list.length || list.length > MAX_BATCH) {
    throw new HttpError(400, `Send one event, or an array of 1 to ${MAX_BATCH} events`);
  }
  // A project counts as the user's if they own it now or created it before deleting it,
  // so events that arrive after a delete (an export finishing, an offline queue) still fit.
  const knownProject = db.prepare(`
    SELECT 1 FROM projects WHERE id = ? AND user_id = ?
    UNION ALL
    SELECT 1 FROM events WHERE project_id = ? AND user_id = ? AND type = 'project_created'
    LIMIT 1`);

  const rows = list.map((e, i) => {
    const fail = (msg) => new HttpError(400, Array.isArray(body) ? `events[${i}]: ${msg}` : msg);
    if (!isObject(e)) throw fail('each event must be an object like {"type": "preview_played"}');

    const { type, projectId = null, details = null, timestamp } = e;
    if (typeof type !== 'string' || !TYPE_RE.test(type)) {
      throw fail('"type" must be snake_case, for example "preview_played" or "export_video"');
    }
    if (SERVER_EVENT_TYPES.includes(type)) {
      throw fail(`"${type}" is recorded by the server when you use the projects API; don't send it here`);
    }
    if (projectId !== null) {
      if (!Number.isInteger(projectId) || projectId < 1) throw fail('"projectId" must be a project id or null');
      if (!knownProject.get(projectId, userId, projectId, userId)) throw fail(`project ${projectId} not found`);
    }
    if (details !== null) {
      if (!isObject(details)) throw fail('"details" must be an object');
      if (Buffer.byteLength(JSON.stringify(details)) > MAX_DETAILS_BYTES) throw fail('"details" is larger than 4 KB');
    }
    let at = now;
    if (timestamp !== undefined) {
      at = new Date(typeof timestamp === 'string' ? timestamp : NaN);
      if (Number.isNaN(at.getTime())) throw fail('"timestamp" must be an ISO 8601 date string');
      if (at.getTime() > new Date(now).getTime() + CLOCK_SKEW_MS) throw fail('"timestamp" is in the future');
    }
    return { userId, projectId, type, details, timestamp: at };
  });

  transaction(db, () => rows.forEach((row) => logEvent(db, row)));
  return rows.length;
}
