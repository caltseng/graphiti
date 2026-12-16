(function () {
  "use strict";
  const G = window.GM, E = G.engine, ease = G.ease;
  const motion = (G.motion = G.createMotion({ networkTime: true, feedback: true }));
  window.graphitiMotion = motion;

  const { stage, card, caption } = G.frame({
    eyebrow: "Graphiti motion prototype \u00b7 5 of 5 \u00b7 relationship network",
    title: "Network: relationships across a moving period",
    lede: "Dragging the period slider fades relationship lines in and out by their observed dates. Band membership crossfades in place: nodes never glide, and nothing pulses, so motion never suggests closeness or strength.",
    steps: [["M10", "networkTime"]],
  });
  G.el("div", "card-title", card, "Harbor Signal Desk: direct activity by period");
  G.el("div", "card-sub", card, "Synthetic 2042 ledger with complete coverage \u00b7 bands use the share of days with observed activity");

  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const peers = [
    ["Pier Office", [20, 22, 18, 16, 15, 14, 12, 10, 9, 8, 6, 5]],
    ["North Buoy", [0, 0, 0, 2, 6, 12, 18, 20, 22, 20, 18, 16]],
    ["Tide Clerk", [10, 8, 6, 4, 2, 0, 0, 0, 0, 3, 6, 9]],
    ["Ferry Desk", [3, 3, 2, 2, 3, 2, 2, 3, 2, 2, 3, 2]],
    ["Pilot Station", [15, 15, 16, 15, 14, 16, 15, 15, 14, 15, 16, 15]],
    ["Lamp Room", [0, 0, 0, 0, 0, 0, 4, 6, 4, 0, 0, 0]],
    ["Customs Wharf", [8, 8, 9, 7, 8, 6, 7, 8, 6, 7, 8, 9]],
    ["Net Loft", [2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 3]],
    ["Breakwater", [0, 0, 5, 9, 12, 16, 15, 9, 5, 2, 0, 0]],
    ["Chart House", [6, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]],
    ["Dredge Crew", [0, 0, 0, 0, 0, 0, 0, 0, 3, 8, 12, 15]],
    ["Signal Mast", [12, 10, 8, 6, 4, 2, 1, 1, 2, 4, 8, 12]],
  ].map(([name, d]) => ({ name, d }));
  const BANDS = ["Frequent", "Regular", "Occasional", "No activity"];
  const BAND_RULE = ["50% of days or more", "20% to under 50%", "above 0, under 20%", "known zero in period"];
  function bandsFor(s) {
    const days = DAYS[s] + DAYS[s + 1] + DAYS[s + 2];
    return peers.map((p) => {
      const a = p.d[s] + p.d[s + 1] + p.d[s + 2];
      const share = a / days;
      return share >= 0.5 ? 0 : share >= 0.2 ? 1 : a > 0 ? 2 : 3;
    });
  }

  const CX = 300, CY = 272, RADII = [52, 94, 136, 174];
  const svg = G.svg("svg", { class: "net-svg", width: 1182, height: 532 }, card);
  RADII.forEach((r, b) => {
    G.svg("circle", { cx: CX, cy: CY, r, fill: "none", stroke: "#c8d2d2", "stroke-width": 1, "stroke-dasharray": b === 3 ? "4 4" : "none" }, svg);
  });
  const lineLayer = G.svg("g", null, svg);
  const nodeLayer = G.svg("g", null, svg);
  RADII.forEach((r, b) => {
    const t = G.svg("text", { x: CX, y: CY - r - 6, "text-anchor": "middle", "font-size": 12, "font-weight": 600, fill: "#3d6b61", stroke: "#fff", "stroke-width": 3, "paint-order": "stroke" }, svg);
    t.textContent = BANDS[b];
  });
  G.svg("rect", { x: CX - 8, y: CY - 8, width: 16, height: 16, rx: 2, fill: "#24584d" }, svg);
  const cl = G.svg("text", { x: CX, y: CY + 26, "text-anchor": "middle", "font-size": 12, "font-weight": 600, fill: "#1d2a2e", stroke: "#fff", "stroke-width": 3.5, "paint-order": "stroke" }, svg);
  cl.textContent = "Harbor Signal Desk";

  // One fixed slot per peer per band; membership changes are opacity crossfades only.
  peers.forEach((p, i) => {
    const th = ((-55 + (i * 290) / 11) * Math.PI) / 180;
    const dx = Math.cos(th), dy = Math.sin(th);
    p.slots = RADII.map((r, b) => {
      const x = CX + r * dx, y = CY + r * dy;
      const lg = G.svg("g", { opacity: 0 }, lineLayer);
      if (b < 3) G.svg("line", { x1: CX + dx * 10, y1: CY + dy * 10, x2: x - dx * 7, y2: y - dy * 7, stroke: "#2c5a84", "stroke-width": 1.6 }, lg);
      const ng = G.svg("g", { opacity: 0 }, nodeLayer);
      G.svg("circle", { cx: x, cy: y, r: b < 3 ? 6 : 5, fill: "#fff", stroke: b < 3 ? "#24584d" : "#9fb0b0", "stroke-width": b < 3 ? 2 : 1.5, "stroke-dasharray": b < 3 ? "none" : "2 2" }, ng);
      const anchor = dx > 0.25 ? "start" : dx < -0.25 ? "end" : "middle";
      const tx = G.svg("text", {
        x: x + dx * 12, y: y + dy * 12 + 4, "text-anchor": anchor, "font-size": 12,
        fill: b < 3 ? "#1d2a2e" : "#55656a", stroke: "#fff", "stroke-width": 3, "paint-order": "stroke",
      }, ng);
      tx.textContent = p.name;
      const f = G.track(0, (v) => { lg.setAttribute("opacity", v.toFixed(3)); ng.setAttribute("opacity", v.toFixed(3)); }, { kind: "fade", cap: "networkTime" });
      return f;
    });
  });

  // Period slider
  const SX0 = 40, MW = 1100 / 12, WIN = MW * 3, TY = 496;
  const sl = G.svg("g", null, svg);
  const maxAct = Math.max(...MON.map((_, m) => peers.reduce((a, p) => a + p.d[m], 0)));
  MON.forEach((m, k) => {
    const act = peers.reduce((a, p) => a + p.d[k], 0);
    const h = (act / maxAct) * 16;
    G.svg("rect", { x: SX0 + k * MW + 8, y: TY - 4 - h, width: MW - 16, height: h, rx: 1.5, fill: "#76561f", opacity: 0.28 }, sl);
    const t = G.svg("text", { x: SX0 + k * MW + MW / 2, y: TY + 24, "text-anchor": "middle", "font-size": 12, fill: "#55656a" }, sl);
    t.textContent = m;
  });
  G.svg("line", { x1: SX0, y1: TY, x2: SX0 + 12 * MW, y2: TY, stroke: "#c8d2d2", "stroke-width": 2, "stroke-linecap": "round" }, sl);
  for (let k = 0; k <= 12; k++) G.svg("line", { x1: SX0 + k * MW, y1: TY - 3, x2: SX0 + k * MW, y2: TY + 3, stroke: "#c8d2d2", "stroke-width": 1 }, sl);
  const win = G.svg("g", null, sl);
  G.svg("rect", { x: SX0, y: TY - 28, width: WIN, height: 38, rx: 6, fill: "rgba(176,132,62,.10)", stroke: "#76561f", "stroke-width": 1.5 }, win);
  const handle = G.svg("g", null, win);
  G.svg("circle", { cx: 0, cy: 0, r: 10, fill: "#fff", stroke: "#76561f", "stroke-width": 2.5 }, handle);
  G.svg("circle", { cx: 0, cy: 0, r: 3.2, fill: "#76561f" }, handle);
  const winT = G.track(0, (v) => { win.setAttribute("transform", `translate(${(v * MW).toFixed(2)} 0)`); }, { cap: "networkTime" });
  const press = G.track(1, (v) => { handle.setAttribute("transform", `translate(${SX0 + WIN / 2} ${TY}) scale(${v.toFixed(3)})`); }, { cap: "feedback" });

  // Panel
  const panel = G.el("div", "panel", card);
  G.el("div", "k", panel, "SELECTED PERIOD");
  const xfade = (host, cls) => {
    const box = G.el("div", "xf " + cls, host);
    const layers = [G.el("span", null, box), G.el("span", null, box)].map((s) => ({ s, f: G.fade(s, 0, { cap: "networkTime" }) }));
    return (text, klass) => {
      const [a, b] = layers[0].f.v <= layers[1].f.v ? [layers[0], layers[1]] : [layers[1], layers[0]];
      if (b.s.textContent === text && b.f.v > 0.5) return;
      a.s.textContent = text;
      a.s.className = klass || "";
      a.f.go(1, { dur: 160, delay: 50 });
      b.f.go(0, { dur: 90 });
    };
  };
  const setPeriod = xfade(panel, "period");
  const setSub = xfade(panel, "psub");
  const bandsBox = G.el("div", "bands", panel);
  const setBand = BANDS.map((name, b) => {
    const row = G.el("div", "brow2", bandsBox);
    G.el("div", "bn", row, name);
    G.el("div", "bt", row, BAND_RULE[b]);
    const bm = G.el("div", "bm", row);
    const box = { layers: [G.el("span", null, bm), G.el("span", null, bm)] };
    box.f = box.layers.map((s) => G.fade(s, 0, { cap: "networkTime" }));
    return (text, klass) => {
      const ia = box.f[0].v <= box.f[1].v ? 0 : 1, ib = 1 - ia;
      if (box.layers[ib].textContent === text && box.f[ib].v > 0.5) return;
      box.layers[ia].textContent = text;
      box.layers[ia].className = klass || "";
      box.f[ia].go(1, { dur: 160, delay: 50 });
      box.f[ib].go(0, { dur: 90 });
    };
  });
  const lg = G.el("div", "lg", panel);
  lg.innerHTML =
    '<span><i style="width:11px;height:11px;border-radius:2px;background:#24584d"></i>Center</span>' +
    '<span><i style="width:11px;height:11px;border-radius:50%;border:2px solid #24584d"></i>Peer</span>' +
    '<span><i style="width:18px;height:1.6px;background:#2c5a84"></i>Observed direct activity in period</span>';
  G.el("div", "note", panel, "Lines fade in and out by observed dates (200 ms). A peer that changes band crossfades in place and never glides, so motion never implies closeness or strength.");

  let cur = -1;
  let current = peers.map(() => -1);
  function apply(s, instant) {
    if (s === cur) return;
    cur = s;
    (window.__applyLog = window.__applyLog || []).push([s, Math.round(E.now)]);
    const bands = bandsFor(s);
    peers.forEach((p, i) => {
      if (current[i] === bands[i]) return;
      p.slots.forEach((f, b) => (instant ? f.set(b === bands[i] ? 1 : 0) : f.go(b === bands[i] ? 1 : 0, { dur: 200 })));
      current[i] = bands[i];
    });
    if (instant) winT.set(s); else winT.go(s, { dur: 180, ease: ease.move });
    const days = DAYS[s] + DAYS[s + 1] + DAYS[s + 2];
    const active = bands.filter((b) => b < 3).length;
    setPeriod(`${MON[s]} \u2013 ${MON[s + 2]} 2042`);
    setSub(`${days} local dates \u00b7 ${active} of 12 peers with observed direct activity`);
    BANDS.forEach((_, b) => {
      const names = peers.filter((_, i) => bands[i] === b).map((p) => p.name);
      const text = names.length ? (names.length > 4 ? names.slice(0, 4).join(", ") + `, +${names.length - 4}` : names.join(", ")) : "None";
      setBand[b](text, names.length ? "" : "none");
    });
  }

  const cursor = G.cursor(stage, 760, 660);
  const toStage = (x, y) => [49 + x, 113 + y];
  const handleX = (s) => SX0 + s * MW + WIN / 2;
  let dragging = false;
  E.frames.add(() => {
    if (!dragging) return;
    const x = cursor.pos[0] - 49;
    const s = Math.max(0, Math.min(9, Math.round((x - SX0 - WIN / 2) / MW)));
    apply(s);
  });

  E.at(0, () => caption.step(0, "The slider sets the period; lines fade by observed dates and band changes crossfade in place \u00b7 200 ms"));
  E.at(450, () => { cursor.show(); const p = toStage(handleX(0) + 2, TY + 3); cursor.moveTo(p[0], p[1], 650); });
  E.at(1120, () => { cursor.click(); press.go(1.18, { dur: 100 }); dragging = true; });
  E.at(1200, () => { const p = toStage(handleX(9) + 2, TY + 3); cursor.moveTo(p[0], p[1], 4200, ease.move); });
  E.at(5450, () => { dragging = false; press.go(1, { dur: 120 }); });
  E.at(5800, () => { cursor.click(); press.go(1.18, { dur: 100 }); dragging = true; });
  E.at(5850, () => { const p = toStage(handleX(4) + 2, TY + 3); cursor.moveTo(p[0], p[1], 950, ease.move); });
  E.at(6900, () => { dragging = false; press.go(1, { dur: 120 }); });
  E.at(7150, () => { cursor.moveTo(760, 660, 500); cursor.hide(400); });
  E.end = 7900;
  apply(0, true);
  G.ready();
})();
