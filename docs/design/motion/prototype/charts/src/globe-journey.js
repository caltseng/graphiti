(function () {
  "use strict";
  const G = window.GM, E = G.engine, ease = G.ease;
  const motion = (G.motion = G.createMotion({ journeys: true }));
  window.graphitiMotion = motion;

  const { card, caption } = G.frame({
    eyebrow: "Graphiti motion prototype \u00b7 4 of 5 \u00b7 globe",
    title: "Globe: a journey drawn stop by stop",
    lede: "Each leg draws along its great circle while the globe turns to the next stop. On arrival the selected marker pulses twice, softly, then rests with its selection ring.",
    steps: [["M6", "journeys"]],
  });
  G.el("div", "card-title", card, "A fictional survey voyage");
  G.el("div", "card-sub", card, "Synthetic itinerary \u00b7 Natural Earth 1:110m outlines");

  const D2R = Math.PI / 180;
  const vec = (lon, lat) => [Math.cos(lat * D2R) * Math.cos(lon * D2R), Math.cos(lat * D2R) * Math.sin(lon * D2R), Math.sin(lat * D2R)];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const norm = (a) => { const m = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / m, a[1] / m, a[2] / m]; };
  const slerp = (a, b, t) => {
    const om = Math.acos(Math.max(-1, Math.min(1, dot(a, b))));
    if (om < 1e-6) return a.slice();
    const s = Math.sin(om), k1 = Math.sin((1 - t) * om) / s, k2 = Math.sin(t * om) / s;
    return [a[0] * k1 + b[0] * k2, a[1] * k1 + b[1] * k2, a[2] * k1 + b[2] * k2];
  };

  const stops = [
    { name: "Lisbon", lon: -9.14, lat: 38.72 },
    { name: "Cairo", lon: 31.24, lat: 30.04 },
    { name: "Mumbai", lon: 72.88, lat: 19.08 },
    { name: "Singapore", lon: 103.82, lat: 1.35 },
  ];
  stops.forEach((s) => {
    s.v = vec(s.lon, s.lat);
    s.cam = vec(s.lon, Math.max(6, Math.min(40, s.lat)));
  });
  const legs = stops.slice(1).map((b, i) => {
    const a = stops[i];
    const km = Math.round((Math.acos(dot(a.v, b.v)) * 6371) / 10) * 10;
    const pts = [];
    for (let k = 0; k <= 120; k++) pts.push(slerp(a.v, b.v, k / 120));
    return { a, b, km, pts, f: 0 };
  });

  // World rings as unit vectors, computed once.
  const polys = window.WORLD.flatMap((f) => f.p.map((poly) => poly.map((ring) => {
    const n = ring.length - 1;
    const arr = new Float64Array(n * 3);
    for (let i = 0; i < n; i++) arr.set(vec(ring[i][0], ring[i][1]), i * 3);
    return arr;
  })));
  const grat = [];
  for (let lon = -180; lon < 180; lon += 30) { const l = []; for (let lat = -80; lat <= 80; lat += 2) l.push(vec(lon, lat)); grat.push(l); }
  for (let lat = -60; lat <= 60; lat += 30) { const l = []; for (let lon = -180; lon <= 180; lon += 3) l.push(vec(lon, lat)); grat.push(l); }

  const cv = G.el("canvas", "globe-canvas", card);
  const DPR = window.devicePixelRatio || 1;
  cv.width = 760 * DPR;
  cv.height = 532 * DPR;
  const ctx = cv.getContext("2d");
  const CX = 384, CY = 296, R = 214;

  let cam = stops[0].cam, B = null;
  function basis(c) {
    const lon = Math.atan2(c[1], c[0]), lat = Math.asin(Math.max(-1, Math.min(1, c[2])));
    const sl = Math.sin(lon), cl = Math.cos(lon), sp = Math.sin(lat), cp = Math.cos(lat);
    return { c: [cp * cl, cp * sl, sp], e: [-sl, cl, 0], n: [-sp * cl, -sp * sl, cp] };
  }
  const proj = (p) => [dot(p, B.e), dot(p, B.n), dot(p, B.c)];
  const sx = (u) => CX + R * u, sy = (v) => CY - R * v;

  function ring(arr) {
    const n = arr.length / 3;
    const U = new Float64Array(n), V = new Float64Array(n), W = new Float64Array(n);
    let any = false, all = true;
    const e = B.e, nn = B.n, c = B.c;
    for (let i = 0; i < n; i++) {
      const x = arr[i * 3], y = arr[i * 3 + 1], z = arr[i * 3 + 2];
      U[i] = x * e[0] + y * e[1] + z * e[2];
      V[i] = x * nn[0] + y * nn[1] + z * nn[2];
      W[i] = x * c[0] + y * c[1] + z * c[2];
      if (W[i] >= 0) any = true; else all = false;
    }
    if (!any) return;
    if (all) {
      ctx.moveTo(sx(U[0]), sy(V[0]));
      for (let i = 1; i < n; i++) ctx.lineTo(sx(U[i]), sy(V[i]));
      ctx.closePath();
      return;
    }
    // Clip to the visible hemisphere; cut edges follow the limb.
    const out = [];
    const cross = (j, i, flag) => {
      const t = W[j] / (W[j] - W[i]);
      const u = U[j] + t * (U[i] - U[j]), v = V[j] + t * (V[i] - V[j]);
      const m = Math.hypot(u, v) || 1;
      return [u / m, v / m, flag];
    };
    for (let i = 0; i < n; i++) {
      const j = (i - 1 + n) % n;
      if (W[i] >= 0) {
        if (W[j] < 0) out.push(cross(j, i, 1));
        out.push([U[i], V[i], 0]);
      } else if (W[j] >= 0) out.push(cross(j, i, 2));
    }
    const m = out.length;
    if (m < 2) return;
    for (let k = 0; k < m; k++) {
      const p = out[k];
      if (k === 0) ctx.moveTo(sx(p[0]), sy(p[1])); else ctx.lineTo(sx(p[0]), sy(p[1]));
      if (p[2] === 2) {
        const q = out[(k + 1) % m];
        const a0 = Math.atan2(p[1], p[0]);
        let d = Math.atan2(q[1], q[0]) - a0;
        while (d > Math.PI) d -= 2 * Math.PI;
        while (d < -Math.PI) d += 2 * Math.PI;
        const steps = Math.ceil(Math.abs(d) / (3 * D2R));
        for (let s = 1; s < steps; s++) { const ang = a0 + (d * s) / steps; ctx.lineTo(CX + R * Math.cos(ang), CY - R * Math.sin(ang)); }
      }
    }
    ctx.closePath();
  }

  function polyline(pts, upto = 1) {
    const n = pts.length - 1;
    const last = upto * n;
    let pen = false, prev = null;
    for (let i = 0; i <= Math.ceil(last); i++) {
      let p = pts[Math.min(i, n)];
      if (i > last) p = norm(slerpLin(pts[i - 1], pts[i], last - (i - 1)));
      const q = proj(p);
      if (q[2] >= 0) {
        if (!pen) {
          if (prev && prev[2] < 0) { const t = prev[2] / (prev[2] - q[2]); ctx.moveTo(sx(prev[0] + t * (q[0] - prev[0])), sy(prev[1] + t * (q[1] - prev[1]))); ctx.lineTo(sx(q[0]), sy(q[1])); }
          else ctx.moveTo(sx(q[0]), sy(q[1]));
          pen = true;
        } else ctx.lineTo(sx(q[0]), sy(q[1]));
      } else if (pen) {
        const t = prev[2] / (prev[2] - q[2]);
        ctx.lineTo(sx(prev[0] + t * (q[0] - prev[0])), sy(prev[1] + t * (q[1] - prev[1])));
        pen = false;
      }
      prev = q;
    }
  }
  const slerpLin = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

  // Motion state
  const st = { markers: stops.map(() => 0), sel: stops.map(() => 0), pulses: [], dirty: true };
  const camFrom = { v: cam }, camTo = { v: cam };
  const camP = G.track(1, (v) => { cam = norm(slerp(camFrom.v, camTo.v, v)); st.dirty = true; }, { cap: "journeys" });
  const legF = legs.map((leg) => G.track(0, (v) => { leg.f = v; st.dirty = true; }, { cap: "journeys" }));
  const markerF = stops.map((_, i) => G.track(0, (v) => { st.markers[i] = v; st.dirty = true; }, { kind: "fade", cap: "journeys" }));
  const selF = stops.map((_, i) => G.track(0, (v) => { st.sel[i] = v; st.dirty = true; }, { kind: "fade", cap: "journeys" }));

  function draw(now) {
    B = basis(cam);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, 760, 532);
    ctx.beginPath();
    ctx.arc(CX, CY, R, 0, Math.PI * 2);
    ctx.fillStyle = "#fbfaf6";
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.arc(CX, CY, R, 0, Math.PI * 2);
    ctx.clip();
    ctx.lineWidth = 0.6;
    ctx.strokeStyle = "rgba(200,210,210,.75)";
    ctx.beginPath();
    grat.forEach((l) => polyline(l));
    ctx.stroke();
    ctx.fillStyle = "#e2eeea";
    ctx.strokeStyle = "#c8d2d2";
    ctx.lineWidth = 0.7;
    ctx.lineJoin = "round";
    for (const poly of polys) {
      ctx.beginPath();
      for (const r of poly) ring(r);
      ctx.fill("evenodd");
      ctx.stroke();
    }
    ctx.restore();
    ctx.beginPath();
    ctx.arc(CX, CY, R, 0, Math.PI * 2);
    ctx.strokeStyle = "#c8d2d2";
    ctx.lineWidth = 1.3;
    ctx.stroke();

    ctx.lineCap = "round";
    ctx.strokeStyle = "#2c5a84";
    ctx.lineWidth = 2.6;
    legs.forEach((leg) => {
      if (leg.f <= 0.001) return;
      ctx.beginPath();
      polyline(leg.pts, leg.f);
      ctx.stroke();
    });

    stops.forEach((s, i) => {
      const q = proj(s.v);
      const vis = Math.max(0, Math.min(1, (q[2] - 0.04) / 0.12)) * st.markers[i];
      if (vis <= 0) return;
      const x = sx(q[0]), y = sy(q[1]);
      ctx.globalAlpha = vis;
      for (const p of st.pulses) {
        if (p.i !== i) continue;
        const k = (now - p.t0) / 1000;
        if (k < 0 || k >= 1) continue;
        const e = ease.out(k);
        ctx.beginPath();
        ctx.arc(x, y, 10 + 20 * e, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(118,86,31,${(0.5 * (1 - k)).toFixed(3)})`;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      if (st.sel[i] > 0) {
        ctx.globalAlpha = vis * st.sel[i];
        ctx.beginPath();
        ctx.arc(x, y, 10.5, 0, Math.PI * 2);
        ctx.strokeStyle = "#1d2a2e";
        ctx.lineWidth = 2.2;
        ctx.stroke();
        ctx.globalAlpha = vis;
      }
      ctx.beginPath();
      ctx.arc(x, y, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = "#76561f";
      ctx.fill();
      ctx.strokeStyle = "#1d2a2e";
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.font = "600 13px 'Segoe UI', system-ui, sans-serif";
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = "rgba(255,255,255,.92)";
      ctx.lineJoin = "round";
      ctx.strokeText(s.name, x + 14, y + 4.5);
      ctx.fillStyle = "#1d2a2e";
      ctx.fillText(s.name, x + 14, y + 4.5);
      ctx.globalAlpha = 1;
    });
    st.dirty = false;
  }
  E.frames.add((now) => {
    const pulsing = st.pulses.some((p) => now - p.t0 < 1050 && now >= p.t0);
    if (st.dirty || pulsing) draw(now);
  });

  // Itinerary panel
  const itin = G.el("div", "itin", card);
  G.el("div", "k", itin, "ITINERARY \u00b7 GREAT-CIRCLE LEGS");
  const fmt = (n) => n.toLocaleString("en-US");
  const dms = (s) => `${Math.abs(s.lat).toFixed(1)}\u00b0 ${s.lat >= 0 ? "N" : "S"}, ${Math.abs(s.lon).toFixed(1)}\u00b0 ${s.lon >= 0 ? "E" : "W"}`;
  const rowF = [], legRow = [];
  stops.forEach((s, i) => {
    const row = G.el("div", "stop", itin);
    const hl = G.el("span", "hl", row);
    const bar = G.el("span", "bar", row);
    G.el("span", "badge", row, String(i + 1));
    G.el("span", "nm", row, s.name);
    G.el("span", "co", row, dms(s));
    rowF.push([G.fade(hl, 0, { cap: "journeys" }), G.fade(bar, 0, { cap: "journeys" })]);
    if (i < legs.length) {
      const lr = G.el("div", "leg", itin);
      const lhl = G.el("span", "hl", lr);
      const ln = G.el("span", "ln", lr);
      const tx = G.el("span", "tx", lr, `${fmt(legs[i].km)} km`);
      legRow.push({
        hl: G.fade(lhl, 0, { cap: "journeys" }),
        ln: G.track(0, (v) => { ln.style.transform = `scaleY(${v.toFixed(4)})`; }, { cap: "journeys" }),
        tx: G.fade(tx, 0.55, { cap: "journeys" }),
      });
    }
  });
  G.el("div", "note", itin, "Each leg is revealed progressively along its great circle (the canvas equivalent of a dash offset). The camera turns 800 ms between stops; the arrival marker pulses twice and stops. Nothing loops.");
  const key = G.el("div", "globe-key", card);
  key.innerHTML =
    '<span><i style="width:10px;height:10px;border-radius:50%;background:#76561f;box-shadow:0 0 0 1.4px #1d2a2e"></i>Stop</span>' +
    '<span><i style="width:18px;height:2.6px;background:#2c5a84;border-radius:2px"></i>Great-circle leg</span>' +
    '<span><i style="width:14px;height:14px;border-radius:50%;border:2.2px solid #1d2a2e"></i>Selected stop</span>';

  function arrive(i) {
    stops.forEach((_, j) => {
      selF[j].go(j === i ? 1 : 0, { dur: 160 });
      rowF[j][0].go(j === i ? 1 : 0, { dur: 180 });
      rowF[j][1].go(j === i ? 1 : 0, { dur: 180 });
    });
    if (motion.level === "full" && motion.enabled("journeys")) {
      st.pulses = [{ i, t0: E.now }, { i, t0: E.now + 450 }];
    }
  }
  function fly(k) {
    const leg = legs[k];
    camFrom.v = cam;
    camTo.v = leg.b.cam;
    camP.set(0);
    camP.go(1, { dur: 800, ease: ease.move });
    legF[k].go(1, { dur: 800, ease: ease.move });
    legRow[k].hl.go(1, { dur: 180 });
    legRow[k].ln.go(1, { dur: 800, ease: ease.move });
    legRow[k].tx.go(1, { dur: 180 });
    rowF.forEach(([h, b]) => { h.go(0, { dur: 180 }); b.go(0, { dur: 180 }); });
    selF.forEach((s) => s.go(0, { dur: 160 }));
    E.at(E.now + 800, () => { legRow[k].hl.go(0, { dur: 200 }); arrive(k + 1); });
  }

  E.at(0, () => caption.step(0, "Leg draws along its great circle while the globe turns to the next stop \u00b7 800 ms; arrival pulses twice, then rests"));
  E.at(250, () => markerF.forEach((m, i) => m.go(1, { dur: 200, delay: i * 40 })));
  E.at(650, () => arrive(0));
  E.at(1750, () => fly(0));
  E.at(3550, () => fly(1));
  E.at(5350, () => fly(2));
  E.end = 7700;
  draw(0);
  G.ready();
})();
