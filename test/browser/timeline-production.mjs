import assert from "node:assert/strict";
import { appendFileSync } from "node:fs";
import { cpus, platform, release } from "node:os";
import { test } from "node:test";
import { geometry, nextFrame, pageFor } from "./timeline-helpers.mjs";

const state = (page) => page.evaluate(() => window.production.getView());
const setSpan = (page, years) => page.evaluate((years) => {
  const start = Date.UTC(1970, 0, 1) / 86_400_000 - years * 365.2425 / 2;
  window.production.setView({ ...window.production.getView(), domain: { start, end: start + years * 365.2425 } });
}, years);
const duration = ({ domain }) => domain.end - domain.start;
const p95 = (values) => [...values].sort((a, b) => a - b)[Math.ceil(values.length * .95) - 1];
const max = (values) => Math.max(0, ...values);

test("N: the flowing vertical calendar measures independent probes together", async (t) => {
  const page = await pageFor(t, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const result = await page.evaluate(async () => {
    const { mountProductionTimeline } = await import("/demo/production-timeline.mjs");
    const host = document.createElement("main");
    document.body.replaceChildren(host);
    const read = Element.prototype.getBoundingClientRect;
    const selectors = [".gt-date", ".gt-lane-title", ".gt-node-label", ".gt-edge-label"];
    const batched = new Set();
    Element.prototype.getBoundingClientRect = function () {
      const parent = this.parentElement;
      if (parent?.classList.contains("gt-measure")) {
        for (const selector of selectors) {
          if (this.matches(selector) && parent.querySelectorAll(selector).length > 1) batched.add(selector);
        }
      }
      return read.call(this);
    };
    try {
      const chart = mountProductionTimeline(host, "vertical");
      const root = host.querySelector(".graphiti-timeline");
      const snapshot = () => ({ flowing: root.hasAttribute("data-flow"), columns: root.hasAttribute("data-columns"),
        level: root.dataset.level, batched: [...batched].sort() });
      const overview = snapshot();
      batched.clear();
      const view = chart.getView();
      chart.setView({ ...view, domain: { start: view.domain.end - 14 * 365.2425, end: view.domain.end } });
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return { overview, detail: snapshot() };
    } finally {
      Element.prototype.getBoundingClientRect = read;
    }
  });
  assert.deepEqual(result.overview, { flowing: true, columns: false, level: "overview",
    batched: [".gt-date", ".gt-edge-label", ".gt-lane-title", ".gt-node-label"] });
  assert.equal(result.detail.flowing, true);
  assert.equal(result.detail.columns, true);
  assert.equal(result.detail.level, "years");
  assert.ok(result.detail.batched.includes(".gt-date"), "shared-column ticks are measured together");
});

async function armPaint(page, type) {
  await page.evaluate((type) => {
    const axis = document.querySelector("#scale-probe .gt-axis");
    let start;
    let trigger;
    const timeout = setTimeout(() => {
      observer.disconnect();
      trigger?.abort();
      finish(null);
    }, 2000);
    let finish;
    window.measuredPaint = new Promise((resolve) => { finish = resolve; });
    const observer = new MutationObserver(() => {
      if (start === undefined) return;
      observer.disconnect();
      clearTimeout(timeout);
      requestAnimationFrame(() => finish(performance.now() - start));
    });
    observer.observe(axis, { childList: true });
    if (type) {
      trigger = new AbortController();
      document.querySelector("#scale-probe").addEventListener(type, (event) => {
        start = event.timeStamp;
      }, { capture: true, once: true, signal: trigger.signal });
    } else start = performance.now();
  }, type);
}

for (const orientation of ["horizontal", "vertical"]) {
  test(`N: production calendar stays responsive (${orientation})`, async (t) => {
    const page = await pageFor(t, { viewport: { width: 1440, height: 900 }, hasTouch: true, reducedMotion: "no-preference" });
    const cdp = await page.context().newCDPSession(page);
    const fixture = await page.evaluate(async (orientation) => {
      const { mountProductionTimeline, productionScale } = await import("/demo/production-timeline.mjs");
      const host = document.createElement("main");
      host.id = "scale-probe";
      document.body.replaceChildren(host);
      window.longTasks = [];
      new PerformanceObserver((list) => window.longTasks.push(...list.getEntries().map(({ startTime, duration }) =>
        ({ startTime, duration })))).observe({ type: "longtask" });
      window.initialStart = performance.now();
      window.production = mountProductionTimeline(host, orientation);
      return productionScale;
    }, orientation);
    assert.deepEqual(fixture, { lanes: 18, records: 109, relationships: 90, events: 40,
      start: "1000-01-01", end: "2025-12-31" });
    await nextFrame(page);
    const endOfInitial = await page.evaluate(() => performance.now());
    const root = page.locator("#scale-probe");
    const plot = root.locator(".gt-viewport");
    const chart = () => plot.evaluate((node) => {
      const frame = node.parentElement;
      return {
        axis: frame.querySelectorAll(".gt-axis").length,
        plots: node.querySelectorAll(".gt-surface > svg").length,
        splits: node.querySelectorAll(".gt-panel").length,
        lanes: node.querySelectorAll(".gt-lane-title").length,
        pageOverflow: document.documentElement.scrollWidth > window.innerWidth,
      };
    });
    assert.deepEqual(await chart(), { axis: 1, plots: 1, splits: 0, lanes: 18, pageOverflow: false });
    // Verify that cross-axis overflow is reachable without moving the date axis.
    const axisBeforeScroll = await root.locator(".gt-axis").boundingBox();
    const crossScroll = await plot.evaluate((node, vertical) => {
      const key = vertical ? "scrollLeft" : "scrollTop";
      node[key] = 100;
      return node[key];
    }, orientation === "vertical");
    assert.ok(crossScroll > 0, "lanes scroll inside the chart");
    assert.deepEqual(await root.locator(".gt-axis").boundingBox(), axisBeforeScroll);
    await plot.evaluate((node) => node.scrollTo(0, 0));
    await setSpan(page, 90);
    await nextFrame(page);

    const visibleCard = async () => root.locator(".gt-labels").evaluate((labels) => {
      for (const card of labels.querySelectorAll("button.gt-node-label:not(.gt-hit)")) {
        const { x, y, width, height } = card.getBoundingClientRect();
        const point = { x: x + width / 2, y: y + height / 2 };
        if (card.contains(document.elementFromPoint(point.x, point.y))) return { ...point, action: card.dataset.gtAction };
      }
      return null;
    });
    const card = await visibleCard();
    assert.ok(card, "a plotted card is under the pointer");
    const box = await geometry(plot);
    const along = orientation === "vertical" ? "y" : "x";
    const direction = card[along] < box[along] + (along === "x" ? box.width : box.height) / 2 ? 1 : -1;
    const beforeDrag = await state(page);
    const laneTitle = plot.locator(".gt-lane-title").first();
    const laneBeforeDrag = await geometry(laneTitle);
    const preview = root.locator(".gt-preview");
    await page.mouse.move(card.x, card.y);
    await preview.waitFor();
    await page.mouse.down();
    await page.evaluate(() => {
      let last = performance.now();
      window.panFrames = [];
      window.panStart = last;
      const sample = (now) => {
        window.panFrames.push(now - last);
        last = now;
        window.panFrame = requestAnimationFrame(sample);
      };
      window.panFrame = requestAnimationFrame(sample);
    });
    for (let i = 1; i <= 18; i++) {
      const offset = direction * 120 * i / 18;
      await page.mouse.move(card.x + (along === "x" ? offset : 0), card.y + (along === "y" ? offset : 0));
      if (i === 1) assert.ok(await preview.isHidden(), "crossing the pan threshold closes hover");
      await page.evaluate(() => new Promise(requestAnimationFrame));
    }
    const pan = await page.evaluate(() => {
      cancelAnimationFrame(window.panFrame);
      return { start: window.panStart, end: performance.now(), frames: window.panFrames.slice(1) };
    });
    assert.ok(await preview.isHidden(), "hover stays closed during capture");
    assert.ok(Math.abs((await geometry(laneTitle))[along] - laneBeforeDrag[along]) < 1,
      "lane title stays pinned while the time content pans");
    // Release runs the deferred layout; measure it separately from the transform-only gesture.
    const settleStart = await page.evaluate(() => performance.now());
    await page.mouse.up();
    await nextFrame(page);
    const settle = { start: settleStart, end: await page.evaluate(() => performance.now()) };
    const afterDrag = await state(page);
    assert.notEqual(afterDrag.domain.start, beforeDrag.domain.start, "dragging from a card pans time");
    assert.deepEqual(afterDrag.selection, beforeDrag.selection, "drag release does not select");
    assert.ok(await preview.isHidden(), "release and repaint do not restore hover");
    const target = await visibleCard();
    assert.ok(target, "a card remains available for activation");
    // At the first lane, a cross-axis drag toward the card clamps at scroll zero.
    await page.mouse.move(target.x - (along === "y" ? 8 : 0), target.y - (along === "x" ? 8 : 0));
    await page.mouse.down();
    await page.mouse.move(target.x, target.y);
    await page.mouse.up();
    await nextFrame(page);
    await plot.focus();
    await page.mouse.down();
    assert.ok(await preview.isHidden(), "a stationary second press does not reopen hover via focus");
    await page.mouse.move(target.x + (along === "y" ? 8 : 0), target.y + (along === "x" ? 8 : 0));
    assert.ok(await preview.isHidden(), "a repeated pan does not pin a preview");
    await page.mouse.up();
    await page.mouse.move(target.x, target.y);
    await preview.waitFor();
    const axis = await geometry(root.locator(".gt-axis"));
    await page.mouse.move(axis.x + axis.width / 2, axis.y + axis.height / 2);
    await preview.waitFor({ state: "hidden", timeout: 1000 });
    await page.mouse.move(target.x, target.y);
    await preview.waitFor();
    await page.mouse.click(target.x, target.y);
    await nextFrame(page);
    const [kind, id] = JSON.parse(target.action);
    assert.deepEqual((await state(page)).selection, { kind, id }, "click without motion selects the previewed card");

    await setSpan(page, 14);
    await nextFrame(page);
    const step = async (type, input) => {
      const before = await state(page);
      const start = await page.evaluate(() => performance.now());
      await armPaint(page, type);
      await input();
      const elapsed = await page.evaluate(() => window.measuredPaint);
      assert.notEqual(elapsed, null, `${type} did not paint`);
      assert.ok(duration(await state(page)) < duration(before), `${type} did not zoom in`);
      return { elapsed, start, end: await page.evaluate(() => performance.now()) };
    };
    const button = await step("click", () => root.getByRole("button", { name: "Zoom in" }).click());
    await plot.evaluate((node) => node.scrollIntoView({ block: "start" }));
    await nextFrame(page);
    const zoomBox = await geometry(plot);
    const x = Math.round(zoomBox.x + zoomBox.width / 2), y = Math.round(zoomBox.y + 150);
    assert.ok(await page.evaluate(({ x, y }) => Boolean(document.elementFromPoint(x, y)?.closest(".gt-surface")), { x, y }),
      "wheel and pinch start over the plot");
    await page.mouse.move(x, y);
    await page.keyboard.down("Control");
    const wheel = await step("wheel", () => page.mouse.wheel(0, -20));
    await page.keyboard.up("Control");
    const touch = (type, radius) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints:
      type === "touchEnd" ? [] : [-1, 1].map((sign, id) => ({ id, x: x + sign * radius, y })) });
    await touch("touchStart", 80);
    const pinch = await step("pointermove", () => touch("touchMove", 92));
    await touch("touchEnd");
    await nextFrame(page);

    const levels = {};
    for (const [level, years] of [["overview", 90], ["decades", 38], ["years", 12], ["months", 2],
      ["years", 12], ["decades", 38], ["overview", 90]]) {
      await armPaint(page);
      await setSpan(page, years);
      const elapsed = await page.evaluate(() => window.measuredPaint);
      assert.notEqual(elapsed, null, `${level} did not paint`);
      levels[level] = Math.max(levels[level] ?? 0, elapsed);
      assert.equal(await root.locator(".graphiti-timeline").getAttribute("data-level"), level);
      assert.deepEqual(await chart(), { axis: 1, plots: 1, splits: 0, lanes: 18, pageOverflow: false });
    }

    const taskTimes = await page.evaluate(() => ({ start: window.initialStart, tasks: window.longTasks }));
    const longest = (start, end) => max(taskTimes.tasks.filter((task) =>
      task.startTime < end && task.startTime + task.duration > start).map((task) => task.duration));
    assert.ok(pan.frames.length >= 5, "pan produced enough presented frames to measure p95");
    const metrics = {
      orientation, chromium: await page.context().browser().version(), viewport: "1440x900", fixture,
      environment: { platform: platform(), release: release(), cpu: cpus()[0]?.model, vcpus: cpus().length, density: "compact" },
      initialMaxTask: longest(taskTimes.start, endOfInitial), panP95: p95(pan.frames), panMaxTask: longest(pan.start, pan.end),
            panSettle: { elapsed: settle.end - settle.start, maxTask: longest(settle.start, settle.end) },
      zoom: Object.fromEntries(Object.entries({ button, wheel, pinch }).map(([name, { elapsed, start, end }]) =>
        [name, { elapsed, maxTask: longest(start, end) }])),
      levels,
    };
    t.diagnostic(JSON.stringify(metrics));
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\n\`\`\`json\n${JSON.stringify(metrics, null, 2)}\n\`\`\`\n`);
    assert.ok(metrics.initialMaxTask <= 300, `initial task: ${metrics.initialMaxTask}ms`);
    assert.ok(metrics.panP95 < 20 && metrics.panMaxTask <= 50, `pan: ${metrics.panP95}ms p95, ${metrics.panMaxTask}ms task`);
    assert.ok(metrics.panSettle.maxTask <= 150, `pan settle: ${metrics.panSettle.maxTask}ms task`);
    for (const [name, { elapsed, maxTask }] of Object.entries(metrics.zoom)) {
      assert.ok(elapsed <= 100 && maxTask <= 150, `${name}: ${elapsed}ms paint, ${maxTask}ms task`);
    }
    for (const [level, elapsed] of Object.entries(levels)) assert.ok(elapsed <= 250, `${level}: ${elapsed}ms paint`);
  });
}
