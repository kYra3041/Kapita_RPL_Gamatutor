"use strict";
/* gamatutor — Helpers and icons.
   The js/ files share one global scope and load in order (see index.html). */

/* =========================== 2. HELPERS ================================== */
const NS = "http://www.w3.org/2000/svg";
const $ = (id) => document.getElementById(id);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const clone = (v) => (Array.isArray(v) ? v.slice() : v);
const uid = () => Math.random().toString(36).slice(2, 9);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const round = (v, d = 1) => { const m = Math.pow(10, d); return Math.round(v * m) / m; };
const num = (raw) => parseFloat(String(raw).replace(",", ".").replace(/[^0-9.\-]/g, ""));
const isHex = (s) => /^#?[0-9a-f]{6}$/i.test(s.trim()) || /^#?[0-9a-f]{3}$/i.test(s.trim());
function normHex(s) {
  s = s.trim().replace("#", "");
  if (s.length === 3) s = s.split("").map((c) => c + c).join("");
  return "#" + s.toUpperCase();
}

const ICONS = {
  cursor: '<path d="M4.04 4.69a.5.5 0 0 1 .65-.65l16 6.5a.5.5 0 0 1-.06.95l-6.13 1.58a2 2 0 0 0-1.43 1.43l-1.58 6.13a.5.5 0 0 1-.95.06z"/>',
  pencil: '<path d="M21.17 6.81a2.82 2.82 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z"/><path d="m15 5 4 4"/>',
  square: '<rect x="3.5" y="3.5" width="17" height="17" rx="1"/>',
  circle: '<circle cx="12" cy="12" r="9"/>',
  polygon: '<path d="M12 3.5 21 10l-3.5 10.5h-11L3 10z"/>',
  type: '<path d="M5 4h14"/><path d="M12 4v16"/><path d="M8.5 20h7"/>',
  hand: '<path d="M18 11V6a2 2 0 0 0-4 0"/><path d="M14 10V4a2 2 0 0 0-4 0v2"/><path d="M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/>',
  download: '<path d="M12 15V3"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/>',
  question: '<path d="M9.1 9a3 3 0 0 1 5.82 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  eye: '<path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M10.73 5.08a10.74 10.74 0 0 1 11.2 6.57 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-1.44 2.49"/><path d="M14.08 14.16a3 3 0 0 1-4.24-4.24"/><path d="M17.48 17.5a10.75 10.75 0 0 1-15.42-5.15 1 1 0 0 1 0-.7 10.75 10.75 0 0 1 4.45-5.14"/><path d="m2 2 20 20"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  redo: '<path d="M21 12a9 9 0 1 1-2.64-6.36L21 8"/><path d="M21 3v5h-5"/>',
  arrowUpRight: '<path d="M7 17 17 7"/><path d="M8 7h9v9"/>',
  arrowRight: '<path d="M5 12h14"/><path d="m13 6 6 6-6 6"/>',
  chevronDown: '<path d="m6 9 6 6 6-6"/>',
  play: '<path d="M7 4.5v15l12-7.5z"/>',
  pause: '<path d="M8 5v14"/><path d="M16 5v14"/>',
  skipBack: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M15 9v6l-5-3z" fill="currentColor"/><path d="M8 9v6"/>',
  skipFwd: '<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M9 9v6l5-3z" fill="currentColor"/><path d="M16 9v6"/>',
  loop: '<path d="M20.5 12a8.5 8.5 0 1 1-2.5-6"/><path d="M19 3v4h-4"/>',
  diamond: '<path d="M12 3.5 20.5 12 12 20.5 3.5 12z"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.09-3.09a2 2 0 0 0-2.82 0L6 21"/>',
  squiggle: '<path d="M3 16c2.5-6 5-9 7.5-5.5S15.5 15 21 7"/>',
  copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2"/>',
  film: '<rect x="2.5" y="3.5" width="19" height="17" rx="2"/><path d="M7 3.5v17M17 3.5v17M2.5 8h4.5M2.5 12h19M2.5 16h4.5M17 8h4.5M17 16h4.5"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
  sparkle: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/>',
  cloud: '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  logOut: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
};
function icon(name, cls = "") {
  return `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ""}</svg>`;
}
function hydrateIcons(root = document) {
  $$("i[data-icon]", root).forEach((el) => { el.outerHTML = icon(el.dataset.icon); });
}
const TYPE_ICON = { rect: "square", ellipse: "circle", polygon: "polygon", text: "type", path: "squiggle", image: "image" };
const TYPE_LABEL = { rect: "Rect", ellipse: "Circle", polygon: "Polygon", text: "Text", path: "Path", image: "Image" };
const isShape = (o) => o.type === "rect" || o.type === "ellipse" || o.type === "polygon";

function fmtTC(t, fps) {
  const total = Math.round(t * fps);
  const f = total % fps, s = Math.floor(total / fps);
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60, f].map((n) => String(n).padStart(2, "0")).join(":");
}
function parseTC(str, fps) {
  str = String(str).trim();
  if (/^\d+(\.\d+)?\s*s?$/i.test(str)) return parseFloat(str);
  const parts = str.split(":").map((x) => Number(x));
  if (!parts.length || parts.some((x) => isNaN(x) || x < 0)) return NaN;
  while (parts.length < 4) parts.unshift(0);
  const [h, m, s, f] = parts.slice(-4);
  return h * 3600 + m * 60 + s + f / fps;
}
const fmtSec = (t) => (Math.round(t * 100) / 100).toFixed(2) + "s";

