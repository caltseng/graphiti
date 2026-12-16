import assert from "node:assert/strict";
import { appendFileSync } from "node:fs";
import { cpus, platform } from "node:os";
import { test } from "node:test";
import { nextFrame, pageFor } from "./timeline-helpers.mjs";

// Reuse for later motion stages on the same production workload.
export async function sampleTimelineMotion(page, steps) {
  return page.evaluate(async (steps) => {
    const surface = document.querySelector("#motion-budget .gt-surface");
    const tasks = [];
    const collect = (entries) => tasks.push(...entries);
    const observer = new PerformanceObserver((list) => collect(list.getEntries()));
    observer.observe({ type: "longtask" });
    const sample = ([level, years]) => new Promise((resolve) => {
      requestAnimationFrame((start) => {
        const chart = window.motionBudgetChart;
        const extent = years * 365.2425;
        const center = Date.UTC(1970, 0, 1) / 86_400_000;
        chart.setView({ ...chart.getView(), domain: { start: center - extent / 2, end: center + extent / 2 } });
        const frames = [];
        let last = start, sawMotion = false;
        function tick(now) {
          frames.push(now - last);
          last = now;
          const active = surface.hasAttribute("data-motion");
          sawMotion ||= active;
          if (!active && sawMotion) {
            // Include the task and frame interval that actually painted cleanup.
            requestAnimationFrame((end) => {
              frames.push(end - now);
              resolve({ level, actual: chart.getLevel(), start, end, sawMotion, active, frames });
            });
          } else if (now - start > 1000) {
            resolve({ level, actual: chart.getLevel(), start, end: now, sawMotion, active, frames });
          } else requestAnimationFrame(tick);
        }
        requestAnimationFrame(tick);
      });
    });
    const windows = [];
    for (const step of steps) windows.push(await sample(step));
    // Long-task delivery can lag the rAF ending the last sample.
    await new Promise((resolve) => setTimeout(resolve, 0));
    collect(observer.takeRecords());
    observer.disconnect();
    return windows.map(({ start, end, ...sample }) => ({
      ...sample,
      maxTask: Math.max(0, ...tasks.filter((task) =>
        task.startTime < end && task.startTime + task.duration > start).map((task) => task.duration)),
    }));
  }, steps);
}

test("M0: the budget sampler includes a long task on the completion frame", async (t) => {
  const page = await pageFor(t);
  await page.evaluate(() => {
    const host = document.createElement("main");
    host.id = "motion-budget";
    const surface = document.createElement("div");
    surface.className = "gt-surface";
    host.append(surface);
    document.body.replaceChildren(host);
    window.motionBudgetChart = {
      getView: () => ({}),
      getLevel: () => "decades",
      setView() {
        surface.setAttribute("data-motion", "");
        requestAnimationFrame(() => requestAnimationFrame(() => {
          surface.removeAttribute("data-motion");
          const deadline = performance.now() + 65;
          while (performance.now() < deadline) { /* Simulate expensive transition cleanup. */ }
        }));
      },
    };
  });
  const [sample] = await sampleTimelineMotion(page, [["decades", 38]]);
  assert.ok(sample.sawMotion && !sample.active);
  assert.ok(sample.maxTask >= 60, `completion task was excluded: ${sample.maxTask} ms`);
  // The probe is active on the first frame and clears on the second.
  // The third interval confirms sampling continued past cleanup.
  assert.equal(sample.frames.length, 3);
});

for (const orientation of ["horizontal", "vertical"]) {
  test(`M0: production timeline motion budget (${orientation})`, async (t) => {
    const page = await pageFor(t, { viewport: { width: 1440, height: 900 }, reducedMotion: "no-preference" });
    const fixture = await page.evaluate(async (orientation) => {
      const { mountProductionTimeline, productionScale } = await import("/demo/production-timeline.mjs");
      const host = document.createElement("main");
      host.id = "motion-budget";
      document.body.replaceChildren(host);
      window.motionBudgetChart = mountProductionTimeline(host, orientation, { motion: { level: "full" } });
      return productionScale;
    }, orientation);
    assert.deepEqual(fixture, { lanes: 18, records: 109, relationships: 90, events: 40,
      start: "1000-01-01", end: "2025-12-31" });
    await nextFrame(page);
    // Keep the zoom workload matched to its pre-entrance baseline; chart-appearance.mjs gates the entrance itself.
    await page.waitForFunction(() =>
      !document.querySelector("#motion-budget [data-graphiti-entrance-pending]") &&
      !document.querySelector("#motion-budget").getAnimations({ subtree: true }).length);
    const samples = await sampleTimelineMotion(page,
      [["decades", 38], ["years", 12], ["months", 2], ["years", 12], ["decades", 38], ["overview", 90]]);
    const frames = samples.flatMap(({ frames }) => frames).sort((a, b) => a - b);
    const frameP95 = frames[Math.ceil(frames.length * .95) - 1];
    const maxTask = Math.max(...samples.map((sample) => sample.maxTask));
    const metrics = { orientation, chromium: page.context().browser().version(), viewport: "1440x900", fixture,
      environment: { platform: platform(), cpu: cpus()[0]?.model }, frameP95, maxTask, frames: frames.length,
      transitions: samples.map(({ level, maxTask, frames }) => ({ level, maxTask, maxFrame: Math.max(...frames) })) };
    t.diagnostic(JSON.stringify(metrics));
    if (process.env.GITHUB_STEP_SUMMARY) {
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\n\`\`\`json\n${JSON.stringify(metrics, null, 2)}\n\`\`\`\n`);
    }
    for (const { level, actual, sawMotion, active, frames } of samples) {
      assert.equal(actual, level);
      assert.ok(sawMotion && !active && frames.length >= 5, `${level} must start and finish a real transition`);
    }
    // Temporary M0 ceilings; see docs/spec/motion-requirements.md for the restoration targets.
    assert.ok(maxTask <= 75 && frameP95 < 34,
      `motion: ${frameP95}ms p95 frame (must be <34ms), ${maxTask}ms longest task (must be <=75ms)`);
  });
}
