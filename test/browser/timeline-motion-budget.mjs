import assert from "node:assert/strict";
import { appendFileSync } from "node:fs";
import { cpus, platform } from "node:os";
import { test } from "node:test";
import { useBrowser } from "./harness.mjs";
import { nextFrame, pageFor } from "./timeline-helpers.mjs";

const playbackPage = useBrowser({
  path: "/playback-budget",
  beforeNavigate: (page) => page.route("**/playback-budget", (route) => route.fulfill({
    contentType: "text/html",
    body: '<!doctype html><link rel="stylesheet" href="/src/timeline-browser.css">'
      + '<link rel="stylesheet" href="/demo/gallery.css"><main></main>',
  })),
});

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
  test(`P0-11: production timeline selection budget (${orientation})`, async (t) => {
    const page = await playbackPage(t, { viewport: { width: 1440, height: 900 }, reducedMotion: "no-preference" });
    const fixture = await page.evaluate(async (orientation) => {
      const { mountProductionTimeline, observatoryDomain, productionScale } = await import("/demo/production-timeline.mjs");
      window.mountSelectionBudget = (groups) => {
        window.selectionBudgetChart?.destroy();
        const chart = window.selectionBudgetChart = mountProductionTimeline(document.querySelector("main"), orientation, {
          motion: { level: "full", transitions: false, trace: false },
          // The unchanged Decades fixture has no co-dated card groups. Probe the
          // group control separately via the existing editorial presentation option.
          ...(groups ? { curatedGroups: [{ title: "District 5 stations", members: ["district-4-4", "district-4-5"] }] } : {}),
        });
        chart.setView({ ...chart.getView(), domain: observatoryDomain(38) });
      };
      window.mountSelectionBudget(false);
      return productionScale;
    }, orientation);
    assert.equal(fixture.records, 109);
    const sampleSelection = (actions) => page.evaluate(async (actions) => {
      const chart = window.selectionBudgetChart;
      if (chart.getLevel() !== "decades") throw new Error("Expected the Decades window");
      const windows = [], tasks = [];
      const observer = new PerformanceObserver((list) => tasks.push(...list.getEntries()));
      observer.observe({ type: "longtask" });
      for (const [kind, id] of actions) {
        const key = JSON.stringify([kind, id]);
        const selector = kind === "group" ? "button.gt-group-label[data-gt-action]"
          : `button[data-gt-action="${CSS.escape(key)}"]:not(.gt-hit)`;
        const overflow = document.querySelector(".gt-route-overflow");
        const control = document.querySelector(`.gt-surface ${selector}`) ?? overflow.querySelector(selector);
        if (!control) throw new Error(`Missing selection control: ${kind} ${id ?? ""}`);
        if (overflow.contains(control)) overflow.open = true;
        control.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
        for (let frame = 0; frame < 3; frame++) await new Promise(requestAnimationFrame);
        windows.push(await new Promise((resolve) => requestAnimationFrame(() => {
          const start = performance.now();
          control.click();
          let frames = 0;
          function tick() {
            if (++frames < 12) requestAnimationFrame(tick);
            else {
              const end = performance.now();
              const selected = document.querySelector(`.gt-surface ${selector}[aria-pressed="true"]`) ??
                overflow.querySelector(`${selector}[aria-pressed="true"]`);
              const inspector = document.querySelector(".gt-inspector:not([hidden])");
              resolve({ kind, start, end, applied: Boolean(selected && inspector &&
                (kind === "group" || chart.getView().selection?.id === id)) });
            }
          }
          requestAnimationFrame(tick);
        })));
      }
      await new Promise((resolve) => setTimeout(resolve, 0));
      tasks.push(...observer.takeRecords());
      observer.disconnect();
      return windows.map(({ start, end, ...sample }) => ({ ...sample,
        maxTask: Math.max(0, ...tasks.filter((task) =>
          task.startTime < end && task.startTime + task.duration > start).map((task) => task.duration)) }));
    }, actions);
    await nextFrame(page);
    const samples = await sampleSelection(Array.from({ length: 6 }, (_, lane) =>
      [["node", `district-${lane}-5`], ["edge", `transfer-${lane}-4`]]).flat());
    const metrics = { orientation, chromium: page.context().browser().version(), fixture, viewport: "1440x900",
      environment: { platform: platform(), cpu: cpus()[0]?.model } };
    t.diagnostic(JSON.stringify({ ...metrics, samples }));
    await page.evaluate(() => window.mountSelectionBudget(true));
    await nextFrame(page);
    const groups = await sampleSelection([["group"]]);
    t.diagnostic(JSON.stringify({ orientation, groups }));
    samples.push(...groups);
    assert.ok(samples.every(({ applied }) => applied), "Expected all selection actions to take effect");
    const maxTask = Math.max(...samples.map((sample) => sample.maxTask));
    assert.ok(maxTask <= 50, `selection: ${maxTask}ms longest task (must be <=50ms)`);
  });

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

  test(`M1: production timeline playback budget (${orientation})`, async (t) => {
    const page = await playbackPage(t, { viewport: { width: 1440, height: 900 }, reducedMotion: "no-preference" });
    await page.evaluate(async (orientation) => {
      const { mountProductionTimeline, observatoryDomain } = await import("/demo/production-timeline.mjs");
      const host = document.querySelector("main");
      window.playbackBudgetChart = mountProductionTimeline(host, orientation, {
        motion: { playback: true, level: "full", transitions: false },
      });
      window.playbackBudgetDomain = observatoryDomain;
    }, orientation);
    const measurements = [];
    for (const [level, years] of [["overview", 90], ["decades", 38], ["years", 12], ["months", 2]]) {
      const actual = await page.evaluate((years) => {
        const chart = window.playbackBudgetChart;
        chart.setView({ ...chart.getView(), domain: window.playbackBudgetDomain(years) });
        return chart.getLevel();
      }, years);
      assert.equal(actual, level);
      await nextFrame(page);
      const sample = await page.evaluate(async () => {
        const chart = window.playbackBudgetChart;
        const panel = document.querySelector(".gt-playback");
        const cursor = document.querySelector(".gt-playback-cursor");
        const speed = panel.querySelector("select");
        speed.value = "4";
        speed.dispatchEvent(new Event("change"));
        const tasks = [];
        const observer = new PerformanceObserver((list) => tasks.push(...list.getEntries()));
        observer.observe({ type: "longtask" });
        const frames = [];
        const start = performance.now();
        if (!chart.playback.play()) throw new Error("Playback did not start");
        let last = start, positions = new Set();
        const end = await new Promise((resolve, reject) => {
          function sample(now) {
            frames.push(now - last);
            last = now;
            if (!cursor.hidden) positions.add(cursor.style.transform);
            if (cursor.hidden) {
              requestAnimationFrame((end) => { frames.push(end - now); resolve(end); });
            } else if (now - start > 4500) reject(new Error("Playback did not finish in time"));
            else requestAnimationFrame(sample);
          }
          requestAnimationFrame(sample);
        });
        await new Promise((resolve) => setTimeout(resolve, 0));
        tasks.push(...observer.takeRecords());
        observer.disconnect();
        return { frames, positions: positions.size, maxTask: Math.max(0, ...tasks
          .filter((task) => task.startTime < end && task.startTime + task.duration > start).map((task) => task.duration)) };
      });
      const { frames, maxTask, positions } = sample;
      assert.ok(positions >= 20, `${level}: expected continuous playback, got ${positions} cursor positions`);
      frames.sort((a, b) => a - b);
      measurements.push({ level, frameP95: frames[Math.ceil(frames.length * .95) - 1], maxTask, frames: frames.length });
    }
    const metrics = { orientation, chromium: page.context().browser().version(), viewport: "1440x900",
      environment: { platform: platform(), cpu: cpus()[0]?.model }, measurements };
    t.diagnostic(JSON.stringify(metrics));
    if (process.env.GITHUB_STEP_SUMMARY) {
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\n\`\`\`json\n${JSON.stringify(metrics, null, 2)}\n\`\`\`\n`);
    }
    for (const { level, frameP95, maxTask } of measurements) {
      assert.ok(maxTask <= 50 && frameP95 < 20, `${level}: ${frameP95}ms p95 frame, ${maxTask}ms longest task`);
    }
  });
}

// M8: sample frames and long tasks from the start of a flick until its glide has rested for 10 frames.
// A timeline glide ends by committing the resting view, the same repaint a plain drag release runs; that
// task and the frame containing it are reported separately as `commit` when `surface` is given.
async function flickAndRest(page, from, by, moving, surface) {
  await page.mouse.move(from.x, from.y);
  await page.evaluate(([moving, surface]) => {
    const state = window.glideSample = { frames: [], tasks: [], start: performance.now(),
      moving: new Function(`return (${moving})`) };
    state.observer = new PerformanceObserver((list) => state.tasks.push(...list.getEntries()));
    state.observer.observe({ type: "longtask" });
    if (surface) {
      const node = document.querySelector(surface);
      state.classes = new MutationObserver(() => {
        if (state.gliding && !node.classList.contains("is-gliding")) state.commitAt ??= performance.now();
        state.gliding = node.classList.contains("is-gliding");
      });
      state.classes.observe(node, { attributes: true, attributeFilter: ["class"] });
    }
    let last = performance.now();
    const tick = (now) => {
      state.frames.push([now, now - last]);
      last = now;
      state.frame = requestAnimationFrame(tick);
    };
    state.frame = requestAnimationFrame(tick);
  }, [moving, surface]);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) {
    await page.mouse.move(from.x + by.x * i / 8, from.y + by.y * i / 8);
    await page.evaluate(() => new Promise(requestAnimationFrame));
  }
  await page.mouse.up();
  return page.evaluate(async () => {
    const state = window.glideSample;
    let sawGlide = false, still = 0;
    const released = performance.now();
    while (still < 10 && performance.now() - released < 5000) {
      await new Promise(requestAnimationFrame);
      if (state.moving()) {
        sawGlide = true;
        still = 0;
      } else still++;
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
    cancelAnimationFrame(state.frame);
    state.classes?.disconnect();
    state.tasks.push(...state.observer.takeRecords());
    state.observer.disconnect();
    const at = state.commitAt ?? Infinity;
    const commitTask = ({ startTime, duration }) => startTime <= at && at <= startTime + duration;
    // The frame interval that contains the commit is the first one ending after it.
    const commitFrame = state.frames.findIndex(([now]) => now >= at);
    const frames = state.frames.slice(1).filter((_, i) => i + 1 !== commitFrame).map(([, gap]) => gap).sort((a, b) => a - b);
    const tasks = state.tasks.filter((task) => task.startTime >= state.start);
    return { sawGlide, glideMs: Math.round(performance.now() - released), frames: frames.length,
      frameP95: frames[Math.ceil(frames.length * .95) - 1],
      maxTask: Math.max(0, ...tasks.filter((task) => !commitTask(task)).map((task) => task.duration)),
      ...(Number.isFinite(at) ? { commit: { maxTask: Math.max(0, ...tasks.filter(commitTask).map((task) => task.duration)),
        frame: commitFrame > 0 ? state.frames[commitFrame][1] : null } } : {}) };
  });
}
function recordGlideBudget(t, chart, sample, extra = {}) {
  const metrics = { chart, ...extra, ...sample, environment: { platform: platform(), cpu: cpus()[0]?.model } };
  t.diagnostic(JSON.stringify(metrics));
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\n\`\`\`json\n${JSON.stringify(metrics, null, 2)}\n\`\`\`\n`);
  }
  assert.ok(sample.sawGlide, `${chart}: the flick must start a real glide`);
  assert.ok(sample.maxTask <= 50 && sample.frameP95 < 20,
    `${chart} glide: ${sample.frameP95}ms p95 frame (must be <20ms), ${sample.maxTask}ms longest task (must be <=50ms)`);
  // The resting repaint is the pan-release layout Scenario N gates; it must not exceed that limit.
  if (sample.commit) assert.ok(sample.commit.maxTask <= 150, `${chart} commit: ${sample.commit.maxTask}ms task`);
}

for (const orientation of ["horizontal", "vertical"]) {
  test(`M8: production timeline glide budget (${orientation})`, async (t) => {
    const page = await pageFor(t, { viewport: { width: 1440, height: 900 }, reducedMotion: "no-preference" });
    await page.evaluate(async (orientation) => {
      const { mountProductionTimeline, observatoryDomain } = await import("/demo/production-timeline.mjs");
      const host = document.createElement("main");
      host.id = "motion-budget";
      document.body.replaceChildren(host);
      window.motionBudgetChart = mountProductionTimeline(host, orientation, { motion: { level: "full" } });
      window.motionBudgetChart.setView({ ...window.motionBudgetChart.getView(), domain: observatoryDomain(38) });
    }, orientation);
    await nextFrame(page);
    await page.waitForTimeout(300);
    const box = await page.locator("#motion-budget .gt-viewport").boundingBox();
    const vertical = orientation === "vertical";
    const from = { x: box.x + box.width * (vertical ? .5 : .3), y: box.y + (vertical ? Math.min(box.height, 900 - box.y) * .3 : 40) };
    const surface = "#motion-budget .gt-surface";
    const sample = await flickAndRest(page, from, vertical ? { x: 0, y: 220 } : { x: 220, y: 0 },
      `document.querySelector(${JSON.stringify(surface)}).classList.contains("is-gliding")`, surface);
    assert.ok(sample.commit, "the glide commits its resting view");
    recordGlideBudget(t, `timeline-${orientation}`, sample, { viewport: "1440x900", records: 109 });
  });
}

test("M8: largest network demo glide budget", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 }, reducedMotion: "no-preference" });
  const map = page.locator("#recency-map .gn-map");
  await map.scrollIntoViewIfNeeded();
  await page.evaluate(() => {
    const scene = document.querySelector("#recency-map .gn-map svg > g");
    let last = scene.getAttribute("transform");
    window.networkMoving = () => {
      const now = scene.getAttribute("transform");
      const moving = now !== last;
      last = now;
      return moving;
    };
  });
  const box = await map.boundingBox();
  const sample = await flickAndRest(page, { x: box.x + box.width * .7, y: box.y + box.height * .5 }, { x: -200, y: 0 },
    "window.networkMoving()");
  recordGlideBudget(t, "network-recency", sample, { nodes: 110 });
});

const openGlobe = useBrowser({
  path: "/globe",
  pageOptions: { viewport: { width: 1440, height: 900 }, reducedMotion: "no-preference" },
  beforeNavigate: (page) => page.addInitScript(() => {
    const clear = CanvasRenderingContext2D.prototype.clearRect;
    window.globeDraws = 0;
    CanvasRenderingContext2D.prototype.clearRect = function (...args) {
      window.globeDraws++;
      return clear.apply(this, args);
    };
  }),
});

test("M8: globe demo glide budget", async (t) => {
  const page = await openGlobe(t);
  const canvas = page.locator("#globe canvas:not(.graphiti-globe-entrance)");
  await canvas.waitFor();
  await page.evaluate(() => {
    let last = window.globeDraws;
    window.globeMoving = () => {
      const moving = window.globeDraws !== last;
      last = window.globeDraws;
      return moving;
    };
  });
  const box = await canvas.boundingBox();
  const sample = await flickAndRest(page, { x: box.x + box.width * .65, y: box.y + box.height * .5 }, { x: -200, y: 0 },
    "window.globeMoving()");
  recordGlideBudget(t, "globe-gallery", sample);
});