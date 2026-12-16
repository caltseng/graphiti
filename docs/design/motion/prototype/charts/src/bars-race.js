(function () {
  "use strict";
  const G = window.GM, E = G.engine, ease = G.ease;
  const motion = (G.motion = G.createMotion({ entrance: true, dataChanges: true }));
  window.graphitiMotion = motion;

  const { card, caption } = G.frame({
    eyebrow: "Graphiti motion prototype \u00b7 2 of 5 \u00b7 bars",
    title: "Bars: rise from the baseline, then reorder by value",
    lede: "Bars grow from zero on first appearance. As the year steps forward each bar resizes on a fixed scale and moves to its new rank with a FLIP transform, never a re-layout.",
    steps: [["M5", "entrance"], ["M4", "dataChanges"]],
  });

  const names = ["Saltmarsh Quay", "Larkspur Point", "Ember Bay", "Hollow Reach", "Gannet Cove", "Wrenhaven", "Tern Isle"];
  const years = ["2040", "2041", "2042", "2043", "2044"];
  const values = [
    [620, 540, 480, 410, 350, 300, 220],
    [650, 600, 470, 520, 380, 290, 310],
    [640, 690, 450, 610, 430, 300, 400],
    [660, 720, 430, 700, 520, 280, 470],
    [670, 760, 410, 790, 610, 260, 520],
  ];
  const X0 = 236, W = 600, MAX = 1000, Y0 = 108, PITCH = 54;
  const rankOf = (k) => {
    const order = values[k].map((v, i) => i).sort((a, b) => values[k][b] - values[k][a] || a - b);
    const r = [];
    order.forEach((i, pos) => (r[i] = pos));
    return r;
  };

  G.el("div", "card-title", card, "Lantern visits logged by fictional harbor");
  G.el("div", "card-sub", card, "Thousands of visits per year \u00b7 synthetic register \u00b7 fixed 0\u20131,000 scale, so lengths compare across years");

  const axis = G.el("div", "axis", card);
  [0, 250, 500, 750, 1000].forEach((t) => {
    const x = X0 + (t / MAX) * W;
    const g = G.el("div", "grid" + (t === 0 ? " zero" : ""), axis);
    g.style.left = `${x}px`;
    const l = G.el("div", "tick", axis, t === 1000 ? "1,000" : String(t));
    l.style.left = `${x}px`;
  });
  for (let r = 0; r < names.length; r++) {
    const el = G.el("div", "rank", card, String(r + 1));
    el.style.top = `${Y0 + r * PITCH}px`;
  }

  const ranks0 = rankOf(0);
  const rows = names.map((name, i) => {
    const row = G.el("div", "brow", card);
    G.el("div", "nm", row, name);
    const bar = G.el("div", "bar", row);
    const val = G.el("div", "val", row);
    const render = G.odometer(val, 3);
    const size = G.track(0, (v) => {
      bar.style.transform = `scaleX(${(v / MAX).toFixed(5)})`;
      val.style.transform = `translateX(${((v / MAX) * W + 8).toFixed(2)}px)`;
      render(v);
    }, { cap: "dataChanges" });
    const slot = G.track(ranks0[i], (v) => { row.style.transform = `translateY(${(Y0 + v * PITCH).toFixed(2)}px)`; }, { cap: "dataChanges" });
    const label = G.fade(val, 0, { cap: "entrance" });
    return { row, size, slot, label };
  });

  const side = G.el("div", "side", card);
  G.el("div", "k", side, "YEAR");
  const yr = G.el("div", "yr", side);
  const yearFades = years.map((y, k) => G.fade(G.el("span", null, yr, y), k === 0 ? 1 : 0, { cap: "dataChanges" }));
  const steps = G.el("div", "steps", side);
  G.el("div", "line", steps);
  const STEPX = (k) => 8 + k * 48;
  years.forEach((y, k) => {
    G.el("div", "dot", steps).style.left = `${STEPX(k)}px`;
    G.el("div", "lab", steps, y).style.left = `${STEPX(k)}px`;
  });
  const markEl = G.el("div", "mark", steps);
  const mark = G.track(0, (v) => { markEl.style.transform = `translateX(${STEPX(v).toFixed(2)}px)`; }, { cap: "dataChanges" });
  const ctl = G.el("div", "ctl", side);
  ["Pause", "Stop", "Speed 1\u00d7"].forEach((t) => G.el("span", null, ctl, t));
  G.el("div", "note", side, "Autoplay is a host opt-in. Steps advance every 1.2 s with visible pause, stop and speed controls.");

  let year = 0;
  function stepTo(k) {
    const r = rankOf(k);
    const prev = rankOf(year);
    rows.forEach((row, i) => {
      row.row.style.zIndex = r[i] < prev[i] ? 2 : r[i] > prev[i] ? 1 : 0;
      row.size.go(values[k][i], { dur: 300, ease: ease.move });
      row.slot.go(r[i], { dur: 300, ease: ease.move });
    });
    yearFades[year].go(0, { dur: 180 });
    yearFades[k].go(1, { dur: 180 });
    mark.go(k, { dur: 300, ease: ease.move });
    year = k;
  }

  E.at(0, () => caption.step(0, "Bars grow from the zero baseline in rank order \u00b7 40 ms stagger \u00b7 600 ms total"));
  E.at(300, () => {
    rows.forEach((row, i) => {
      const d = ranks0[i] * 40;
      row.size.go(values[0][i], { dur: 360, delay: d, ease: ease.enter, cap: "entrance" });
      row.label.go(1, { dur: 160, delay: d + 80 });
    });
  });
  E.at(1300, () => caption.step(1, "Each step resizes bars on a fixed scale and moves them to new ranks (FLIP) \u00b7 300 ms"));
  [1, 2, 3, 4].forEach((k) => E.at(1500 + (k - 1) * 1200, () => stepTo(k)));
  E.end = 6500;
  G.ready();
})();
