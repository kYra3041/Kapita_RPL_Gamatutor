import { createHash, timingSafeEqual } from 'node:crypto';
import { HttpError, Router, readJson, sendJson } from './http.js';
import { bearerToken, login, logout, register, userForToken, userOut } from './auth.js';
import {
  createProject, deleteProject, getAsset, listAssets, listProjects, listVersions, loadProject, saveVersion,
} from './projects.js';
import { recordClientEvents } from './events.js';
import { report } from './analytics.js';

/**
 * Builds the request handler for http.createServer().
 * Options: adminKey (enables GET /analytics), corsOrigin, maxBodyBytes, log.
 */
export function createHandler(db, { adminKey = '', corsOrigin = '*', maxBodyBytes = 25 * 1048576, log = true } = {}) {
  const router = new Router();

  const currentUser = ({ req }) => {
    const user = userForToken(db, bearerToken(req));
    if (!user) throw new HttpError(401, 'Log in first, then send "Authorization: Bearer <token>"');
    return user;
  };
  const idParam = (value, what) => {
    if (!/^\d{1,15}$/.test(value)) throw new HttpError(404, `${what} ${value} not found`);
    return Number(value);
  };
  const body = async (ctx) => (await readJson(ctx.req, maxBodyBytes)) ?? {};
  const optionalInt = (value, name) => {
    if (value === undefined || value === null) return null;
    if (!Number.isInteger(value) || value < 1) throw new HttpError(400, `"${name}" must be a positive whole number`);
    return value;
  };

  /* ---- health ---- */
  router.add('GET', '/health', () => ({ body: { ok: true } }));

  /* ---- accounts ---- */
  router.add('POST', '/auth/register', async (ctx) => ({ status: 201, body: await register(db, await body(ctx)) }));
  router.add('POST', '/auth/login', async (ctx) => ({ body: await login(db, await body(ctx)) }));
  router.add('POST', '/auth/logout', (ctx) => {
    logout(db, bearerToken(ctx.req));
    return { status: 204 };
  });
  router.add('GET', '/auth/me', (ctx) => ({ body: { user: userOut(currentUser(ctx)) } }));

  /* ---- projects ---- */
  router.add('GET', '/projects', (ctx) => ({ body: { projects: listProjects(db, currentUser(ctx).id) } }));

  router.add('POST', '/projects', async (ctx) => {
    const user = currentUser(ctx);
    const { data } = await body(ctx);
    return { status: 201, body: { project: createProject(db, { userId: user.id, data }) } };
  });

  router.add('GET', '/projects/:id', (ctx) => {
    const user = currentUser(ctx);
    const v = ctx.url.searchParams.get('version');
    if (v !== null && !/^[1-9]\d{0,8}$/.test(v)) throw new HttpError(400, '"version" must be a positive whole number');
    return {
      body: loadProject(db, {
        userId: user.id, projectId: idParam(ctx.params.id, 'Project'), versionNo: v === null ? null : Number(v),
      }),
    };
  });

  router.add('DELETE', '/projects/:id', (ctx) => {
    deleteProject(db, { userId: currentUser(ctx).id, projectId: idParam(ctx.params.id, 'Project') });
    return { status: 204 };
  });

  router.add('GET', '/projects/:id/versions', (ctx) => ({
    body: { versions: listVersions(db, { userId: currentUser(ctx).id, projectId: idParam(ctx.params.id, 'Project') }) },
  }));

  // Save = add a new version.
  router.add('POST', '/projects/:id/versions', async (ctx) => {
    const user = currentUser(ctx);
    const projectId = idParam(ctx.params.id, 'Project');
    const { data, baseVersion } = await body(ctx);
    const project = saveVersion(db, { userId: user.id, projectId, data, baseVersion: optionalInt(baseVersion, 'baseVersion') });
    return { status: 201, body: { project } };
  });

  router.add('GET', '/projects/:id/assets', (ctx) => ({
    body: { assets: listAssets(db, { userId: currentUser(ctx).id, projectId: idParam(ctx.params.id, 'Project') }) },
  }));

  router.add('GET', '/projects/:id/assets/:assetId', (ctx) => {
    const asset = getAsset(db, {
      userId: currentUser(ctx).id,
      projectId: idParam(ctx.params.id, 'Project'),
      assetId: idParam(ctx.params.assetId, 'Asset'),
    });
    const bytes = Buffer.from(asset.data);
    ctx.res.writeHead(200, {
      'Content-Type': asset.type,
      'Content-Length': bytes.length,
      'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(asset.name)}`,
      // Uploaded SVGs can contain scripts: never let them run on this origin.
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      'X-Content-Type-Options': 'nosniff',
    });
    ctx.res.end(bytes);
  });

  /* ---- usage events ---- */
  router.add('POST', '/events', async (ctx) => {
    const user = currentUser(ctx);
    const payload = await readJson(ctx.req, maxBodyBytes);
    return { status: 201, body: { recorded: recordClientEvents(db, user.id, payload) } };
  });

  /* ---- analytics (admin only) ---- */
  const keyDigest = (k) => createHash('sha256').update(String(k)).digest();
  router.add('GET', '/analytics', (ctx) => {
    if (!adminKey) throw new HttpError(404, 'Analytics is turned off. Start the server with ADMIN_KEY set to turn it on.');
    const given = ctx.req.headers['x-admin-key'];
    if (!given || !timingSafeEqual(keyDigest(given), keyDigest(adminKey))) {
      throw new HttpError(403, 'Send the admin key in the X-Admin-Key header');
    }
    const days = Number(ctx.url.searchParams.get('days') ?? 30);
    if (!Number.isInteger(days) || days < 1 || days > 366) throw new HttpError(400, '"days" must be 1 to 366');
    return { body: report(db, { days }) };
  });

  return async function handle(req, res) {
    const started = Date.now();
    res.setHeader('Access-Control-Allow-Origin', corsOrigin);
    res.setHeader('Vary', 'Origin');
    try {
      if (req.method === 'OPTIONS') {
        res.writeHead(204, {
          'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
          'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Admin-Key',
          'Access-Control-Max-Age': '600',
        });
        res.end();
        return;
      }
      const url = new URL(req.url, 'http://localhost');
      const match = router.match(req.method, url.pathname);
      if (!match) throw new HttpError(404, `No route for ${req.method} ${url.pathname}`);
      if (match.allowed) {
        res.setHeader('Allow', match.allowed.join(', '));
        throw new HttpError(405, `${req.method} is not allowed here (try ${match.allowed.join(' or ')})`);
      }
      const out = await match.handler({ req, res, url, params: match.params });
      if (!res.headersSent) sendJson(res, out?.status ?? 200, out?.body);
    } catch (err) {
      if (res.headersSent) {
        res.destroy(err);
      } else if (err instanceof HttpError) {
        sendJson(res, err.status, { error: err.message, ...err.extra });
      } else {
        console.error(err);
        sendJson(res, 500, { error: 'Internal server error' });
      }
    } finally {
      if (log) console.log(`${req.method} ${req.url} -> ${res.statusCode} (${Date.now() - started} ms)`);
    }
  };
}
