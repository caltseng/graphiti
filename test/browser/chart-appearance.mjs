import assert from "node:assert/strict";
import { cpus, platform } from "node:os";
import { test } from "node:test";
import { useBrowser } from "./harness.mjs";

const pageFor = useBrowser();
const viewport = { width: 1440, height: 900 };
const frame = (page) => page.evaluate(() => new Promise(requestAnimationFrame));
const focusTarget = (chart) => chart.startsWith("timeline") ? ".gt-node-label" : {
  pie: ".gp-row-action", bars: "tr:has(.gb-fill)", lineage: "[data-lineage-node]",
  network: ".gn-chooser select", globe: "li button",
}[chart];

test("M5/M7: disabled effects allocate no browser resources", async (t) => {
  const page = await pageFor(t, { reducedMotion: "no-preference" });
  const result = await page.evaluate(async () => {
    const { chartEntrance, edgeFeedback } = await import("/dist/chart-appearance.js");
    const { createMotion } = await import("/dist/motion.js");
    const root = document.createElement("section");
    root.innerHTML = "<button>Card</button><span>Connection</span>";
    document.body.replaceChildren(root);
    const before = root.outerHTML;
    const attempts = [];
    root.addEventListener = (name) => attempts.push(name);
    root.animate = () => { throw new Error("disabled entrance animated"); };
    const mql = { matchMedia() { attempts.push("media listener"); } };
    const install = (motion) => {
      const entrance = chartEntrance(root, motion);
      edgeFeedback(root, motion, () => { throw new Error("disabled feedback inspected focus"); }, () => []);
      entrance.play(() => { throw new Error("disabled entrance built marks"); }, true);
    };
    install(createMotion(mql, { entrance: false, feedback: false }));
    install(createMotion(mql, { level: "off" }));
    return { attempts, unchanged: before === root.outerHTML, animations: root.getAnimations({ subtree: true }).length };
  });
  assert.deepEqual(result, { attempts: [], unchanged: true, animations: 0 });
});

async function prepare(page, chart) {
  await page.evaluate(async (chart) => {
    function value(result) {
      if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
      return result.value;
    }
    let mount;
    if (chart.startsWith("timeline")) {
      const { mountProductionTimeline } = await import("/demo/production-timeline.mjs");
      mount = (host, motion) => mountProductionTimeline(host, chart.split("-")[1], { motion });
    } else if (chart === "bars") {
      const { barInput } = await import("/demo/bars-gallery.mjs");
      const { createBarModel } = await import("/dist/bars.js");
      const { mountBars } = await import("/dist/bars-browser.js");
      const model = value(createBarModel(barInput));
      window.replaceAppearance = () => window.appearance.update(value(createBarModel({ ...barInput, orientation: "vertical" })));
      mount = (host, motion) => mountBars(host, model, { caption: "Coverage", motion });
    } else if (chart === "pie") {
      const { sampleInventory } = await import("/demo/pie-fixtures.mjs");
      const { createPieModel } = await import("/dist/pie.js");
      const { mountPie } = await import("/dist/pie-browser.js");
      const model = value(createPieModel(sampleInventory));
      const largest = [model.initialState, ...sampleInventory.records.flatMap(({ id }) => {
        const drill = model.activate(model.initialState, id);
        return drill.ok && drill.value.kind === "drill" ? [drill.value.state] : [];
      })].sort((a, b) => value(model.panel(b)).slices.length - value(model.panel(a)).slices.length)[0];
      mount = (host, motion) => value(mountPie(host, model, { motion, initialState: largest }));
    } else if (chart === "network") {
      const { frequency, recency, networkOptions } = await import("/demo/network-fixtures.mjs");
      const { mountNetwork } = await import("/dist/network-browser.js");
      const data = [frequency, recency].sort((a, b) =>
        b.nodes.length + b.edges.length - a.nodes.length - a.edges.length)[0];
      mount = (host, motion) => value(mountNetwork(host, data, { name: "Network", layout: networkOptions, motion }));
    } else if (chart === "lineage") {
      const { lineageOverview, lineageScope } = await import("/demo/lineage-fixtures.mjs");
      const { mountLineage } = await import("/dist/lineage-browser.js");
      const data = [lineageOverview, ...lineageOverview.nodes.filter(({ aggregate }) => aggregate)
        .map(({ id }) => lineageScope(id))].sort((a, b) =>
        b.nodes.length + b.edges.length - a.nodes.length - a.edges.length)[0];
      mount = (host, motion) => value(mountLineage(host, data, { name: "Lineage", motion }));
    } else {
      const { features } = await import("/demo/globe-gallery.mjs");
      const { mountGlobe } = await import("/dist/globe-browser.js");
      mount = (host, motion) => mountGlobe(host, { features, motion,
        view: { longitude: 18, latitude: 12, zoom: 1 }, autoRotate: false });
    }
    const host = document.createElement("main");
    host.id = "probe";
    document.body.replaceChildren(host);
    window.mountAppearance = (motion) => (window.appearance = mount(host, {
      transitions: false, autoRotate: false, ...motion,
    }));
  }, chart);
}

for (const chart of ["timeline-horizontal", "timeline-vertical", "pie", "bars", "lineage", "network", "globe"]) {
  const url = chart === "globe" ? "/globe" : "/";
  test(`M5/M7: ${chart} entrance and feedback lifecycle`, async (t) => {
    const page = await pageFor(t, { viewport, reducedMotion: "no-preference" }, { url });
    await prepare(page, chart);
    const read = () => page.evaluate(() => {
      const host = document.querySelector("#probe");
      return {
        animations: host.getAnimations({ subtree: true }).length,
        feedback: Boolean(host.querySelector("[data-graphiti-feedback-full]")),
        ephemeral: host.querySelectorAll("mask, .graphiti-globe-entrance").length,
        nodes: host.querySelectorAll("*").length,
      };
    });
    await page.evaluate(() => window.mountAppearance({ entrance: false, feedback: false }));
    await frame(page);
    const disabled = await read();
    assert.deepEqual(disabled, { animations: 0, feedback: false, ephemeral: 0, nodes: disabled.nodes });
    await page.evaluate(() => {
      window.appearance.setMotion({ level: "off" });
      window.rootIdentity = document.querySelector("#probe").firstElementChild;
    });
    assert.deepEqual(await read(), disabled);
    await page.evaluate(() => window.appearance.setMotion({ level: "full", transitions: false, autoRotate: false }));
    assert.ok((await read()).feedback);
    assert.equal((await read()).animations, 0, "enabling entrance should not replay an existing chart");
    assert.ok(await page.evaluate(() => window.rootIdentity === document.querySelector("#probe").firstElementChild));
    if (chart === "bars") {
      // With dataChanges on, a replacement animates as M4 instead (data-motion.mjs).
      await page.evaluate(() => {
        window.appearance.setMotion({ transitions: false, autoRotate: false, dataChanges: false });
        window.replaceAppearance();
      });
      assert.ok((await read()).animations > 0, "data replacement should replay the entrance");
      await page.evaluate(() => window.appearance.setMotion({ entrance: false, feedback: false, dataChanges: false }));
      assert.equal((await read()).animations, 0, "disabling during entrance cancels it immediately");
      assert.equal(await page.locator("#probe .graphiti-bars").getAttribute("data-orientation"), "vertical");
      await page.evaluate(() => window.appearance.setMotion({ transitions: false, autoRotate: false }));
    }
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.waitForFunction(() => !document.querySelector("#probe [data-graphiti-feedback-full]"));
    await page.evaluate(() => { window.appearance.destroy(); window.mountAppearance(); });
    await frame(page);
    assert.deepEqual(await read(), disabled);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.evaluate(() => { window.appearance.destroy(); window.mountAppearance({ level: "reduced" }); });
    await frame(page);
    assert.deepEqual(await read(), disabled);
    const reduced = await page.locator(`#probe ${focusTarget(chart)}`).first().evaluate((control) => {
      if (control instanceof HTMLSelectElement) control.selectedIndex = 1;
      control.focus({ preventScroll: true });
      return document.querySelector("#probe").getAnimations({ subtree: true }).map(({ effect }) => ({
        duration: effect.getTiming().duration,
        properties: [...new Set(effect.getKeyframes().flatMap(Object.keys))]
          .filter((name) => !["offset", "computedOffset", "easing", "composite"].includes(name)),
      }));
    });
    for (const effect of reduced) {
      assert.ok(effect.duration <= 100);
      assert.deepEqual(effect.properties, ["opacity"]);
    }

    await page.evaluate(() => { window.appearance.destroy(); window.mountAppearance(); });
    await page.waitForFunction(() => document.querySelector("#probe").getAnimations({ subtree: true }).length > 0);
    await page.evaluate(() => document.querySelector("#probe").firstElementChild.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true }),
    ));
    assert.equal((await read()).animations, 0, "pointer input interrupts entrance");
    assert.equal((await read()).ephemeral, 0, "interrupt removes temporary entrance nodes");
    await page.evaluate(() => window.appearance.setMotion({ level: "off" }));
    assert.deepEqual(await read(), disabled);
  });

  test(`M5: ${chart} entrance budget on the gallery fixture`, async (t) => {
    const page = await pageFor(t, { viewport, reducedMotion: "reduce" }, {
      url,
      beforeNavigate: async (page) => page.route((url) => url.pathname === "/" || url.pathname === "/globe",
        async (route) => {
          const response = await route.fetch();
          const html = (await response.text()).replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, (script) =>
            script.includes(`/demo/${chart}-gallery.mjs`) && (chart === "bars" || chart === "globe") ? script : "");
          await route.fulfill({ response, body: html });
        }),
    });
    await prepare(page, chart);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.evaluate(async () => { await document.fonts.ready; });
    await frame(page);
    const sample = await page.evaluate(async () => {
      const intervals = [], tasks = [], animations = [];
      let firstAnimation;
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (...args) {
        const animation = animate.apply(this, args);
        if (this.closest("#probe")) {
          firstAnimation ??= performance.now();
          animations.push(animation);
        }
        return animation;
      };
      const observer = new PerformanceObserver((list) => tasks.push(...list.getEntries()));
      observer.observe({ type: "longtask" });
      const start = await new Promise((resolve) => requestAnimationFrame((time) => {
        window.mountAppearance();
        resolve(time);
      }));
      let end = start, seen = false;
      do {
        const now = await new Promise(requestAnimationFrame);
        if (seen || firstAnimation !== undefined) intervals.push(now - end);
        end = now;
        const active = animations.some(({ playState }) => playState === "running");
        seen ||= active;
        if (seen && !active) break;
      } while (end - start < 1500);
      await new Promise((resolve) => setTimeout(resolve, 0));
      tasks.push(...observer.takeRecords());
      observer.disconnect();
      Element.prototype.animate = animate;
      intervals.sort((a, b) => a - b);
      const maxTask = (from) => Math.max(0, ...tasks.filter((task) => task.startTime + task.duration > from &&
        task.startTime < end).map(({ duration }) => duration));
      return { seen, elapsed: end - start, entranceStart: firstAnimation - start,
        frameP95: intervals[Math.ceil(intervals.length * .95) - 1], maxLongTask: maxTask(firstAnimation),
        maxMountLongTask: maxTask(start), frames: intervals.length };
    });
    t.diagnostic(JSON.stringify({ chart, viewport, chromium: page.context().browser().version(),
      platform: platform(), cpu: cpus()[0]?.model, ...sample }));
    assert.ok(sample.seen, "test must observe a real entrance");
    assert.ok(sample.elapsed <= (chart.startsWith("timeline") ? 1200 : 800), "entrance finishes within its budget");
    assert.ok(sample.frameP95 < 20 && sample.maxLongTask <= 50,
      `motion budget: ${sample.frameP95}ms p95, ${sample.maxLongTask}ms longest reported long task`);
    const feedback = await page.evaluate(async (selector) => {
      const control = document.querySelector(`#probe ${selector}`);
      if (!control) throw new Error(`Missing feedback control: ${selector}`);
      if (control instanceof HTMLSelectElement) control.selectedIndex = 1;
      const tasks = [], intervals = [];
      const observer = new PerformanceObserver((list) => tasks.push(...list.getEntries()));
      observer.observe({ type: "longtask" });
      const start = await new Promise((resolve) => requestAnimationFrame((time) => {
        control.focus({ preventScroll: true });
        resolve(time);
      }));
      let end = start;
      do {
        const now = await new Promise(requestAnimationFrame);
        intervals.push(now - end);
        end = now;
      } while (end - start < 200);
      await new Promise((resolve) => setTimeout(resolve, 0));
      tasks.push(...observer.takeRecords());
      observer.disconnect();
      intervals.sort((a, b) => a - b);
      return { frameP95: intervals[Math.ceil(intervals.length * .95) - 1], maxLongTask: Math.max(0,
        ...tasks.filter((task) => task.startTime + task.duration > start && task.startTime < end).map(({ duration }) => duration)) };
    }, focusTarget(chart));
    t.diagnostic(`feedback ${JSON.stringify(feedback)}`);
    assert.ok(feedback.frameP95 < 20 && feedback.maxLongTask <= 50,
      `feedback budget: ${feedback.frameP95}ms p95, ${feedback.maxLongTask}ms longest reported long task`);
  });
}
