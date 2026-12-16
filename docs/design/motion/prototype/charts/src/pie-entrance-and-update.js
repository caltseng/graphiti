(function () {
  "use strict";
  const G = window.GM, E = G.engine, ease = G.ease;
  const motion = (G.motion = G.createMotion({ entrance: true, feedback: true, dataChanges: true }));
  window.graphitiMotion = motion;

  const { stage, card, caption } = G.frame({
    eyebrow: "Graphiti motion prototype \u00b7 1 of 5 \u00b7 pie / donut",
    title: "Donut: sweep in, lift on hover, sweep to new data",
    lede: "Slices sweep clockwise from 12 o\u2019clock, a hovered slice lifts 4 px outward, then the panel year changes and every slice sweeps to its new angle while the values count.",
    steps: [["M5", "entrance"], ["M7", "feedback"], ["M4", "dataChanges"]],
  });

  const regions = ["Northern coast", "River valley", "Highlands", "Eastern plains", "Island districts"];
  const colors = ["#1f4d43", "#2f6b5f", "#4f8a7c", "#7fae9f", "#b3d0c6"];
  const years = ["2041", "2046", "2051"];
  const counts = [
    [384, 300, 216, 180, 120],
    [312, 336, 168, 228, 156],
    [264, 372, 144, 252, 168],
  ];
  const TOTAL = 1200;
  const shares = counts.map((row) => row.map((c) => Math.round((c / TOTAL) * 100)));

  G.el("div", "card-title", card, "Survey respondents by region");
  G.el("div", "card-sub", card, "Fictional panel of 1,200 respondents \u00b7 synthetic data, not a real survey");

  // Year control
  const seg = G.el("div", "seg", card);
  G.el("span", "lbl", seg, "Panel year");
  const grp = G.el("div", "grp", seg);
  const segs = years.map((y, i) => {
    const b = G.el("button", null, grp);
    b.type = "button";
    const hv = G.el("span", "hv", b);
    G.el("span", "tx", b, y);
    const on = G.el("span", "on", b, y);
    return { b, hover: G.fade(hv, 0, { cap: "feedback" }), on: G.fade(on, i === 0 ? 1 : 0) };
  });

  // Donut drawn as dashed circle strokes: rotate = start angle, dashoffset = length.
  const CX = 330, CY = 296, RMID = 161, RW = 78, C = 2 * Math.PI * RMID, GAP = 0.9;
  const svg = G.svg("svg", { width: 1182, height: 532, style: "position:absolute;left:0;top:0" }, card);
  G.svg("circle", { cx: CX, cy: CY, r: RMID, fill: "none", stroke: "#f1f4f2", "stroke-width": RW }, svg);
  const slices = regions.map((_, i) => {
    const g = G.svg("g", null, svg);
    const c = G.svg("circle", {
      cx: CX, cy: CY, r: RMID, fill: "none", stroke: colors[i], "stroke-width": RW,
      "stroke-dasharray": `${C} ${C}`, "stroke-dashoffset": C,
    }, g);
    return { g, c, lift: 0 };
  });

  const geomOf = (k) => {
    const spans = counts[k].map((c) => (c / TOTAL) * 360);
    const starts = spans.map((_, i) => spans.slice(0, i).reduce((a, b) => a + b, 0));
    return starts.concat(spans);
  };
  const state = { theta: 0, geo: geomOf(0), dirty: true };
  const N = regions.length;
  function draw() {
    for (let i = 0; i < N; i++) {
      const start = state.geo[i], span = state.geo[N + i];
      const vis = Math.max(0, Math.min(span, state.theta - start));
      const len = Math.max(0, vis - GAP) * (C / 360);
      const s = slices[i];
      s.c.setAttribute("transform", `rotate(${(start + GAP / 2 - 90).toFixed(3)} ${CX} ${CY})`);
      s.c.setAttribute("stroke-dashoffset", (C - len).toFixed(3));
      s.c.setAttribute("stroke-opacity", len > 0.05 ? 1 : 0);
      const mid = ((start + span / 2) * Math.PI) / 180;
      s.g.setAttribute("transform", `translate(${(Math.sin(mid) * s.lift).toFixed(3)} ${(-Math.cos(mid) * s.lift).toFixed(3)})`);
    }
    state.dirty = false;
  }
  E.frames.add(() => { if (state.dirty) draw(); });
  const sweep = G.track(0, (v) => { state.theta = v; state.dirty = true; }, { cap: "entrance" });
  const geo = G.track(state.geo, (v) => { state.geo = v; state.dirty = true; }, { cap: "dataChanges" });
  const lifts = slices.map((s) => G.track(0, (v) => { s.lift = v; state.dirty = true; }, { cap: "feedback" }));

  // Centre label
  const center = G.el("div", "center", card);
  const yearLayer = G.el("div", "layer", center);
  G.el("div", "k", yearLayer, "Panel year");
  const yr = G.el("div", "yr", yearLayer);
  const yearFades = years.map((y, i) => G.fade(G.el("span", null, yr, y), i === 0 ? 1 : 0, { cap: "dataChanges" }));
  G.el("div", "tot", yearLayer, "1,200 respondents");
  const hoverLayer = G.el("div", "layer", center);
  const hn = G.el("div", "hn", hoverLayer);
  const hvEl = G.el("div", "hv", hoverLayer);
  const hs = G.el("div", "hs", hoverLayer);
  const yearLayerFade = G.fade(yearLayer, 0);
  const hoverLayerFade = G.fade(hoverLayer, 0, { cap: "feedback" });

  // Legend with odometer values
  const head = G.el("div", "legend-head", card);
  G.el("span", null, head, "REGION").style.left = "26px";
  G.el("span", null, head, "RESPONDENTS").style.right = "150px";
  G.el("span", null, head, "SHARE").style.right = "18px";
  const rows = regions.map((name, i) => {
    const row = G.el("div", "lrow", card);
    row.style.top = `${140 + i * 60}px`;
    const hl = G.el("span", "hl", row);
    G.el("span", "sw", row).style.background = colors[i];
    G.el("span", "nm", row, name);
    const ct = G.el("span", "ct", row);
    const sh = G.el("span", "sh", row);
    const ctR = G.odometer(ct, 3);
    const shR = G.odometer(G.el("span", null, sh), 2);
    G.el("span", null, sh, "%");
    G.el("span", "rule", row);
    const appear = G.track([0, 6], (v) => { row.style.opacity = v[0].toFixed(3); row.style.transform = `translateY(${v[1].toFixed(2)}px)`; }, { cap: "entrance" });
    return {
      row, hl: G.fade(hl, 0, { cap: "feedback" }), appear,
      dim: G.track(1, (v) => { row.querySelector(".nm").style.opacity = v; ct.style.opacity = v; sh.style.opacity = v; }, { kind: "fade", cap: "feedback" }),
      ct: G.track(counts[0][i], ctR, { cap: "dataChanges" }),
      sh: G.track(shares[0][i], shR, { cap: "dataChanges" }),
    };
  });
  G.el("div", "legend-note", card, "Shares of one fixed panel. Every slice, count and share is exact at rest; slices stay contiguous while they move.");

  let year = 0;
  function setYear(k) {
    segs[year].on.go(0, { dur: 180 });
    segs[k].on.go(1, { dur: 180 });
    yearFades[year].go(0, { dur: 180 });
    yearFades[k].go(1, { dur: 180 });
    geo.go(geomOf(k), { dur: 300, ease: ease.move });
    rows.forEach((r, i) => {
      r.ct.go(counts[k][i], { dur: 300, ease: ease.move });
      r.sh.go(shares[k][i], { dur: 300, ease: ease.move });
    });
    year = k;
  }
  function hover(i, on) {
    lifts[i].go(on ? 4 : 0, { dur: on ? 120 : 120, ease: ease.out });
    if (on) {
      hn.textContent = regions[i];
      hvEl.textContent = `${shares[year][i]}%`;
      hs.textContent = `${counts[year][i]} of 1,200 respondents`;
    }
    hoverLayerFade.go(on ? 1 : 0, { dur: 120 });
    yearLayerFade.go(on ? 0 : 1, { dur: 120 });
    rows.forEach((r, j) => {
      r.hl.go(on && j === i ? 1 : 0, { dur: 120 });
      r.dim.go(on && j !== i ? 0.45 : 1, { dur: 120 });
    });
  }

  const cursor = G.cursor(stage, 820, 640);
  const toStage = (x, y) => [49 + x, 113 + y];
  function slicePoint(i, k) {
    const g = geomOf(k);
    const mid = ((g[i] + g[N + i] / 2) * Math.PI) / 180;
    return toStage(CX + Math.sin(mid) * (RMID + 6), CY - Math.cos(mid) * (RMID + 6));
  }
  const segPt = (i) => {
    const r = segs[i].b.getBoundingClientRect();
    return [r.left + r.width / 2 + 6, r.top + r.height / 2 + 4];
  };

  // Script
  E.at(0, () => caption.step(0, "Slices sweep clockwise from 12 o\u2019clock to their exact angles \u00b7 600 ms \u00b7 entrance easing"));
  E.at(300, () => {
    sweep.go(360, { dur: 600, ease: ease.enter });
    rows.forEach((r, i) => r.appear.go([1, 0], { dur: 240, delay: 60 + i * 40, ease: ease.enter }));
    yearLayerFade.go(1, { dur: 300, delay: 200 });
  });
  E.at(1400, () => {
    caption.step(1, "Hover lifts the slice 4 px outward and emphasises its row and centre label \u00b7 120 ms");
    cursor.show();
    const p = slicePoint(1, 0);
    cursor.moveTo(p[0], p[1], 760);
  });
  E.at(2200, () => hover(1, true));
  E.at(3300, () => { const p = segPt(1); cursor.moveTo(p[0], p[1], 640); });
  E.at(3380, () => hover(1, false));
  E.at(3880, () => segs[1].hover.go(1, { dur: 120 }));
  E.at(3900, () => caption.step(2, "Slices sweep to their new angles while values count \u00b7 300 ms ease-in-out \u00b7 interruptible"));
  E.at(4060, () => { cursor.click(); setYear(1); });
  E.at(4900, () => { const p = segPt(2); cursor.moveTo(p[0], p[1], 380); segs[1].hover.go(0, { dur: 120 }); });
  E.at(5240, () => segs[2].hover.go(1, { dur: 120 }));
  E.at(5400, () => { cursor.click(); setYear(2); });
  E.at(6500, () => { segs[2].hover.go(0, { dur: 120 }); cursor.moveTo(900, 620, 500); cursor.hide(400); });
  E.end = 7400;
  draw();
  G.ready();
})();
