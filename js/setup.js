"use strict";
/* gamatutor — The setup screen ("Set the stage").
   The js/ files share one global scope and load in order (see index.html). */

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
    cloudUnlink(); // a new project isn't in the cloud until it is saved there
    startEditor({
      version: 1, name: $("pName").value.trim() || "Untitled animation",
      w: v.w, h: v.h, fps: v.fps, dur: v.dur,
      bg: $("pBgHex").value, bgMode: $("pBgMode").value,
      objects: [], assets: [], counters: {},
    }, { fresh: true });
  });

  $("resumeBtn").addEventListener("click", () => {
    const p = loadSaved();
    if (!p) return;
    startEditor(p);
    track("project_opened");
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

