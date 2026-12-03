/*
 * Turns the raw tables (mostly `events`) into a few numbers.
 * Used by GET /analytics and by `npm run analytics`. Read-only.
 */
import { toIso } from './db.js';
import { CLIENT_EVENT_TYPES } from './events.js';

const DAY_MS = 86_400_000;
const round = (n, digits = 1) => (n == null || Number.isNaN(n) ? null : Math.round(n * 10 ** digits) / 10 ** digits);
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
function median(xs) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Totals, plus users with at least one event in the last 7 days. */
export function overview(db, { now = new Date() } = {}) {
  const since = toIso(new Date(now).getTime() - 7 * DAY_MS);
  const r = db.prepare(`
    SELECT (SELECT COUNT(*) FROM users)            AS users,
           (SELECT COUNT(*) FROM projects)         AS projects,
           (SELECT COUNT(*) FROM project_versions) AS versions,
           (SELECT COUNT(*) FROM assets)           AS assets,
           (SELECT COUNT(*) FROM events)           AS events,
           (SELECT COUNT(DISTINCT user_id) FROM events WHERE timestamp >= ?) AS active_users_7d`).get(since);
  return {
    users: r.users, projects: r.projects, versions: r.versions, assets: r.assets,
    events: r.events, activeUsers7d: r.active_users_7d,
  };
}

/** Per user: projects owned now, created/deleted ever (from events), saves and exports. */
export function projectsPerUser(db) {
  const users = db.prepare(`
    SELECT u.id, u.name, u.email,
           (SELECT COUNT(*) FROM projects p WHERE p.user_id = u.id) AS projects,
           COUNT(e.id) FILTER (WHERE e.type = 'project_created') AS created,
           COUNT(e.id) FILTER (WHERE e.type = 'project_deleted') AS deleted,
           COUNT(e.id) FILTER (WHERE e.type = 'project_saved')   AS saves,
           COUNT(e.id) FILTER (WHERE e.type GLOB 'export_*')     AS exports,
           MAX(e.timestamp) AS last_active
    FROM users u LEFT JOIN events e ON e.user_id = u.id
    GROUP BY u.id
    ORDER BY created DESC, u.id`).all()
    .map((r) => ({
      userId: r.id, name: r.name, email: r.email, projects: r.projects, created: r.created,
      deleted: r.deleted, saves: r.saves, exports: r.exports, lastActive: r.last_active,
    }));
  return {
    averageProjects: round(mean(users.map((u) => u.projects)), 2),
    averageCreated: round(mean(users.map((u) => u.created)), 2),
    usersWithoutProjects: users.filter((u) => u.created === 0).length,
    users,
  };
}

/** Every event type, most frequent first. */
export function featureUsage(db) {
  const rows = db.prepare(`
    SELECT type, COUNT(*) AS count, COUNT(DISTINCT user_id) AS users
    FROM events GROUP BY type ORDER BY count DESC, type`).all();
  const total = rows.reduce((sum, r) => sum + r.count, 0);
  return rows.map((r) => ({ type: r.type, count: r.count, users: r.users, sharePct: round((100 * r.count) / total) }));
}

/** Exports per UTC day for the last `days` days (today included), with days that had none as 0. */
export function exportsPerDay(db, { days = 30, now = new Date() } = {}) {
  const end = new Date(now);
  const firstDay = Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate()) - (days - 1) * DAY_MS;
  const counts = db.prepare(`
    SELECT date(timestamp) AS day, type, COUNT(*) AS count
    FROM events WHERE type GLOB 'export_*' AND timestamp >= ?
    GROUP BY day, type`).all(toIso(firstDay));

  const types = [...new Set([...CLIENT_EVENT_TYPES.filter((t) => t.startsWith('export_')), ...counts.map((c) => c.type)])];
  const byDay = new Map();
  for (let i = 0; i < days; i++) {
    const day = toIso(firstDay + i * DAY_MS).slice(0, 10);
    byDay.set(day, { day, total: 0, ...Object.fromEntries(types.map((t) => [t, 0])) });
  }
  for (const c of counts) {
    const row = byDay.get(c.day);
    if (!row) continue;
    row[c.type] = c.count;
    row.total += c.count;
  }
  const rows = [...byDay.values()];
  const total = rows.reduce((sum, r) => sum + r.total, 0);
  return { days, types, total, averagePerDay: round(total / days, 2), rows };
}

/** Length of current projects (latest version): animation duration, objects, keyframes, versions. */
export function projectLength(db) {
  const rows = db.prepare(`
    SELECT lv.project_id,
           json_extract(lv.data, '$.project.dur') AS duration,
           json_array_length(lv.data, '$.project.objects') AS objects,
           lv.version_no AS versions,
           (SELECT COUNT(*)
              FROM json_each(lv.data, '$.project.objects') AS o,
                   json_each(o.value, '$.keys') AS k,
                   json_each(k.value) AS kf) AS keyframes
    FROM latest_versions lv`).all();
  const durations = rows.map((r) => Number(r.duration)).filter((d) => d > 0);
  const buckets = [
    ['under 10 s', 0, 10], ['10-30 s', 10, 30], ['30-60 s', 30, 60], ['1-3 min', 60, 180], ['3 min or more', 180, Infinity],
  ].map(([label, lo, hi]) => ({ label, projects: durations.filter((d) => d >= lo && d < hi).length }));
  return {
    projects: rows.length,
    averageDurationSec: round(mean(durations)),
    medianDurationSec: round(median(durations)),
    minDurationSec: durations.length ? Math.min(...durations) : null,
    maxDurationSec: durations.length ? Math.max(...durations) : null,
    averageObjects: round(mean(rows.map((r) => r.objects))),
    averageKeyframes: round(mean(rows.map((r) => r.keyframes))),
    averageVersions: round(mean(rows.map((r) => r.versions))),
    durationBuckets: buckets,
  };
}

export function report(db, { days = 30, now = new Date() } = {}) {
  return {
    generatedAt: toIso(now),
    overview: overview(db, { now }),
    projectsPerUser: projectsPerUser(db),
    featureUsage: featureUsage(db),
    exportsPerDay: exportsPerDay(db, { days, now }),
    projectLength: projectLength(db),
  };
}
