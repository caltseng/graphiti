import assert from "node:assert/strict";
import { cpus, platform } from "node:os";
import { test } from "node:test";
import { useBrowser } from "./harness.mjs";

const pageFor = useBrowser();

test("M4: disabled updates allocate no motion resources and reduced updates snap", async (t) => {
  const page = await pageFor(t, { reducedMotion: "no-preference" });
  const results = await page.evaluate(async () => {
    const { mountBars } = await import("/dist/bars-browser.js");
    const { createBarModel } = await import("/dist/bars.js");
    const record = (id, value) => ({ id, label: id, value, display: `${value}%` });
    const model = (...records) => createBarModel({ records }).value;
    const old = model(record("a", 16), record("b", 77));
    const next = model(record("b", 20), record("a", 92), record("c", 1));
    const host = document.createElement("main");
    document.body.replaceChildren(host);
    const mount = (motion) => mountBars(host, old, { caption: "Probe", motion });
    const creations = { listeners: 0, timers: 0, elements: 0, animations: 0 };
    const spy = (owner, key, counter) => {
      const original = owner[key];
      owner[key] = function (...args) {
        creations[counter]++;
        return original.apply(this, args);
      };
      return () => { owner[key] = original; };
    };
    const restore = [
      spy(EventTarget.prototype, "addEventListener", "listeners"),
      spy(window, "setTimeout", "timers"),
      spy(window, "requestAnimationFrame", "timers"),
      spy(Document.prototype, "createElement", "elements"),
      spy(Element.prototype, "animate", "animations"),
    ];
    // Entrance and feedback default on; chart-appearance.mjs proves their own off state.
    const still = { entrance: false, feedback: false };
    const instant = (motion) => {
      for (const key of Object.keys(creations)) creations[key] = 0;
      const chart = mount(motion);
      chart.update(next);
      const result = { ...creations, html: host.innerHTML };
      chart.destroy();
      return result;
    };
    try {
      const disabled = instant({ ...still, dataChanges: false });
      const off = instant({ level: "off" });
      const reduced = instant({ ...still, level: "reduced" });
      const chart = mount({ ...still, dataChanges: false });
      const root = host.firstChild;
      chart.setMotion(still);
      chart.update(next);
      const mark = () => root.querySelector('[data-bar-id="b"]');
      const active = mark().getAnimations().length;
      const firstAnimation = mark().getAnimations()[0];
      firstAnimation.currentTime = 110;
      const before = mark().getBoundingClientRect().top;
      chart.update(old);
      const after = mark().getBoundingClientRect().top;
      const retargeted = mark().getAnimations().length;
      chart.setMotion({ ...still, dataChanges: false });
      const cancelled = root.getAnimations({ subtree: true }).length;
      const sameMount = root === host.firstChild;
      chart.destroy();
      return { disabled, off, reduced, active, retargeted, cancelled, sameMount, before, after };
    } finally { restore.forEach((undo) => undo()); }
  });
  const { disabled, off, reduced } = results;
  assert.deepEqual(disabled, off);
  assert.deepEqual({ ...disabled, elements: 0, html: "" },
    { listeners: 0, timers: 0, elements: 0, animations: 0, html: "" });
  assert.deepEqual(reduced, off);
  assert.equal(results.active, 1);
  assert.equal(results.retargeted, 1);
  assert.ok(Math.abs(results.before - results.after) < 1, JSON.stringify(results));
  assert.equal(results.cancelled, 0);
  assert.equal(results.sameMount, true);

  await page.reload();
  await page.locator("#sample-observation").evaluate((control) => {
    const plot = document.querySelector("#sample-inventory");
    control.click();
    const live = plot.querySelector('.gp-catalogue button[data-gp-id="site-1"]');
    if (!live.getAttribute("aria-label")?.includes("Open channel: 45")) throw new Error("Pie announced an in-flight count");
    if (!live.textContent.includes("Open channel: 140")) throw new Error("Pie did not count from the previous observation");
    if (!plot.getAnimations({ subtree: true }).some(({ effect }) =>
      effect.getKeyframes().some(({ transform }) => transform?.startsWith("rotate(")))) {
      throw new Error("Pie did not sweep its sector angles");
    }
  });
  await page.waitForFunction(() => {
    const row = document.querySelector('#sample-inventory .gp-catalogue button[data-gp-id="site-1"]');
    return row.textContent.includes("Open channel: 45") && !row.hasAttribute("aria-label");
  });

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await page.locator("#sample-observation").evaluate((control) => {
    const plot = document.querySelector("#sample-inventory");
    control.click();
    if (plot.getAnimations({ subtree: true }).length) throw new Error("OS-reduced pie update animated");
    if (!plot.textContent.includes("Open channel: 45")) throw new Error("OS-reduced pie did not reach new data");
  });
});

test("M4: timeline holds start values for two frames, retargets mid-hold and restores them when disabled", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 }, reducedMotion: "no-preference" });
  const report = await page.evaluate(async () => {
    const { mountProductionTimeline, productionTimeline, observatoryDomain } = await import("/demo/production-timeline.mjs");
    const host = document.createElement("main");
    document.body.replaceChildren(host);
    const chart = mountProductionTimeline(host, "vertical", { motion: { transitions: false } });
    chart.setView({ ...chart.getView(), domain: observatoryDomain(12) });
    const [filtered, full] = [productionTimeline(109, true), productionTimeline()];
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    const settle = performance.now() + 3000;
    while (host.getAnimations({ subtree: true }).length && performance.now() < settle) await frame();
    const marks = () => [...host.querySelectorAll(".gt-label[data-gt-action], [data-gt-motion-lane]")];
    const state = () => ({ held: marks().filter(({ style }) => style.translate || style.opacity).length,
      animating: marks().filter((mark) => mark.getAnimations().length).length });
    const initial = state();
    chart.update(filtered);
    await frame();
    const holding = state();
    chart.update(full);
    await frame();
    const retargeted = state();
    chart.setMotion({ transitions: false, dataChanges: false });
    const disabled = state();
    chart.setMotion({ transitions: false });
    chart.update(filtered);
    await frame();
    await frame();
    const stillHeld = state();
    await frame();
    const started = state();
    await new Promise((resolve) => setTimeout(resolve, 600));
    return { initial, holding, retargeted, disabled, stillHeld, started, settled: state() };
  });
  const none = { held: 0, animating: 0 };
  assert.deepEqual(report.initial, none);
  assert.ok(report.holding.held > 0 && report.holding.animating === 0, JSON.stringify(report));
  assert.ok(report.retargeted.held > 0 && report.retargeted.animating === 0, JSON.stringify(report));
  assert.deepEqual(report.disabled, none);
  assert.ok(report.stillHeld.held > 0 && report.stillHeld.animating === 0, JSON.stringify(report));
  assert.ok(report.started.held === 0 && report.started.animating > 0, JSON.stringify(report));
  assert.deepEqual(report.settled, none);
});
test("M4: timeline data changes draw relationships after the FLIP starts and fade them in", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 }, reducedMotion: "no-preference" });
  const report = await page.evaluate(async () => {
    const { mountProductionTimeline, productionTimeline, observatoryDomain } = await import("/demo/production-timeline.mjs");
    const host = document.createElement("main");
    document.body.replaceChildren(host);
    const chart = mountProductionTimeline(host, "vertical", { motion: { transitions: false } });
    chart.setView({ ...chart.getView(), domain: observatoryDomain(12) });
    const [filtered, full] = [productionTimeline(109, true), productionTimeline()];
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    const settle = async () => {
      const until = performance.now() + 3000;
      do await frame(); while (host.getAnimations({ subtree: true }).length && performance.now() < until);
    };
    await settle();
    const routes = () => host.querySelectorAll("[data-route-ids]").length;
    const moving = () => host.querySelectorAll(".gt-label[data-gt-action], [data-gt-motion-lane]").values()
      .some((mark) => mark.getAnimations().length);
    const fading = () => [...host.querySelectorAll(".gt-calendar-wires, .gt-route-labels")]
      .some((layer) => layer.getAnimations().some(({ effect }) => effect.getKeyframes()[0]?.opacity === "0"));
    chart.update(filtered);
    await frame();
    const painted = routes();
    let drawn;
    for (let index = 0; index < 120 && !drawn; index++) {
      await frame();
      if (routes()) drawn = { moving: moving(), fading: fading() };
    }
    await settle();
    const animated = routes();
    chart.setMotion({ transitions: false, dataChanges: false });
    chart.update(full);
    await frame();
    chart.update(filtered);
    await frame();
    await frame();
    return { painted, drawn, animated, instant: routes() };
  });
  assert.equal(report.painted, 0, JSON.stringify(report));
  assert.deepEqual(report.drawn, { moving: true, fading: true }, JSON.stringify(report));
  assert.ok(report.animated > 0 && report.animated === report.instant, JSON.stringify(report));
});
test("M4: a globe update during the entrance cancels it before crossfading", async (t) => {
  const page = await pageFor(t, { reducedMotion: "no-preference" }, { url: "/globe" });
  const report = await page.evaluate(() => {
    const host = document.querySelector("#globe");
    const entering = host.querySelectorAll(".graphiti-globe-entrance").length;
    document.querySelector("#globe-observation").click();
    const animated = host.getAnimations({ subtree: true }).map(({ effect }) => effect.target);
    return { entering, layers: host.querySelectorAll(".graphiti-globe-entrance").length,
      animations: animated.length, crossfades: animated.filter((node) => node.getAttribute("aria-hidden") === "true" &&
        !node.classList.contains("graphiti-globe-entrance")).length };
  });
  assert.ok(report.entering > 0, JSON.stringify(report));
  assert.deepEqual({ layers: report.layers, animations: report.animations, crossfades: report.crossfades },
    { layers: 0, animations: 1, crossfades: 1 }, JSON.stringify(report));
});
for (const name of ["timeline horizontal", "timeline vertical", "timeline horizontal interrupted",
  "timeline vertical interrupted", "pie", "bars", "network", "lineage", "globe"]) {
  test(`M4: ${name} gallery motion budget`, async (t) => {
    const page = await pageFor(t, { viewport: { width: 1440, height: 900 }, reducedMotion: "no-preference" },
      name === "globe" ? { url: "/globe" } : {});
    await page.evaluate(async (name) => {
      if (name.startsWith("timeline")) {
        const { mountProductionTimeline, productionTimeline, observatoryDomain } = await import("/demo/production-timeline.mjs");
        const host = document.createElement("main");
        document.body.replaceChildren(host);
        // With transitions off, the level change to Years runs the same data-change FLIP. The plain probes reach
        // Years without it; the interrupted probes filter while that FLIP has just started, so new input retargets it.
        const motion = { transitions: false };
        const interrupted = name.endsWith("interrupted");
        const chart = mountProductionTimeline(host, name.split(" ")[1],
          { motion: interrupted ? motion : { ...motion, dataChanges: false } });
        if (interrupted) {
          // Decades shares individual cards with Years. Offset the center so
          // even the station at the 1970 pivot moves during the transition.
          const { start, end } = observatoryDomain(38);
          chart.setView({ ...chart.getView(), domain: { start: start - 3650, end: end - 3650 } });
          await new Promise(requestAnimationFrame);
          await new Promise(requestAnimationFrame);
          await Promise.all(host.getAnimations({ subtree: true }).map(a => a.finished));
        }
        chart.setView({ ...chart.getView(), domain: observatoryDomain(12) });
        const fixtures = [productionTimeline(109, true), productionTimeline()];
        let flip;
        const running = (animation) => animation?.playState === "running" && !animation.pending && animation.currentTime > 0;
        const waitForFlip = async () => {
          // A wire can fade before the two-frame hold ends. Wait for a moving card or lane instead.
          const deadline = performance.now() + 1000;
          do {
            flip = host.getAnimations({ subtree: true }).find((animation) => running(animation) &&
              animation.effect?.target?.matches(".gt-label[data-gt-action]:not(.gt-hit), [data-gt-motion-lane]") &&
              animation.effect.getKeyframes().some(({ translate }) => translate !== undefined));
            if (flip) return;
            await new Promise(requestAnimationFrame);
          } while (performance.now() < deadline);
          throw new Error("the level-change FLIP did not start");
        };
        window.m4 = { host, ...(interrupted ? { waitForFlip } : { ready: () => chart.setMotion(motion) }),
          steps: fixtures.map((fixture, index) => () => {
            if (interrupted && !index) window.m4.inFlight = running(flip);
            chart.update(fixture);
          }) };
      } else if (name === "network") {
        const { frequency, recency } = await import("/demo/network-fixtures.mjs");
        const chart = window.graphitiNetworks[0].view;
        const keep = new Set(frequency.nodes.filter((_, index) => index % 4 !== 3).map(({ id }) => id));
        const filtered = { ...frequency, nodes: frequency.nodes.filter(({ id }) => keep.has(id)),
          edges: frequency.edges.filter(({ source, target }) => keep.has(source) && keep.has(target)) };
        window.m4 = { host: document.querySelector("#frequency-map"),
          steps: [filtered, frequency, recency, frequency].map((data) => () => {
            const result = chart.update(data);
            if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
          }) };
      } else if (name === "lineage") {
        const host = document.querySelector("#program-lineage");
        const family = host.querySelector('[data-lineage-node="coast-family"]');
        const drill = () => {
          const target = host.querySelector(`[data-lineage-node="${CSS.escape(family.dataset.lineageNode)}"]`);
          target.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
        };
        window.m4 = { host, steps: [drill, () => document.querySelector("#lineage-up").click()] };
      } else if (name === "globe") {
        window.m4 = { host: document.querySelector("#globe"), steps: Array.from({ length: 3 }, () =>
          () => document.querySelector("#globe-observation").click()) };
      } else {
        const [host, control] = name === "pie" ? ["#sample-inventory", "#sample-observation"] : ["#observation-bars", "#bar-observation"];
        window.m4 = { host: document.querySelector(host), steps: Array.from({ length: 3 }, () =>
          () => document.querySelector(control).click()) };
      }
      window.m4.host.scrollIntoView();
      await document.fonts.ready;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      if (window.m4.waitForFlip) await window.m4.waitForFlip();
      window.m4.ready?.();
    }, name);
    const probe = await page.evaluate(async () => {
      const { host, steps } = window.m4;
      const tasks = [];
      const observer = new PerformanceObserver((list) => tasks.push(...list.getEntries()));
      observer.observe({ type: "longtask" });
      const samples = [];
      for (const step of steps) {
        samples.push(await new Promise((resolve, reject) => requestAnimationFrame((start) => {
          try { step(); } catch (error) { reject(error); return; }
          const frames = [];
          let last = start, seen = false;
          function tick(now) {
            frames.push(now - last);
            last = now;
            const active = host.getAnimations({ subtree: true }).some((animation) => animation.playState === "running");
            if (seen && !active || now - start > 1000) {
              requestAnimationFrame((end) => {
                frames.push(end - now);
                resolve({ frames, seen, start, end });
              });
              return;
            }
            seen ||= active;
            requestAnimationFrame(tick);
          }
          requestAnimationFrame(tick);
        })));
      }
      await new Promise((resolve) => setTimeout(resolve, 0));
      tasks.push(...observer.takeRecords());
      observer.disconnect();
      return { inFlight: window.m4.inFlight, samples: samples.map(({ start, end, ...sample }) => ({ ...sample,
        maxTask: Math.max(0, ...tasks.filter((task) =>
          task.startTime < end && task.startTime + task.duration > start).map((task) => task.duration)) })) };
    });
    const { inFlight, samples } = probe;
    const frames = samples.flatMap(({ seen, frames }) => seen ? frames : []).sort((a, b) => a - b);
    const frameP95 = frames[Math.ceil(frames.length * .95) - 1];
    const maxTask = Math.max(...samples.map((sample) => sample.maxTask));
    const result = { name, frameP95, maxTask, frames: frames.length, ...(inFlight !== undefined && { inFlight }),
      windows: samples.map((sample) => ({ seen: sample.seen, maxFrame: Math.max(...sample.frames), maxTask: sample.maxTask,
        // Frame index (0 is the update frame) and duration of each frame that missed vsync.
        slow: sample.frames.flatMap((frame, index) => frame > 17 ? [[index, Math.round(frame * 10) / 10]] : []) })),
      chromium: page.context().browser().version(),
      platform: platform(), cpu: cpus()[0]?.model };
    t.diagnostic(JSON.stringify(result));
    assert.ok(samples.some(({ seen }) => seen), "no real update animation observed");
    if (name.endsWith("interrupted")) assert.ok(inFlight, "the filter did not interrupt the level-change motion");
    assert.ok(frameP95 < 20 && maxTask <= 50, JSON.stringify(result));
  });
}
