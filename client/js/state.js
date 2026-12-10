"use strict";
/* gamatutor — State, undo/redo history and browser storage.
   The js/ files share one global scope and load in order (see index.html). */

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
  cloudNoteChange();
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

