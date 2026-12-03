/*
 * Sample data: 5 users, 7 projects (one later deleted) with several versions each,
 * an imported image, and about a month of usage events.
 * Everything goes through the same functions the API uses, with back-dated times.
 * The random numbers are seeded, so the same `now` always gives the same data.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { SERVER_ROOT } from '../src/db.js';
import { register } from '../src/auth.js';
import { createProject, deleteProject, saveVersion } from '../src/projects.js';
import { logEvent } from '../src/events.js';

export const SEED_PASSWORD = 'gamatutor123';
export const EUCLID_EXAMPLE = resolve(SERVER_ROOT, '..', 'examples', 'pythagoras-euclid.json');

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/* ---- project builders (same shape as makeObj() in the editor's app.js) ---- */

const SHAPES = new Set(['rect', 'ellipse', 'polygon']);
const key = (t, v, e = 'easeInOutSine') => ({ t, v, e });

function obj(type, id, name, { x, y, w = 200, h = 200, fill = '#FF896C', ease = 'easeOutCubic', pivot = [0, 0], base = {}, keys = {}, ...extra }) {
  return {
    id, type, name, visible: true, fill, w, h, ease, pivot,
    base: { position: [x, y], scale: 1, rotation: 0, skew: [0, 0], opacity: 1, ...base },
    keys: { position: [], scale: [], rotation: [], skew: [], opacity: [], ...keys },
    ...(SHAPES.has(type) ? { stroke: '#FFFFFF', strokeWidth: 0, fillOpacity: 1, noFill: false } : {}),
    ...extra,
  };
}

function file(name, { w = 1920, h = 1080, fps = 30, dur = 10, bg = '#FAF9F6', objects = [], assets = [] }) {
  const counters = {};
  for (const o of objects) counters[o.type] = (counters[o.type] || 0) + 1;
  return { app: 'gamatutor', version: 1, project: { version: 1, name, w, h, fps, dur, bg, bgMode: 'solid', objects, assets, counters } };
}

const text = (id, name, x, y, value, fontSize, opts = {}) =>
  obj('text', id, name, { x, y, w: 0, h: 0, text: value, fontSize, ...opts });

const LOGO_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240">'
  + '<rect width="240" height="240" rx="56" fill="#FF896C"/>'
  + '<circle cx="120" cy="120" r="64" fill="none" stroke="#FFFFFF" stroke-width="22"/>'
  + '<path d="M120 120h64" stroke="#FFFFFF" stroke-width="22" stroke-linecap="round"/></svg>';
const LOGO_HREF = `data:image/svg+xml;base64,${Buffer.from(LOGO_SVG).toString('base64')}`;

function bouncingBall() {
  const ball = (keys) => obj('ellipse', 'ball', 'Ball', { x: 360, y: 180, w: 140, h: 140, fill: '#FF896C', keys });
  const fall = { position: [key(0, [360, 180], 'easeInQuad'), key(1, [760, 860], 'easeOutQuad')] };
  const bounce = {
    position: [
      key(0, [360, 180], 'easeInQuad'), key(1, [760, 860], 'easeOutQuad'),
      key(1.8, [1080, 480], 'easeInQuad'), key(2.6, [1380, 860], 'easeOutQuad'), key(3.4, [1560, 700], 'easeInQuad'),
    ],
    scale: [key(0.95, 1), key(1, 0.85), key(1.1, 1)],
  };
  const ground = obj('rect', 'ground', 'Ground', { x: 960, y: 1000, w: 1920, h: 140, fill: '#2B2D42' });
  const shadow = obj('ellipse', 'shadow', 'Shadow', {
    x: 760, y: 935, w: 180, h: 30, fill: '#000000', base: { opacity: 0.25 },
    keys: { scale: [key(0, 0.4), key(1, 1), key(1.8, 0.5), key(2.6, 1)] },
  });
  const title = text('title', 'Title', 960, 140, 'Squash & stretch', 72, { fill: '#2B2D42' });
  return [
    file('Bouncing ball', { dur: 4, objects: [ball(fall)] }),
    file('Bouncing ball', { dur: 4, objects: [ground, ball(bounce)] }),
    file('Bouncing ball', { dur: 4, objects: [ground, shadow, ball(bounce), title] }),
  ];
}

function logoReveal() {
  const logo = obj('image', 'logo', 'logo', {
    x: 540, y: 470, w: 360, h: 360, assetId: 'a-logo',
    keys: { scale: [key(0, 0, 'easeOutBack'), key(1.2, 1)], rotation: [key(0, -90, 'easeOutBack'), key(1.2, 0)] },
  });
  const word = text('word', 'Wordmark', 540, 800, 'gamatutor', 96, {
    fill: '#1D1E2C', keys: { opacity: [key(1.2, 0), key(2, 1)], position: [key(1.2, [540, 840]), key(2, [540, 800])] },
  });
  const ring = obj('polygon', 'ring', 'Spark', {
    x: 540, y: 470, w: 520, h: 520, fill: '#FFD166', noFill: true, strokeWidth: 8, stroke: '#FFD166',
    points: [[0, -260], [60, -60], [260, 0], [60, 60], [0, 260], [-60, 60], [-260, 0], [-60, -60]],
    keys: { rotation: [key(0, 0, 'linear'), key(6, 180)], opacity: [key(0.8, 0), key(1.4, 1)] },
  });
  const asset = { id: 'a-logo', name: 'logo.svg', href: LOGO_HREF, w: 240, h: 240 };
  // Version 2 has the same image imported a second time under another name: the server stores it once.
  const copy = { id: 'a-logo-2', name: 'logo (1).svg', href: LOGO_HREF, w: 240, h: 240 };
  return [
    file('Logo reveal', { w: 1080, h: 1080, dur: 6, objects: [logo, word], assets: [asset] }),
    file('Logo reveal', { w: 1080, h: 1080, dur: 6, objects: [ring, logo, word], assets: [asset, copy] }),
  ];
}

function orbit() {
  const sun = obj('ellipse', 'sun', 'Sun', { x: 540, y: 540, w: 220, h: 220, fill: '#FFB703' });
  // The pivot is the sun's centre, measured from the planet's position.
  const planet = obj('ellipse', 'planet', 'Planet', {
    x: 840, y: 540, w: 90, h: 90, fill: '#219EBC', pivot: [-300, 0],
    keys: { rotation: [key(0, 0, 'linear'), key(8, 360)] },
  });
  const moon = obj('ellipse', 'moon', 'Moon', {
    x: 960, y: 540, w: 34, h: 34, fill: '#8ECAE6', pivot: [-420, 0],
    keys: { rotation: [key(0, 0, 'linear'), key(8, 720)] },
  });
  return [
    file('Orbit loop', { w: 1080, h: 1080, dur: 8, bg: '#023047', objects: [sun, planet] }),
    file('Orbit loop', { w: 1080, h: 1080, dur: 8, bg: '#023047', objects: [sun, planet, moon] }),
  ];
}

function titleCard() {
  const heading = text('h', 'Heading', 960, 500, 'Chapter 1', 140, {
    fill: '#FAF9F6', keys: { opacity: [key(0, 0), key(1, 1)], scale: [key(0, 0.8, 'easeOutBack'), key(1, 1)] },
  });
  const sub = text('s', 'Subtitle', 960, 640, 'Fractions, the fun way', 56, {
    fill: '#FFB4A2', keys: { opacity: [key(1, 0), key(1.8, 1)] },
  });
  const line = obj('rect', 'line', 'Underline', {
    x: 960, y: 580, w: 600, h: 8, fill: '#FF896C', keys: { scale: [key(0.6, 0), key(1.4, 1)] },
  });
  return [
    file('Title card', { dur: 5, bg: '#1D1E2C', objects: [heading] }),
    file('Title card', { dur: 5, bg: '#1D1E2C', objects: [heading, line, sub] }),
  ];
}

function sineWave() {
  const pts = [];
  for (let i = 0; i <= 24; i++) pts.push([i * 50 - 600, Math.round(Math.sin((i / 24) * Math.PI * 4) * 120)]);
  const wave = (dur) => obj('polygon', 'wave', 'Wave', {
    x: 960, y: 540, w: 1200, h: 240, fill: '#3A86FF', noFill: true, strokeWidth: 10, stroke: '#3A86FF', points: pts,
    keys: { position: [key(0, [-700, 540], 'easeOutCubic'), key(2, [960, 540])], skew: [key(2, [0, 0]), key(dur, [20, 0])] },
  });
  const label = text('label', 'Label', 960, 820, 'y = sin(x)', 80, { fill: '#1D1E2C', keys: { opacity: [key(2, 0), key(3, 1)] } });
  return [
    file('Sine wave intro', { dur: 12, objects: [wave(12)] }),
    file('Sine wave intro', { dur: 12, objects: [wave(12), label] }),
    file('Sine wave intro', { dur: 15, objects: [wave(15), label] }),
  ];
}

function euclid() {
  if (!existsSync(EUCLID_EXAMPLE)) return null;
  const full = JSON.parse(readFileSync(EUCLID_EXAMPLE, 'utf8'));
  const draft = structuredClone(full);
  draft.project.objects = draft.project.objects.slice(0, 6);
  return [draft, full];
}

const untitled = () => [file('Untitled animation', { dur: 10, objects: [obj('rect', 'r1', 'Rect 01', { x: 960, y: 540 })] })];

/* ---- seeding ---- */

function mulberry32(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export async function seedDatabase(db, { now = new Date() } = {}) {
  const nowMs = new Date(now).getTime();
  const random = mulberry32(20261203);
  const between = (lo, hi) => lo + Math.floor(random() * (hi - lo + 1));
  const pick = (weighted) => {
    let r = random() * weighted.reduce((s, [, w]) => s + w, 0);
    for (const [value, w] of weighted) if ((r -= w) < 0) return value;
    return weighted[0][0];
  };

  const people = [
    ['aisyah@example.com', 'Aisyah Putri', 30],
    ['budi@example.com', 'Budi Santoso', 29],
    ['citra@example.com', 'Citra Lestari', 26],
    ['dimas@example.com', 'Dimas Pratama', 18],
    ['eka@example.com', 'Eka Wijaya', 4],
  ];
  const users = {};
  for (const [email, name, daysAgo] of people) {
    const { user } = await register(db, { email, name, password: SEED_PASSWORD }, new Date(nowMs - daysAgo * DAY));
    users[email.split('@')[0]] = user;
  }

  const plans = [
    { user: 'aisyah', versions: euclid(), startDaysAgo: 27, sessions: 7 },
    { user: 'aisyah', versions: sineWave(), startDaysAgo: 12, sessions: 4 },
    { user: 'budi', versions: bouncingBall(), startDaysAgo: 28, sessions: 9 },
    { user: 'budi', versions: orbit(), startDaysAgo: 9, sessions: 5 },
    { user: 'citra', versions: logoReveal(), startDaysAgo: 24, sessions: 6 },
    { user: 'dimas', versions: titleCard(), startDaysAgo: 16, sessions: 3 },
    { user: 'dimas', versions: untitled(), startDaysAgo: 15, sessions: 1, lifetimeDays: 2, deleteAtEnd: true },
  ].filter((p) => p.versions);

  const exportDetails = (type, p) => ({
    export_video: { format: 'webm', durationSec: p.dur, width: p.w, height: p.h, droppedFramesPct: between(0, 3) },
    export_html: { width: p.w, height: p.h },
    export_svg: { atSec: between(0, Math.floor(p.dur)) },
    export_json: {},
  })[type];

  for (const plan of plans) {
    const userId = users[plan.user].id;
    let clock = nowMs - plan.startDaysAgo * DAY + between(8, 14) * HOUR;
    const step = (minutes) => new Date((clock += minutes * MIN));
    // Work sessions are spread from the start day until now (or the end of lifetimeDays),
    // 0.5 to 1.5 average gaps apart, never in the last 2 hours (so all events are in the past).
    const end = Math.min(nowMs - 2 * HOUR, plan.lifetimeDays ? clock + plan.lifetimeDays * DAY : Infinity);
    const averageGap = (end - clock) / (plan.versions.length + plan.sessions);
    const nextSession = () => {
      const next = clock + averageGap * (0.5 + random());
      if (next > end) return false;
      clock = next;
      return true;
    };
    const event = (type, projectId, details = null) =>
      logEvent(db, { userId, projectId, type, details, timestamp: step(between(2, 15)) });

    const [first, ...later] = plan.versions;
    const p = createProject(db, { userId, data: first, now: step(0) });
    for (let i = between(1, 2); i > 0; i--) event('preview_played', p.id);

    for (const version of later) {
      if (!nextSession()) break;
      event('project_opened', p.id);
      for (let i = between(1, 3); i > 0; i--) event('preview_played', p.id);
      saveVersion(db, { userId, projectId: p.id, data: version, now: step(between(5, 30)) });
    }

    const last = plan.versions[plan.versions.length - 1].project;
    for (let s = 0; s < plan.sessions && nextSession(); s++) {
      event('project_opened', p.id);
      for (let i = between(0, 3); i > 0; i--) event('preview_played', p.id);
      for (let i = between(0, 3); i > 0; i--) {
        const type = pick([['export_video', 40], ['export_html', 25], ['export_json', 20], ['export_svg', 15]]);
        event(type, p.id, exportDetails(type, last));
      }
    }

    if (plan.deleteAtEnd) deleteProject(db, { userId, projectId: p.id, now: step(between(20, 90)) });
  }

  // Eka only opened a project file from disk and watched the preview (no server project).
  const eka = users.eka.id;
  let t = nowMs - 3 * DAY;
  for (const type of ['project_opened', 'preview_played', 'preview_played', 'export_video']) {
    t += between(2, 10) * MIN;
    const details = type === 'export_video' ? { format: 'webm', durationSec: 47, width: 1080, height: 1920, droppedFramesPct: 1 } : null;
    logEvent(db, { userId: eka, projectId: null, type, details, timestamp: new Date(t) });
  }

  return users;
}
