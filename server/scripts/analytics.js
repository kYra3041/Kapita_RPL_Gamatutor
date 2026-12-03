/*
 * The data pipeline: reads the database, computes the numbers in src/analytics.js
 * and prints a report, or writes it as JSON + CSV files.
 *
 *   npm run analytics                          readable report
 *   npm run analytics -- --days 14             exports per day for the last 14 days (default 30)
 *   npm run analytics -- --json                the report as JSON on stdout
 *   npm run analytics -- --out reports         also write reports/analytics.json and one CSV per table
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DEFAULT_DB_PATH, openDb } from '../src/db.js';
import { report } from '../src/analytics.js';

const args = process.argv.slice(2);
const option = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const days = Number(option('--days') ?? 30);
if (!Number.isInteger(days) || days < 1 || days > 366) {
  console.error('--days must be a whole number from 1 to 366');
  process.exit(1);
}

const dbPath = process.env.DB_PATH || DEFAULT_DB_PATH;
const db = openDb(dbPath);
const r = report(db, { days });
db.close();

if (args.includes('--json')) {
  console.log(JSON.stringify(r, null, 2));
  process.exit(0);
}

/* ---- readable report ---- */

function table(rows, columns) {
  const cells = rows.map((row) => columns.map(([, get]) => {
    const v = typeof get === 'function' ? get(row) : row[get];
    return v == null ? '-' : String(v);
  }));
  const widths = columns.map(([h], i) => Math.max(h.length, ...cells.map((c) => c[i].length)));
  const numeric = columns.map((_, i) => cells.every((c) => /^-?[\d.]+%?$|^-$/.test(c[i])));
  const line = (vals) => `  ${vals.map((v, i) => (numeric[i] ? v.padStart(widths[i]) : v.padEnd(widths[i]))).join('  ')}`.trimEnd();
  console.log(line(columns.map(([h]) => h)));
  console.log(line(widths.map((w) => '-'.repeat(w))));
  cells.forEach((c) => console.log(line(c)));
}
const heading = (title) => console.log(`\n${title}\n${'='.repeat(title.length)}`);

const o = r.overview;
console.log(`gamatutor analytics, ${r.generatedAt}`);
console.log(`database: ${dbPath}`);

heading('Overview');
table([o], [['Users', 'users'], ['Active (7 days)', 'activeUsers7d'], ['Projects', 'projects'],
  ['Versions', 'versions'], ['Assets', 'assets'], ['Events', 'events']]);

const ppu = r.projectsPerUser;
heading('Projects per user');
table(ppu.users, [['User', 'name'], ['Projects now', 'projects'], ['Created', 'created'], ['Deleted', 'deleted'],
  ['Saves', 'saves'], ['Exports', 'exports'], ['Last active', (u) => u.lastActive?.slice(0, 16).replace('T', ' ')]]);
console.log(`\n  Average: ${ppu.averageProjects} projects now, ${ppu.averageCreated} created per user. `
  + `${ppu.usersWithoutProjects} user(s) never created a project.`);

heading('Most-used features (events by type)');
table(r.featureUsage, [['Event', 'type'], ['Count', 'count'], ['Users', 'users'], ['Share', (f) => `${f.sharePct}%`]]);

const epd = r.exportsPerDay;
heading(`Exports per day (last ${epd.days} days, UTC)`);
const short = (t) => t.replace('export_', '');
table(epd.rows, [['Day', 'day'], ['Total', 'total'], ...epd.types.map((t) => [short(t), t]),
  ['', (row) => '#'.repeat(row.total)]]);
console.log(`\n  ${epd.total} exports, ${epd.averagePerDay} per day on average.`);

const pl = r.projectLength;
heading('Project length (latest version of each project)');
table([pl], [['Projects', 'projects'], ['Avg duration (s)', 'averageDurationSec'], ['Median (s)', 'medianDurationSec'],
  ['Min (s)', 'minDurationSec'], ['Max (s)', 'maxDurationSec'], ['Avg objects', 'averageObjects'],
  ['Avg keyframes', 'averageKeyframes'], ['Avg versions', 'averageVersions']]);
console.log('');
table(pl.durationBuckets, [['Duration', 'label'], ['Projects', 'projects']]);

/* ---- files ---- */

const outDir = option('--out');
if (outDir) {
  const dir = resolve(outDir);
  mkdirSync(dir, { recursive: true });
  const csv = (rows) => {
    if (!rows.length) return '';
    const cols = Object.keys(rows[0]);
    const cell = (v) => (v == null ? '' : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
    return [cols.join(','), ...rows.map((row) => cols.map((c) => cell(row[c])).join(','))].join('\n') + '\n';
  };
  const { durationBuckets, ...lengthSummary } = pl;
  const files = {
    'analytics.json': `${JSON.stringify(r, null, 2)}\n`,
    'projects-per-user.csv': csv(ppu.users),
    'feature-usage.csv': csv(r.featureUsage),
    'exports-per-day.csv': csv(epd.rows),
    'project-length.csv': csv([lengthSummary]),
    'project-length-buckets.csv': csv(durationBuckets),
  };
  for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), content);
  console.log(`\nWrote ${Object.keys(files).join(', ')} to ${dir}`);
}
