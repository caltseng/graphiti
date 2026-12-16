(function () {
  "use strict";
  const G = window.GM, E = G.engine, ease = G.ease;
  const motion = (G.motion = G.createMotion({ entrance: true, feedback: true, trace: true }));
  window.graphitiMotion = motion;

  const { stage, card, caption } = G.frame({
    eyebrow: "Graphiti motion prototype \u00b7 3 of 5 \u00b7 ordinal lineage",
    title: "Lineage: grow branch by branch, then trace",
    lede: "The tree grows in ordinal order. Selecting a program sends a pulse through its predecessors and then its successors; everything outside that lineage dims to 35%.",
    steps: [["M5", "entrance"], ["M2", "trace"]],
  });

  G.el("div", "card-title", card, "How the fictional survey programs branched");
  G.el("div", "card-sub", card, "Columns are first-appearance order, not elapsed time \u00b7 synthetic programs");
  const info = G.el("div", "info", card);
  const infoLayers = [G.el("span", null, info), G.el("span", null, info)].map((s) => ({ s, f: G.fade(s, 0, { motion: null }) }));
  let infoCur = 0;
  function setInfo(parts) {
    infoLayers[infoCur].f.go(0, { dur: 160 });
    const n = infoLayers[1 - infoCur];
    n.s.textContent = "";
    if (parts) {
      G.el("b", null, n.s, parts[0]);
      n.s.append(document.createTextNode(parts[1]));
    }
    n.f.go(parts ? 1 : 0, { dur: 200, delay: 60 });
    infoCur = 1 - infoCur;
  }
  G.el("div", "legend-inline", card, "Ink ring = selection \u00b7 teal fill = traced lineage \u00b7 blue curves = structural relationships");

  const lanes = ["Coastal branch", "Signal branch", "Inland branch"];
  const LANE_TOP = [104, 240, 376], LANE_H = 128;
  const COLX = (k) => 52 + (k - 1) * 222;
  const CARD_TOP = [150, 286, 422], CW = 164, CH = 64;
  const nodes = [
    { id: "A", t: "Tidewater Survey", o: 1, l: 1 },
    { id: "B", t: "Coastal Watch", o: 2, l: 0 },
    { id: "C", t: "River Atlas", o: 2, l: 2 },
    { id: "D", t: "Beacon Network", o: 3, l: 0 },
    { id: "E", t: "Harbor Signals", o: 3, l: 1 },
    { id: "F", t: "Inland Field School", o: 3, l: 2 },
    { id: "G", t: "Lantern Archive", o: 4, l: 0 },
    { id: "H", t: "Relay Cooperative", o: 4, l: 1 },
    { id: "I", t: "Signal Commons", o: 5, l: 1 },
    { id: "J", t: "Upland Gauges", o: 5, l: 2 },
  ];
  const edges = [["A", "B"], ["A", "C"], ["B", "D"], ["B", "E"], ["C", "F"], ["D", "G"], ["E", "H"], ["F", "H"], ["H", "I"], ["F", "J"]];
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));

  // Layer order: lanes + edges (svg) < cards (html) < comets (svg)
  const svg = G.svg("svg", { class: "lin-svg", width: 1182, height: 532 }, card);
  for (let k = 1; k <= 5; k++) G.el("div", "colhead", card, `Order ${k}`).style.left = `${COLX(k)}px`;
  const laneFades = lanes.map((name, i) => {
    const g = G.svg("g", null, svg);
    G.svg("rect", { x: 20, y: LANE_TOP[i], width: 1142, height: LANE_H, rx: 10, fill: "#e2eeea", opacity: 0.55 }, g);
    const lab = G.el("div", "lane-label", card, name);
    lab.style.top = `${LANE_TOP[i] + 10}px`;
    return [G.svgFade(g, 0, { cap: "entrance" }), G.fade(lab, 0, { cap: "entrance" })];
  });
  const edgeLayer = G.svg("g", null, svg);
  const overLayer = G.svg("g", null, svg);

  nodes.forEach((n) => {
    n.x = COLX(n.o);
    n.y = CARD_TOP[n.l];
    const el = G.el("div", "lcard", card);
    el.style.left = `${n.x}px`;
    el.style.top = `${n.y}px`;
    const shadow = G.el("span", "shadow", el);
    const lit = G.el("span", "lit", el);
    const sel = G.el("span", "sel", el);
    G.el("div", "t", el, n.t);
    G.el("div", "m", el, `Order ${n.o} \u00b7 ${lanes[n.l]}`);
    const st = { a: 0, s: 0.94, dim: 1, lift: 0 };
    const paint = () => {
      el.style.opacity = (st.a * st.dim).toFixed(3);
      el.style.transform = `translateY(${(-st.lift).toFixed(3)}px) scale(${st.s.toFixed(4)})`;
      shadow.style.opacity = st.lift.toFixed(3);
    };
    n.appear = G.track([0, 0.94], (v) => { st.a = v[0]; st.s = v[1]; paint(); }, { cap: "entrance" });
    n.dim = G.track(1, (v) => { st.dim = v; paint(); }, { kind: "fade", cap: "trace" });
    n.lift = G.track(0, (v) => { st.lift = v; paint(); }, { cap: "feedback" });
    n.lit = G.fade(lit, 0, { cap: "trace" });
    n.sel = G.fade(sel, 0, { cap: "trace" });
  });

  const topSvg = G.svg("svg", { class: "lin-svg", width: 1182, height: 532, style: "pointer-events:none" }, card);
  const cometLayer = G.svg("g", null, topSvg);

  const edgeObjs = edges.map(([p, c]) => {
    const a = byId[p], b = byId[c];
    const x1 = a.x + CW, y1 = a.y + CH / 2, x2 = b.x - 1, y2 = b.y + CH / 2;
    const dx = (x2 - x1) * 0.5;
    const d = `M${x1} ${y1} C${x1 + dx} ${y1} ${x2 - dx} ${y2} ${x2 - 6} ${y2}`;
    const g = G.svg("g", null, edgeLayer);
    const base = G.svg("path", { d, fill: "none", stroke: "#2c5a84", "stroke-width": 1.6 }, g);
    const arrow = G.svg("path", { d: `M${x2 - 7} ${y2 - 4} L${x2} ${y2} L${x2 - 7} ${y2 + 4} z`, fill: "#2c5a84", opacity: 0 }, g);
    const L = base.getTotalLength();
    base.setAttribute("stroke-dasharray", `${L} ${L}`);
    const over = G.svg("path", { d, fill: "none", stroke: "#2c5a84", "stroke-width": 3.6, "stroke-dasharray": `${L} ${L}`, "stroke-dashoffset": L, opacity: 0 }, overLayer);
    const samples = [];
    for (let i = 0; i <= 64; i++) { const pt = base.getPointAtLength((L * i) / 64); samples.push([pt.x, pt.y]); }
    const comet = G.svg("g", { opacity: 0 }, cometLayer);
    G.svg("circle", { r: 11, fill: "#2c5a84", opacity: 0.16 }, comet);
    G.svg("circle", { r: 5, fill: "#2c5a84", stroke: "#fff", "stroke-width": 2 }, comet);
    const at = (q) => {
      const f = Math.max(0, Math.min(1, q)) * 64, i = Math.min(63, Math.floor(f)), r = f - i;
      return [samples[i][0] + (samples[i + 1][0] - samples[i][0]) * r, samples[i][1] + (samples[i + 1][1] - samples[i][1]) * r];
    };
    const e = { p, c };
    e.draw = G.track(0, (v) => {
      base.setAttribute("stroke-dashoffset", (L * (1 - v)).toFixed(2));
      arrow.setAttribute("opacity", v >= 0.999 ? 1 : 0);
    }, { cap: "entrance" });
    e.dim = G.svgFade(g, 1, { cap: "trace" });
    e.overDraw = G.track(0, (v) => { over.setAttribute("stroke-dashoffset", (L * (1 - v)).toFixed(2)); }, { cap: "trace" });
    e.overFade = G.svgFade(over, 0, { cap: "trace" });
    e.cometPos = G.track(0, (v) => { const q = at(v); comet.setAttribute("transform", `translate(${q[0].toFixed(2)} ${q[1].toFixed(2)})`); }, { cap: "trace" });
    e.cometFade = G.svgFade(comet, 0, { cap: "trace" });
    return e;
  });

  // Lineage of a node: its predecessors and successors through structural edges only.
  function lineage(id) {
    const anc = new Set(), desc = new Set();
    const up = (x) => edges.forEach(([p, c]) => { if (c === x && !anc.has(p)) { anc.add(p); up(p); } });
    const down = (x) => edges.forEach(([p, c]) => { if (p === x && !desc.has(c)) { desc.add(c); down(c); } });
    up(id);
    down(id);
    const onPath = edgeObjs.filter((e) =>
      (anc.has(e.p) && (anc.has(e.c) || e.c === id)) || ((desc.has(e.p) || e.p === id) && desc.has(e.c)));
    return { anc, desc, members: new Set([id, ...anc, ...desc]), onPath };
  }

  const HOP = 220;
  let selected = null;
  function select(id) {
    selected = id;
    edgeObjs.forEach((e) => { e.overFade.go(0, { dur: 120 }); e.cometFade.set(0); });
    nodes.forEach((n) => n.sel.go(n.id === id ? 1 : 0, { dur: 120 }));
    if (!id) {
      nodes.forEach((n) => { n.dim.go(1, { dur: 200 }); n.lit.go(0, { dur: 200 }); });
      edgeObjs.forEach((e) => e.dim.go(1, { dur: 200 }));
      setInfo(null);
      return;
    }
    const { anc, desc, members, onPath } = lineage(id);
    nodes.forEach((n) => n.dim.go(members.has(n.id) ? 1 : 0.35, { dur: 200 }));
    edgeObjs.forEach((e) => e.dim.go(onPath.includes(e) ? 1 : 0.35, { dur: 200 }));
    const minO = Math.min(...[...members].map((m) => byId[m].o));
    nodes.forEach((n) => {
      if (members.has(n.id) && n.o === minO) n.lit.go(1, { dur: 120, delay: 100 });
      else n.lit.go(0, { dur: 120 });
    });
    onPath.forEach((e) => {
      E.at(E.now + 140 + (byId[e.p].o - minO) * HOP, () => {
        if (selected !== id) return;
        e.overDraw.set(0);
        e.overFade.set(1);
        e.overDraw.go(1, { dur: HOP * (byId[e.c].o - byId[e.p].o), ease: ease.move });
        if (motion.level === "full") {
          e.cometPos.set(0);
          e.cometFade.go(1, { dur: 40 });
          e.cometPos.go(1, { dur: HOP * (byId[e.c].o - byId[e.p].o), ease: ease.move });
          E.at(E.now + HOP * (byId[e.c].o - byId[e.p].o) - 40, () => e.cometFade.go(0, { dur: 70 }));
        }
        byId[e.c].lit.go(1, { dur: 120, delay: HOP * (byId[e.c].o - byId[e.p].o) - 40 });
      });
    });
    const plural = (k, w) => `${k} ${w}${k === 1 ? "" : "s"}`;
    setInfo([byId[id].t, ` \u00b7 ${plural(anc.size, "predecessor")} \u00b7 ${plural(desc.size, "successor")}`]);
  }

  // Entrance: one ordinal level every 105 ms; each edge draws, then its child card appears.
  function entrance() {
    laneFades.forEach(([a, b]) => { a.go(1, { dur: 200 }); b.go(1, { dur: 200 }); });
    nodes.forEach((n) => n.appear.go([1, 1], { dur: 160, delay: (n.o - 1) * 105 + 20, ease: ease.enter }));
    edgeObjs.forEach((e) => {
      const so = byId[e.p].o, to = byId[e.c].o;
      e.draw.go(1, { dur: 85 + (to - so - 1) * 100, delay: (so - 1) * 105 + 50, ease: ease.move });
    });
  }

  const cursor = G.cursor(stage, 1000, 640);
  const cardPt = (id) => { const n = byId[id]; return [49 + n.x + CW / 2 + 24, 113 + n.y + CH / 2 + 8]; };

  E.at(0, () => caption.step(0, "Branches grow in ordinal order; each card appears as its incoming edge arrives \u00b7 600 ms"));
  E.at(250, entrance);
  E.at(1300, () => {
    caption.step(1, "Select: a pulse runs predecessors \u2192 successors, 220 ms per hop; unrelated items dim to 35% in 200 ms");
    cursor.show();
    const p = cardPt("E");
    cursor.moveTo(p[0], p[1], 700);
  });
  E.at(2000, () => byId.E.lift.go(1, { dur: 120 }));
  E.at(2250, () => { cursor.click(); select("E"); });
  E.at(3750, () => { const p = cardPt("F"); cursor.moveTo(p[0], p[1], 620); byId.E.lift.go(0, { dur: 120 }); });
  E.at(4370, () => byId.F.lift.go(1, { dur: 120 }));
  E.at(4600, () => { cursor.click(); select("F"); });
  E.at(6250, () => { cursor.moveTo(49 + 800, 113 + 482, 520); byId.F.lift.go(0, { dur: 120 }); });
  E.at(6850, () => { cursor.click(); select(null); });
  E.at(7300, () => cursor.hide(300));
  E.end = 7900;
  G.ready();
})();
