(function () {
  "use strict";
  var NS = "http://www.w3.org/2000/svg";
  var svg = document.getElementById("chart");
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var L = 64, R = 560, T = 40, B = 380;

  function el(tag, attrs, parent, text) {
    var n = document.createElementNS(NS, tag);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (text != null) n.textContent = text;
    (parent || svg).appendChild(n);
    return n;
  }
  function layer(name) { return el("g", { "class": "layer off", "data-layer": name }); }

  /* ---- weekly line ---- */
  var weeks = [305, 312, 308, 315, 310, 280, 240, 265, 330, 380, 430, 470, 515, 560, 590, 620];
  var yMax = 700;
  var x = function (i) { return L + (i / (weeks.length - 1)) * (R - L); };
  var y = function (v) { return B - (v / yMax) * (B - T); };

  var gLine = layer("line");
  var ax = el("g", { "class": "axis" }, gLine);
  [0, 200, 400, 600].forEach(function (v) {
    el("line", { x1: L, x2: R, y1: y(v), y2: y(v) }, ax);
    el("text", { x: L - 10, y: y(v) + 4, "text-anchor": "end" }, ax, v);
  });
  [1, 4, 8, 12, 16].forEach(function (w) {
    el("text", { x: x(w - 1), y: B + 22, "text-anchor": "middle" }, ax, "Wk " + w);
  });
  el("text", { x: L - 10, y: T - 18, "class": "axis-title" }, ax, "Morning drinks sold per week");

  function pathFor(a, b) {
    var d = "";
    for (var i = a; i <= b; i++) d += (i === a ? "M" : "L") + x(i).toFixed(1) + "," + y(weeks[i]).toFixed(1);
    return d;
  }
  var gDip = layer("dip");
  el("rect", { "class": "dip", x: x(4.5), y: T, width: x(7.5) - x(4.5), height: B - T }, gDip);

  var linePath = el("path", { "class": "line", d: pathFor(0, 15) }, gLine);
  var len = linePath.getTotalLength();
  linePath.style.strokeDasharray = len;
  linePath.style.strokeDashoffset = len;
  linePath.style.transition = "stroke-dashoffset .6s cubic-bezier(.2,.7,.2,1)";
  el("circle", { "class": "dot", cx: x(6), cy: y(240), r: 6 }, gDip);
  el("text", { "class": "note", x: x(6), y: y(240) + 28, "text-anchor": "middle" }, gDip, "240 in week 7");

  var gChange = layer("change");
  el("line", { x1: x(7), x2: x(7), y1: T + 10, y2: B, stroke: "#1b1a17", "stroke-dasharray": "4 4" }, gChange);
  el("text", { "class": "note-ink", x: x(7) - 8, y: T + 24, "text-anchor": "end" }, gChange, "Order-ahead starts");
  el("path", { "class": "line hl", d: pathFor(7, 15) }, gChange);
  el("circle", { "class": "dot", cx: x(15), cy: y(620), r: 6 }, gChange);
  el("text", { "class": "note", x: x(15) - 10, y: y(620) - 14, "text-anchor": "end" }, gChange, "620");

  /* ---- monthly stacked bars ---- */
  var months = ["Sep", "Oct", "Nov", "Dec"];
  var prods = [
    { name: "Hot coffee", fill: "#bdb5a6", v: [2900, 3000, 3300, 4000] },
    { name: "Cold brew", fill: "#c2410c", v: [800, 1000, 2000, 3900] },
    { name: "Pastries", fill: "#ddd6c8", v: [1200, 1100, 1300, 1900] }
  ];
  var bMax = 10000, bw = 70, bL = 64, bR = 440;
  var by = function (v) { return B - (v / bMax) * (B - T); };
  var bx = function (i) { return bL + 20 + i * ((bR - bL - bw - 40) / 3); };

  var gBars = layer("bars");
  var bax = el("g", { "class": "axis" }, gBars);
  [0, 5000, 10000].forEach(function (v) {
    el("line", { x1: bL, x2: bR, y1: by(v), y2: by(v) }, bax);
    el("text", { x: bL - 10, y: by(v) + 4, "text-anchor": "end" }, bax, "$" + (v / 1000) + "k");
  });
  el("text", { x: bL - 10, y: T - 18, "class": "axis-title" }, bax, "Monthly revenue by product");
  var barRects = [];
  months.forEach(function (m, i) {
    var acc = 0;
    prods.forEach(function (p) {
      var v = p.v[i];
      var r = el("rect", { "class": "bar", x: bx(i), y: by(acc + v), width: bw, height: by(acc) - by(acc + v), fill: p.fill }, gBars);
      r.style.transitionDelay = (i * 60) + "ms";
      barRects.push(r);
      acc += v;
    });
    el("text", { x: bx(i) + bw / 2, y: B + 22, "text-anchor": "middle", "class": "lbl" }, gBars, m);
  });
  var acc = 0;
  prods.forEach(function (p) {
    var v = p.v[3];
    el("text", { x: bx(3) + bw + 12, y: by(acc + v / 2) + 5, "class": p.name === "Cold brew" ? "note" : "note-ink" }, gBars, p.name);
    acc += v;
  });

  /* ---- December margin ---- */
  var gMargin = layer("margin");
  var mx = 200, mw = 120, cost = 5400, profit = 4400;
  el("text", { x: bL - 10, y: T - 18, "class": "axis-title" }, gMargin, "December revenue: $9,800");
  el("rect", { x: mx, y: by(cost), width: mw, height: B - by(cost), fill: "#ddd6c8" }, gMargin);
  el("rect", { x: mx, y: by(cost + profit), width: mw, height: by(cost) - by(cost + profit), fill: "#c2410c" }, gMargin);
  el("line", { x1: bL, x2: bR + 40, y1: B, y2: B, stroke: "#d9d2c4" }, gMargin);
  el("text", { x: mx + mw + 16, y: by(cost / 2) + 5, "class": "note-ink" }, gMargin, "Costs  $5,400");
  el("text", { x: mx + mw + 16, y: by(cost + profit / 2) + 5, "class": "note" }, gMargin, "Margin  $4,400");

  /* ---- big number ---- */
  var gBig = layer("big");
  var bigText = el("text", { "class": "big", x: 300, y: 230, "text-anchor": "middle" }, gBig, "$0");
  el("text", { "class": "big-sub", x: 300, y: 272, "text-anchor": "middle" }, gBig, "profit in December, up from $2,200 in September");

  /* ---- states ---- */
  var states = [
    ["line"], ["line", "dip"], ["line", "change"], ["bars"], ["margin"], ["big"]
  ];
  var layers = svg.querySelectorAll(".layer");
  var countRaf;

  function countUp(to) {
    cancelAnimationFrame(countRaf);
    if (reduce) { bigText.textContent = "$" + to.toLocaleString("en-US"); return; }
    var t0 = performance.now(), dur = 900;
    (function tick(now) {
      var p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3);
      bigText.textContent = "$" + Math.round(to * e).toLocaleString("en-US");
      if (p < 1) countRaf = requestAnimationFrame(tick);
    })(t0);
  }

  var current = -1;
  function setState(n) {
    if (n === current) return;
    current = n;
    var on = states[n];
    layers.forEach(function (g) { g.classList.toggle("off", on.indexOf(g.dataset.layer) < 0); });
    linePath.style.strokeDashoffset = on.indexOf("line") >= 0 ? 0 : len;
    var barsOn = on.indexOf("bars") >= 0;
    barRects.forEach(function (r) { r.style.transform = barsOn ? "scaleY(1)" : "scaleY(0)"; });
    if (on.indexOf("big") >= 0) countUp(profit); else bigText.textContent = "$0";
  }
  barRects.forEach(function (r) { r.style.transform = "scaleY(0)"; });
  if (reduce) linePath.style.transition = "none";

  var steps = document.querySelectorAll(".step");
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (en) {
      if (!en.isIntersecting) return;
      steps.forEach(function (s) { s.classList.toggle("is-active", s === en.target); });
      setState(+en.target.dataset.step);
    });
  }, { rootMargin: "-45% 0px -45% 0px" });
  steps.forEach(function (s) { io.observe(s); });
  setState(0);
})();
