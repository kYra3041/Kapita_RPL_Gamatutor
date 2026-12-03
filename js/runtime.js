"use strict";
/* gamatutor — Runtime: easings, keyframe interpolation and drawing. Pure functions, also embedded into the HTML export.
   The js/ files share one global scope and load in order (see index.html). */

/* =========================== 1. RUNTIME ================================== */
function makeEasings() {
  const PI = Math.PI;
  function bounceOut(t) {
    const n = 7.5625, d = 2.75;
    if (t < 1 / d) return n * t * t;
    if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
    if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
    return n * (t -= 2.625 / d) * t + 0.984375;
  }
  const base = {
    Sine: (t) => 1 - Math.cos((t * PI) / 2),
    Quad: (t) => t * t,
    Cubic: (t) => t * t * t,
    Quart: (t) => t * t * t * t,
    Expo: (t) => (t === 0 ? 0 : Math.pow(2, 10 * t - 10)),
    Back: (t) => 2.70158 * t * t * t - 1.70158 * t * t,
    Elastic: (t) => (t === 0 || t === 1 ? t : -Math.pow(2, 10 * t - 10) * Math.sin((t * 10 - 10.75) * ((2 * PI) / 3))),
    Bounce: (t) => 1 - bounceOut(1 - t),
  };
  const E = { linear: (t) => t, hold: (t) => (t < 1 ? 0 : 1) };
  Object.keys(base).forEach((k) => {
    const f = base[k];
    E["easeIn" + k] = f;
    E["easeOut" + k] = (t) => 1 - f(1 - t);
    E["easeInOut" + k] = (t) => (t < 0.5 ? f(2 * t) / 2 : 1 - f(2 - 2 * t) / 2);
  });
  return E;
}

function valueAt(o, prop, t, E) {
  const k = o.keys[prop];
  if (!k || !k.length) return prop === "skew" && !o.base.skew ? [0, 0] : o.base[prop];
  if (t <= k[0].t) return k[0].v;
  const last = k[k.length - 1];
  if (t >= last.t) return last.v;
  for (let i = 0; i < k.length - 1; i++) {
    const a = k[i], b = k[i + 1];
    if (t >= a.t && t <= b.t) {
      const f = (E[a.e] || E.linear)((t - a.t) / (b.t - a.t || 1));
      return Array.isArray(a.v) ? a.v.map((x, j) => x + (b.v[j] - x) * f) : a.v + (b.v - a.v) * f;
    }
  }
  return last.v;
}

function buildEl(o, doc, assets) {
  const NS = "http://www.w3.org/2000/svg";
  const g = doc.createElementNS(NS, "g");
  let s;
  if (o.type === "rect") {
    s = doc.createElementNS(NS, "rect");
    s.setAttribute("x", -o.w / 2); s.setAttribute("y", -o.h / 2);
    s.setAttribute("width", o.w); s.setAttribute("height", o.h);
    s.setAttribute("rx", o.radius || 0);
  } else if (o.type === "ellipse") {
    s = doc.createElementNS(NS, "ellipse");
    s.setAttribute("rx", o.w / 2); s.setAttribute("ry", o.h / 2);
  } else if (o.type === "polygon") {
    s = doc.createElementNS(NS, "polygon");
    s.setAttribute("points", (o.points || []).map((p) => p[0] + "," + p[1]).join(" "));
  } else if (o.type === "text") {
    s = doc.createElementNS(NS, "text");
    s.textContent = o.text;
    s.setAttribute("font-size", o.fontSize);
    s.setAttribute("font-family", "DM Sans, system-ui, sans-serif");
    s.setAttribute("font-weight", "600");
    s.setAttribute("text-anchor", "middle");
    s.setAttribute("dominant-baseline", "central");
  } else if (o.type === "path") {
    s = doc.createElementNS(NS, "path");
    s.setAttribute("d", o.d);
    s.setAttribute("fill", "none");
    s.setAttribute("stroke", o.fill);
    s.setAttribute("stroke-width", o.strokeWidth);
    s.setAttribute("stroke-linecap", "round");
    s.setAttribute("stroke-linejoin", "round");
  } else {
    s = doc.createElementNS(NS, "image");
    const a = (assets || []).find((x) => x.id === o.assetId);
    s.setAttribute("href", a ? a.href : "");
    s.setAttribute("x", -o.w / 2); s.setAttribute("y", -o.h / 2);
    s.setAttribute("width", o.w); s.setAttribute("height", o.h);
    s.setAttribute("preserveAspectRatio", "none");
  }
  if (o.type === "text") s.setAttribute("fill", o.fill);
  if (o.type === "rect" || o.type === "ellipse" || o.type === "polygon") {
    s.setAttribute("fill", o.noFill ? "none" : o.fill);
    s.setAttribute("fill-opacity", o.fillOpacity == null ? 1 : o.fillOpacity);
    if (o.strokeWidth > 0) {
      s.setAttribute("stroke", o.stroke || "#FFFFFF");
      s.setAttribute("stroke-width", o.strokeWidth);
      if (o.type === "polygon") s.setAttribute("stroke-linejoin", "round");
    }
  }
  g.appendChild(s);
  return g;
}

function applyObj(g, o, t, E) {
  const p = valueAt(o, "position", t, E);
  const s = valueAt(o, "scale", t, E);
  const r = valueAt(o, "rotation", t, E);
  const k = valueAt(o, "skew", t, E);
  const op = valueAt(o, "opacity", t, E);
  const v = o.pivot || [0, 0];
  // Applied to the geometry right to left, around the pivot: scale, skew X, skew Y, rotate.
  // Each skew is a separate pure shear (determinant 1), so skewing never changes the area.
  g.setAttribute("transform", "translate(" + (p[0] + v[0]) + " " + (p[1] + v[1]) + ") rotate(" + r + ")" +
    " skewY(" + k[1] + ") skewX(" + k[0] + ") scale(" + s + ") translate(" + -v[0] + " " + -v[1] + ")");
  g.setAttribute("opacity", Math.max(0, Math.min(1, op)));
  g.style.display = o.visible === false ? "none" : "";
}

