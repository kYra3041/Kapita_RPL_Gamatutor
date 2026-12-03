"use strict";
/* gamatutor — Keyboard shortcuts and start-up.
   The js/ files share one global scope and load in order (see index.html). */

/* ======================= 10. KEYBOARD & BOOT ============================= */
function initKeyboard() {
  document.addEventListener("keydown", (e) => {
    if ($("editor").classList.contains("hidden")) return;
    if (document.querySelector("dialog[open]") || videoJob) return;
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
        z: () => (e.shiftKey ? redo() : undo()), y: redo, d: duplicateSelection,
        s: () => (account ? saveToCloud() : exportJSON()),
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
  initCloud();
  updatePlayBtn();
  startHeroAnimation();
  setInterval(() => { if (P) updateSavedLabel(); }, 30000);
  window.addEventListener("beforeunload", () => { if (P) { clearTimeout(saveTimer); try { localStorage.setItem(STORE_KEY, JSON.stringify(P)); } catch {} } });
  $("pName").focus();
  $("pName").select();
}
boot();
