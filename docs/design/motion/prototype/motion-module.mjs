// Motion prototypes for the Graphiti timeline mock (design reference, not library code).
// Every behavior animates transform, opacity or stroke-dashoffset only and never re-lays out.
const q = new URLSearchParams(location.search);
const plot = document.getElementById("plot");
const svg = plot.querySelector("svg");
const D = window.__motionData;
const EASE_IN = "cubic-bezier(.2,.7,.2,1)";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const all = (sel, root = plot) => [...root.querySelectorAll(sel)];
const units = () => all("[data-unit]");
const len = (el) => { try { return el.getTotalLength(); } catch { return Math.hypot(el.x2.baseVal.value - el.x1.baseVal.value, el.y2.baseVal.value - el.y1.baseVal.value); } };
const lineLen = (el) => el.tagName === "line" ? Math.abs(el.x2.baseVal.value - el.x1.baseVal.value) + Math.abs(el.y2.baseVal.value - el.y1.baseVal.value) : len(el);

function badge(text) {
  const b = document.createElement("div");
  b.textContent = text;
  Object.assign(b.style, { position: "fixed", right: "18px", bottom: "16px", padding: "6px 12px", borderRadius: "999px",
    background: "var(--ink)", color: "var(--paper)", font: "600 13px 'Segoe UI'", zIndex: 50, opacity: 0.92 });
  document.body.append(b);
}

// M5 entrance: axis and lanes fade, cards rise in chronological order, lifespans draw from start dates.
async function entrance() {
  document.documentElement.classList.remove("pre");
  const cards = units().filter((e) => e.tagName === "DIV").sort((a, b) => a.dataset.start - b.dataset.start);
  const stagger = Math.min(40, 600 / Math.max(1, cards.length));
  const order = new Map(cards.map((c, i) => [c.dataset.unit, i]));
  for (const el of all(".tick, .lane, .period")) el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: EASE_IN, fill: "backwards" });
  for (const c of cards) {
    const i = order.get(c.dataset.unit);
    c.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 260, delay: 120 + i * stagger, easing: EASE_IN, fill: "backwards" });
  }
  for (const l of all("line[data-role=life]", svg)) {
    const L = lineLen(l), i = order.get(l.dataset.unit) ?? 0;
    l.style.strokeDasharray = `${L} ${L}`;
    l.animate([{ strokeDashoffset: L }, { strokeDashoffset: 0 }], { duration: 320, delay: 160 + i * stagger, easing: EASE_IN, fill: "backwards" })
      .finished.then(() => { l.style.strokeDasharray = ""; });
  }
  const routeDelay = 160 + cards.length * stagger + 120;
  for (const r of all("path[data-role=route]", svg)) {
    const L = len(r);
    const dash = r.getAttribute("stroke-dasharray");
    if (!dash) r.style.strokeDasharray = `${L} ${L}`;
    r.animate([{ strokeDashoffset: dash ? 0 : L, opacity: 0 }, { strokeDashoffset: 0, opacity: 0.8 }], { duration: 300, delay: routeDelay, easing: EASE_IN, fill: "backwards" })
      .finished.then(() => { if (!dash) r.style.strokeDasharray = ""; });
  }
  for (const p of all(".pill")) p.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay: routeDelay + 220, fill: "backwards" });
  await sleep(routeDelay + 600);
}

// M1 playback: a time cursor sweeps; bodies appear at their start dates, lifespans grow to the cursor.
async function playback(seconds = 9) {
  const title = document.getElementById("title");
  const controls = document.createElement("div");
  controls.className = "motion-controls";
  controls.innerHTML = `<button aria-label="Pause">\u275a\u275a Pause</button><button>2\u00d7</button><div class="track"><i></i></div><span id="pb-year"></span>`;
  const caption = document.createElement("div");
  caption.className = "motion-caption"; caption.setAttribute("aria-live", "polite");
  document.getElementById("key").after(controls, caption);
  const knob = controls.querySelector(".track i");
  const cursor = document.createElement("div");
  cursor.className = "motion-cursor";
  cursor.style.height = `${plot.offsetHeight}px`;
  cursor.innerHTML = "<span></span>";
  plot.append(cursor);
  const cards = units().filter((e) => e.tagName === "DIV");
  const lines = all("line[data-role=life]", svg).map((l) => ({ l, x1: Number(l.getAttribute("x1")), L: lineLen(l) }));
  const arrows = all("[data-ongoing]", svg);
  const routes = all("[data-role=route]", svg);
  const pills = all(".pill");
  for (const c of cards) c.style.opacity = Number(c.dataset.start) > D.from ? 0 : 1;
  for (const { l, L } of lines) { l.style.strokeDasharray = `${L} ${L}`; l.style.strokeDashoffset = L; }
  for (const el of [...arrows, ...routes, ...pills]) el.style.opacity = 0;
  const shown = new Set(), drawn = new Set();
  const t0 = performance.now(), span = D.to - D.from;
  await new Promise((resolve) => {
    const frame = (now) => {
      const k = Math.min(1, (now - t0) / (seconds * 1000));
      const year = D.from + k * span, x = D.X(year);
      cursor.style.transform = `translateX(${x}px)`;
      cursor.firstChild.textContent = String(Math.floor(year));
      knob.style.transform = `translateX(${k * 406}px)`;
      controls.querySelector("#pb-year").textContent = String(Math.floor(year));
      for (const c of cards) if (!shown.has(c) && Number(c.dataset.start) <= year) {
        shown.add(c); c.animate([{ opacity: 0, transform: "translateY(4px)" }, { opacity: 1, transform: "none" }], { duration: 240, easing: EASE_IN, fill: "forwards" });
      }
      for (const { l, x1, L } of lines) l.style.strokeDashoffset = L - Math.max(0, Math.min(L, x - x1));
      for (const r of [...routes, ...pills]) if (!drawn.has(r) && Number(r.dataset.year) <= year) {
        drawn.add(r);
        r.animate([{ opacity: 0 }, { opacity: r.tagName === "path" ? 0.8 : 1 }], { duration: 260, fill: "forwards" });
        if (r.classList?.contains("pill") && r.dataset.sentence) caption.textContent = `${Math.floor(Number(r.dataset.year))} \u00b7 ${r.dataset.sentence}`;
      }
      if (k >= 1) for (const a of arrows) a.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, fill: "forwards" });
      if (k < 1) requestAnimationFrame(frame); else resolve();
    };
    requestAnimationFrame(frame);
  });
  await sleep(600);
}

// Lineage helpers shared by trace, feedback and stories.
const elementsFor = (id) => units().filter((e) => e.dataset.unit === id || (e.dataset.members || "").split(" ").includes(id));
function lineage(seed) {
  const structural = D.edges.filter((e) => e.kind !== "claim");
  const set = new Set([seed]);
  for (let grew = true; grew;) { grew = false; for (const e of structural) if (set.has(e.source) && !set.has(e.target)) { set.add(e.target); grew = true; } }
  for (let grew = true; grew;) { grew = false; for (const e of structural) if (set.has(e.target) && !set.has(e.source)) { set.add(e.source); grew = true; } }
  return set;
}
function dimExcept(keepUnits, keepRoutes) {
  for (const e of [...units(), ...all("[data-role=route]", svg), ...all(".pill")]) {
    const keep = e.dataset.unit ? keepUnits(e) : keepRoutes(e);
    e.animate([{ opacity: keep ? 1 : 0.35 }], { duration: 200, fill: "forwards" });
  }
}

// M2 trace: dim unrelated items, then a pulse travels each relationship in chronological order.
async function trace(seed = q.get("seed") || "weimar") {
  const set = lineage(seed);
  const unitIn = (el) => [el.dataset.unit, ...(el.dataset.members || "").split(" ")].some((id) => set.has(id));
  const routeIn = (el) => (el.dataset.edges || "").split(" ").some((id) => { const e = D.edges.find((x) => x.id === id); return e && set.has(e.source) && set.has(e.target) && e.kind !== "claim"; });
  const start = elementsFor(seed).find((e) => e.tagName === "DIV");
  start?.classList.add("ring");
  dimExcept(unitIn, routeIn);
  await sleep(350);
  const paths = all("path[data-role=route]", svg).filter(routeIn).sort((a, b) => a.dataset.year - b.dataset.year);
  for (const p of paths) {
    const L = len(p);
    p.animate([{ strokeWidth: 1.4, opacity: 0.8 }, { strokeWidth: 2.6, opacity: 1 }], { duration: 180, fill: "forwards" });
    const dot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    dot.setAttribute("r", 5); dot.setAttribute("fill", "var(--rel)"); dot.setAttribute("stroke", "var(--paper)"); dot.setAttribute("stroke-width", 2);
    svg.lastElementChild.append(dot);
    const t0 = performance.now(), dur = 420;
    await new Promise((resolve) => {
      const f = (now) => {
        const k = Math.min(1, (now - t0) / dur), e = 1 - (1 - k) ** 3;
        const pt = p.getPointAtLength(e * L);
        dot.setAttribute("transform", `translate(${pt.x} ${pt.y})`);
        if (k < 1) requestAnimationFrame(f); else resolve();
      };
      requestAnimationFrame(f);
    });
    dot.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: "forwards" }).finished.then(() => dot.remove());
    for (const id of p.dataset.to.split(" ")) for (const c of elementsFor(id).filter((e) => e.tagName === "DIV")) {
      c.classList.add("ring"); setTimeout(() => c.classList.remove("ring"), 500);
    }
  }
  await sleep(500);
}

// M7 feedback: hovering a card brightens its connections and dims the rest, within 120 ms.
function feedback() {
  for (const c of units().filter((e) => e.tagName === "DIV" && e.classList.contains("card"))) {
    c.addEventListener("mouseenter", () => {
      const id = c.dataset.unit, ids = new Set([id, ...(c.dataset.members || "").split(" ").filter(Boolean)]);
      c.classList.add("lift");
      const touches = (el) => [el.dataset.from, ...(el.dataset.to || "").split(" ")].some((x) => ids.has(x));
      for (const r of [...all("[data-role=route]", svg), ...all(".pill")])
        r.animate([{ opacity: touches(r) ? 1 : 0.25, strokeWidth: touches(r) && r.tagName === "path" ? 2.4 : 1.4 }], { duration: 120, fill: "forwards" });
    });
    c.addEventListener("mouseleave", () => {
      c.classList.remove("lift");
      for (const r of [...all("[data-role=route]", svg), ...all(".pill")])
        r.animate([{ opacity: r.tagName === "path" ? 0.8 : 1, strokeWidth: 1.4 }], { duration: 120, fill: "forwards" });
    });
  }
}

// M9 still-going: a glint runs into each ongoing arrow three times, then stops.
async function stillGoing() {
  for (const a of all("[data-ongoing]", svg)) {
    const box = a.getBBox();
    const glint = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    glint.setAttribute("x", box.x - 70); glint.setAttribute("y", box.y + box.height / 2 - 2.5); glint.setAttribute("width", 26); glint.setAttribute("height", 5); glint.setAttribute("rx", 2.5);
    glint.setAttribute("fill", "url(#glint)");
    svg.lastElementChild.append(glint);
    glint.animate([{ transform: "translateX(0)", opacity: 0 }, { opacity: 1, offset: 0.3 }, { transform: "translateX(70px)", opacity: 0 }],
      { duration: 1000, iterations: 3, easing: "ease-in-out" }).finished.then(() => glint.remove());
  }
  const defs = svg.querySelector("defs");
  defs.insertAdjacentHTML("beforeend", `<linearGradient id="glint"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".9"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>`);
  await sleep(3200);
}

// M8 glide: drag pans by transform; release continues with inertia, bounces at the extent, settles on a decade.
function glide() {
  const view = plot.parentElement;
  view.style.overflow = "hidden";
  const viewW = document.documentElement.clientWidth - 48;
  const minTx = Math.min(0, viewW - plot.scrollWidth - 8), maxTx = 0;
  const lanes = all(".lane");
  let tx = 0, v = 0, dragging = false, lastX = 0, lastT = 0, raf = 0;
  const apply = () => { plot.style.transform = `translateX(${tx}px)`; for (const l of lanes) l.style.transform = `translateX(${-tx}px)`; };
  const yearAt = (px) => D.from + (px - D.gutter) / (D.plotR - D.gutter) * (D.to - D.from);
  const snapTx = () => { const leftYear = yearAt(D.gutter - tx); const snapped = Math.round(leftYear / 10) * 10; return Math.max(minTx, Math.min(maxTx, D.gutter - D.X(snapped))); };
  const settle = () => {
    cancelAnimationFrame(raf);
    const step = () => {
      if (dragging) return;
      if (tx > maxTx || tx < minTx) { const edge = tx > maxTx ? maxTx : minTx; v = (v + (edge - tx) * 0.18) * 0.62; }
      else v *= 0.94;
      tx += v; apply();
      if (Math.abs(v) > 0.3 || tx > maxTx + 0.5 || tx < minTx - 0.5) raf = requestAnimationFrame(step);
      else {
        const target = snapTx(), from = tx, t0 = performance.now();
        const snap = (now) => { const k = Math.min(1, (now - t0) / 220), e = 1 - (1 - k) ** 3; tx = from + (target - from) * e; apply(); if (k < 1) raf = requestAnimationFrame(snap); };
        raf = requestAnimationFrame(snap);
      }
    };
    raf = requestAnimationFrame(step);
  };
  plot.style.userSelect = "none"; plot.style.cursor = "grab";
  plot.addEventListener("pointerdown", (e) => { e.preventDefault(); dragging = true; cancelAnimationFrame(raf); lastX = e.clientX; lastT = e.timeStamp; v = 0; plot.setPointerCapture(e.pointerId); });
  plot.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX, dt = Math.max(1, e.timeStamp - lastT);
    const over = tx + dx > maxTx || tx + dx < minTx;
    tx += over ? dx * 0.35 : dx; v = (dx / dt) * 16; lastX = e.clientX; lastT = e.timeStamp; apply();
  });
  plot.addEventListener("pointerup", () => { dragging = false; settle(); });
  return { minTx };
}

// M4 data changes: exiting items fade, survivors slide (FLIP across the re-rendered layout), then relationships redraw.
const FLIP_KEY = "graphiti-motion-flip";
async function flipOut(nextUrl, removeLane) {
  const gone = [...units().filter((e) => e.dataset.lane === removeLane), ...all(".lane").filter((l) => l.textContent.toLowerCase() === removeLane)];
  for (const r of [...all("[data-role=route]", svg), ...all(".pill")]) r.animate([{ opacity: 0 }], { duration: 160, fill: "forwards" });
  await Promise.all(gone.map((g) => g.animate([{ opacity: 0, transform: "scale(.98)" }], { duration: 180, fill: "forwards" }).finished));
  const rects = {};
  for (const e of units()) if (e.dataset.lane !== removeLane) rects[`${e.tagName}|${e.dataset.unit}|${e.dataset.role || ""}`] = e.getBoundingClientRect().toJSON();
  for (const l of all(".lane")) rects[`LANE|${l.textContent}`] = l.getBoundingClientRect().toJSON();
  sessionStorage.setItem(FLIP_KEY, JSON.stringify(rects));
  location.href = nextUrl;
}
async function flipIn() {
  const rects = JSON.parse(sessionStorage.getItem(FLIP_KEY) || "{}");
  sessionStorage.removeItem(FLIP_KEY);
  const moves = [];
  for (const e of [...units(), ...all(".lane")]) {
    const key = e.classList.contains("lane") ? `LANE|${e.textContent}` : `${e.tagName}|${e.dataset.unit}|${e.dataset.role || ""}`;
    const old = rects[key]; if (!old) continue;
    const now = e.getBoundingClientRect();
    const dx = old.left - now.left, dy = old.top - now.top;
    if (Math.abs(dx) + Math.abs(dy) < 0.5) continue;
    moves.push([e, dx, dy]);
  }
  for (const r of [...all("[data-role=route]", svg), ...all(".pill"), ...all("circle", svg)]) r.style.opacity = 0;
  for (const [e, dx, dy] of moves) e.style.transform = `translate(${dx}px, ${dy}px)`;
  document.documentElement.classList.remove("flip-pending");
  await sleep(60);
  await Promise.all(moves.map(([e, dx, dy]) => e.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 300, easing: "ease-in-out" }).finished.then(() => { e.style.transform = ""; })));
  for (const r of [...all("[data-role=route]", svg), ...all(".pill"), ...all("circle", svg)]) r.animate([{ opacity: 0 }, { opacity: r.tagName === "path" ? 0.8 : 1 }], { duration: 220, fill: "forwards" });
  await sleep(400);
}

// M3 camera for stories: zoom by transform toward a set of units, highlight them; labels re-lay out at rest in the real component.
function camera(ids, { scale = 1.6 } = {}) {
  const view = plot.parentElement;
  view.style.overflow = "hidden";
  if (!ids || !ids.length) {
    plot.animate([{ transform: "none" }], { duration: 650, easing: "ease-in-out", fill: "forwards" });
    for (const e of [...units(), ...all("[data-role=route]", svg), ...all(".pill")]) e.animate([{ opacity: 1 }], { duration: 300, fill: "forwards" });
    return;
  }
  const els = ids.flatMap(elementsFor).filter((e) => e.tagName === "DIV");
  // Layout coordinates (offset*) ignore any transform already applied by an earlier step.
  const x1 = Math.min(...els.map((e) => e.offsetLeft)), x2 = Math.max(...els.map((e) => e.offsetLeft + e.offsetWidth));
  const y1 = Math.min(...els.map((e) => e.offsetTop)), y2 = Math.max(...els.map((e) => e.offsetTop + e.offsetHeight));
  const vw = view.clientWidth, vh = window.innerHeight - plot.offsetTop;
  const s = Math.min(scale, (vw * 0.8) / Math.max(1, x2 - x1), (vh * 0.7) / Math.max(1, y2 - y1));
  const tx = vw / 2 - ((x1 + x2) / 2) * s, ty = Math.min(0, vh / 2 - ((y1 + y2) / 2) * s);
  plot.style.transformOrigin = "0 0";
  plot.animate([{ transform: `translate(${tx}px, ${ty}px) scale(${s})` }], { duration: 650, easing: "ease-in-out", fill: "forwards" });
  const set = new Set(ids);
  const unitIn = (el) => [el.dataset.unit, ...(el.dataset.members || "").split(" ")].some((id) => set.has(id));
  const routeIn = (el) => [el.dataset.from, ...(el.dataset.to || "").split(" ")].filter(Boolean).every((id) => set.has(id) || [...set].some((s) => elementsFor(s).some((e) => e.dataset.unit === id)));
  dimExcept(unitIn, routeIn);
}

window.motion = { entrance, playback, trace, feedback, stillGoing, glide, flipOut, flipIn, camera, badge };
if (document.documentElement.classList.contains("flip-pending")) flipIn();
const auto = q.get("motion");
if (auto === "feedback") feedback();
if (auto === "glide") glide();
window.motionReady = true;
