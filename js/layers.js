"use strict";
/* gamatutor — Editor: layers and assets panel, onboarding, importing images.
   The js/ files share one global scope and load in order (see index.html). */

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

