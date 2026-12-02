"use strict";
/* ==========================================================================
   gamatutor — Animation Studio
   --------------------------------------------------------------------------
   1. Runtime (pure functions — also embedded into the HTML export)
   2. Helpers & icons
   3. State, history, persistence
   4. Setup screen
   5. Editor: stage, tools, selection
   6. Editor: layers / assets / onboarding
   7. Editor: properties panel
   8. Editor: timeline & playback
   9. Menus, dialogs, export, preview
   10. Keyboard & boot
   ========================================================================== */

/* =========================== 1. RUNTIME ================================== */
function makeEasings() {
  const PI = Math.PI;
  function bounceOut(t) {
    const n = 7.5625, d = 2.75;
    if (t < 1 / d) return n * t * t;
    if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
    if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
    return n * (t -= 2.625 / d) * t + 0.984375;
  }
  const base = {
    Sine: (t) => 1 - Math.cos((t * PI) / 2),
    Quad: (t) => t * t,
    Cubic: (t) => t * t * t,
    Quart: (t) => t * t * t * t,
    Expo: (t) => (t === 0 ? 0 : Math.pow(2, 10 * t - 10)),
    Back: (t) => 2.70158 * t * t * t - 1.70158 * t * t,
    Elastic: (t) => (t === 0 || t === 1 ? t : -Math.pow(2, 10 * t - 10) * Math.sin((t * 10 - 10.75) * ((2 * PI) / 3))),
    Bounce: (t) => 1 - bounceOut(1 - t),
  };
  const E = { linear: (t) => t, hold: (t) => (t < 1 ? 0 : 1) };
  Object.keys(base).forEach((k) => {
    const f = base[k];
    E["easeIn" + k] = f;
    E["easeOut" + k] = (t) => 1 - f(1 - t);
    E["easeInOut" + k] = (t) => (t < 0.5 ? f(2 * t) / 2 : 1 - f(2 - 2 * t) / 2);
  });
  return E;
}

function valueAt(o, prop, t, E) {
  const k = o.keys[prop];
  if (!k || !k.length) return prop === "skew" && !o.base.skew ? [0, 0] : o.base[prop];
  if (t <= k[0].t) return k[0].v;
  const last = k[k.length - 1];
  if (t >= last.t) return last.v;
  for (let i = 0; i < k.length - 1; i++) {
    const a = k[i], b = k[i + 1];
    if (t >= a.t && t <= b.t) {
      const f = (E[a.e] || E.linear)((t - a.t) / (b.t - a.t || 1));
      return Array.isArray(a.v) ? a.v.map((x, j) => x + (b.v[j] - x) * f) : a.v + (b.v - a.v) * f;
    }
  }
  return last.v;
}

function buildEl(o, doc, assets) {
  const NS = "http://www.w3.org/2000/svg";
  const g = doc.createElementNS(NS, "g");
  let s;
  if (o.type === "rect") {
    s = doc.createElementNS(NS, "rect");
    s.setAttribute("x", -o.w / 2); s.setAttribute("y", -o.h / 2);
    s.setAttribute("width", o.w); s.setAttribute("height", o.h);
    s.setAttribute("rx", o.radius || 0);
  } else if (o.type === "ellipse") {
    s = doc.createElementNS(NS, "ellipse");
    s.setAttribute("rx", o.w / 2); s.setAttribute("ry", o.h / 2);
  } else if (o.type === "polygon") {
    s = doc.createElementNS(NS, "polygon");
    s.setAttribute("points", (o.points || []).map((p) => p[0] + "," + p[1]).join(" "));
  } else if (o.type === "text") {
    s = doc.createElementNS(NS, "text");
    s.textContent = o.text;
    s.setAttribute("font-size", o.fontSize);
    s.setAttribute("font-family", "DM Sans, system-ui, sans-serif");
    s.setAttribute("font-weight", "600");
    s.setAttribute("text-anchor", "middle");
    s.setAttribute("dominant-baseline", "central");
  } else if (o.type === "path") {
    s = doc.createElementNS(NS, "path");
    s.setAttribute("d", o.d);
    s.setAttribute("fill", "none");
    s.setAttribute("stroke", o.fill);
    s.setAttribute("stroke-width", o.strokeWidth);
    s.setAttribute("stroke-linecap", "round");
    s.setAttribute("stroke-linejoin", "round");
  } else {
    s = doc.createElementNS(NS, "image");
    const a = (assets || []).find((x) => x.id === o.assetId);
    s.setAttribute("href", a ? a.href : "");
    s.setAttribute("x", -o.w / 2); s.setAttribute("y", -o.h / 2);
    s.setAttribute("width", o.w); s.setAttribute("height", o.h);
    s.setAttribute("preserveAspectRatio", "none");
  }
  if (o.type === "text") s.setAttribute("fill", o.fill);
  if (o.type === "rect" || o.type === "ellipse" || o.type === "polygon") {
    s.setAttribute("fill", o.noFill ? "none" : o.fill);
    s.setAttribute("fill-opacity", o.fillOpacity == null ? 1 : o.fillOpacity);
    if (o.strokeWidth > 0) {
      s.setAttribute("stroke", o.stroke || "#FFFFFF");
      s.setAttribute("stroke-width", o.strokeWidth);
      if (o.type === "polygon") s.setAttribute("stroke-linejoin", "round");
    }
  }
  g.appendChild(s);
  return g;
}

function applyObj(g, o, t, E) {
  const p = valueAt(o, "position", t, E);
  const s = valueAt(o, "scale", t, E);
  const r = valueAt(o, "rotation", t, E);
  const k = valueAt(o, "skew", t, E);
  const op = valueAt(o, "opacity", t, E);
  const v = o.pivot || [0, 0];
  // Applied to the geometry right to left, around the pivot: scale, skew X, skew Y, rotate.
  // Each skew is a separate pure shear (determinant 1), so skewing never changes the area.
  g.setAttribute("transform", "translate(" + (p[0] + v[0]) + " " + (p[1] + v[1]) + ") rotate(" + r + ")" +
    " skewY(" + k[1] + ") skewX(" + k[0] + ") scale(" + s + ") translate(" + -v[0] + " " + -v[1] + ")");
  g.setAttribute("opacity", Math.max(0, Math.min(1, op)));
  g.style.display = o.visible === false ? "none" : "";
}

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

/* ====================== 3. STATE / HISTORY / STORAGE ===================== */
const E = makeEasings();
const DEFAULT_EASE = "easeOutCubic";
const EASE_FAMILIES = ["Sine", "Quad", "Cubic", "Quart", "Expo", "Back", "Elastic", "Bounce"];
const EASE_OPTIONS = [["linear", "Linear"], ["hold", "Hold (step)"]];
EASE_FAMILIES.forEach((f) => {
  EASE_OPTIONS.push(["easeIn" + f, "Ease in · " + f], ["easeOut" + f, "Ease out · " + f], ["easeInOut" + f, "Ease in-out · " + f]);
});
const easeLabel = (e) => (EASE_OPTIONS.find((x) => x[0] === e) || ["", "Linear"])[1];
const PROP_ORDER = ["position", "scale", "rotation", "skew", "opacity"];
const PROP_LABEL = { position: "Position", scale: "Scale", rotation: "Rotation", skew: "Skew", opacity: "Opacity" };
const MAX_SKEW = 89; // degrees; a shear of 90° is infinite
const TL_MIN_PPS = 10, TL_MAX_PPS = 1200;
const STORE_KEY = "gamatutor.project.v1";
const PREF_KEY = "gamatutor.prefs.v1";

let P = null; // the current project
const ui = {
  now: 0, selId: null, selKey: null, tool: "select",
  zoom: 1, fit: true, panX: 0, panY: 0,
  pps: 300, autoKey: false, loop: false, playing: false, anim: null, raf: 0,
  rightTab: "object", leftTab: "layers", sceneOpen: true, collapsed: {},
  fill: "#FF896C", played: false, spaceDown: false, spacePanned: false,
  lastSaved: 0, lastNudge: 0, pendingSnap: null, poly: null,
};
const prefs = Object.assign({ onboardHidden: false }, JSON.parse(localStorage.getItem(PREF_KEY) || "{}"));
const savePrefs = () => localStorage.setItem(PREF_KEY, JSON.stringify(prefs));

const els = new Map(); // object id -> <g>
let svg, objLayer, selLayer, bgRect;
const undoStack = [], redoStack = [];

const selObj = () => (P && P.objects.find((o) => o.id === ui.selId)) || null;
const cur = (o, prop) => valueAt(o, prop, ui.now, E);
const snap = (t) => Math.round(t * P.fps) / P.fps;
const hasKeyAt = (o, prop, t = ui.now) => o.keys[prop].some((k) => Math.abs(k.t - t) < 1e-6);
const anyKeys = (o) => PROP_ORDER.some((p) => o.keys[p].length);

function snapshot() {
  const { assets, ...rest } = P;
  return JSON.stringify(rest);
}
function checkpoint() {
  undoStack.push(snapshot());
  if (undoStack.length > 150) undoStack.shift();
  redoStack.length = 0;
  updateUndoButtons();
}
function dropNoopCheckpoint() {
  if (undoStack.length && undoStack[undoStack.length - 1] === snapshot()) undoStack.pop();
  updateUndoButtons();
}
function restore(s) {
  const assets = P.assets;
  P = JSON.parse(s);
  P.assets = assets;
  if (!selObj()) ui.selId = null;
  ui.selKey = null;
  ui.now = Math.min(ui.now, P.dur);
  applyStageSettings();
  rebuildStage();
  renderAll(true);
  markDirty();
}
function undo() {
  if (!undoStack.length) return toast("Nothing to undo");
  stop();
  redoStack.push(snapshot());
  restore(undoStack.pop());
  updateUndoButtons();
}
function redo() {
  if (!redoStack.length) return toast("Nothing to redo");
  stop();
  undoStack.push(snapshot());
  restore(redoStack.pop());
  updateUndoButtons();
}
function updateUndoButtons() {
  $("undoBtn").disabled = !undoStack.length;
  $("redoBtn").disabled = !redoStack.length;
}

let saveTimer = 0;
function markDirty() {
  const st = $("saveState");
  st.className = "save-state saving";
  $("saveText").textContent = "Saving…";
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 450);
}
function saveNow() {
  const st = $("saveState");
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(P));
    ui.lastSaved = Date.now();
    st.className = "save-state";
    $("saveText").textContent = "All changes saved";
  } catch (err) {
    st.className = "save-state error";
    $("saveText").textContent = "Not saved — browser storage is full. Use File › Save copy.";
  }
  updateSavedLabel();
}
function updateSavedLabel() {
  if (!ui.lastSaved) { $("savedLabel").textContent = "Not saved yet"; return; }
  const m = Math.floor((Date.now() - ui.lastSaved) / 60000);
  $("savedLabel").textContent = m < 1 ? "Saved just now" : m === 1 ? "Saved 1 min ago" : `Saved ${m} min ago`;
}
function loadSaved() {
  try {
    const p = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
    return p && Array.isArray(p.objects) ? p : null;
  } catch { return null; }
}

/* Fill in fields that older gamatutor.project.v1 saves don't have. */
function normalizeProject(p) {
  p.assets = p.assets || [];
  p.counters = p.counters || {};
  p.objects.forEach((o) => {
    o.base = o.base || {};
    o.keys = o.keys || {};
    o.base.skew = o.base.skew || [0, 0];
    o.pivot = o.pivot || [0, 0];
    PROP_ORDER.forEach((k) => { o.keys[k] = o.keys[k] || []; });
    if (o.type === "polygon") o.points = o.points || [];
    if (isShape(o)) {
      o.stroke = o.stroke || "#FFFFFF";
      o.strokeWidth = o.strokeWidth || 0;
      o.fillOpacity = o.fillOpacity == null ? 1 : o.fillOpacity;
      o.noFill = !!o.noFill;
    }
  });
  return p;
}

/* ============================ 4. SETUP =================================== */
function initSetup() {
  const presets = $$(".preset");
  const syncPreset = () => {
    const w = +$("pW").value, h = +$("pH").value;
    presets.forEach((b) => {
      const on = +b.dataset.w === w && +b.dataset.h === h;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-checked", on);
    });
  };
  presets.forEach((b) => b.addEventListener("click", () => {
    $("pW").value = b.dataset.w; $("pH").value = b.dataset.h;
    syncPreset(); validateSetup(false);
  }));
  ["pW", "pH"].forEach((id) => $(id).addEventListener("input", () => { syncPreset(); validateSetup(false); }));
  $("pFps").addEventListener("change", () => validateSetup(false));
  $("pDur").addEventListener("input", () => validateSetup(false));
  $("pDur").addEventListener("blur", () => {
    const t = parseTC($("pDur").value, +$("pFps").value);
    if (t > 0) $("pDur").value = fmtTC(t, +$("pFps").value);
  });
  $$(".input-unit").forEach((w) => w.addEventListener("click", () => w.querySelector("input").focus()));

  const setBg = (hex) => {
    $("pBg").value = hex.toLowerCase();
    $("pBgHex").value = hex;
    $("pBgSwatch").style.background = hex;
  };
  $("pBg").addEventListener("input", (e) => setBg(normHex(e.target.value)));
  $("pBgHex").addEventListener("change", (e) => setBg(isHex(e.target.value) ? normHex(e.target.value) : "#FAF9F6"));
  $("pBgMode").addEventListener("change", (e) => {
    $("pBgSwatch").style.background = e.target.value === "transparent"
      ? "repeating-conic-gradient(#ddd 0 25%, #fff 0 50%) 0 0 / 10px 10px" : $("pBgHex").value;
  });

  $("setupForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const v = validateSetup(true);
    if (!v) return;
    startEditor({
      version: 1, name: $("pName").value.trim() || "Untitled animation",
      w: v.w, h: v.h, fps: v.fps, dur: v.dur,
      bg: $("pBgHex").value, bgMode: $("pBgMode").value,
      objects: [], assets: [], counters: {},
    }, { fresh: true });
  });

  $("resumeBtn").addEventListener("click", () => {
    const p = loadSaved();
    if (p) startEditor(p);
  });
  refreshResume();
}

function refreshResume() {
  const p = loadSaved();
  $("resumeBtn").classList.toggle("hidden", !p);
  if (p) {
    $("resumeName").textContent = p.name;
    $("resumeMeta").textContent = `${p.w} × ${p.h} · ${p.fps} fps · ${p.objects.length} object${p.objects.length === 1 ? "" : "s"}`;
  }
}

function validateSetup(showErrors) {
  const w = Math.round(num($("pW").value)), h = Math.round(num($("pH").value));
  const fps = +$("pFps").value;
  const dur = parseTC($("pDur").value, fps);
  const errs = [];
  const badW = !(w >= 16 && w <= 8192), badH = !(h >= 16 && h <= 8192), badD = !(dur > 0 && dur <= 600);
  if (badW || badH) errs.push("Width and height must be between 16 and 8192 px.");
  if (badD) errs.push("Duration must be between 1 frame and 10 minutes (e.g. 00:00:05:00 or 5s).");
  $("pW").parentElement.classList.toggle("is-invalid", badW);
  $("pH").parentElement.classList.toggle("is-invalid", badH);
  $("pDur").classList.toggle("is-invalid", badD);
  const fr = $("pFrames");
  if (badD) { fr.textContent = "Invalid duration"; fr.classList.add("is-error"); }
  else { fr.textContent = `${Math.round(dur * fps)} frames`; fr.classList.remove("is-error"); }
  $("setupError").textContent = showErrors ? errs.join(" ") : "";
  return errs.length ? null : { w, h, fps, dur };
}

function startHeroAnimation() {
  if (!window.anime || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const c = $("heroCircle");
  c.removeAttribute("transform");
  const path = anime.path("#heroOrbit");
  anime({ targets: c, translateX: path("x"), translateY: path("y"), easing: "linear", duration: 11000, loop: true });
  $("heroSquare").removeAttribute("transform");
  anime({ targets: "#heroSquare", rotate: [-24, 336], easing: "linear", duration: 14000, loop: true });
  anime({ targets: "#heroSquareWrap", translateY: [-12, 12], direction: "alternate", easing: "easeInOutSine", duration: 2600, loop: true });
  anime({ targets: "#heroDot", translateX: [0, 18], translateY: [0, -14], direction: "alternate", easing: "easeInOutQuad", duration: 3200, loop: true });
}

/* ========================= 5. EDITOR — STAGE ============================= */
function startEditor(project, { fresh = false } = {}) {
  stop();
  P = normalizeProject(project);
  Object.assign(ui, { now: 0, selId: null, selKey: null, played: false, fit: true, collapsed: {} });
  undoStack.length = 0; redoStack.length = 0;
  $("setup").classList.add("hidden");
  $("editor").classList.remove("hidden");
  setTool("select");
  $("projTitle").value = P.name;
  applyStageSettings();
  rebuildStage();
  requestAnimationFrame(() => {
    fitView();
    ui.pps = fitPps();
    $("tlZoom").value = ui.pps;
    renderAll(true);
    setTime(0);
  });
  updateUndoButtons();
  if (fresh) { saveNow(); toast("Project created — add a shape to begin", "sparkle"); }
  else { ui.lastSaved = Date.now(); updateSavedLabel(); }
}

function applyStageSettings() {
  svg.setAttribute("viewBox", `0 0 ${P.w} ${P.h}`);
  $("stageDims").textContent = `${P.w} × ${P.h}`;
  $("stageFrame").classList.toggle("transparent", P.bgMode === "transparent");
  $("tlFps").value = String(P.fps);
  $("workArea").textContent = `Work area: 0s – ${round(P.dur, 2)}s`;
  if (bgRect) {
    bgRect.setAttribute("width", P.w); bgRect.setAttribute("height", P.h);
    bgRect.setAttribute("fill", P.bgMode === "transparent" ? "none" : P.bg);
  }
  applyView();
}

function rebuildStage() {
  cancelPolygon();
  svg.innerHTML = "";
  els.clear();
  bgRect = document.createElementNS(NS, "rect");
  bgRect.setAttribute("width", P.w); bgRect.setAttribute("height", P.h);
  bgRect.setAttribute("fill", P.bgMode === "transparent" ? "none" : P.bg);
  bgRect.setAttribute("pointer-events", "all");
  objLayer = document.createElementNS(NS, "g");
  selLayer = document.createElementNS(NS, "g");
  svg.append(bgRect, objLayer, selLayer);
  P.objects.forEach((o) => {
    const g = buildEl(o, document, P.assets);
    g.dataset.id = o.id;
    objLayer.appendChild(g);
    els.set(o.id, g);
  });
  updateStage();
}
function refreshObjEl(o) {
  const old = els.get(o.id);
  const g = buildEl(o, document, P.assets);
  g.dataset.id = o.id;
  if (old) old.replaceWith(g); else objLayer.appendChild(g);
  els.set(o.id, g);
  applyObj(g, o, ui.now, E);
}
function updateStage() {
  P.objects.forEach((o) => { const g = els.get(o.id); if (g) applyObj(g, o, ui.now, E); });
  updateSelection();
  $("stageEmpty").classList.toggle("hidden", P.objects.length > 0);
}

function toSvg(cx, cy) {
  const pt = svg.createSVGPoint();
  pt.x = cx; pt.y = cy;
  return pt.matrixTransform(svg.getScreenCTM().inverse());
}

function updateSelection() {
  if (!selLayer) return;
  $$(".sel-box, .sel-handle, .sel-pivot", selLayer).forEach((n) => n.remove());
  const o = selObj();
  if (!o || o.visible === false) return;
  const g = els.get(o.id);
  const r = g.getBoundingClientRect();
  if (!r.width && !r.height) return;
  const a = toSvg(r.left, r.top), b = toSvg(r.right, r.bottom);
  const pad = 6 / ui.zoom;
  const x = a.x - pad, y = a.y - pad, w = b.x - a.x + pad * 2, h = b.y - a.y + pad * 2;
  const box = document.createElementNS(NS, "rect");
  box.setAttribute("class", "sel-box");
  Object.entries({ x, y, width: w, height: h }).forEach(([k, v]) => box.setAttribute(k, v));
  selLayer.appendChild(box);
  const hs = 9 / ui.zoom;
  [["nw", x, y], ["ne", x + w, y], ["sw", x, y + h], ["se", x + w, y + h]].forEach(([id, hx, hy]) => {
    const hd = document.createElementNS(NS, "rect");
    hd.setAttribute("class", "sel-handle");
    hd.dataset.h = id;
    hd.setAttribute("x", hx - hs / 2); hd.setAttribute("y", hy - hs / 2);
    hd.setAttribute("width", hs); hd.setAttribute("height", hs);
    selLayer.appendChild(hd);
  });
  const [px, py] = pivotPoint(o);
  const arm = 9 / ui.zoom, rad = arm / 2;
  const mark = document.createElementNS(NS, "path");
  mark.setAttribute("class", "sel-pivot");
  mark.setAttribute("d", `M${px - arm} ${py}H${px + arm}M${px} ${py - arm}V${py + arm}M${px - rad} ${py}a${rad} ${rad} 0 1 0 ${arm} 0a${rad} ${rad} 0 1 0 ${-arm} 0`);
  selLayer.appendChild(mark);
}
/* Where the pivot sits on the stage at the playhead (the fixed point of rotate/skew/scale). */
function pivotPoint(o) {
  const p = cur(o, "position");
  return [p[0] + o.pivot[0], p[1] + o.pivot[1]];
}

/* ---- view: zoom & pan ---- */
function applyView() {
  if (!P) return;
  svg.setAttribute("width", P.w * ui.zoom);
  svg.setAttribute("height", P.h * ui.zoom);
  $("stageHolder").style.transform = `translate(${ui.panX}px, ${ui.panY}px)`;
  const pct = Math.round(ui.zoom * 100) + "%";
  $("zoomLabel").textContent = ui.fit ? `Fit ${pct}` : pct;
  updateSelection();
}
function fitView() {
  const vp = $("viewport").getBoundingClientRect();
  const z = Math.max(0.02, Math.min((vp.width - 120) / P.w, (vp.height - 150) / P.h));
  ui.zoom = z; ui.fit = true;
  ui.panX = Math.round((vp.width - P.w * z) / 2);
  ui.panY = Math.round((vp.height - P.h * z) / 2) + 4;
  applyView();
}
function zoomTo(z, cx, cy) {
  const vp = $("viewport").getBoundingClientRect();
  if (cx == null) { cx = vp.width / 2; cy = vp.height / 2; }
  z = clamp(z, 0.05, 8);
  const wx = (cx - ui.panX) / ui.zoom, wy = (cy - ui.panY) / ui.zoom;
  ui.zoom = z; ui.fit = false;
  ui.panX = cx - wx * z; ui.panY = cy - wy * z;
  applyView();
}

/* ---- tools ---- */
function setTool(t) {
  if (t !== "polygon") cancelPolygon();
  ui.tool = t;
  $$(".tool[data-tool]").forEach((b) => b.classList.toggle("is-active", b.dataset.tool === t));
  $("viewport").dataset.tool = t;
  updateHint();
}
function updateHint() {
  const o = selObj();
  const hints = {
    select: o ? `${esc(o.name)} selected` : "Space to play<span class=sep>•</span>V to select<span class=sep>•</span>Hold Space to pan",
    pen: "Drag to draw a freehand path",
    rect: "Click or drag to draw a rectangle<span class=sep>•</span>Esc to cancel",
    ellipse: "Click or drag to draw an ellipse<span class=sep>•</span>Esc to cancel",
    polygon: "Click to add points<span class=sep>•</span>Enter, double-click or click the first point to close<span class=sep>•</span>Esc to cancel",
    text: "Click on the stage to add text",
    hand: "Drag to pan<span class=sep>•</span>Ctrl + scroll to zoom",
  };
  $("stageHint").innerHTML = hints[ui.tool];
}

function defaultSize() { return Math.round(Math.min(P.w, P.h) * 0.15); }

function makeObj(type, x, y, extra = {}) {
  P.counters[type] = (P.counters[type] || 0) + 1;
  const s = defaultSize();
  return Object.assign({
    id: uid(), type,
    name: `${TYPE_LABEL[type]} ${String(P.counters[type]).padStart(2, "0")}`,
    visible: true, fill: ui.fill, w: s, h: s, ease: DEFAULT_EASE, pivot: [0, 0],
    base: { position: [round(x), round(y)], scale: 1, rotation: 0, skew: [0, 0], opacity: 1 },
    keys: { position: [], scale: [], rotation: [], skew: [], opacity: [] },
  }, isShape({ type }) ? { stroke: "#FFFFFF", strokeWidth: 0, fillOpacity: 1, noFill: false } : {}, extra);
}
function addObject(o, { silentCheckpoint = false } = {}) {
  if (!silentCheckpoint) checkpoint();
  P.objects.push(o);
  const g = buildEl(o, document, P.assets);
  g.dataset.id = o.id;
  objLayer.appendChild(g);
  els.set(o.id, g);
  select(o.id);
  updateStage();
  renderAll();
  markDirty();
}
function addShapeAtCenter(type) {
  stop();
  const cx = P.w / 2, cy = P.h / 2;
  if (type === "text") addObject(makeObj("text", cx, cy, { text: "Hello", fontSize: Math.round(Math.min(P.w, P.h) * 0.1), w: 0, h: 0 }));
  else if (type === "polygon") {
    const h = defaultSize() / 2;
    addObject(makeObj(type, cx, cy, { points: [[-h, -h], [h, h], [-h, h]] }));
  } else addObject(makeObj(type, cx, cy));
  setTool("select");
}

/* ---- polygon tool: click points, then close ---- */
function polygonClick(e) {
  e.preventDefault();
  const p = toSvg(e.clientX, e.clientY);
  if (!ui.poly) {
    const el = document.createElementNS(NS, "path");
    el.setAttribute("class", "draw-preview");
    selLayer.appendChild(el);
    ui.poly = { pts: [], el };
  }
  const pts = ui.poly.pts;
  const near = (q) => q && Math.hypot(p.x - q[0], p.y - q[1]) * ui.zoom < 8;
  if (pts.length >= 3 && near(pts[0])) return finishPolygon();
  if (!near(pts[pts.length - 1])) pts.push([round(p.x), round(p.y)]); // skips the 2nd click of a double-click
  drawPolygonPreview(p);
}
function drawPolygonPreview(cursor) {
  if (!ui.poly) return;
  const pts = ui.poly.pts.map((q) => q.join(" "));
  if (cursor) pts.push(`${cursor.x} ${cursor.y}`);
  ui.poly.el.setAttribute("d", pts.length ? "M" + pts.join("L") : "");
}
function finishPolygon() {
  if (!ui.poly) return;
  const pts = ui.poly.pts;
  if (pts.length < 3) return toast("A polygon needs at least 3 points");
  cancelPolygon();
  const b = bounds(pts);
  const cx = round(b.x + b.w / 2, 2), cy = round(b.y + b.h / 2, 2);
  const o = makeObj("polygon", cx, cy, { points: pts.map((q) => [round(q[0] - cx, 2), round(q[1] - cy, 2)]), w: round(b.w), h: round(b.h) });
  o.base.position = [cx, cy];
  addObject(o);
  setTool("select");
}
function cancelPolygon() {
  if (!ui.poly) return;
  ui.poly.el.remove();
  ui.poly = null;
}
function bounds(pts) {
  const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

function initStage() {
  svg = $("stage");
  const vp = $("viewport");

  vp.addEventListener("mousedown", (e) => {
    if (e.target.closest(".stage-empty .btn")) return;
    if (e.button === 1 || ui.tool === "hand" || ui.spaceDown) return startPan(e);
    if (e.button !== 0) return;
    stop();
    const handle = e.target.closest(".sel-handle");
    const g = e.target.closest("g[data-id]");
    if (ui.tool === "select") {
      if (handle) return startScale(e);
      if (g) return startMove(e, g.dataset.id);
      if (ui.selId) { select(null); }
      return;
    }
    if (ui.tool === "rect" || ui.tool === "ellipse") return startDrawShape(e, ui.tool);
    if (ui.tool === "pen") return startPen(e);
    if (ui.tool === "polygon") return polygonClick(e);
    if (ui.tool === "text") {
      const p = toSvg(e.clientX, e.clientY);
      addObject(makeObj("text", p.x, p.y, { text: "Hello", fontSize: Math.round(Math.min(P.w, P.h) * 0.1), w: 0, h: 0 }));
      setTool("select");
      setTimeout(() => { const f = document.querySelector('[data-f="text"]'); if (f) { f.focus(); f.select(); } }, 30);
    }
  });

  vp.addEventListener("mousemove", (e) => { if (ui.poly) drawPolygonPreview(toSvg(e.clientX, e.clientY)); });

  vp.addEventListener("dblclick", (e) => {
    if (ui.tool === "polygon") return finishPolygon();
    const g = e.target.closest("g[data-id]");
    if (!g) return;
    const o = P.objects.find((x) => x.id === g.dataset.id);
    if (o && o.type === "text") { const f = document.querySelector('[data-f="text"]'); if (f) { f.focus(); f.select(); } }
  });

  vp.addEventListener("wheel", (e) => {
    e.preventDefault();
    const r = vp.getBoundingClientRect();
    if (e.ctrlKey || e.metaKey) zoomTo(ui.zoom * Math.exp(-e.deltaY * 0.0022), e.clientX - r.left, e.clientY - r.top);
    else { ui.panX -= e.deltaX; ui.panY -= e.deltaY; ui.fit = false; applyView(); }
  }, { passive: false });

  // Drag & drop import
  let dragDepth = 0;
  vp.addEventListener("dragenter", (e) => { if (e.dataTransfer.types.includes("Files")) { dragDepth++; $("dropHint").classList.remove("hidden"); } });
  vp.addEventListener("dragleave", () => { if (--dragDepth <= 0) { dragDepth = 0; $("dropHint").classList.add("hidden"); } });
  vp.addEventListener("dragover", (e) => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); });
  vp.addEventListener("drop", (e) => {
    e.preventDefault(); dragDepth = 0;
    $("dropHint").classList.add("hidden");
    const p = toSvg(e.clientX, e.clientY);
    importFiles(e.dataTransfer.files, p);
  });

  $("emptyAddBtn").addEventListener("click", () => addShapeAtCenter("ellipse"));
  window.addEventListener("resize", () => { if (P && ui.fit) fitView(); renderTimeline(); });
}

function dragLoop(onMove, onUp) {
  const move = (ev) => onMove(ev);
  const up = (ev) => {
    window.removeEventListener("mousemove", move);
    window.removeEventListener("mouseup", up);
    onUp && onUp(ev);
  };
  window.addEventListener("mousemove", move);
  window.addEventListener("mouseup", up);
}

function startPan(e) {
  e.preventDefault();
  const vp = $("viewport");
  vp.classList.add("grabbing");
  const sx = e.clientX, sy = e.clientY, px = ui.panX, py = ui.panY;
  dragLoop((ev) => {
    ui.panX = px + ev.clientX - sx; ui.panY = py + ev.clientY - sy;
    ui.fit = false; ui.spacePanned = true;
    applyView();
  }, () => vp.classList.remove("grabbing"));
}

let tlRaf = 0;
function scheduleTimeline() {
  if (tlRaf) return;
  tlRaf = requestAnimationFrame(() => { tlRaf = 0; renderTimeline(); });
}

function startMove(e, id) {
  e.preventDefault();
  select(id);
  const o = selObj();
  checkpoint();
  const start = toSvg(e.clientX, e.clientY);
  const p0 = cur(o, "position").slice();
  dragLoop((ev) => {
    const p = toSvg(ev.clientX, ev.clientY);
    let nx = p0[0] + p.x - start.x, ny = p0[1] + p.y - start.y;
    if (ev.shiftKey) { if (Math.abs(nx - p0[0]) > Math.abs(ny - p0[1])) ny = p0[1]; else nx = p0[0]; }
    setProp(o, "position", [round(nx), round(ny)]);
    updateStage(); syncProps(); scheduleTimeline();
  }, () => { dropNoopCheckpoint(); renderTimeline(); markDirty(); });
}

function startScale(e) {
  e.preventDefault();
  const o = selObj();
  checkpoint();
  const [cx, cy] = pivotPoint(o);
  const s0 = cur(o, "scale");
  const p = toSvg(e.clientX, e.clientY);
  const d0 = Math.hypot(p.x - cx, p.y - cy) || 1;
  dragLoop((ev) => {
    const q = toSvg(ev.clientX, ev.clientY);
    const d = Math.hypot(q.x - cx, q.y - cy);
    setProp(o, "scale", Math.max(0.01, round(s0 * d / d0, 3)));
    updateStage(); syncProps(); scheduleTimeline();
  }, () => { dropNoopCheckpoint(); renderTimeline(); markDirty(); });
}

function startDrawShape(e, type) {
  e.preventDefault();
  const a = toSvg(e.clientX, e.clientY);
  const prev = document.createElementNS(NS, type === "rect" ? "rect" : "ellipse");
  prev.setAttribute("class", "draw-preview");
  selLayer.appendChild(prev);
  let b = a;
  dragLoop((ev) => {
    b = toSvg(ev.clientX, ev.clientY);
    let w = Math.abs(b.x - a.x), h = Math.abs(b.y - a.y);
    if (ev.shiftKey) w = h = Math.max(w, h);
    const x = b.x < a.x ? a.x - w : a.x, y = b.y < a.y ? a.y - h : a.y;
    if (type === "rect") { prev.setAttribute("x", x); prev.setAttribute("y", y); prev.setAttribute("width", w); prev.setAttribute("height", h); }
    else { prev.setAttribute("cx", x + w / 2); prev.setAttribute("cy", y + h / 2); prev.setAttribute("rx", w / 2); prev.setAttribute("ry", h / 2); }
    b = { x: x + w, y: y + h, x0: x, y0: y, w, h };
  }, () => {
    prev.remove();
    if (b.w && b.w * ui.zoom > 5 && b.h * ui.zoom > 5) {
      addObject(makeObj(type, b.x0 + b.w / 2, b.y0 + b.h / 2, { w: round(b.w), h: round(b.h) }));
    } else {
      addObject(makeObj(type, a.x, a.y));
    }
    setTool("select");
  });
}

function startPen(e) {
  e.preventDefault();
  const pts = [toSvg(e.clientX, e.clientY)];
  const sw = Math.max(4, Math.round(Math.min(P.w, P.h) / 110));
  const prev = document.createElementNS(NS, "path");
  prev.setAttribute("class", "pen-preview");
  prev.setAttribute("stroke", ui.fill);
  prev.setAttribute("stroke-width", sw);
  selLayer.appendChild(prev);
  dragLoop((ev) => {
    const p = toSvg(ev.clientX, ev.clientY);
    const l = pts[pts.length - 1];
    if (Math.hypot(p.x - l.x, p.y - l.y) * ui.zoom < 3) return;
    pts.push(p);
    prev.setAttribute("d", smoothPath(pts, 0, 0));
  }, () => {
    prev.remove();
    if (pts.length < 3) return toast("Drag to draw a path");
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    addObject(makeObj("path", cx, cy, { d: smoothPath(pts, cx, cy), strokeWidth: sw, w: round(maxX - minX), h: round(maxY - minY) }));
  });
}
function smoothPath(pts, ox, oy) {
  const f = (v) => round(v, 1);
  const P0 = pts.map((p) => ({ x: p.x - ox, y: p.y - oy }));
  let d = `M${f(P0[0].x)} ${f(P0[0].y)}`;
  for (let i = 1; i < P0.length - 1; i++) {
    const mx = (P0[i].x + P0[i + 1].x) / 2, my = (P0[i].y + P0[i + 1].y) / 2;
    d += ` Q${f(P0[i].x)} ${f(P0[i].y)} ${f(mx)} ${f(my)}`;
  }
  const L = P0[P0.length - 1];
  return d + ` L${f(L.x)} ${f(L.y)}`;
}

/* ---- property & keyframe model ---- */
function setProp(o, prop, v) {
  if (o.keys[prop].length || ui.autoKey) upsertKey(o, prop, ui.now, v);
  else o.base[prop] = clone(v);
}
function upsertKey(o, prop, t, v) {
  t = snap(clamp(t, 0, P.dur));
  const k = o.keys[prop];
  const ex = k.find((x) => Math.abs(x.t - t) < 1e-6);
  if (ex) { ex.v = clone(v); return ex; }
  const prev = [...k].reverse().find((x) => x.t < t);
  const key = { t, v: clone(v), e: prev ? prev.e : (o.ease || DEFAULT_EASE) };
  k.push(key);
  k.sort((a, b) => a.t - b.t);
  return key;
}
function removeKey(o, prop, key) {
  const k = o.keys[prop];
  const v = valueAt(o, prop, ui.now, E);
  const i = k.indexOf(key);
  if (i >= 0) k.splice(i, 1);
  if (!k.length) o.base[prop] = clone(v);
}
function toggleKey(o, prop) {
  checkpoint();
  const ex = o.keys[prop].find((k) => Math.abs(k.t - snap(ui.now)) < 1e-6);
  if (ex) { removeKey(o, prop, ex); toast(`${PROP_LABEL[prop]} keyframe removed`); }
  else { upsertKey(o, prop, ui.now, cur(o, prop)); }
  ui.selKey = null;
  afterKeyChange();
}
function afterKeyChange() {
  updateStage(); renderTimeline(); renderProps(true); renderOnboard(); markDirty();
}
function selectedKeyRef() {
  const sk = ui.selKey, o = selObj();
  if (!sk || !o || sk.id !== o.id) return null;
  return o.keys[sk.prop].find((k) => k === sk.key) ? sk : null;
}

function select(id) {
  ui.selId = id;
  if (!id || (ui.selKey && ui.selKey.id !== id)) ui.selKey = null;
  if (id) ui.rightTab = ui.rightTab || "object";
  updateSelection(); renderLayers(); renderProps(); renderTimeline(); updateHint();
}

function deleteObject(o) {
  checkpoint();
  P.objects = P.objects.filter((x) => x !== o);
  const g = els.get(o.id);
  if (g) g.remove();
  els.delete(o.id);
  if (ui.selId === o.id) ui.selId = null;
  ui.selKey = null;
  updateStage(); renderAll(true); markDirty();
  toast(`${o.name} deleted`);
}
function deleteSelection() {
  const sk = selectedKeyRef();
  if (sk) {
    checkpoint();
    removeKey(selObj(), sk.prop, sk.key);
    ui.selKey = null;
    afterKeyChange();
    return;
  }
  const o = selObj();
  if (o) deleteObject(o);
}
function duplicateSelection() {
  const o = selObj();
  if (!o) return;
  checkpoint();
  const c = JSON.parse(JSON.stringify(o));
  c.id = uid();
  c.name = o.name + " copy";
  const off = Math.round(Math.min(P.w, P.h) * 0.03);
  c.base.position = [c.base.position[0] + off, c.base.position[1] + off];
  c.keys.position.forEach((k) => { k.v = [k.v[0] + off, k.v[1] + off]; });
  const idx = P.objects.indexOf(o);
  P.objects.splice(idx + 1, 0, c);
  rebuildStage();
  select(c.id);
  renderAll(true); markDirty();
  toast(`Duplicated ${o.name}`, "copy");
}
function reorder(o, dir) {
  const i = P.objects.indexOf(o), j = i + dir;
  if (!o || j < 0 || j >= P.objects.length) return;
  checkpoint();
  P.objects.splice(i, 1);
  P.objects.splice(j, 0, o);
  rebuildStage(); renderAll(true); markDirty();
}

function nudge(dx, dy) {
  const o = selObj();
  if (!o) return;
  if (Date.now() - ui.lastNudge > 700) checkpoint();
  ui.lastNudge = Date.now();
  const p = cur(o, "position");
  setProp(o, "position", [round(p[0] + dx), round(p[1] + dy)]);
  updateStage(); syncProps(); scheduleTimeline(); markDirty();
}

/* ============= 6. EDITOR — LAYERS / ASSETS / ONBOARDING ================== */
function initLeftPanel() {
  $$("[data-ltab]").forEach((t) => t.addEventListener("click", () => {
    ui.leftTab = t.dataset.ltab;
    $$("[data-ltab]").forEach((x) => x.classList.toggle("is-active", x === t));
    $("layersTab").classList.toggle("hidden", ui.leftTab !== "layers");
    $("assetsTab").classList.toggle("hidden", ui.leftTab !== "assets");
    renderAssets();
  }));
  $("sceneToggle").addEventListener("click", () => {
    ui.sceneOpen = !ui.sceneOpen;
    $("sceneToggle").setAttribute("aria-expanded", ui.sceneOpen);
    $("layerList").classList.toggle("hidden", !ui.sceneOpen);
  });
  $("addMenuBtn").addEventListener("click", (e) => openMenu(e.currentTarget, addMenuItems()));

  const list = $("layerList");
  list.addEventListener("click", (e) => {
    if (e.target.closest("[data-act=add]")) return openMenu(e.target.closest("[data-act=add]"), addMenuItems());
    if (e.target.closest("[data-act=empty-add]")) return openMenu(e.target.closest("[data-act=empty-add]"), addMenuItems());
    const row = e.target.closest(".layer");
    if (!row) return;
    const o = P.objects.find((x) => x.id === row.dataset.id);
    if (e.target.closest("[data-act=eye]")) {
      checkpoint();
      o.visible = o.visible === false;
      updateStage(); renderLayers(); renderTimeline(); markDirty();
      return;
    }
    select(o.id);
  });
  list.addEventListener("dblclick", (e) => {
    const row = e.target.closest(".layer");
    if (!row || e.target.closest("[data-act]")) return;
    const o = P.objects.find((x) => x.id === row.dataset.id);
    const span = row.querySelector(".layer-name");
    const inp = document.createElement("input");
    inp.className = "layer-name-input";
    inp.value = o.name;
    span.replaceWith(inp);
    inp.focus(); inp.select();
    let done = false;
    const commit = (save) => {
      if (done) return; done = true;
      if (save && inp.value.trim() && inp.value.trim() !== o.name) { checkpoint(); o.name = inp.value.trim(); markDirty(); }
      renderLayers(); renderTimeline(); renderProps(true); updateHint();
    };
    inp.addEventListener("keydown", (ev) => { if (ev.key === "Enter") commit(true); if (ev.key === "Escape") commit(false); ev.stopPropagation(); });
    inp.addEventListener("blur", () => commit(true));
  });

  // drag to reorder
  let dragId = null;
  list.addEventListener("dragstart", (e) => {
    const row = e.target.closest(".layer");
    if (!row) return;
    dragId = row.dataset.id;
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", dragId);
  });
  list.addEventListener("dragover", (e) => {
    const row = e.target.closest(".layer");
    if (!dragId || !row) return;
    e.preventDefault();
    $$(".layer", list).forEach((r) => r.classList.remove("drop-before", "drop-after"));
    const r = row.getBoundingClientRect();
    row.classList.add(e.clientY < r.top + r.height / 2 ? "drop-before" : "drop-after");
  });
  list.addEventListener("dragend", () => { dragId = null; $$(".layer", list).forEach((r) => r.classList.remove("drop-before", "drop-after")); });
  list.addEventListener("drop", (e) => {
    const row = e.target.closest(".layer");
    if (!dragId || !row || row.dataset.id === dragId) return;
    e.preventDefault();
    const before = row.classList.contains("drop-before");
    checkpoint();
    const o = P.objects.find((x) => x.id === dragId);
    P.objects.splice(P.objects.indexOf(o), 1);
    // list is displayed top-most first, so "before" in the list means "above" (= after in array)
    let idx = P.objects.findIndex((x) => x.id === row.dataset.id);
    P.objects.splice(before ? idx + 1 : idx, 0, o);
    dragId = null;
    rebuildStage(); renderAll(true); markDirty();
  });

  $("assetsTab").addEventListener("click", (e) => {
    if (e.target.closest("[data-act=import]")) return $("fileInput").click();
    const a = e.target.closest(".asset");
    if (a) addImageFromAsset(P.assets.find((x) => x.id === a.dataset.id), { x: P.w / 2, y: P.h / 2 });
  });

  $("onboardClose").addEventListener("click", () => { prefs.onboardHidden = true; savePrefs(); renderOnboard(); });
}

function addMenuItems() {
  return [
    { label: "Rectangle", icon: "square", kbd: "R", action: () => addShapeAtCenter("rect") },
    { label: "Ellipse", icon: "circle", kbd: "O", action: () => addShapeAtCenter("ellipse") },
    { label: "Triangle (polygon)", icon: "polygon", action: () => addShapeAtCenter("polygon") },
    { label: "Draw polygon", icon: "polygon", kbd: "G", action: () => setTool("polygon") },
    { label: "Text", icon: "type", kbd: "T", action: () => addShapeAtCenter("text") },
    { label: "Draw with pen", icon: "pencil", kbd: "P", action: () => setTool("pen") },
    "sep",
    { label: "Import SVG or image…", icon: "download", kbd: "Ctrl+I", action: () => $("fileInput").click() },
  ];
}

function renderLayers() {
  const list = $("layerList");
  if (!P.objects.length) {
    list.innerHTML = `<div class="empty-state">
      <span class="empty-icon"></span>
      <h4>Your scene is empty</h4>
      <p>Add a shape or import artwork to see it here.</p>
      <button class="btn btn-outline" data-act="empty-add">${icon("plus")} Add object</button>
    </div>`;
    return;
  }
  list.innerHTML = [...P.objects].reverse().map((o) => `
    <div class="layer ${o.id === ui.selId ? "is-selected" : ""} ${o.visible === false ? "is-hidden" : ""}" data-id="${o.id}" draggable="true" title="Double-click to rename · drag to reorder">
      <span class="layer-icon">${icon(TYPE_ICON[o.type])}</span>
      <span class="layer-name">${esc(o.name)}</span>
      <button class="icon-btn xs layer-eye" data-act="eye" title="${o.visible === false ? "Show" : "Hide"}" aria-label="Toggle visibility">${icon(o.visible === false ? "eyeOff" : "eye")}</button>
    </div>`).join("") + `<button class="add-inline" data-act="add">${icon("plus")} Add object</button>`;
}

function renderAssets() {
  if (ui.leftTab !== "assets") return;
  const el = $("assetsTab");
  if (!P.assets.length) {
    el.innerHTML = `<div class="empty-state">
      <span class="layer-icon">${icon("image")}</span>
      <h4 style="margin-top:18px">No assets yet</h4>
      <p>Import SVG files or images, or drop them onto the stage.</p>
      <button class="btn btn-outline" data-act="import">${icon("download")} Import…</button></div>`;
    return;
  }
  el.innerHTML = `<div class="assets-grid">${P.assets.map((a) => `
      <button class="asset" data-id="${a.id}" title="Click to place on stage">
        <span class="asset-thumb"><img src="${a.href}" alt=""></span><span>${esc(a.name)}</span>
      </button>`).join("")}</div>
    <button class="btn btn-ghost assets-import" data-act="import">${icon("download")} Import…</button>`;
}

function renderOnboard() {
  const card = $("onboard");
  card.classList.toggle("hidden", !!prefs.onboardHidden);
  if (prefs.onboardHidden || !P) return;
  const s1 = P.objects.length > 0;
  const s2 = P.objects.some(anyKeys);
  const s3 = s2 && ui.played;
  const steps = [["Add an object", s1], ["Set a keyframe", s2], ["Move it. Press play.", s3]];
  let currentGiven = false;
  $("onboardSteps").innerHTML = steps.map(([label, done], i) => {
    const current = !done && !currentGiven;
    if (current) currentGiven = true;
    return `<li class="${done ? "is-done" : ""} ${current ? "is-current" : ""}"><span class="n">${done ? icon("check") : i + 1}</span>${label}</li>`;
  }).join("") + (s3 ? `<li class="onboard-done">Nice — that's your first animation! 🎉</li>` : "");
}

/* ============================ IMPORT ===================================== */
function importFiles(files, at) {
  const list = Array.from(files || []).filter((f) => f.type.startsWith("image/") || /\.svg$/i.test(f.name));
  if (!list.length) return toast("Only SVG and image files can be imported");
  let offset = 0;
  list.forEach((file) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const a = { id: uid(), name: file.name, href: reader.result, w: img.naturalWidth || 300, h: img.naturalHeight || 300 };
        P.assets.push(a);
        const pos = at || { x: P.w / 2, y: P.h / 2 };
        addImageFromAsset(a, { x: pos.x + offset, y: pos.y + offset });
        offset += Math.round(Math.min(P.w, P.h) * 0.03);
        renderAssets();
      };
      img.onerror = () => toast(`Couldn't read ${file.name}`);
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
function addImageFromAsset(a, pos) {
  if (!a) return;
  const max = Math.min(P.w, P.h) * 0.5;
  const k = Math.min(1, max / Math.max(a.w, a.h));
  addObject(makeObj("image", pos.x, pos.y, { assetId: a.id, w: round(a.w * k), h: round(a.h * k), name: a.name.replace(/\.[^.]+$/, "").slice(0, 28) }));
  setTool("select");
}

/* ===================== 7. EDITOR — PROPERTIES PANEL ====================== */
let propsKey = "";
function renderProps(force) {
  const el = $("propsPanel");
  const o = selObj();
  const key = o ? `o:${o.id}:${o.type}:${ui.rightTab}` : "project";
  const focusInside = el.contains(document.activeElement) && document.activeElement !== document.body;
  const rebuildAnim = o && ui.rightTab === "animation" && !focusInside;
  if (!force && key === propsKey && !rebuildAnim) { syncProps(); return; }
  if (force && focusInside && key === propsKey) { syncProps(); return; }
  propsKey = key;
  el.innerHTML = o ? (ui.rightTab === "animation" ? animPanelHTML(o) : objPanelHTML(o)) : projectPanelHTML();
  syncProps();
}

function unitField(f, label, unit, opts = {}) {
  return `<div class="rp-field ${opts.full ? "full" : ""}">
    <span class="rp-label">${label}${opts.key ? ` <button class="kf-btn" data-key="${opts.key}" title="Toggle ${PROP_LABEL[opts.key]} keyframe at playhead">${icon("diamond")}</button>` : ""}</span>
    <label class="rp-unit"><input data-f="${f}" inputmode="decimal" autocomplete="off" spellcheck="false">${unit ? `<span>${unit}</span>` : ""}</label>
  </div>`;
}

function projectPanelHTML() {
  return `<div class="rp-tabs"><span class="static">Project</span></div>
  <div class="rp-body">
    <h3 class="rp-title">Stage settings</h3>
    <div class="rp-grid">
      ${unitField("pw", "Width", "px")}
      ${unitField("ph", "Height", "px")}
      <div class="rp-field full"><span class="rp-label">Frame rate</span>
        <div class="rp-select"><select data-f="pfps">${[12, 24, 25, 30, 60].map((f) => `<option value="${f}">${f} fps</option>`).join("")}</select></div></div>
      <div class="rp-field full"><span class="rp-label">Duration</span>
        <input class="rp-input" data-f="pdur" spellcheck="false" autocomplete="off"></div>
      <div class="rp-field full"><span class="rp-label">Background</span>
        <div class="rp-color" style="margin:0">
          <label class="swatch"><input type="color" data-f="pbg"><span data-swatch="pbg"></span></label>
          <input class="hex-input" data-f="pbghex" maxlength="7" spellcheck="false">
          <div class="rp-select" style="margin-left:auto"><select data-f="pbgmode" style="height:38px;width:150px"><option value="solid">Solid</option><option value="transparent">Transparent</option></select></div>
        </div></div>
    </div>
    <div class="rp-divider"></div>
    <h3 class="rp-title" style="margin-bottom:12px">Nothing selected</h3>
    <p class="rp-muted">Select an object to edit its appearance and animate its properties.</p>
  </div>`;
}

function objPanelHTML(o) {
  const tabs = rightTabsHTML();
  const sizeFields = (o.type === "rect" || o.type === "ellipse" || o.type === "image")
    ? `<div class="rp-section">Size</div><div class="rp-grid">${unitField("w", "Width", "px")}${unitField("h", "Height", "px")}
        ${o.type === "rect" ? unitField("radius", "Corner radius", "px") : ""}</div>` : "";
  const textFields = o.type === "text"
    ? `<div class="rp-section">Text</div><div class="rp-grid">
        <div class="rp-field full"><textarea class="rp-textarea" data-f="text" spellcheck="false"></textarea></div>
        ${unitField("fontSize", "Font size", "px")}</div>` : "";
  const pathFields = o.type === "path" ? `<div class="rp-section">Stroke</div><div class="rp-grid">${unitField("strokeWidth", "Width", "px")}</div>` : "";
  const pointFields = o.type === "polygon"
    ? `<div class="rp-section">Points</div><div class="rp-grid"><div class="rp-field full">
        <textarea class="rp-textarea rp-points" data-f="points" spellcheck="false" aria-label="Polygon points, one x, y pair per line"></textarea>
        <span class="rp-note" style="margin:0">One “x, y” per line, relative to the object's position.</span></div></div>` : "";
  const shapeFields = isShape(o)
    ? `<label class="rp-check"><input type="checkbox" data-f="noFill"> No fill</label>
       <div class="rp-opacity" style="margin-bottom:24px">Fill opacity <span class="val" data-out="fillOpacity">100%</span>
         <input type="range" min="0" max="100" step="1" data-f="fillOpacity" aria-label="Fill opacity"></div>
       <span class="rp-label" style="margin-bottom:12px">Stroke</span>
       <div class="rp-color"><label class="swatch"><input type="color" data-f="stroke"><span data-swatch="stroke"></span></label>
       <input class="hex-input" data-f="strokehex" maxlength="7" spellcheck="false" aria-label="Stroke hex color"></div>
       <div class="rp-grid">${unitField("strokeWidth", "Stroke width", "px")}</div>` : "";
  const fill = o.type !== "image"
    ? `<span class="rp-label" style="margin-bottom:12px">${o.type === "path" ? "Stroke color" : "Fill"}</span>
       <div class="rp-color"><label class="swatch"><input type="color" data-f="fill"><span data-swatch="fill"></span></label>
       <input class="hex-input" data-f="fillhex" maxlength="7" spellcheck="false"></div>` : "";
  return `${tabs}
  <div class="rp-body">
    <input class="rp-name" data-f="name" spellcheck="false" aria-label="Object name">
    <div class="rp-section">Transform</div>
    <div class="rp-grid">
      ${unitField("x", "Position X", "", { key: "position" })}
      ${unitField("y", "Position Y", "", { key: "position" })}
      ${unitField("scale", "Scale", "%", { key: "scale" })}
      ${unitField("rotation", "Rotation", "°", { key: "rotation" })}
      ${unitField("skewX", "Skew X", "°", { key: "skew" })}
      ${unitField("skewY", "Skew Y", "°", { key: "skew" })}
      ${unitField("pivotX", "Pivot X", "px")}
      ${unitField("pivotY", "Pivot Y", "px")}
      <div class="rp-field full"><div class="rp-select"><select data-f="pivotPreset" aria-label="Move pivot to"></select></div>
        <span class="rp-note" style="margin:0">Pivot is measured from the object's position. Rotation, scale and skew happen around it.</span></div>
    </div>
    ${sizeFields}${pointFields}${textFields}${pathFields}
    ${fill}${shapeFields}
    <div class="rp-opacity">Opacity <span class="val" data-out="opacity">100%</span>
      <button class="kf-btn" data-key="opacity" title="Toggle Opacity keyframe at playhead">${icon("diamond")}</button>
      <input type="range" min="0" max="100" step="1" data-f="opacity" aria-label="Opacity"></div>
    <div class="rp-divider"></div>
    <div class="rp-section accent">Tween</div>
    <span class="rp-label" style="margin-bottom:12px">Easing</span>
    <div class="ease-row">
      <div class="rp-select"><select data-f="ease">${EASE_OPTIONS.map(([v, l]) => `<option value="${v}">${l}</option>`).join("")}</select></div>
      <svg class="ease-curve" viewBox="0 0 100 80" preserveAspectRatio="none" data-out="curve"></svg>
    </div>
    <p class="rp-note" data-out="easenote">Applies between selected keyframes.</p>
  </div>`;
}

function rightTabsHTML() {
  return `<div class="rp-tabs" role="tablist">
    <button class="tab ${ui.rightTab === "object" ? "is-active" : ""}" data-rtab="object">Object</button>
    <button class="tab ${ui.rightTab === "animation" ? "is-active" : ""}" data-rtab="animation">Animation</button>
  </div>`;
}

function animPanelHTML(o) {
  const groups = PROP_ORDER.filter((p) => o.keys[p].length).map((p) => `
    <div class="key-group"><h5>${icon("diamond")} ${PROP_LABEL[p]} <span class="dim" style="font-weight:400">· ${o.keys[p].length} key${o.keys[p].length > 1 ? "s" : ""}</span></h5>
      ${o.keys[p].map((k, i) => `
        <div class="key-item ${ui.selKey && ui.selKey.key === k ? "is-selected" : ""}" data-prop="${p}" data-i="${i}">
          <span class="t">${fmtSec(k.t)}</span>
          <span class="v">${fmtVal(p, k.v)}${i < o.keys[p].length - 1 ? ` · ${easeLabel(k.e)}` : ""}</span>
          <button class="icon-btn xs" data-act="delkey" title="Delete keyframe" aria-label="Delete keyframe">${icon("trash")}</button>
        </div>`).join("")}
    </div>`).join("");
  return `${rightTabsHTML()}
  <div class="rp-body">
    <h3 class="rp-title">${esc(o.name)}</h3>
    ${groups ? `<div class="key-list">${groups}</div>
      <div class="rp-divider"></div>
      <button class="btn btn-outline btn-block btn-danger" data-act="clearkeys">${icon("trash")} Clear all keyframes</button>`
    : `<div class="empty-keys">No keyframes yet. Move the playhead, then click a <b>◆</b> next to a property — or turn on <b>Auto key</b> and just move things.</div>`}
  </div>`;
}
function fmtVal(p, v) {
  if (p === "position") return `${round(v[0])}, ${round(v[1])}`;
  if (p === "scale") return `${round(v * 100)}%`;
  if (p === "rotation") return `${round(v)}°`;
  if (p === "skew") return `${round(v[0])}°, ${round(v[1])}°`;
  return `${Math.round(v * 100)}%`;
}

function easeCurveSVG(name) {
  const f = E[name] || E.linear;
  let d = "";
  for (let i = 0; i <= 48; i++) {
    const t = i / 48;
    d += (i ? "L" : "M") + (6 + t * 88).toFixed(1) + " " + (66 - f(t) * 52).toFixed(1);
  }
  return `<line x1="6" y1="66" x2="94" y2="66"/><line x1="6" y1="14" x2="94" y2="14"/><path d="${d}"/>`;
}

function currentEase(o) {
  const sk = selectedKeyRef();
  if (sk) return sk.key.e;
  const all = PROP_ORDER.flatMap((p) => o.keys[p].slice(0, -1));
  return all.length ? all[0].e : (o.ease || DEFAULT_EASE);
}

function syncProps() {
  const el = $("propsPanel");
  const active = document.activeElement;
  const set = (f, v) => {
    const n = el.querySelector(`[data-f="${f}"]`);
    if (n && n !== active) n.value = v;
  };
  const o = selObj();
  if (!o) {
    if (!P) return;
    set("pw", P.w); set("ph", P.h); set("pfps", String(P.fps)); set("pdur", fmtTC(P.dur, P.fps));
    set("pbg", P.bg.toLowerCase()); set("pbghex", P.bg); set("pbgmode", P.bgMode);
    const sw = el.querySelector('[data-swatch="pbg"]');
    if (sw) sw.style.background = P.bgMode === "transparent" ? "repeating-conic-gradient(#ddd 0 25%, #fff 0 50%) 0 0 / 10px 10px" : P.bg;
    return;
  }
  if (ui.rightTab === "animation") return;
  const p = cur(o, "position");
  set("name", o.name);
  set("x", round(p[0])); set("y", round(p[1]));
  set("scale", round(cur(o, "scale") * 100));
  set("rotation", round(cur(o, "rotation")));
  const skew = cur(o, "skew");
  set("skewX", round(skew[0], 2)); set("skewY", round(skew[1], 2));
  set("pivotX", round(o.pivot[0], 3)); set("pivotY", round(o.pivot[1], 3));
  const preset = el.querySelector('[data-f="pivotPreset"]');
  if (preset && preset !== active) {
    preset.innerHTML = '<option value="">Move pivot to…</option>' +
      pivotChoices(o).map((c, i) => `<option value="${i}">${c[0]}</option>`).join("");
  }
  if (isShape(o)) {
    const nf = el.querySelector('[data-f="noFill"]');
    if (nf) nf.checked = o.noFill;
    const fo = Math.round(o.fillOpacity * 100);
    set("fillOpacity", fo);
    const foOut = el.querySelector('[data-out="fillOpacity"]');
    if (foOut) foOut.textContent = fo + "%";
    set("stroke", o.stroke.toLowerCase()); set("strokehex", o.stroke);
    const ssw = el.querySelector('[data-swatch="stroke"]');
    if (ssw) ssw.style.background = o.stroke;
  }
  if (o.type === "polygon") set("points", o.points.map((q) => `${round(q[0], 3)}, ${round(q[1], 3)}`).join("\n"));
  const op = Math.round(cur(o, "opacity") * 100);
  set("opacity", op);
  const out = el.querySelector('[data-out="opacity"]');
  if (out) out.textContent = op + "%";
  set("w", o.w); set("h", o.h); set("radius", o.radius || 0);
  set("text", o.text || ""); set("fontSize", o.fontSize || 0); set("strokeWidth", o.strokeWidth || 0);
  set("fill", (o.fill || "#000000").toLowerCase()); set("fillhex", o.fill);
  const sw = el.querySelector('[data-swatch="fill"]');
  if (sw) sw.style.background = o.fill;
  const e = currentEase(o);
  set("ease", e);
  const curve = el.querySelector('[data-out="curve"]');
  if (curve) curve.innerHTML = easeCurveSVG(e);
  const note = el.querySelector('[data-out="easenote"]');
  if (note) {
    const sk = selectedKeyRef();
    note.textContent = sk
      ? `Applies from the ${PROP_LABEL[sk.prop].toLowerCase()} keyframe at ${fmtSec(sk.key.t)} to the next one.`
      : anyKeys(o) ? `Applies between all of ${o.name}'s keyframes. Select a keyframe in the timeline to change just one.`
      : "Applies between keyframes once you add some.";
  }
  $$(".kf-btn[data-key]", el).forEach((b) => {
    const prop = b.dataset.key;
    b.classList.toggle("animated", o.keys[prop].length > 0);
    b.classList.toggle("on", hasKeyAt(o, prop, snap(ui.now)));
  });
}

function initPropsPanel() {
  const el = $("propsPanel");
  const commitPending = () => {
    if (ui.pendingSnap && ui.pendingSnap !== snapshot()) {
      undoStack.push(ui.pendingSnap);
      redoStack.length = 0;
      updateUndoButtons();
      markDirty();
    }
    ui.pendingSnap = snapshot();
  };
  el.addEventListener("focusin", (e) => { if (e.target.dataset.f) ui.pendingSnap = snapshot(); });
  el.addEventListener("focusout", () => { ui.pendingSnap = null; });
  el.addEventListener("input", (e) => {
    const f = e.target.dataset.f;
    if (!f) return;
    if (e.target.type === "range" || e.target.type === "color") applyField(f, e.target.value);
  });
  el.addEventListener("change", (e) => {
    const f = e.target.dataset.f;
    if (!f) return;
    if (!ui.pendingSnap) ui.pendingSnap = snapshot();
    applyField(f, e.target.type === "checkbox" ? e.target.checked : e.target.value);
    commitPending();
  });
  el.addEventListener("keydown", (e) => {
    const t = e.target;
    if (e.key === "Enter" && t.tagName === "INPUT" && t.type !== "range") { t.blur(); }
    if ((e.key === "ArrowUp" || e.key === "ArrowDown") && t.closest(".rp-unit")) {
      e.preventDefault();
      const step = (e.shiftKey ? 10 : 1) * (e.key === "ArrowUp" ? 1 : -1);
      t.value = round((num(t.value) || 0) + step, 2);
      if (!ui.pendingSnap) ui.pendingSnap = snapshot();
      applyField(t.dataset.f, t.value);
      commitPending();
    }
  });
  el.addEventListener("click", (e) => {
    const tab = e.target.closest("[data-rtab]");
    if (tab) { ui.rightTab = tab.dataset.rtab; renderProps(true); return; }
    const kb = e.target.closest(".kf-btn[data-key]");
    if (kb) { const o = selObj(); if (o) toggleKey(o, kb.dataset.key); return; }
    if (e.target.closest("[data-act=clearkeys]")) {
      const o = selObj();
      checkpoint();
      PROP_ORDER.forEach((p) => { if (o.keys[p].length) { o.base[p] = clone(cur(o, p)); o.keys[p] = []; } });
      ui.selKey = null;
      afterKeyChange();
      toast("All keyframes cleared");
      return;
    }
    const item = e.target.closest(".key-item");
    if (item) {
      const o = selObj();
      const key = o.keys[item.dataset.prop][+item.dataset.i];
      if (e.target.closest("[data-act=delkey]")) {
        checkpoint(); removeKey(o, item.dataset.prop, key); ui.selKey = null; afterKeyChange(); return;
      }
      ui.selKey = { id: o.id, prop: item.dataset.prop, key };
      setTime(key.t);
      renderTimeline(); renderProps(true);
    }
  });
}

function applyField(f, raw) {
  const o = selObj();
  if (!o) return applyProjectField(f, raw);
  const v = num(raw);
  switch (f) {
    case "name": if (raw.trim()) { o.name = raw.trim(); renderLayers(); updateHint(); } break;
    case "x": case "y": {
      if (isNaN(v)) break;
      const p = cur(o, "position").slice();
      p[f === "x" ? 0 : 1] = v;
      setProp(o, "position", p); break;
    }
    case "scale": if (!isNaN(v)) setProp(o, "scale", v / 100); break;
    case "rotation": if (!isNaN(v)) setProp(o, "rotation", v); break;
    case "skewX": case "skewY": {
      if (isNaN(v)) break;
      const k = cur(o, "skew").slice();
      k[f === "skewX" ? 0 : 1] = clamp(v, -MAX_SKEW, MAX_SKEW);
      setProp(o, "skew", k); break;
    }
    case "pivotX": case "pivotY": if (!isNaN(v)) o.pivot[f === "pivotX" ? 0 : 1] = v; break;
    case "pivotPreset": {
      const c = raw !== "" && pivotChoices(o)[+raw];
      if (c) o.pivot = [c[1], c[2]];
      $("propsPanel").querySelector('[data-f="pivotPreset"]').blur();
      break;
    }
    case "points": {
      const pts = parsePoints(raw);
      if (!pts) { toast("Enter at least 3 points, one “x, y” per line"); break; }
      const b = bounds(pts);
      Object.assign(o, { points: pts, w: round(b.w), h: round(b.h) });
      refreshObjEl(o); break;
    }
    case "noFill":
      o.noFill = !!raw;
      if (o.noFill && !o.strokeWidth) o.strokeWidth = 4; // otherwise the shape would vanish
      refreshObjEl(o); break;
    case "fillOpacity": if (!isNaN(v)) { o.fillOpacity = clamp(v / 100, 0, 1); refreshObjEl(o); } break;
    case "stroke": o.stroke = normHex(raw); refreshObjEl(o); break;
    case "strokehex": if (isHex(raw)) { o.stroke = normHex(raw); refreshObjEl(o); } break;
    case "opacity": if (!isNaN(v)) setProp(o, "opacity", clamp(v / 100, 0, 1)); break;
    case "fill": o.fill = normHex(raw); refreshObjEl(o); break;
    case "fillhex": if (isHex(raw)) { o.fill = normHex(raw); refreshObjEl(o); } break;
    case "w": case "h": case "radius": case "fontSize": case "strokeWidth":
      if (!isNaN(v)) { o[f] = Math.max(f === "radius" || (f === "strokeWidth" && isShape(o)) ? 0 : 1, v); refreshObjEl(o); } break;
    case "text": o.text = raw || " "; refreshObjEl(o); break;
    case "ease": setEase(o, raw); break;
  }
  updateStage(); syncProps(); renderTimeline();
  if (f === "name") renderTimeline();
}

function parsePoints(raw) {
  const lines = String(raw).split(/[\n;]+/).map((l) => l.trim()).filter(Boolean);
  const pts = lines.map((l) => l.split(/[\s,]+/).filter(Boolean).map(Number));
  return pts.length >= 3 && pts.every((q) => q.length === 2 && q.every(Number.isFinite)) ? pts : null;
}
/* [label, x, y] in the object's own coordinates */
function pivotChoices(o) {
  const g = els.get(o.id);
  if (!g) return [["Centre", 0, 0]];
  const b = g.firstChild.getBBox();
  const x2 = b.x + b.width, y2 = b.y + b.height;
  const list = [["Centre", 0, 0], ["Top left", b.x, b.y], ["Top right", x2, b.y], ["Bottom left", b.x, y2], ["Bottom right", x2, y2]];
  if (o.type === "polygon") o.points.forEach((q, i) => list.push([`Point ${i + 1}`, q[0], q[1]]));
  return list;
}

function setEase(o, e) {
  const sk = selectedKeyRef();
  if (sk) sk.key.e = e;
  else { o.ease = e; PROP_ORDER.forEach((p) => o.keys[p].forEach((k) => { k.e = e; })); }
}

function applyProjectField(f, raw) {
  const v = num(raw);
  switch (f) {
    case "pw": case "ph": {
      if (!(v >= 16 && v <= 8192)) { toast("Size must be between 16 and 8192 px"); break; }
      P[f === "pw" ? "w" : "h"] = Math.round(v);
      applyStageSettings();
      if (ui.fit) fitView();
      break;
    }
    case "pfps": setFps(+raw); break;
    case "pdur": {
      const t = parseTC(raw, P.fps);
      if (!(t > 0 && t <= 600)) { toast("Enter a duration like 00:00:05:00 or 5s"); break; }
      P.dur = snap(t) || 1 / P.fps;
      ui.now = Math.min(ui.now, P.dur);
      applyStageSettings();
      setPps(fitPps());
      setTime(ui.now);
      break;
    }
    case "pbg": P.bg = normHex(raw); applyStageSettings(); break;
    case "pbghex": if (isHex(raw)) { P.bg = normHex(raw); applyStageSettings(); } break;
    case "pbgmode": P.bgMode = raw; applyStageSettings(); break;
  }
  syncProps();
}

function setFps(fps) {
  if (!fps || fps === P.fps) return;
  P.fps = fps;
  $("tlFps").value = String(fps);
  ui.now = snap(ui.now);
  renderTimeline(); setTime(ui.now); syncProps(); markDirty();
}

/* ===================== 8. TIMELINE & PLAYBACK ============================ */
const TL_PAD = 30;
const labelW = () => {
  const cs = getComputedStyle(document.documentElement);
  return (parseFloat(cs.getPropertyValue("--toolbar-w")) || 74) + (parseFloat(cs.getPropertyValue("--left-w")) || 300);
};
const trackW = () => Math.ceil(P.dur * ui.pps + TL_PAD * 2);
const tToX = (t) => TL_PAD + t * ui.pps;

function fitPps() {
  const avail = $("tlScroll").clientWidth - labelW() - TL_PAD * 2 - 10;
  return clamp(Math.floor(avail / P.dur), TL_MIN_PPS, TL_MAX_PPS);
}

function rulerStep() {
  const c = [1 / P.fps, 0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120];
  return c.find((s) => s * ui.pps >= 100) || 120;
}

function renderTimeline() {
  if (!P) return;
  const c = $("tlContent");
  const tw = trackW();
  const step = rulerStep();
  const minor = step / 5;
  const dec = step < 0.5 ? 2 : 1;
  let ticks = "", grid = "";
  for (let i = 0, t = 0; t <= P.dur + 1e-9; i++, t = i * minor) {
    const major = i % 5 === 0;
    const x = tToX(t);
    ticks += `<span class="tick ${major ? "major" : ""}" style="left:${x}px"></span>`;
    if (major) {
      ticks += `<span class="tick-label" style="left:${x}px">${t.toFixed(dec)}s</span>`;
      grid += `<span style="left:${x}px"></span>`;
    }
  }

  let rows = "";
  const objs = [...P.objects].reverse();
  if (!objs.length) {
    rows = `<div class="tl-row tl-empty"><div class="tl-label">No layers yet</div><div class="tl-track" style="width:${tw}px"></div></div>`;
  }
  objs.forEach((o) => {
    const sel = o.id === ui.selId;
    const open = !ui.collapsed[o.id];
    const times = PROP_ORDER.flatMap((p) => o.keys[p].map((k) => k.t));
    let clip;
    if (times.length) {
      const a = Math.min(...times), b = Math.max(...times);
      clip = `<div class="tl-clip" data-act="clip" style="left:${tToX(a)}px;width:${Math.max(8, (b - a) * ui.pps)}px" title="Drag to shift all keyframes">${esc(o.name)}</div>`;
    } else {
      clip = `<div class="tl-clip static" data-act="clip" style="left:${tToX(0)}px;width:${P.dur * ui.pps}px">${esc(o.name)}</div>`;
    }
    rows += `<div class="tl-row tl-obj ${sel ? "is-selected" : ""} ${o.visible === false ? "is-hidden" : ""}" data-id="${o.id}">
      <div class="tl-label" data-act="selrow">
        <button class="caret ${open ? "" : "collapsed"}" data-act="expand" aria-label="Expand">${icon("chevronDown")}</button>
        <span class="ticon">${icon(TYPE_ICON[o.type])}</span><span class="name">${esc(o.name)}</span>
      </div>
      <div class="tl-track" style="width:${tw}px">${clip}</div>
    </div>`;
    if (!open) return;
    PROP_ORDER.filter((p) => o.keys[p].length).forEach((p) => {
      const k = o.keys[p];
      let inner = "";
      for (let i = 0; i < k.length - 1; i++) {
        inner += `<span class="kf-line" style="left:${tToX(k[i].t)}px;width:${(k[i + 1].t - k[i].t) * ui.pps}px"></span>`;
      }
      inner += k.map((key, i) => `<button class="kf ${ui.selKey && ui.selKey.key === key ? "is-selected" : ""} ${key.e === "hold" ? "hold" : ""}" data-i="${i}" style="left:${tToX(key.t)}px" title="${PROP_LABEL[p]} · ${fmtSec(key.t)} · ${easeLabel(key.e)}" aria-label="Keyframe at ${fmtSec(key.t)}"></button>`).join("");
      rows += `<div class="tl-row tl-prop" data-id="${o.id}" data-prop="${p}">
        <div class="tl-label"><button class="kf-btn ${hasKeyAt(o, p, snap(ui.now)) ? "on" : ""}" data-act="togglekey" title="Toggle keyframe at playhead">${icon("diamond")}</button><span>${PROP_LABEL[p]}</span></div>
        <div class="tl-track" style="width:${tw}px" title="Double-click to add a keyframe">${inner}</div>
      </div>`;
    });
  });

  c.innerHTML = `
    <div class="tl-row tl-head">
      <div class="tl-label"><span>Scene 01</span><button class="icon-btn" data-act="add" title="Add object" aria-label="Add object">${icon("plus")}</button></div>
      <div class="tl-ruler" style="width:${tw}px">${ticks}</div>
    </div>
    <div class="tl-grid" style="left:${labelW()}px;width:${tw}px">${grid}</div>
    ${rows}
    <div class="tl-row tl-fill"><div class="tl-label"></div></div>
    ${!objs.length ? `<div class="tl-empty-msg" style="left:${labelW()}px;width:${tw}px">Add an object to start animating</div>` : ""}
    <div class="tl-playhead" id="playhead"><span class="ph-handle" title="Drag to scrub"></span></div>`;
  c.style.width = labelW() + tw + "px";
  updatePlayhead();
}

function updatePlayhead(follow) {
  const ph = $("playhead");
  if (!ph) return;
  const lw = labelW();
  const x = lw + tToX(ui.now);
  ph.style.left = x + "px";
  const sc = $("tlScroll");
  if (follow) {
    const vis = x - sc.scrollLeft;
    if (vis > sc.clientWidth - 40) sc.scrollLeft = x - lw - 40;
    else if (vis < lw) sc.scrollLeft = Math.max(0, x - lw - 40);
  }
  ph.style.visibility = x - sc.scrollLeft < lw - 1 ? "hidden" : "visible";
  $("timecode").textContent = fmtTC(ui.now, P.fps);
  $$(".tl-prop", $("tlContent")).forEach((row) => {
    const o = P.objects.find((x2) => x2.id === row.dataset.id);
    const b = row.querySelector("[data-act=togglekey]");
    if (o && b) b.classList.toggle("on", hasKeyAt(o, row.dataset.prop, snap(ui.now)));
  });
}

function setTime(t, { fromPlay = false } = {}) {
  ui.now = clamp(fromPlay ? t : snap(t), 0, P.dur);
  updateStage();
  updatePlayhead(fromPlay);
  syncProps();
}

function xToTime(clientX) {
  const r = $("tlContent").getBoundingClientRect();
  return (clientX - r.left - labelW() - TL_PAD) / ui.pps;
}

function initTimeline() {
  const sc = $("tlScroll");
  sc.addEventListener("scroll", () => updatePlayhead());

  sc.addEventListener("mousedown", (e) => {
    if (e.button !== 0) return;
    const act = e.target.closest("[data-act]");
    const a = act && act.dataset.act;
    const row = e.target.closest(".tl-row");
    const o = row && row.dataset.id ? P.objects.find((x) => x.id === row.dataset.id) : null;

    if (a === "add") return openMenu(act, addMenuItems());
    if (a === "expand") { ui.collapsed[o.id] = !ui.collapsed[o.id]; renderTimeline(); return; }
    if (a === "togglekey") { if (o) { select(o.id); toggleKey(o, row.dataset.prop); } return; }
    if (a === "selrow") { select(o.id); return; }

    const kf = e.target.closest(".kf");
    if (kf) return startKeyDrag(e, o, row.dataset.prop, +kf.dataset.i);
    if (a === "clip") return startClipDrag(e, o);

    if (e.target.closest(".tl-label")) return;
    // ruler / empty track → scrub
    if (e.target.closest(".tl-ruler, .tl-track, .ph-handle, .tl-playhead")) {
      e.preventDefault();
      stop();
      if (o && o.id !== ui.selId) select(o.id);
      if (ui.selKey) { ui.selKey = null; renderTimeline(); renderProps(true); }
      setTime(xToTime(e.clientX));
      dragLoop((ev) => setTime(xToTime(ev.clientX)), null);
    }
  });

  sc.addEventListener("dblclick", (e) => {
    const row = e.target.closest(".tl-prop");
    if (!row || e.target.closest(".kf") || e.target.closest(".tl-label")) return;
    const o = P.objects.find((x) => x.id === row.dataset.id);
    setTime(xToTime(e.clientX));
    if (!hasKeyAt(o, row.dataset.prop, snap(ui.now))) toggleKey(o, row.dataset.prop);
  });

  sc.addEventListener("wheel", (e) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    setPps(ui.pps * Math.exp(-e.deltaY * 0.002));
  }, { passive: false });

  $("tlZoom").addEventListener("input", (e) => setPps(+e.target.value));
  $("tlZoomIn").addEventListener("click", () => setPps(ui.pps * 1.25));
  $("tlZoomOut").addEventListener("click", () => setPps(ui.pps / 1.25));
  $("tlFps").addEventListener("change", (e) => { checkpoint(); setFps(+e.target.value); dropNoopCheckpoint(); });

  $("playBtn").addEventListener("click", togglePlay);
  $("prevKeyBtn").addEventListener("click", () => jumpKey(-1));
  $("nextKeyBtn").addEventListener("click", () => jumpKey(1));
  $("loopBtn").addEventListener("click", toggleLoop);
  $("autoKeyBtn").addEventListener("click", toggleAutoKey);

  // resize timeline
  $("tlResize").addEventListener("mousedown", (e) => {
    e.preventDefault();
    const sy = e.clientY;
    const h0 = $("timeline").getBoundingClientRect().height;
    $("tlResize").classList.add("active");
    dragLoop((ev) => {
      const h = clamp(h0 - (ev.clientY - sy), 150, window.innerHeight - 300);
      document.documentElement.style.setProperty("--tl-h", h + "px");
      if (ui.fit) fitView();
    }, () => $("tlResize").classList.remove("active"));
  });
}

function setPps(v) {
  ui.pps = clamp(Math.round(v), TL_MIN_PPS, TL_MAX_PPS);
  $("tlZoom").value = ui.pps;
  renderTimeline();
  updatePlayhead(true);
}

function startKeyDrag(e, o, prop, i) {
  e.preventDefault();
  stop();
  const key = o.keys[prop][i];
  ui.selKey = { id: o.id, prop, key };
  if (ui.selId !== o.id) { ui.selId = o.id; renderLayers(); updateHint(); updateSelection(); }
  ui.rightTab = ui.rightTab || "object";
  renderTimeline(); renderProps(true);
  checkpoint();
  const sx = e.clientX, t0 = key.t;
  let moved = false;
  dragLoop((ev) => {
    if (!moved && Math.abs(ev.clientX - sx) < 3) return;
    moved = true;
    const t = snap(clamp(t0 + (ev.clientX - sx) / ui.pps, 0, P.dur));
    if (o.keys[prop].some((k) => k !== key && Math.abs(k.t - t) < 1e-6)) return;
    key.t = t;
    o.keys[prop].sort((a, b) => a.t - b.t);
    setTime(t);
    scheduleTimeline();
  }, () => {
    dropNoopCheckpoint();
    if (!moved) setTime(key.t);
    renderTimeline(); renderProps(true); markDirty();
  });
}

function startClipDrag(e, o) {
  e.preventDefault();
  stop();
  select(o.id);
  if (!anyKeys(o)) { setTime(xToTime(e.clientX)); return; }
  checkpoint();
  const all = PROP_ORDER.flatMap((p) => o.keys[p]);
  const orig = all.map((k) => k.t);
  const minT = Math.min(...orig), maxT = Math.max(...orig);
  const sx = e.clientX;
  dragLoop((ev) => {
    let dt = (ev.clientX - sx) / ui.pps;
    dt = clamp(dt, -minT, P.dur - maxT);
    dt = snap(dt);
    all.forEach((k, i) => { k.t = snap(orig[i] + dt); });
    updateStage(); scheduleTimeline(); syncProps();
  }, () => { dropNoopCheckpoint(); renderTimeline(); markDirty(); });
}

function jumpKey(dir) {
  const src = selObj() ? [selObj()] : P.objects;
  const times = [...new Set(src.flatMap((o) => PROP_ORDER.flatMap((p) => o.keys[p].map((k) => k.t))))].sort((a, b) => a - b);
  const now = snap(ui.now);
  const t = dir > 0 ? times.find((x) => x > now + 1e-6) : [...times].reverse().find((x) => x < now - 1e-6);
  stop();
  if (t != null) setTime(t);
  else setTime(dir > 0 ? P.dur : 0);
}

function togglePlay() { ui.playing ? stop() : play(); }
function play() {
  if (ui.playing || !P) return;
  if (ui.now >= P.dur - 0.5 / P.fps) setTime(0);
  ui.playing = true;
  ui.played = ui.played || P.objects.some(anyKeys);
  renderOnboard();
  updatePlayBtn();
  const remaining = (P.dur - ui.now) * 1000;
  const onDone = () => {
    ui.anim = null;
    if (!ui.playing) return;
    if (ui.loop) { ui.playing = false; setTime(0); play(); }
    else { setTime(P.dur, { fromPlay: true }); stop(); }
  };
  if (window.anime) {
    const clock = { t: ui.now };
    ui.anim = anime({
      targets: clock, t: P.dur, duration: remaining, easing: "linear",
      update: () => setTime(clock.t, { fromPlay: true }), complete: onDone,
    });
  } else {
    const start = performance.now(), t0 = ui.now;
    const tick = (now) => {
      if (!ui.playing) return;
      const t = t0 + (now - start) / 1000;
      if (t >= P.dur) return onDone();
      setTime(t, { fromPlay: true });
      ui.raf = requestAnimationFrame(tick);
    };
    ui.raf = requestAnimationFrame(tick);
  }
}
function stop() {
  if (ui.anim) { ui.anim.pause(); ui.anim = null; }
  if (ui.raf) { cancelAnimationFrame(ui.raf); ui.raf = 0; }
  const was = ui.playing;
  ui.playing = false;
  if (P && was) { ui.now = snap(ui.now); updatePlayhead(); syncProps(); }
  if ($("playBtn")) updatePlayBtn();
}
function updatePlayBtn() {
  const b = $("playBtn");
  b.innerHTML = icon(ui.playing ? "pause" : "play", ui.playing ? "" : "fill");
  b.setAttribute("aria-label", ui.playing ? "Pause" : "Play");
  b.classList.toggle("is-on", ui.playing);
}
function toggleLoop() {
  ui.loop = !ui.loop;
  $("loopBtn").classList.toggle("is-on", ui.loop);
  toast(ui.loop ? "Loop on" : "Loop off", "loop");
}
function toggleAutoKey() {
  ui.autoKey = !ui.autoKey;
  $("autoKeyBtn").classList.toggle("is-on", ui.autoKey);
  $("autoKeyState").textContent = ui.autoKey ? "ON" : "OFF";
  $("editor").classList.toggle("autokey", ui.autoKey);
  toast(ui.autoKey ? "Auto key on — changes record keyframes" : "Auto key off");
}

/* ================ 9. MENUS, DIALOGS, EXPORT, PREVIEW ===================== */
let openMenuState = null;
function openMenu(anchor, items, { align = "left" } = {}) {
  closeMenu();
  const m = document.createElement("div");
  m.className = "menu";
  m.setAttribute("role", "menu");
  items.forEach((it) => {
    if (it === "sep") { m.insertAdjacentHTML("beforeend", '<div class="menu-sep"></div>'); return; }
    const b = document.createElement("button");
    b.className = "menu-item" + (it.checked ? " checked" : "");
    b.setAttribute("role", "menuitem");
    b.disabled = !!it.disabled;
    b.innerHTML = `<span class="lbl">${it.icon ? icon(it.icon) : ""}<span>${it.label}${it.desc ? `<span class="menu-desc">${it.desc}</span>` : ""}</span></span>${it.kbd ? `<kbd>${it.kbd}</kbd>` : ""}`;
    b.addEventListener("click", () => { closeMenu(); it.action(); });
    m.appendChild(b);
  });
  document.body.appendChild(m);
  const r = anchor.getBoundingClientRect();
  const mw = m.offsetWidth, mh = m.offsetHeight;
  let left = align === "right" ? r.right - mw : r.left;
  let top = r.bottom + 6;
  if (top + mh > window.innerHeight - 8) top = r.top - mh - 6;
  left = clamp(left, 8, window.innerWidth - mw - 8);
  m.style.left = left + "px"; m.style.top = Math.max(8, top) + "px";
  anchor.classList.add("open");
  openMenuState = { m, anchor };
  const first = m.querySelector(".menu-item:not(:disabled)");
  if (first) first.focus({ preventScroll: true });
}
function closeMenu() {
  if (!openMenuState) return;
  openMenuState.m.remove();
  openMenuState.anchor.classList.remove("open");
  openMenuState = null;
}

const MENUS = {
  file: () => [
    { label: "New project…", icon: "file", action: newProjectFlow },
    { label: "Open project…", icon: "download", kbd: "Ctrl+O", action: () => $("openInput").click() },
    { label: "Save a copy (.json)", icon: "copy", kbd: "Ctrl+S", action: exportJSON },
    "sep",
    { label: "Import SVG or image…", icon: "image", kbd: "Ctrl+I", action: () => $("fileInput").click() },
    "sep",
    { label: "Export animated HTML", icon: "film", action: exportHTML },
    { label: "Export video (.webm)", icon: "film", action: exportVideo },
    { label: "Export SVG (current frame)", icon: "arrowUpRight", action: exportSVG },
  ],
  edit: () => {
    const o = selObj();
    return [
      { label: "Undo", icon: "undo", kbd: "Ctrl+Z", disabled: !undoStack.length, action: undo },
      { label: "Redo", icon: "redo", kbd: "Ctrl+Shift+Z", disabled: !redoStack.length, action: redo },
      "sep",
      { label: "Duplicate", icon: "copy", kbd: "Ctrl+D", disabled: !o, action: duplicateSelection },
      { label: selectedKeyRef() ? "Delete keyframe" : "Delete", icon: "trash", kbd: "Del", disabled: !o, action: deleteSelection },
      "sep",
      { label: "Bring forward", kbd: "Ctrl+]", disabled: !o, action: () => reorder(o, 1) },
      { label: "Send backward", kbd: "Ctrl+[", disabled: !o, action: () => reorder(o, -1) },
      "sep",
      { label: "Clear keyframes", disabled: !o || !anyKeys(o), action: () => { checkpoint(); PROP_ORDER.forEach((p) => { if (o.keys[p].length) { o.base[p] = clone(cur(o, p)); o.keys[p] = []; } }); afterKeyChange(); } },
      { label: "Deselect", kbd: "Esc", disabled: !o, action: () => select(null) },
    ];
  },
  view: () => [
    { label: "Zoom in", kbd: "Ctrl +", action: () => zoomTo(ui.zoom * 1.25) },
    { label: "Zoom out", kbd: "Ctrl −", action: () => zoomTo(ui.zoom / 1.25) },
    { label: "Fit to screen", kbd: "Ctrl+0", checked: ui.fit, action: fitView },
    { label: "Actual size (100%)", kbd: "Ctrl+1", action: () => zoomTo(1) },
    "sep",
    { label: "Fit timeline to duration", action: () => setPps(fitPps()) },
    { label: "Loop playback", kbd: "L", checked: ui.loop, action: toggleLoop },
    { label: "Auto key", checked: ui.autoKey, action: toggleAutoKey },
    "sep",
    { label: prefs.onboardHidden ? "Show getting started" : "Hide getting started", action: () => { prefs.onboardHidden = !prefs.onboardHidden; savePrefs(); renderOnboard(); } },
    { label: "Keyboard shortcuts", kbd: "?", action: showShortcuts },
  ],
};

function initMenus() {
  $$(".menu-btn").forEach((b) => {
    b.addEventListener("mousedown", (e) => {
      e.stopPropagation();
      if (openMenuState && openMenuState.anchor === b) return closeMenu();
      openMenu(b, MENUS[b.dataset.menu]());
    });
    b.addEventListener("mouseenter", () => {
      if (openMenuState && openMenuState.anchor !== b && openMenuState.anchor.classList.contains("menu-btn")) openMenu(b, MENUS[b.dataset.menu]());
    });
  });
  document.addEventListener("mousedown", (e) => {
    if (openMenuState && !openMenuState.m.contains(e.target) && !openMenuState.anchor.contains(e.target)) closeMenu();
  });
  $("exportBtn").addEventListener("click", (e) => openMenu(e.currentTarget, [
    { label: "Animated HTML", icon: "film", desc: "Self-contained web page that plays your animation", action: exportHTML },
    { label: "Video (.webm)", icon: "film", desc: "Rendered frame by frame at the project's resolution", action: exportVideo },
    { label: "SVG (current frame)", icon: "image", desc: "Vector snapshot at the playhead", action: exportSVG },
    { label: "Project file (.json)", icon: "copy", desc: "Re-open later with File › Open", action: exportJSON },
  ], { align: "right" }));
  $("zoomBtn").addEventListener("click", (e) => openMenu(e.currentTarget, [
    { label: "Fit", kbd: "Ctrl+0", checked: ui.fit, action: fitView },
    "sep",
    ...[0.25, 0.5, 1, 2].map((z) => ({ label: z * 100 + "%", checked: !ui.fit && Math.abs(ui.zoom - z) < 0.001, action: () => zoomTo(z) })),
  ], { align: "right" }));

  $("undoBtn").addEventListener("click", undo);
  $("redoBtn").addEventListener("click", redo);
  $("previewBtn").addEventListener("click", openPreview);
  $("helpBtn").addEventListener("click", showShortcuts);
  $("shortcutsLink").addEventListener("click", showShortcuts);
  $("helpLink").addEventListener("click", showHelp);
  $("importBtn").addEventListener("click", () => $("fileInput").click());
  $("fileInput").addEventListener("change", (e) => { importFiles(e.target.files); e.target.value = ""; });
  $("openInput").addEventListener("change", (e) => { openProjectFile(e.target.files[0]); e.target.value = ""; });
  $$(".tool[data-tool]").forEach((b) => b.addEventListener("click", () => setTool(b.dataset.tool)));
  $("fillPick").addEventListener("input", (e) => { ui.fill = normHex(e.target.value); $("fillSwatch").style.background = ui.fill; });

  $("projTitle").addEventListener("change", (e) => {
    const v = e.target.value.trim();
    if (!v) { e.target.value = P.name; return; }
    checkpoint(); P.name = v; markDirty();
  });
  $("projTitle").addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === "Escape") e.target.blur(); });
}

/* ---- dialogs & toasts ---- */
function dialog({ title, body, actions = [{ label: "Close", primary: true }] }) {
  const d = $("dialog");
  d.innerHTML = `<div class="dlg-head"><h3>${title}</h3><button class="icon-btn" data-close aria-label="Close">${icon("x")}</button></div>
    <div class="dlg-body">${body}</div>
    <div class="dlg-foot">${actions.map((a, i) => `<button class="btn ${a.primary ? "btn-accent" : "btn-ghost"}" data-i="${i}">${a.label}</button>`).join("")}</div>`;
  return new Promise((resolve) => {
    const finish = (val) => { d.close(); resolve(val); };
    d.querySelector("[data-close]").onclick = () => finish(null);
    $$(".dlg-foot .btn", d).forEach((b) => { b.onclick = () => finish(actions[+b.dataset.i].value ?? true); });
    d.onclose = () => resolve(null);
    d.showModal();
  });
}
function showShortcuts() {
  const rows = (title, list) => `<tr><th colspan="2">${title}</th></tr>` + list.map(([a, k]) => `<tr><td>${a}</td><td>${k.split(" ").map((x) => `<kbd class="k">${x}</kbd>`).join("")}</td></tr>`).join("");
  dialog({
    title: "Keyboard shortcuts",
    body: `<table class="kbd-table">
      ${rows("Tools", [["Select", "V"], ["Pen", "P"], ["Rectangle", "R"], ["Ellipse", "O"], ["Polygon", "G"], ["Text", "T"], ["Hand / pan", "H"], ["Pan temporarily", "Hold Space"]])}
      ${rows("Drawing a polygon", [["Close the shape", "Enter"], ["Remove last point", "Backspace"], ["Cancel", "Esc"]])}
      ${rows("Playback", [["Play / pause", "Space"], ["Previous / next frame", ", ."], ["Previous / next keyframe", "Shift+, Shift+."], ["Go to start / end", "Home End"], ["Loop", "L"]])}
      ${rows("Animate", [["Keyframe position", "K"], ["Delete keyframe / object", "Del"], ["Nudge (×10 with Shift)", "← ↑ → ↓"]])}
      ${rows("Edit & view", [["Undo / redo", "Ctrl+Z Ctrl+Shift+Z"], ["Duplicate", "Ctrl+D"], ["Bring forward / backward", "Ctrl+] Ctrl+["], ["Zoom in / out", "Ctrl+= Ctrl+-"], ["Fit stage", "Ctrl+0"], ["Save a copy", "Ctrl+S"], ["Cancel video export", "Esc"]])}
    </table>`,
  });
}
function showHelp() {
  dialog({
    title: "Making your first animation",
    body: `<ol class="help-steps">
      <li><b>Add an object.</b> Pick a shape from the tool rail (or press <kbd class="k">O</kbd>) and click the stage.</li>
      <li><b>Set a keyframe.</b> With the playhead at 0s, click the <b>◆</b> next to Position X/Y.</li>
      <li><b>Move it.</b> Drag the playhead to 1s, then drag the object somewhere else — a second keyframe is recorded automatically.</li>
      <li><b>Press play.</b> Hit <kbd class="k">Space</kbd>. Pick an easing under <b>Tween</b> to change how it feels.</li>
    </ol>
    <p style="margin-bottom:12px"><b>Polygons:</b> press <kbd class="k">G</kbd>, click each corner, then press <kbd class="k">Enter</kbd>. Fine-tune the coordinates under <b>Points</b>.</p>
    <p style="margin-bottom:12px"><b>Skew and pivot:</b> <b>Skew X/Y</b> shears an object without changing its area, and can be keyframed. <b>Pivot</b> sets the point that rotation, scale and skew happen around. Set it before animating, because moving it shifts an already transformed object.</p>
    <p style="margin-bottom:12px"><b>Outlines:</b> rectangles, ellipses and polygons have a stroke colour and width, fill opacity and a <b>No fill</b> option.</p>
    <p>Tip: turn on <b>Auto key</b> to record keyframes for every property you touch. Export your work as a self-contained HTML page from <b>Export</b>.</p>
    <p style="margin-top:12px"><b>Video:</b> <b>Export › Video (.webm)</b> renders the animation at the project's resolution. It takes as long as the animation, pauses while the tab is hidden, and can be cancelled (<kbd class="k">Esc</kbd>).</p>
    <p style="margin-top:12px">Playback is powered by <a href="https://animejs.com/documentation/" target="_blank" rel="noopener">Anime.js ↗</a>.</p>`,
    actions: [{ label: "Show shortcuts", value: "keys" }, { label: "Got it", primary: true }],
  }).then((v) => { if (v === "keys") showShortcuts(); });
}
function toast(msg, ic) {
  const t = document.createElement("div");
  t.className = "toast";
  t.innerHTML = (ic ? icon(ic) : "") + `<span>${esc(msg)}</span>`;
  const host = $("toasts");
  host.appendChild(t);
  while (host.children.length > 3) host.firstChild.remove();
  setTimeout(() => { t.classList.add("out"); setTimeout(() => t.remove(), 260); }, 2200);
}

async function newProjectFlow() {
  const ok = await dialog({
    title: "Start a new project?",
    body: "Your current project is saved in this browser, but starting a new one will replace it. Save a copy first if you want to keep it.",
    actions: [{ label: "Save a copy first", value: "save" }, { label: "Cancel", value: false }, { label: "New project", primary: true, value: "new" }],
  });
  if (ok === "save") { exportJSON(); return; }
  if (ok !== "new") return;
  stop();
  $("editor").classList.add("hidden");
  $("setup").classList.remove("hidden");
  refreshResume();
  $("pName").focus();
}

/* ---- export ---- */
const slug = () => (P.name || "animation").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "animation";
function download(name, content, type) {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
function exportJSON() {
  download(`${slug()}.gamatutor.json`, JSON.stringify({ app: "gamatutor", version: 1, project: P }, null, 1), "application/json");
  toast("Project file downloaded", "download");
}
function exportSVG() {
  const c = svg.cloneNode(true);
  c.removeAttribute("id");
  c.lastChild.remove(); // selection layer
  c.setAttribute("width", P.w); c.setAttribute("height", P.h);
  c.setAttribute("xmlns", NS);
  download(`${slug()}-${fmtTC(ui.now, P.fps).replace(/:/g, "")}.svg`, new XMLSerializer().serializeToString(c), "image/svg+xml");
  toast("SVG frame downloaded", "download");
}
function exportHTML() {
  const data = JSON.stringify(P).replace(/</g, "\\u003c");
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(P.name)}</title>
<style>html,body{margin:0;height:100%;background:#111214}body{display:grid;place-items:center}svg{width:100vw;height:100vh;display:block}</style>
</head><body>
<svg id="stage" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${P.w} ${P.h}" preserveAspectRatio="xMidYMid meet"></svg>
<script>
/* Exported from gamatutor Animation Studio */
const P = ${data};
${makeEasings.toString()}
${valueAt.toString()}
${buildEl.toString()}
${applyObj.toString()}
(function () {
  const E = makeEasings(), svg = document.getElementById("stage");
  if (P.bgMode !== "transparent") {
    const bg = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    bg.setAttribute("width", P.w); bg.setAttribute("height", P.h); bg.setAttribute("fill", P.bg); svg.appendChild(bg);
  }
  const els = P.objects.map(function (o) { const g = buildEl(o, document, P.assets); svg.appendChild(g); return g; });
  const t0 = performance.now();
  function frame(now) {
    const t = ((now - t0) / 1000) % P.dur;
    P.objects.forEach(function (o, i) { applyObj(els[i], o, t, E); });
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
<\/script>
</body></html>`;
  download(`${slug()}.html`, html, "text/html");
  toast("Animated HTML downloaded", "film");
}
/* ---- video export ----
   Not a screen recording: every frame is drawn from the project data onto a hidden canvas at the
   project's resolution, and that canvas's stream is recorded. MediaRecorder timestamps frames with
   the wall clock, so exporting takes as long as the animation. */
const VIDEO_TYPES = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
let videoJob = null;

function loadImage(href) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous"; // a tainted canvas can't be recorded
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("An image in this project couldn't be loaded"));
    img.src = href;
  });
}

/* Returns draw(t). Transform, opacity and visibility come from applyObj, exactly as on the stage. */
async function makeFrameRenderer(project, canvas) {
  const { w, h } = project;
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d");
  const layer = document.createElement("canvas");
  layer.width = w; layer.height = h;
  const lctx = layer.getContext("2d");
  const images = new Map();
  for (const o of project.objects) {
    if (o.type !== "image") continue;
    const a = project.assets.find((x) => x.id === o.assetId);
    if (a && a.href) images.set(o.id, await loadImage(a.href));
  }
  const font = (o) => `600 ${o.fontSize}px "DM Sans", system-ui, sans-serif`;
  if (document.fonts) {
    await Promise.all(project.objects.filter((o) => o.type === "text")
      .map((o) => document.fonts.load(font(o), o.text).catch(() => {})));
  }
  const items = project.objects.map((o) => ({ o, g: buildEl(o, document, project.assets) }));

  function paint(c, o) {
    if (o.type === "text") {
      c.font = font(o);
      c.textAlign = "center";
      c.textBaseline = "alphabetic";
      c.fillStyle = o.fill;
      const text = String(o.text).replace(/\s+/g, " ").trim(); // SVG collapses white space
      const m = c.measureText(text);
      // same as SVG's dominant-baseline="central"
      c.fillText(text, 0, (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2);
      return;
    }
    if (o.type === "image") {
      const img = images.get(o.id);
      if (img) c.drawImage(img, -o.w / 2, -o.h / 2, o.w, o.h);
      return;
    }
    if (o.type === "path") {
      c.strokeStyle = o.fill; c.lineWidth = o.strokeWidth;
      c.lineCap = "round"; c.lineJoin = "round";
      c.stroke(new Path2D(o.d));
      return;
    }
    const path = new Path2D();
    if (o.type === "rect") {
      const r = o.radius || 0;
      path.roundRect(-o.w / 2, -o.h / 2, o.w, o.h, [{ x: Math.min(r, o.w / 2), y: Math.min(r, o.h / 2) }]);
    } else if (o.type === "ellipse") {
      path.ellipse(0, 0, o.w / 2, o.h / 2, 0, 0, Math.PI * 2);
    } else {
      (o.points || []).forEach((p, i) => path[i ? "lineTo" : "moveTo"](p[0], p[1]));
      path.closePath();
    }
    const alpha = c.globalAlpha;
    if (!o.noFill) {
      c.globalAlpha = alpha * o.fillOpacity;
      c.fillStyle = o.fill;
      c.fill(path);
      c.globalAlpha = alpha;
    }
    if (o.strokeWidth > 0) {
      c.strokeStyle = o.stroke; c.lineWidth = o.strokeWidth;
      c.lineCap = "butt"; c.miterLimit = 4;
      c.lineJoin = o.type === "polygon" ? "round" : "miter";
      c.stroke(path);
    }
  }

  return function draw(t) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, w, h);
    if (project.bgMode !== "transparent") { ctx.fillStyle = project.bg; ctx.fillRect(0, 0, w, h); }
    items.forEach(({ o, g }) => {
      applyObj(g, o, t, E);
      const opacity = +g.getAttribute("opacity");
      if (o.visible === false || opacity <= 0) return;
      const m = g.transform.baseVal.consolidate().matrix;
      // A translucent shape with fill and stroke must fade as one group, like <g opacity>.
      const grouped = opacity < 1 && isShape(o) && !o.noFill && o.strokeWidth > 0;
      const c = grouped ? lctx : ctx;
      if (grouped) { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, w, h); }
      c.save();
      c.setTransform(m.a, m.b, m.c, m.d, m.e, m.f);
      c.globalAlpha = grouped ? 1 : opacity;
      paint(c, o);
      c.restore();
      if (grouped) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = opacity;
        ctx.drawImage(layer, 0, 0);
        ctx.globalAlpha = 1;
      }
    });
  };
}

/* MediaRecorder leaves the length out of the WebM header, so players can't show or seek it.
   Add a Duration element to the Info block; if the layout is unexpected, keep the file as is. */
async function addWebmDuration(blob, seconds) {
  const head = new Uint8Array(await blob.slice(0, 4096).arrayBuffer());
  const find = (sig, from, to) => {
    for (let i = from; i <= to - sig.length; i++) if (sig.every((b, j) => head[i + j] === b)) return i;
    return -1;
  };
  const info = find([0x15, 0x49, 0xa9, 0x66], 0, head.length);
  if (info < 0) return blob;
  let len = 1;
  while (len <= 8 && !(head[info + 4] & (0x100 >> len))) len++;
  if (len > 8) return blob;
  let size = head[info + 4] & (0xff >> len);
  for (let i = 1; i < len; i++) size = size * 256 + head[info + 4 + i];
  const start = info + 4 + len, end = start + size;
  if (end > head.length || find([0x44, 0x89], start, end) >= 0) return blob;
  const scaleAt = find([0x2a, 0xd7, 0xb1], start, end); // TimecodeScale, in nanoseconds
  let scale = 1e6;
  if (scaleAt >= 0) {
    const n = head[scaleAt + 3] & 0x7f;
    scale = 0;
    for (let i = 0; i < n; i++) scale = scale * 256 + head[scaleAt + 4 + i];
  }
  const duration = new Uint8Array(11);
  duration.set([0x44, 0x89, 0x88]);
  new DataView(duration.buffer).setFloat64(3, (seconds * 1e9) / scale);
  const newSize = new Uint8Array(8);
  let v = size + duration.length;
  for (let i = 7; i > 0; i--) { newSize[i] = v % 256; v = Math.floor(v / 256); }
  newSize[0] = 0x01;
  return new Blob([head.slice(0, info + 4), newSize, head.slice(start, end), duration, blob.slice(end)], { type: blob.type });
}

async function exportVideo() {
  if (videoJob) return;
  stop();
  closeMenu();
  const canvas = $("exportCanvas");
  const type = window.MediaRecorder && VIDEO_TYPES.find((t) => MediaRecorder.isTypeSupported(t));
  if (!type || !canvas.captureStream) return toast("This browser can't record WebM video. Try Chrome, Edge or Firefox.");

  const project = JSON.parse(JSON.stringify(P));
  const name = `${slug()}.webm`;
  const { fps, dur } = project;
  const job = videoJob = { timer: 0, recorder: null, stream: null, onVisibility: null };
  const dlg = $("exportDialog");
  setExportProgress(0, dur);
  dlg.showModal();

  try {
    const draw = await makeFrameRenderer(project, canvas);
    if (videoJob !== job) return; // cancelled while loading
    draw(0);
    // 0 = only capture when we ask, one capture per drawn frame (not supported everywhere)
    let stream = canvas.captureStream(0);
    let track = stream.getVideoTracks()[0];
    if (!track.requestFrame) {
      track.stop();
      stream = canvas.captureStream(fps);
      track = stream.getVideoTracks()[0];
    }
    job.stream = stream;
    const chunks = [];
    const recorder = job.recorder = new MediaRecorder(stream, {
      mimeType: type,
      videoBitsPerSecond: Math.round(clamp(project.w * project.h * fps * 0.15, 2e6, 40e6)),
    });
    recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    recorder.onerror = () => { if (videoJob === job) { endExport(); toast("Video export failed. Try a smaller project size."); } };

    let start = 0, hiddenAt = 0, lastFrame = -1, drawn = 0;
    const total = Math.round(dur * fps);
    const capture = (t) => { draw(t); if (track.requestFrame) track.requestFrame(); };
    const finish = () => {
      const seconds = (performance.now() - start) / 1000;
      recorder.onstop = async () => {
        if (videoJob !== job) return;
        let blob = new Blob(chunks, { type: "video/webm" });
        try { blob = await addWebmDuration(blob, seconds); } catch {}
        if (videoJob !== job) return;
        endExport();
        if (!blob.size) return toast("Video export failed: nothing was recorded");
        download(name, blob);
        const dropped = total - drawn;
        toast(dropped > total * 0.02 ? `Video downloaded, but ${dropped} of ${total} frames were skipped` : "Video downloaded", "film");
      };
      recorder.stop();
    };
    const tick = () => {
      if (videoJob !== job || hiddenAt) return;
      const t = (performance.now() - start) / 1000;
      if (t >= dur) {
        capture(dur);
        setExportProgress(dur, dur);
        job.timer = setTimeout(finish, 1000 / fps);
        return;
      }
      const frame = Math.floor(t * fps + 1e-3);
      if (frame > lastFrame) {
        lastFrame = frame; drawn++;
        capture(frame / fps);
        setExportProgress(t, dur);
      }
      job.timer = setTimeout(tick, Math.max(0, ((lastFrame + 1) / fps) * 1000 - (performance.now() - start)));
    };
    // Browsers throttle timers in hidden tabs, so pause there and continue on return.
    job.onVisibility = () => {
      if (document.hidden && !hiddenAt && recorder.state === "recording") {
        hiddenAt = performance.now();
        clearTimeout(job.timer);
        recorder.pause();
      } else if (!document.hidden && hiddenAt) {
        start += performance.now() - hiddenAt;
        hiddenAt = 0;
        recorder.resume();
        tick();
      }
    };
    document.addEventListener("visibilitychange", job.onVisibility);
    recorder.start(1000);
    start = performance.now();
    tick();
    if (document.hidden) job.onVisibility();
  } catch (err) {
    if (videoJob !== job) return;
    endExport();
    toast(`Video export failed: ${err.message}`);
  }
}
function setExportProgress(t, dur) {
  const pct = Math.floor((t / dur) * 100);
  $("exportBar").style.width = pct + "%";
  $("exportTrack").setAttribute("aria-valuenow", pct);
  $("exportStatus").textContent = `${pct}% · ${t.toFixed(1)}s of ${round(dur, 1)}s`;
}
/* Tears the job down; used for finish, cancel and errors. */
function endExport() {
  const job = videoJob;
  if (!job) return;
  videoJob = null;
  clearTimeout(job.timer);
  if (job.onVisibility) document.removeEventListener("visibilitychange", job.onVisibility);
  if (job.recorder && job.recorder.state !== "inactive") job.recorder.stop();
  if (job.stream) job.stream.getTracks().forEach((t) => t.stop());
  $("exportDialog").close();
}
function cancelExport() {
  if (!videoJob) return;
  endExport();
  toast("Video export cancelled");
}
function initVideoExport() {
  $("exportCancel").addEventListener("click", cancelExport);
  $("exportDialog").addEventListener("cancel", (e) => { e.preventDefault(); cancelExport(); }); // Esc
  $("exportDialog").addEventListener("close", cancelExport); // closed by the browser
}

function openProjectFile(file) {
  if (!file) return;
  const r = new FileReader();
  r.onload = () => {
    try {
      const d = JSON.parse(r.result);
      const p = d.project || d;
      if (!Array.isArray(p.objects) || !p.w || !p.h) throw new Error("bad");
      startEditor(p);
      saveNow();
      toast(`Opened “${p.name}”`);
    } catch { toast("That file isn't a gamatutor project"); }
  };
  r.readAsText(file);
}

/* ---- preview ---- */
const pv = { raf: 0, t0: 0, paused: false, pausedAt: 0, els: [] };
function openPreview() {
  stop();
  closeMenu();
  const ps = $("previewSvg");
  ps.innerHTML = "";
  ps.setAttribute("viewBox", `0 0 ${P.w} ${P.h}`);
  ps.style.aspectRatio = `${P.w} / ${P.h}`;
  ps.style.width = "min(100%, calc((100vh - 168px) * " + P.w / P.h + "))";
  ps.style.background = P.bgMode === "transparent" ? "repeating-conic-gradient(#e6e6e6 0 25%, #fff 0 50%) 0 0 / 20px 20px" : P.bg;
  pv.els = P.objects.map((o) => { const g = buildEl(o, document, P.assets); ps.appendChild(g); return g; });
  $("previewTitle").textContent = P.name;
  $("preview").classList.remove("hidden");
  pv.paused = false;
  pv.t0 = performance.now();
  ui.played = ui.played || P.objects.some(anyKeys); renderOnboard();
  pvSetBtn();
  cancelAnimationFrame(pv.raf);
  const frame = (now) => {
    if (!pv.paused) {
      const t = ((now - pv.t0) / 1000) % P.dur;
      pvRender(t);
    }
    pv.raf = requestAnimationFrame(frame);
  };
  pv.raf = requestAnimationFrame(frame);
}
function pvRender(t) {
  P.objects.forEach((o, i) => applyObj(pv.els[i], o, t, E));
  $("previewTime").textContent = fmtTC(t, P.fps);
  $("previewProgress").style.width = (t / P.dur) * 100 + "%";
  pv.pausedAt = t;
}
function pvToggle() {
  pv.paused = !pv.paused;
  if (!pv.paused) pv.t0 = performance.now() - pv.pausedAt * 1000;
  pvSetBtn();
}
function pvSetBtn() {
  $("previewPlay").innerHTML = icon(pv.paused ? "play" : "pause", pv.paused ? "fill" : "");
}
function closePreview() {
  cancelAnimationFrame(pv.raf);
  $("preview").classList.add("hidden");
}
function initPreview() {
  $("previewClose").addEventListener("click", closePreview);
  $("previewPlay").addEventListener("click", pvToggle);
  $("previewStage").addEventListener("click", (e) => { if (e.target.closest("svg")) pvToggle(); });
}

/* ======================= 10. KEYBOARD & BOOT ============================= */
function initKeyboard() {
  document.addEventListener("keydown", (e) => {
    if ($("editor").classList.contains("hidden")) return;
    if ($("dialog").open || videoJob) return;
    if (!$("preview").classList.contains("hidden")) {
      if (e.key === "Escape") closePreview();
      if (e.code === "Space") { e.preventDefault(); pvToggle(); }
      return;
    }
    if (openMenuState && e.key === "Escape") return closeMenu();
    if (openMenuState && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      const items = $$(".menu-item:not(:disabled)", openMenuState.m);
      const i = items.indexOf(document.activeElement);
      items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length].focus();
      return;
    }
    const t = e.target;
    if (t.matches("input, textarea, select, [contenteditable]")) {
      if (e.key === "Escape") t.blur();
      return;
    }
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (ui.poly && !mod) {
      if (k === "enter") { e.preventDefault(); return finishPolygon(); }
      if (k === "escape") return setTool("select");
      if (k === "backspace" || k === "delete") {
        e.preventDefault();
        ui.poly.pts.pop();
        return ui.poly.pts.length ? drawPolygonPreview() : cancelPolygon();
      }
    }

    if (mod) {
      const map = {
        z: () => (e.shiftKey ? redo() : undo()), y: redo, d: duplicateSelection, s: exportJSON,
        o: () => $("openInput").click(), i: () => $("fileInput").click(),
        "=": () => zoomTo(ui.zoom * 1.25), "+": () => zoomTo(ui.zoom * 1.25), "-": () => zoomTo(ui.zoom / 1.25),
        0: fitView, 1: () => zoomTo(1), "]": () => reorder(selObj(), 1), "[": () => reorder(selObj(), -1),
      };
      if (map[k]) { e.preventDefault(); map[k](); }
      return;
    }
    if (e.code === "Space") {
      e.preventDefault();
      if (e.repeat) return;
      if (t.tagName === "BUTTON") t.blur();
      ui.spaceDown = true; ui.spacePanned = false;
      $("viewport").classList.add("grab");
      return;
    }
    if (e.shiftKey && (e.key === "<" || e.key === ",")) return jumpKey(-1);
    if (e.shiftKey && (e.key === ">" || e.key === ".")) return jumpKey(1);
    const step = e.shiftKey ? 10 : 1;
    switch (k) {
      case "v": setTool("select"); break;
      case "p": setTool("pen"); break;
      case "r": setTool("rect"); break;
      case "o": case "e": setTool("ellipse"); break;
      case "g": setTool("polygon"); break;
      case "t": setTool("text"); break;
      case "h": setTool("hand"); break;
      case "l": toggleLoop(); break;
      case "k": { const o = selObj(); if (o) toggleKey(o, "position"); else toast("Select an object to keyframe"); break; }
      case "delete": case "backspace": e.preventDefault(); deleteSelection(); break;
      case "escape":
        if (ui.tool !== "select") setTool("select");
        else if (ui.selKey) { ui.selKey = null; renderTimeline(); renderProps(true); }
        else select(null);
        break;
      case "arrowleft": e.preventDefault(); selObj() ? nudge(-step, 0) : (stop(), setTime(ui.now - step / P.fps)); break;
      case "arrowright": e.preventDefault(); selObj() ? nudge(step, 0) : (stop(), setTime(ui.now + step / P.fps)); break;
      case "arrowup": if (selObj()) { e.preventDefault(); nudge(0, -step); } break;
      case "arrowdown": if (selObj()) { e.preventDefault(); nudge(0, step); } break;
      case ",": stop(); setTime(ui.now - 1 / P.fps); break;
      case ".": stop(); setTime(ui.now + 1 / P.fps); break;
      case "home": stop(); setTime(0); break;
      case "end": stop(); setTime(P.dur); break;
      case "?": showShortcuts(); break;
      default: if (e.key === "?") showShortcuts();
    }
  });
  document.addEventListener("keyup", (e) => {
    if (e.code !== "Space" || !ui.spaceDown) return;
    ui.spaceDown = false;
    $("viewport").classList.remove("grab");
    if (!ui.spacePanned) togglePlay();
  });
  window.addEventListener("blur", () => { ui.spaceDown = false; $("viewport").classList.remove("grab"); });
}

function renderAll(forceProps) {
  if (!P) return;
  renderLayers();
  renderAssets();
  renderOnboard();
  renderProps(forceProps);
  renderTimeline();
  updateHint();
}

function boot() {
  hydrateIcons();
  initSetup();
  initStage();
  initLeftPanel();
  initPropsPanel();
  initTimeline();
  initMenus();
  initPreview();
  initVideoExport();
  initKeyboard();
  updatePlayBtn();
  startHeroAnimation();
  setInterval(() => { if (P) updateSavedLabel(); }, 30000);
  window.addEventListener("beforeunload", () => { if (P) { clearTimeout(saveTimer); try { localStorage.setItem(STORE_KEY, JSON.stringify(P)); } catch {} } });
  $("pName").focus();
  $("pName").select();
}
boot();
