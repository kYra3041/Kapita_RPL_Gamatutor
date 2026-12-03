"use strict";
/* gamatutor — Editor: stage, view, tools, selection and the object model.
   The js/ files share one global scope and load in order (see index.html). */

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

