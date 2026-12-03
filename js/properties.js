"use strict";
/* gamatutor — Editor: properties panel.
   The js/ files share one global scope and load in order (see index.html). */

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

