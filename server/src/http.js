/* A very small HTTP toolkit: errors, JSON bodies and a path router. */

/** Throw this from a route to send `{ error: message, ...extra }` with the given status. */
export class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

export function sendJson(res, status, body) {
  if (body === undefined || status === 204) {
    res.writeHead(status);
    res.end();
    return;
  }
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(text),
  });
  res.end(text);
}

/** Reads and parses a JSON request body. Returns undefined for an empty body. */
export async function readJson(req, limitBytes) {
  const tooLarge = () => {
    req.resume(); // drain the rest so the response can still be sent
    return new HttpError(413, `Request body is larger than ${Math.round(limitBytes / 1048576)} MB`);
  };
  if (Number(req.headers['content-length']) > limitBytes) throw tooLarge();
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limitBytes) throw tooLarge();
    chunks.push(chunk);
  }
  if (!size) return undefined;
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'Request body is not valid JSON');
  }
}

/** Routes like "/projects/:id/versions". Path parameters arrive as strings in `params`. */
export class Router {
  #routes = [];

  add(method, pattern, handler) {
    const names = [];
    const source = pattern.replace(/:(\w+)/g, (_, name) => {
      names.push(name);
      return '([^/]+)';
    });
    this.#routes.push({ method, re: new RegExp(`^${source}/?$`), names, handler });
    return this;
  }

  /** -> { handler, params } | { allowed: [methods] } (path exists, wrong method) | null */
  match(method, path) {
    const allowed = [];
    for (const route of this.#routes) {
      const m = route.re.exec(path);
      if (!m) continue;
      if (route.method !== method) {
        allowed.push(route.method);
        continue;
      }
      const params = {};
      route.names.forEach((name, i) => { params[name] = decodeURIComponent(m[i + 1]); });
      return { handler: route.handler, params };
    }
    return allowed.length ? { allowed } : null;
  }
}
