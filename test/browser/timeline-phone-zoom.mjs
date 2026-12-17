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

test("phone calendar click zoom has no 50 ms long task", async (t) => {
  const trace = process.env.GRAPHITI_PHONE_ZOOM_TRACE;
  const runs = trace ? 1 : 10;
  const measurements = [];
  for (let run = 1; run <= runs; run++) {
    const page = await openPage(t, { viewport: { width: 390, height: 844 }, hasTouch: true,
      reducedMotion: "no-preference" });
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
    const zoom = chart.getByRole("button", { name: "Zoom in", exact: true });
    const view = () => page.evaluate(() => window.chart.getView().domain);
    const browser = page.context().browser();
    if (trace) await browser.startTracing(page, { path: trace, categories: [
      "devtools.timeline", "disabled-by-default-devtools.timeline", "blink.user_timing",
      "v8.execute", "disabled-by-default-v8.cpu_profiler",
    ] });
    assert.equal(await chart.getAttribute("data-level"), "overview");
    const before = span(await view());
    let result;
    try {
      await zoom.evaluate((button) => {
        const entries = [];
        const observer = new PerformanceObserver((list) => entries.push(...list.getEntries()));
        observer.observe({ type: "longtask" });
        window.zoomSample = new Promise((resolve, reject) => {
          button.addEventListener("click", ({ timeStamp }) => {
            performance.mark("phone-zoom-click");
            const axis = button.closest(".graphiti-timeline").querySelector(".gt-axis");
            const timeout = setTimeout(() => reject(new Error("Zoom did not repaint the date axis")), 2000);
            const paint = new MutationObserver(() => {
              paint.disconnect();
              requestAnimationFrame(() => {
                clearTimeout(timeout);
                const elapsed = performance.now() - timeStamp;
                // Include deferred relationship paint and rendering, not only the first axis frame.
                setTimeout(() => {
                  const end = performance.now();
                  entries.push(...observer.takeRecords());
                  observer.disconnect();
                  resolve({ elapsed,
                    longTasks: entries.filter(({ startTime, duration }) => startTime < end && startTime + duration > timeStamp)
                      .map(({ startTime, duration }) => ({ offset: startTime - timeStamp, duration })),
                  });
                }, Math.max(0, 500 - elapsed));
              });
            });
            paint.observe(axis, { childList: true });
          }, { capture: true, once: true });
        });
      });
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
  assert.equal(failures.length, 0, `${failures.length}/${runs} phone click-zoom runs reported a 50 ms long task`);
});
