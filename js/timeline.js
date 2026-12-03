"use strict";
/* gamatutor — Editor: timeline and playback.
   The js/ files share one global scope and load in order (see index.html). */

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

