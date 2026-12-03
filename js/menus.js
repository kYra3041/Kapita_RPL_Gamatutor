"use strict";
/* gamatutor — Menus, dialogs and toasts.
   The js/ files share one global scope and load in order (see index.html). */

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
    { label: "Save a copy (.json)", icon: "copy", kbd: account ? "" : "Ctrl+S", action: exportJSON },
    "sep",
    ...cloudMenuItems(),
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
      ${rows("Edit & view", [["Undo / redo", "Ctrl+Z Ctrl+Shift+Z"], ["Duplicate", "Ctrl+D"], ["Bring forward / backward", "Ctrl+] Ctrl+["], ["Zoom in / out", "Ctrl+= Ctrl+-"], ["Fit stage", "Ctrl+0"], [account ? "Save to cloud" : "Save a copy", "Ctrl+S"], ["Cancel video export", "Esc"]])}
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
  const link = cloudLink();
  if (!link || link.dirty) {
    const ok = await dialog({
      title: "Start a new project?",
      body: link
        ? "Your latest changes aren't saved to the cloud yet. Starting a new project replaces them in this browser."
        : "Your current project is saved in this browser, but starting a new one will replace it. Save a copy first if you want to keep it.",
      actions: [
        account ? { label: "Save to cloud first", value: "cloud" } : { label: "Save a copy first", value: "save" },
        { label: "Cancel", value: false },
        { label: "New project", primary: true, value: "new" },
      ],
    });
    if (ok === "save") { exportJSON(); return; }
    if (ok === "cloud") { if (!(await saveToCloud())) return; }
    else if (ok !== "new") return;
  }
  stop();
  $("editor").classList.add("hidden");
  $("setup").classList.remove("hidden");
  refreshResume();
  $("pName").focus();
}

