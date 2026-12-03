"use strict";
/* gamatutor — HTTP client for the gamatutor server (server/README.md) and the login session.
   The server is optional: signed out, or with no server running, the editor works as before.
   The js/ files share one global scope and load in order (see index.html). */

/* Where the server is. Set by <meta name="gamatutor-api"> in index.html. */
const API_BASE = ((document.querySelector('meta[name="gamatutor-api"]') || {}).content || "http://localhost:3000").replace(/\/+$/, "");
const SESSION_KEY = "gamatutor.session.v1"; // { token, user }

function readStore(key) {
  try { return JSON.parse(localStorage.getItem(key) || "null"); } catch { return null; }
}
function writeStore(key, value) {
  try { value == null ? localStorage.removeItem(key) : localStorage.setItem(key, JSON.stringify(value)); } catch {}
}

/** The signed-in user and their token, or null. */
let account = (() => {
  const s = readStore(SESSION_KEY);
  return s && s.token && s.user ? s : null;
})();

function setSession(token, user) {
  account = { token, user };
  writeStore(SESSION_KEY, account);
}
function clearSession() {
  account = null;
  writeStore(SESSION_KEY, null);
}

class ApiError extends Error {
  constructor(status, message, body) {
    super(message);
    this.status = status; // 0 = the server couldn't be reached
    this.body = body || {};
  }
}

/** Calls the server and returns the parsed JSON body (null for 204). Throws ApiError. */
async function api(method, path, body) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (account) headers.Authorization = `Bearer ${account.token}`;
  let res;
  try {
    res = await fetch(API_BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, `Can't reach the gamatutor server at ${API_BASE}. Is it running?`);
  }
  let data = null;
  if (res.status !== 204) {
    try { data = await res.json(); } catch { data = null; }
  }
  if (res.ok) return data;
  // The token expired or was revoked (wrong passwords on /auth/login are 401 too, but don't end a session).
  if (res.status === 401 && account && path !== "/auth/login") onSessionExpired();
  throw new ApiError(res.status, (data && data.error) || `The server answered ${res.status}`, data);
}
