import assert from "node:assert/strict";
import { test } from "node:test";
import { useBrowser } from "./harness.mjs";
import { nextFrame, span } from "./timeline-helpers.mjs";

const openPage = useBrowser({
  path: "/phone-zoom-budget",
  beforeNavigate: (page) => page.route("**/phone-zoom-budget", (route) => route.fulfill({
    contentType: "text/html",
    body: '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">'
      + '<link rel="stylesheet" href="/src/timeline-browser.css">'
      + '<link rel="stylesheet" href="/demo/gallery.css"><main></main>',
  })),
});

const phone = { viewport: { width: 390, height: 844 }, hasTouch: true };
const desktop = { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5, hasTouch: false };

async function fittedCalendar(t, device = phone) {
  const page = await openPage(t, { ...device, reducedMotion: "no-preference" });
  await page.evaluate(async () => {
    const { mountProductionTimeline } = await import("/demo/production-timeline.mjs");
    window.chart = mountProductionTimeline(document.querySelector("main"), "vertical", {
      motion: { level: "full", entrance: false },
    });
    await document.fonts.ready;
  });
  const chart = page.locator(".graphiti-timeline");
  await chart.locator(".gt-axis .gt-date").first().waitFor();
  await nextFrame(page);
  await chart.locator(".gt-surface:not([data-motion])").waitFor();
  assert.equal(await chart.getAttribute("data-level"), "overview");
  return { page, chart, zoom: chart.getByRole("button", { name: "Zoom in", exact: true }),
    view: () => page.evaluate(() => window.chart.getView().domain) };
}

// Observes long tasks from the click (or wheel) until the axis has repainted, the replacement relationship
// layer is mounted and a frame has followed it, and at least 500 ms have passed.
function armSample(zoom, { secondClick = false, type = "click" } = {}) {
  return zoom.evaluate((button, [secondClick, type]) => {
    const entries = [];
    const observer = new PerformanceObserver((list) => entries.push(...list.getEntries()));
    observer.observe({ type: "longtask" });
    const root = button.closest(".graphiti-timeline");
    const oldWires = root.querySelector(".gt-calendar-wires");
    window.zoomSample = new Promise((resolve, reject) => {
      (type === "wheel" ? root : button).addEventListener(type, ({ timeStamp }) => {
        performance.mark("phone-zoom-click");
        if (secondClick) {
          // Queued ahead of the chart's preparation message, this hop lands the second click after
          // that preparation and before the render task it posts.
          const hop = new MessageChannel();
          let hops = 0;
          hop.port1.onmessage = () => {
            if (++hops < 2) hop.port2.postMessage(null);
            else {
              hop.port1.close();
              button.click();
            }
          };
          hop.port2.postMessage(null);
        }
        const timeout = setTimeout(() => {
          observer.disconnect();
          reject(new Error("Zoom did not repaint the axis and relationships within 2 s"));
        }, 2000);
        let elapsed;
        let committed;
        const finish = () => {
          clearTimeout(timeout);
          const end = performance.now();
          entries.push(...observer.takeRecords());
          observer.disconnect();
          resolve({ elapsed, committed,
            longTasks: entries.filter(({ startTime, duration }) => startTime < end && startTime + duration > timeStamp)
              .map(({ startTime, duration }) => ({ offset: startTime - timeStamp, duration })),
          });
        };
        const settle = () => {
          const wires = root.querySelector(".gt-calendar-wires");
          if (committed === undefined && wires && wires !== oldWires && wires.querySelector("[data-route-ids]")) {
            // Include the frame that renders the newly mounted relationship layer.
            requestAnimationFrame(() => {
              committed = performance.now() - timeStamp;
              setTimeout(finish, Math.max(0, 500 - committed));
            });
            return true;
          }
          return false;
        };
        const axis = root.querySelector(".gt-axis");
        const paint = new MutationObserver(() => {
          paint.disconnect();
          requestAnimationFrame(() => {
            elapsed = performance.now() - timeStamp;
            if (settle()) return;
            const routes = new MutationObserver(() => {
              if (settle()) routes.disconnect();
            });
            routes.observe(root, { childList: true, subtree: true });
          });
        });
        paint.observe(axis, { childList: true });
      }, { capture: true, once: true });
    });
  }, [secondClick, type]);
}

for (const [name, device] of [["390x844 phone", phone], ["1280x720 at 1.5x", desktop]]) {
  test(`${name} calendar click zoom has no 50 ms long task`, async (t) => {
    const trace = process.env.GRAPHITI_PHONE_ZOOM_TRACE;
    if (trace && device !== phone) return t.skip("only the phone case is traced");
    const runs = trace ? 1 : 10;
    const measurements = [];
    for (let run = 1; run <= runs; run++) {
      const { page, chart, zoom, view } = await fittedCalendar(t, device);
      const browser = page.context().browser();
      if (trace) await browser.startTracing(page, { path: trace, categories: [
        "devtools.timeline", "disabled-by-default-devtools.timeline", "blink.user_timing",
        "v8.execute", "disabled-by-default-v8.cpu_profiler",
      ] });
      const before = span(await view());
      let result;
      try {
        await armSample(zoom);
        await zoom.click();
        result = await page.evaluate(() => window.zoomSample);
        assert.ok(span(await view()) < before, "the native zoom control reduced the visible time span");
        assert.ok(await chart.locator(".gt-calendar-wires [data-route-ids]").count(), "relationships were drawn");
      } finally {
        if (trace) await browser.stopTracing();
        await page.context().close();
      }
      measurements.push(result);
      t.diagnostic(JSON.stringify({ run, ...result }));
    }
    const failures = measurements.filter(({ longTasks }) => longTasks.length);
    assert.equal(failures.length, 0, `${failures.length}/${runs} ${name} click-zoom runs reported a 50 ms long task`);
  });
}

test("a zoom click after a queued same-span pan still repaints in bounded tasks", async (t) => {
  let exercised = 0;
  for (let run = 1; run <= 5; run++) {
    const { page, zoom, view } = await fittedCalendar(t);
    // Zoom in first so the overview no longer clamps the pan.
    await zoom.click();
    await page.locator(".gt-surface:not([data-motion])").waitFor();
    await page.waitForTimeout(600);
    const before = span(await view());
    let result;
    let panned;
    try {
      await armSample(zoom);
      // The pan queues a frame and a preparation message; the click lands after that message, before the frame.
      panned = await zoom.evaluate((button) => new Promise((resolve) => requestAnimationFrame(() => {
        // Starting in a frame callback leaves a whole frame for the preparation message and the click.
        const view = window.chart.getView();
        const shift = (view.domain.end - view.domain.start) / 20;
        window.chart.setView({ ...view, domain: { start: view.domain.start - shift, end: view.domain.end - shift } });
        const domain = window.chart.getView().domain;
        let frameBetween = false;
        requestAnimationFrame(() => { frameBetween = true; });
        const hop = new MessageChannel();
        hop.port1.onmessage = () => {
          hop.port1.close();
          const exercised = !frameBetween;
          button.click();
          resolve({ exercised, changed: domain.start !== view.domain.start });
        };
        hop.port2.postMessage(null);
      })));
      assert.ok(panned.changed, "the pan changed the view before the click");
      result = await page.evaluate(() => window.zoomSample);
      assert.ok(span(await view()) < before, "the zoom applied after the pan");
    } finally {
      await page.context().close();
    }
    exercised += panned.exercised;
    t.diagnostic(JSON.stringify({ run, exercised: panned.exercised, ...result }));
    assert.deepEqual(result.longTasks, [], `run ${run} reported a 50 ms long task`);
  }
  assert.ok(exercised, "at least one click landed between the pan's preparation message and its frame");
});

test("a second phone zoom click before render keeps tasks under 50 ms", async (t) => {
  const runs = 5;
  const measurements = [];
  for (let run = 1; run <= runs; run++) {
    const { page, zoom, view } = await fittedCalendar(t);
    const before = span(await view());
    let result;
    try {
      await armSample(zoom, { secondClick: true });
      await zoom.click();
      result = await page.evaluate(() => window.zoomSample);
      // Each Zoom in step halves the span; both steps must apply.
      assert.ok(span(await view()) < before * 0.375, "both clicks zoomed the view");
    } finally {
      await page.context().close();
    }
    measurements.push(result);
    t.diagnostic(JSON.stringify({ run, ...result }));
  }
  const failures = measurements.filter(({ longTasks }) => longTasks.length);
  assert.equal(failures.length, 0, `${failures.length}/${runs} rapid phone zoom runs reported a 50 ms long task`);
});
// A point on the plot background, clear of marks, controls and lane titles.
const backgroundPoint = (chart) => chart.locator(".gt-viewport").evaluate((plot) => {
  const box = plot.getBoundingClientRect();
  for (let y = box.top + 60; y < box.bottom - 10; y += 8) {
    for (let x = box.left + 20; x < box.right - 10; x += 8) {
      const hit = document.elementFromPoint(x, y);
      if (plot.contains(hit) && hit.closest(".gt-surface") && !hit.closest("button, a, .gt-lane-title")) return { x, y };
    }
  }
});

// Each Ctrl+wheel notch on main bc214263 painted the whole calendar in one 70-90 ms task at both sizes.
// Background drag is sampled like a host's pan gate: from press through the moved frame, before release.
for (const [name, device] of [["1440x900", { viewport: { width: 1440, height: 900 }, hasTouch: false }],
  ["1227x870 at 1.5x", { viewport: { width: 1227, height: 870 }, deviceScaleFactor: 1.5, hasTouch: false }],
  ["390x844 phone", phone]]) {
  test(`${name} click, Ctrl+wheel zoom and background drag have no 50 ms long task`, async (t) => {
    const runs = 5;
    const failures = [];
    for (let run = 1; run <= runs; run++) {
      const { page, chart, zoom, view } = await fittedCalendar(t, device);
      const results = {};
      try {
        for (const type of ["click", "wheel"]) {
          const before = span(await view());
          await armSample(zoom, { type });
          if (type === "click") await zoom.click();
          else {
            const point = await backgroundPoint(chart);
            assert.ok(point, "a plot background point for the wheel");
            await page.mouse.move(point.x, point.y);
            await page.keyboard.down("Control");
            await page.mouse.wheel(0, -40);
            await page.keyboard.up("Control");
          }
          results[type] = await page.evaluate(() => window.zoomSample);
          assert.ok(span(await view()) < before, `${type} zoomed in`);
          await chart.locator(".gt-surface:not([data-motion])").waitFor();
        }
        const point = await backgroundPoint(chart);
        assert.ok(point, "a plot background point for the drag");
        const before = await view();
        const start = await page.evaluate(() => {
          window.dragTasks = [];
          window.dragObserver = new PerformanceObserver((list) => window.dragTasks.push(...list.getEntries()));
          window.dragObserver.observe({ type: "longtask" });
          return performance.now();
        });
        await page.mouse.move(point.x, point.y);
        await page.mouse.down();
        for (let step = 1; step <= 12; step++) await page.mouse.move(point.x, point.y + step * 10);
        await nextFrame(page);
        results.drag = await page.evaluate((start) => {
          const end = performance.now();
          window.dragTasks.push(...window.dragObserver.takeRecords());
          window.dragObserver.disconnect();
          return { longTasks: window.dragTasks.filter(({ startTime, duration }) => startTime < end && startTime + duration > start)
            .map(({ startTime, duration }) => ({ offset: startTime - start, duration })) };
        }, start);
        await page.mouse.up();
        await page.waitForFunction(() => !document.querySelector(".gt-surface.is-panning, .gt-surface.is-gliding"));
        assert.notEqual((await view()).start, before.start, "the background drag panned time");
      } finally {
        await page.context().close();
      }
      t.diagnostic(JSON.stringify({ run, ...results }));
      for (const [type, { longTasks }] of Object.entries(results)) {
        if (longTasks.length) failures.push(`run ${run} ${type}: ${JSON.stringify(longTasks)}`);
      }
    }
    assert.deepEqual(failures, [], `${name} zoom and drag steps reported a 50 ms long task`);
  });
}

// Chromium holds posted tasks for a frame after discrete input (the zoom click, or releasing Ctrl right after a
// Ctrl+wheel notch). A step zoom is prepared while its input is handled, so the first posted task after the input
// already renders the new axis; preparing in a posted task of its own left the render for a later frame.
test("a vertical step zoom renders in the first task after its click or Ctrl+wheel input", async (t) => {
  const { page, chart, zoom, view } = await fittedCalendar(t, desktop);
  try {
    for (const type of ["click", "wheel"]) {
      const before = span(await view());
      await page.evaluate((type) => {
        const axis = document.querySelector(".graphiti-timeline .gt-axis");
        window.stepProbe = new Promise((resolve) => {
          let repainted = false;
          const paint = new MutationObserver(() => {
            repainted = true;
            paint.disconnect();
          });
          paint.observe(axis, { childList: true });
          // Bubbling to the window, this listener runs after the chart has handled the input.
          addEventListener(type, () => {
            const probe = new MessageChannel();
            probe.port1.onmessage = () => {
              probe.port1.close();
              paint.disconnect();
              resolve(repainted);
            };
            probe.port2.postMessage(null);
          }, { once: true });
        });
      }, type);
      if (type === "click") await zoom.click();
      else {
        const point = await backgroundPoint(chart);
        assert.ok(point, "a plot background point for the wheel");
        await page.mouse.move(point.x, point.y);
        await page.keyboard.down("Control");
        await page.mouse.wheel(0, -40);
        await page.keyboard.up("Control");
      }
      assert.equal(await page.evaluate(() => window.stepProbe), true, `${type} zoom rendered before the next posted task`);
      assert.ok(span(await view()) < before, `${type} zoomed in`);
      await chart.locator(".gt-surface:not([data-motion])").waitFor();
    }
  } finally {
    await page.context().close();
  }
});
