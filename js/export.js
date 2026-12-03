"use strict";
/* gamatutor — Export (JSON, SVG, HTML, video) and opening project files.
   The js/ files share one global scope and load in order (see index.html). */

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
  track("export_json");
}
function exportSVG() {
  const c = svg.cloneNode(true);
  c.removeAttribute("id");
  c.lastChild.remove(); // selection layer
  c.setAttribute("width", P.w); c.setAttribute("height", P.h);
  c.setAttribute("xmlns", NS);
  download(`${slug()}-${fmtTC(ui.now, P.fps).replace(/:/g, "")}.svg`, new XMLSerializer().serializeToString(c), "image/svg+xml");
  toast("SVG frame downloaded", "download");
  track("export_svg", { atSec: round(ui.now, 2) });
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
  track("export_html");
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
        track("export_video", {
          format: "webm", durationSec: round(dur, 2), width: project.w, height: project.h,
          droppedFramesPct: total ? round((100 * dropped) / total, 1) : 0,
        });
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
      cloudUnlink(); // a file from disk isn't the cloud project that was open
      startEditor(p);
      saveNow();
      toast(`Opened “${p.name}”`);
      track("project_opened");
    } catch { toast("That file isn't a gamatutor project"); }
  };
  r.readAsText(file);
}

