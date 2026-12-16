/* Graphiti motion prototype runtime (scratch prototype, not library code).
   Every animated value is a track that writes only transform, opacity or
   stroke-dashoffset. A virtual clock drives all motion so a clip can autoplay
   in real time or be stepped frame by frame for capture. */
(function () {
  "use strict";
  const G = (window.GM = {});
  const query = new URLSearchParams(location.search);
  G.query = query;

  function cubicBezier(x1, y1, x2, y2) {
    const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
    const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
    const sx = (t) => ((ax * t + bx) * t + cx) * t;
    const sy = (t) => ((ay * t + by) * t + cy) * t;
    const dsx = (t) => (3 * ax * t + 2 * bx) * t + cx;
    return (x) => {
      if (x <= 0) return 0;
      if (x >= 1) return 1;
      let t = x;
      for (let i = 0; i < 8; i++) {
        const e = sx(t) - x;
        if (Math.abs(e) < 1e-6) return sy(t);
        const d = dsx(t);
        if (Math.abs(d) < 1e-6) break;
        t -= e / d;
      }
      let lo = 0, hi = 1;
      t = x;
      for (let i = 0; i < 40; i++) {
        if (sx(t) < x) lo = t; else hi = t;
        t = (lo + hi) / 2;
      }
      return sy(t);
    };
  }
  G.ease = {
    enter: cubicBezier(0.2, 0.7, 0.2, 1),
    move: cubicBezier(0.42, 0, 0.58, 1),
    out: cubicBezier(0, 0, 0.58, 1),
    linear: (t) => t,
  };

  /* Host option contract (M0.1): level + one boolean per capability.
     prefers-reduced-motion always wins over a host "full". */
  G.createMotion = function (defaults) {
    const opts = Object.assign({ level: "full" }, defaults);
    if (query.has("motion")) opts.level = query.get("motion");
    for (const key of Object.keys(defaults)) {
      if (query.has(key)) opts[key] = !/^(0|false|off)$/i.test(query.get(key));
    }
    const mq = matchMedia("(prefers-reduced-motion: reduce)");
    const api = {
      get level() {
        if (opts.level === "off") return "off";
        if (mq.matches || opts.level === "reduced") return "reduced";
        return "full";
      },
      enabled(cap) { return api.level !== "off" && opts[cap] !== false; },
      setMotion(partial) { Object.assign(opts, partial); },
      get options() { return Object.assign({}, opts); },
    };
    return api;
  };

  const engine = (G.engine = {
    now: 0,
    end: 0,
    events: [],
    tracks: new Set(),
    frames: new Set(),
    seq: 0,
    at(ms, fn) {
      this.events.push({ ms, fn, seq: this.seq++ });
      this.events.sort((a, b) => a.ms - b.ms || a.seq - b.seq);
    },
    step(now) {
      while (this.events.length && this.events[0].ms <= now) {
        const ev = this.events.shift();
        this.now = ev.ms;
        ev.fn();
      }
      this.now = now;
      for (const t of Array.from(this.tracks)) t._update(now);
      for (const f of this.frames) f(now);
    },
    advanceTo(ms, dt = 1000 / 120) {
      while (this.now + dt < ms) this.step(this.now + dt);
      this.step(ms);
    },
    play() {
      const t0 = performance.now() - this.now;
      const loop = (ts) => {
        this.step(ts - t0);
        if (this.now < this.end) requestAnimationFrame(loop);
        else window.__done = true;
      };
      requestAnimationFrame(loop);
    },
  });

  const clone = (v) => (Array.isArray(v) ? v.slice() : v);
  const lerp = (a, b, p) => (Array.isArray(a) ? a.map((x, i) => x + (b[i] - x) * p) : a + (b - a) * p);

  /* A retargetable value (M0.5): go() always starts from the current value. */
  G.track = function (initial, apply, o = {}) {
    const kind = o.kind || "move";
    const tr = { v: clone(initial), from: null, to: null, t0: 0, dur: 1, ease: G.ease.move, kind };
    tr.set = (v) => {
      tr.v = clone(v);
      engine.tracks.delete(tr);
      apply(tr.v);
      return tr;
    };
    tr.go = (to, g = {}) => {
      const motion = "motion" in o ? o.motion : G.motion;
      const cap = g.cap || o.cap;
      let dur = g.dur == null ? 240 : g.dur;
      const delay = g.delay || 0;
      if (motion) {
        const on = cap ? motion.enabled(cap) : motion.level !== "off";
        if (!on || (motion.level === "reduced" && kind !== "fade")) {
          engine.tracks.delete(tr);
          if (delay) engine.at(engine.now + delay, () => tr.set(to));
          else tr.set(to);
          return tr;
        }
        if (motion.level === "reduced") dur = Math.min(dur, 100);
      }
      tr.from = clone(tr.v);
      tr.to = clone(to);
      tr.t0 = engine.now + delay;
      tr.dur = Math.max(1, dur);
      tr.ease = g.ease || (kind === "fade" ? G.ease.move : G.ease.move);
      engine.tracks.add(tr);
      return tr;
    };
    tr._update = (now) => {
      if (now < tr.t0) return;
      const p = Math.min(1, (now - tr.t0) / tr.dur);
      tr.v = lerp(tr.from, tr.to, tr.ease(p));
      apply(tr.v);
      if (p >= 1) engine.tracks.delete(tr);
    };
    apply(tr.v);
    return tr;
  };

  G.fade = (el, initial = 0, o = {}) =>
    G.track(initial, (v) => { el.style.opacity = v.toFixed(3); }, Object.assign({ kind: "fade" }, o));
  G.svgFade = (el, initial = 0, o = {}) =>
    G.track(initial, (v) => { el.setAttribute("opacity", v.toFixed(3)); }, Object.assign({ kind: "fade" }, o));

  G.el = function (tag, cls, parent, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    if (parent) parent.append(e);
    return e;
  };
  const SVGNS = "http://www.w3.org/2000/svg";
  G.svg = function (tag, attrs, parent) {
    const e = document.createElementNS(SVGNS, tag);
    if (attrs) for (const k of Object.keys(attrs)) e.setAttribute(k, attrs[k]);
    if (parent) parent.append(e);
    return e;
  };

  G.frame = function ({ eyebrow, title, lede, steps, note }) {
    const stage = document.getElementById("stage");
    const hd = G.el("header", "hd", stage);
    const eb = G.el("div", "eyebrow", hd);
    G.el("span", "mk", eb);
    G.el("span", null, eb, eyebrow);
    G.el("h1", null, hd, title);
    G.el("p", "lede", hd, lede);
    const card = G.el("section", "card", stage);
    const bar = G.el("footer", "capbar", stage);
    const pills = steps.map(([id, key]) => {
      const p = G.el("span", "pill", bar);
      const fill = (host) => {
        G.el("b", null, host, id);
        G.el("span", null, host, "\u00b7");
        G.el("code", null, host, key);
      };
      fill(p);
      const on = G.el("span", "on", p);
      fill(on);
      return G.fade(on, 0, { motion: null });
    });
    const desc = G.el("div", "capdesc", bar);
    const layers = [G.el("span", null, desc), G.el("span", null, desc)].map((s) => ({ s, f: G.fade(s, 0, { motion: null }) }));
    G.el("div", "synth", bar, note || "Fictional data \u00b7 prototype");
    let cur = 0;
    const caption = {
      step(index, text) {
        pills.forEach((f, i) => f.go(i === index ? 1 : 0, { dur: 180 }));
        const next = layers[1 - cur];
        layers[cur].f.go(0, { dur: 160 });
        next.s.textContent = text;
        next.f.go(1, { dur: 200, delay: 80 });
        cur = 1 - cur;
      },
    };
    return { stage, card, caption };
  };

  /* Simulated pointer so viewers can see hover and press; not chart motion. */
  G.cursor = function (stage, x = 0, y = 0) {
    const el = G.el("div", "gm-cursor", stage);
    el.innerHTML =
      '<span class="ripple"></span><svg class="arrow" width="22" height="26" viewBox="0 0 22 26">' +
      '<path d="M2 1.5 L2 20.5 L7.1 15.9 L10.6 23.6 L14 22.1 L10.6 14.6 L17.4 14.4 Z" fill="#1d2a2e" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    const ripple = el.querySelector(".ripple");
    const arrow = el.querySelector(".arrow");
    const pos = G.track([x, y], (v) => { el.style.transform = `translate(${v[0].toFixed(2)}px, ${v[1].toFixed(2)}px)`; }, { motion: null });
    const vis = G.fade(el, 0, { motion: null });
    const rip = G.track(1, (v) => {
      ripple.style.transform = `scale(${(0.35 + v * 0.85).toFixed(3)})`;
      ripple.style.opacity = (v >= 1 ? 0 : 0.55 * (1 - v)).toFixed(3);
    }, { motion: null });
    const press = G.track(1, (v) => { arrow.style.transform = `scale(${v.toFixed(3)})`; }, { motion: null });
    return {
      get pos() { return pos.v; },
      show(dur = 180) { vis.go(1, { dur }); },
      hide(dur = 200) { vis.go(0, { dur }); },
      jump(nx, ny) { pos.set([nx, ny]); },
      moveTo(nx, ny, dur = 600, ease = G.ease.move) { pos.go([nx, ny], { dur, ease }); },
      click() {
        rip.set(0);
        rip.go(1, { dur: 360, ease: G.ease.out });
        press.set(0.88);
        press.go(1, { dur: 140, ease: G.ease.out });
      },
    };
  };

  /* Odometer number: each digit column is a strip moved with translateY,
     so counting never changes text or layout. */
  G.odometer = function (host, digits) {
    host.classList.add("gm-odo");
    const strips = [];
    for (let i = 0; i < digits; i++) {
      const col = G.el("span", "gm-odo-col", host);
      const strip = G.el("span", "gm-odo-strip", col);
      G.el("i", null, strip, "\u2007");
      for (let d = 0; d <= 9; d++) G.el("i", null, strip, String(d));
      strips.push({ strip, idx: -1 });
    }
    return function render(value) {
      const n = Math.max(0, Math.round(value));
      const s = String(n);
      for (let i = 0; i < digits; i++) {
        const k = i - (digits - s.length);
        const idx = k < 0 ? 0 : Number(s[k]) + 1;
        const st = strips[i];
        if (st.idx !== idx) {
          st.idx = idx;
          st.strip.style.transform = `translateY(${-idx * 1.25}em)`;
        }
      }
    };
  };

  G.center = function (el) {
    const r = el.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  };

  G.ready = function () {
    window.__ready = true;
    window.__renderAt = (ms) => engine.advanceTo(ms);
    if (!query.has("capture")) {
      setTimeout(() => engine.play(), 350);
      addEventListener("keydown", (e) => { if (e.key === "r" || e.key === "R") location.reload(); });
    }
  };
})();
