import assert from "node:assert/strict";
import { cpus, platform } from "node:os";
import { test } from "node:test";
import { useBrowser } from "./harness.mjs";
import { nextFrame } from "./timeline-helpers.mjs";
import { traceLineage } from "../../dist/lineage-trace.js";

test("M2: merge contributors stay in the trace without becoming ancestors", () => {
  const link = (id, source, target, order, tentative = false) => ({ id, source, target, order, tentative });
  const { nodes, edges } = traceLineage("a", [link("z-b", "z", "b", 0), link("a-c", "a", "c", 1),
    link("b-c", "b", "c", 2), link("c-d", "c", "d", 3)]);
  assert.deepEqual([...nodes].sort(), ["a", "b", "c", "d"]);
  assert.deepEqual(edges.map(({ id }) => id), ["a-c", "b-c", "c-d"]);
  const diamond = traceLineage("a", [link("p-a", "p", "a", 0), link("p-b", "p", "b", 1), link("a-c", "a", "c", 2),
    link("b-c", "b", "c", 3), link("p-c", "p", "c", 4)]);
  assert.deepEqual([...diamond.nodes].sort(), ["a", "b", "c", "p"]);
  assert.deepEqual(diamond.edges.map(({ id }) => id), ["p-a", "p-b", "a-c", "b-c", "p-c"]);
});

const open = useBrowser({
  path: "/trace-probe",
  beforeNavigate: (page) => page.route("**/trace-probe", (route) => route.fulfill({
    contentType: "text/html",
    body: `<!doctype html><link rel="stylesheet" href="/src/timeline-browser.css">
      <link rel="stylesheet" href="/src/lineage-browser.css"><main></main>`,
  })),
});

test("M2: direction, chronology and claimed links do not imply structural ancestry", async (t) => {
  const page = await open(t, { reducedMotion: "no-preference" });
  const evidence = await page.evaluate(async () => {
    const { mountLineage } = await import("/dist/lineage-browser.js");
    const { lineageOverview: fixture } = await import("/demo/lineage-fixtures.mjs");
    const host = document.createElement("main");
    document.body.replaceChildren(host);
    const data = { ...fixture,
      nodes: [...fixture.nodes, { ...fixture.nodes[0], id: "disputed", label: "Disputed continuation", ordinal: 2000 }],
      edges: [...fixture.edges, { ...fixture.edges[0], id: "claim", kind: "claim", source: "coast-family", target: "disputed" }],
    };
    const mount = mountLineage(host, data, { name: "Trace", motion: { trace: false, entrance: false, feedback: false } });
    if (!mount.ok) throw new Error(JSON.stringify(mount.diagnostics));
    const chart = mount.value;
    const root = host.firstElementChild;
    const card = (id) => root.querySelector(`[data-lineage-node="${id}"]`);
    const select = (id) => {
      card(id).focus();
      card(id).dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: " " }));
    };
    const effects = () => ({
      extra: root.querySelectorAll("[data-lineage-trace], .graphiti-trace-pulse").length,
      animations: root.getAnimations({ subtree: true }).length,
    });
    const listener = EventTarget.prototype.addEventListener;
    const timer = window.setTimeout;
    let listeners = 0, timers = 0;
    EventTarget.prototype.addEventListener = function (...args) { listeners++; return listener.apply(this, args); };
    window.setTimeout = (...args) => { timers++; return timer(...args); };
    let disabled, off;
    try {
      select("coast-family");
      disabled = { ...effects(), markup: root.innerHTML, listeners, timers };
      chart.setMotion({ level: "off" });
      select("coast-family");
      off = { ...effects(), identical: root.innerHTML === disabled.markup, listeners, timers };
      delete disabled.markup;
    } finally {
      EventTarget.prototype.addEventListener = listener;
      window.setTimeout = timer;
    }
    chart.setMotion({ level: "full" });
    select("beacon");
    select("coast-family");
    const pulses = [...root.querySelectorAll(".graphiti-trace-pulse")];
    const schedule = pulses.map((path) => ({
      id: path.dataset.traceEdge, dashed: path.hasAttribute("data-tentative"),
      timing: path.getAnimations()[0].effect.getTiming(),
    })).sort((a, b) => a.timing.delay - b.timing.delay);
    const dim = getComputedStyle(card("inland-family")).opacity;
    const before = document.activeElement;
    before.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Shift" }));
    const interrupted = root.querySelectorAll(".graphiti-trace-pulse").length === 0;
    chart.setMotion({ level: "reduced" });
    select("beacon");
    select("coast-family");
    return { disabled, off, dim, schedule, interrupted, reduced: effects(),
      sameMount: root === host.firstElementChild, focus: document.activeElement === before };
  });
  assert.deepEqual(evidence.disabled, { extra: 0, animations: 0, listeners: 0, timers: 0 });
  assert.deepEqual(evidence.off, { ...evidence.disabled, identical: true });
  assert.equal(evidence.dim, "0.35");
  assert.equal(evidence.schedule[0]?.id, "coast-origin");
  assert.deepEqual(new Set(evidence.schedule.map(({ id }) => id)), new Set(["coast-origin", "claim", "relay-context"]));
  assert.ok(evidence.schedule.find(({ id }) => id === "claim")?.dashed);
  assert.ok(evidence.schedule.every(({ timing }) => timing.duration >= 180 && timing.duration <= 300 &&
    timing.delay + timing.duration <= 2000));
  assert.ok(evidence.interrupted && evidence.sameMount && evidence.focus);
  assert.ok(evidence.reduced.extra && evidence.reduced.animations === 0);
});

for (const chart of ["lineage", "horizontal", "vertical"]) {
  test(`M2: ${chart} gallery fixture trace motion budget`, async (t) => {
    const page = await open(t, { viewport: { width: 1440, height: 900 }, reducedMotion: "no-preference" });
    const fixture = await page.evaluate(async (chart) => {
      const host = document.createElement("main");
      document.body.replaceChildren(host);
      if (chart === "lineage") {
        const { mountLineage } = await import("/dist/lineage-browser.js");
        const { lineageScope } = await import("/demo/lineage-fixtures.mjs");
        const data = lineageScope("coast-family"); // Tied for the gallery's largest scope (also four cards).
        const mounted = mountLineage(host, data, { name: "Gallery lineage" });
        if (!mounted.ok) throw new Error(JSON.stringify(mounted.diagnostics));
        window.activateTrace = (id) => host.querySelector(`[data-lineage-node="${id}"]`).dispatchEvent(
          new KeyboardEvent("keydown", { bubbles: true, key: " " }));
        return { records: data.nodes.length, relationships: data.edges.length };
      }
      const { mountProductionTimeline, productionScale, observatoryDomain } = await import("/demo/production-timeline.mjs");
      const mounted = mountProductionTimeline(host, chart, { motion: { transitions: false, level: "full" } });
      const view = mounted.getView();
      window.activateTrace = (id) => mounted.setView({ ...mounted.getView(), selection: { kind: "node", id } });
      window.setTraceMotion = mounted.setMotion;
      mounted.setView({ ...view, domain: observatoryDomain(38) });
      return productionScale;
    }, chart);
    await nextFrame(page);
    const ids = chart === "lineage" ? ["tide", "cliff", "bay", "beacon"] :
      ["district-0-5", "district-1-5", "district-2-5", "district-3-5"];
    const report = await page.evaluate(async (ids) => {
      const samples = [], tasks = [];
      const observer = new PerformanceObserver((list) => tasks.push(...list.getEntries()));
      observer.observe({ type: "longtask" });
      for (const id of ids) {
        await new Promise((resolve) => requestAnimationFrame((start) => {
          window.activateTrace(id);
          const frames = [], activationFrames = [];
          let previous = start, firstMotion;
          function tick(now) {
            const running = Boolean(document.querySelector("[data-trace-running]"));
            if (running) firstMotion ??= previous;
            (firstMotion === undefined ? activationFrames : frames).push(now - previous);
            previous = now;
            if ((firstMotion !== undefined && !running) || now - start > 2400) {
              requestAnimationFrame((end) => {
                frames.push(end - now);
                samples.push({ id, start, firstMotion, end, running, frames, activationFrames });
                resolve();
              });
            } else requestAnimationFrame(tick);
          }
          requestAnimationFrame(tick);
        }));
      }
      await new Promise((resolve) => setTimeout(resolve, 0));
      tasks.push(...observer.takeRecords());
      observer.disconnect();
      const frames = samples.flatMap(({ frames }) => frames).sort((a, b) => a - b);
      const maxTask = (bounds) => Math.max(0, ...tasks.filter(({ startTime, duration }) => samples.some((sample) => {
        const [start, end] = bounds(sample);
        return startTime < end && startTime + duration > start;
      })).map(({ duration }) => duration));
      const activation = samples.flatMap(({ activationFrames }) => activationFrames).sort((a, b) => a - b);
      return { samples: samples.map(({ id, firstMotion, start, running, frames }) =>
        ({ id, active: firstMotion !== undefined, startup: firstMotion - start, running, frames: frames.length })),
        frameP95: frames[Math.ceil(frames.length * .95) - 1], frames: frames.length,
        maxTask: maxTask(({ firstMotion, end }) => [firstMotion, end]),
        activationP95: activation[Math.ceil(activation.length * .95) - 1] ?? 0,
        activationMaxTask: maxTask(({ start, firstMotion }) => [start, firstMotion]) };
    }, ids);
    t.diagnostic(JSON.stringify({ chart, fixture, chromium: page.context().browser().version(), platform: platform(),
      cpu: cpus()[0]?.model, ...report }));
    assert.ok(report.samples.every(({ active, running, frames }) => active && !running && frames >= 8));
    assert.ok(report.maxTask <= 50, `longest task ${report.maxTask} ms`);
    assert.ok(report.frameP95 < 20, `p95 frame ${report.frameP95} ms`);
    if (chart !== "lineage") {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.evaluate(() => {
        window.setTraceMotion({ level: "full", transitions: false });
        window.activateTrace("district-0-5");
      });
      await nextFrame(page);
      assert.ok(await page.locator("[data-lineage-trace=quiet]").count() > 0);
      assert.equal(await page.locator(".graphiti-trace-pulse, [data-trace-running]").count(), 0);
      await page.evaluate(() => window.setTraceMotion({ trace: false }));
      assert.equal(await page.locator("[data-lineage-trace], [data-trace-running]").count(), 0);
    }
  });
}

test("M2 with M4: data changes keep trace-dimmed records dimmed while they move or leave", async (t) => {
  const page = await open(t, { reducedMotion: "no-preference" });
  const report = await page.evaluate(async () => {
    const { mountLineage } = await import("/dist/lineage-browser.js");
    const { lineageOverview: fixture } = await import("/demo/lineage-fixtures.mjs");
    const host = document.createElement("main");
    document.body.replaceChildren(host);
    const extra = ["x1", "x2", "x3"].map((id) => ({ ...fixture.nodes[0], id, label: id }));
    const chart = mountLineage(host, { ...fixture, nodes: [...fixture.nodes, ...extra] }, { name: "Trace" }).value;
    const root = host.firstElementChild;
    const card = root.querySelector('[data-lineage-node="coast-family"]');
    card.focus();
    card.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: " " }));
    const settled = performance.now() + 5000;
    while (root.getAnimations({ subtree: true }).length && performance.now() < settled) {
      await new Promise((done) => setTimeout(done, 50));
    }
    const quiet = () => [...root.querySelectorAll('[data-lineage-trace="quiet"][data-lineage-node]')];
    const rest = Math.max(...quiet().map((node) => Number(getComputedStyle(node).opacity)));
    const leaving = quiet().some((node) => node.dataset.lineageNode === "inland-family");
    chart.update({ ...fixture, nodes: [...fixture.nodes.filter(({ id }) => id !== "inland-family"), ...extra.slice(1)],
      edges: fixture.edges.filter(({ source, target }) => source !== "inland-family" && target !== "inland-family") });
    // Moves start two frames after the update (deferStart); until then each mark holds its first keyframe.
    for (let frame = 0; frame < 3; frame++) await new Promise((done) => requestAnimationFrame(done));
    const moving = quiet().filter((node) => node.getAnimations().length);
    const exits = [...root.querySelectorAll('g[aria-hidden="true"][inert] > *')];
    return { rest, leaving, moved: moving.length > 0, exited: exits.length > 0,
      brightest: Math.max(...quiet().map((node) => Number(getComputedStyle(node).opacity)),
        ...exits.map((node) => Number(node.style.opacity || getComputedStyle(node).opacity))) };
  });
  assert.ok(report.rest < 1, JSON.stringify(report));
  assert.deepEqual({ ...report, brightest: report.brightest <= report.rest + 0.01 },
    { rest: report.rest, leaving: true, moved: true, exited: true, brightest: true });
});
