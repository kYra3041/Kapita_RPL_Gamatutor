"use strict";
/* gamatutor — Preview overlay.
   The js/ files share one global scope and load in order (see index.html). */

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
  track("preview_played");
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

