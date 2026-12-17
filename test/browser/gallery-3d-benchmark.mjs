import assert from "node:assert/strict";
import { once } from "node:events";
import { arch, cpus, platform, release, totalmem } from "node:os";
import { chromium } from "playwright";
import { createDemoServer } from "../../demo/server.mjs";

// Matched 2D/3D gallery measurements for the interactive 3D release targets in
// docs/spec/interactive-3d-requirements.md. Observations, not pass/fail gates:
// the script fails only when an interaction does not take effect.
// GRAPHITI_BENCHMARK=quick (pull requests) keeps every effect check with one short sample.
const quick = process.env.GRAPHITI_BENCHMARK === "quick";
const viewport = { width: 1280, height: 900 };
const targets = { frameP95Ms: 33, selectionP95Ms: 100, coldSwitchMs: 1000 };
const coldSamples = quick ? 1 : 5;
const runs = quick ? 1 : 3;
const runMs = Number(process.env.GRAPHITI_RUN_MS ?? (quick ? 1000 : 10_000));
const selections = quick ? 2 : 20;

const pieSelected = "(() => { const text = document.querySelector('#sample-detail')?.textContent; "
  + "return Object.keys(window.pieLabels).find((id) => text?.startsWith(`${window.pieLabels[id]}:`)); })()";
const timeline = (index, id, group, records) => ({
  id, chart: "timeline", records, group,
  button: `.mode-switch[aria-label="${group}"] button:last-child`, stage: `#${id}-3d .gt3d-stage`,
  handle: `window.graphitiTimelines[${index}].spatial`, reset: "Fit timeline", root: `#${id}-3d`,
  selected: `window.graphitiTimelines[${index}].spatial.getView().selection?.id`,
  flat: {
    surface: `#${id} .gt-surface`, zoom: `#${id} [aria-label="Zoom in"]`,
    changed: `JSON.stringify(window.graphitiTimelines[${index}].flat.getView().domain)`,
    select: (n) => ({ locator: `#${id} .gt-labels .gt-node-label:visible`, nth: n % 2 }),
    selected: `window.graphitiTimelines[${index}].flat.getView().selection?.id`, kind: "label click",
  },
});
const network = (index, id, records, picks) => ({
  id, chart: "network", records, button: `#${id} .gn-mode button:last-child`, stage: `#${id} .gn-spatial-stage`,
  handle: `window.graphitiNetworks[${index}].view`, reset: "Reset 3D", root: `#${id}`, picks: picks.map((p) => ({ kind: "node", id: p })),
  selected: `window.graphitiNetworks[${index}].view.getState().selection?.id`,
  flat: {
    surface: `#${id} .gn-map`, changed: `document.querySelector("#${id} .gn-map svg > g").getAttribute("transform")`,
    select: (n) => ({ locator: `#${id} [data-network-node="${picks[n % 2]}"] :is(rect, circle, path)`, nth: 0 }),
    selected: `window.graphitiNetworks[${index}].view.getState().selection?.id`, kind: "mark click",
  },
});
const pie = (id, solid) => ({
  id, chart: "pie", records: "sampleInventory fixture, root level", solid, button: "#sample-3d",
  stage: "#sample-inventory .gp3d-stage", handle: "window.graphitiPie", reset: "Reset camera", root: "#sample-inventory",
  picks: ["site-1", "site-2"], selected: pieSelected,
  flat: {
    select: (n) => ({ locator: `#sample-inventory .gp-row-action[data-gp-id="site-${1 + n % 2}"]`, nth: 0 }),
    selected: pieSelected, kind: "list activation",
  },
});
const workloads = [
  { ...timeline(0, "station-log", "Station log timeline view", "stationLog fixture"),
    picks: [{ kind: "node", id: "buoy" }, { kind: "node", id: "shoal" }] },
  { ...timeline(1, "long-view", "Long view timeline view", "longView fixture"),
    picks: [{ kind: "node", id: "watch" }, { kind: "node", id: "bell" }] },
  pie("sample-donut", false),
  pie("sample-solid", true),
  network(0, "frequency-map", "frequency fixture", ["station", "mira-north"]),
  network(1, "recency-map", "recency fixture", ["relay-01", "relay-31"]),
];

const instrument = () => {
  const draws = new Map();
  const proto = WebGL2RenderingContext.prototype;
  const drawArrays = proto.drawArrays;
  proto.drawArrays = function (...args) {
    draws.set(this.canvas, (draws.get(this.canvas) ?? 0) + 1);
    return drawArrays.apply(this, args);
  };
  window.drawsOn = (canvas) => draws.get(canvas) ?? 0;
  window.allDraws = () => [...draws.values()].reduce((sum, n) => sum + n, 0);
  addEventListener("pointerdown", (event) => { window.lastPointerDown = event.timeStamp; }, { capture: true });
  window.pointerLog = [];
  for (const type of ["pointerdown", "pointermove", "pointerup", "pointercancel", "pointerleave", "lostpointercapture"]) {
    addEventListener(type, (event) => {
      const last = window.pointerLog.at(-1);
      const entry = `${type}#${event.pointerId}@${event.target?.tagName ?? "?"}.${event.target?.className ?? ""}/b${event.buttons}`;
      if (last?.entry === entry) last.count++;
      else if (window.pointerLog.length < 12) window.pointerLog.push({ entry, count: 1 });
    }, { capture: true });
  }
};

const stats = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (p) => sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * p) - 1)];
  const round = (n) => Number(n.toFixed(1));
  return { n: values.length, median: round(at(.5)), p95: round(at(.95)), max: round(sorted.at(-1)) };
};

const server = createDemoServer().listen(0, "127.0.0.1");
let browser;
try {
  await once(server, "listening");
  const origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1, reducedMotion: "reduce" });
  await page.addInitScript(instrument);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const evaluate = (expression) => page.evaluate((expression) => new Function(`return ${expression}`)(), expression);
  const frames = () => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const load = async () => {
    await page.goto(origin);
    await page.locator("#recency-map .gn-map svg").waitFor();
    await page.evaluate(async () => {
      const { sampleInventory } = await import("/demo/pie-fixtures.mjs");
      window.pieLabels = Object.fromEntries(sampleInventory.records.map(({ id, label }) => [id, label]));
    });
  };

  async function pointOn(selector, accept) {
    const target = page.locator(selector);
    await target.scrollIntoViewIfNeeded();
    const box = await target.boundingBox();
    for (const fy of [.5, .4, .6, .3, .7, .2, .8]) {
      for (const fx of [.5, .4, .6, .3, .7, .2, .8]) {
        const point = { x: box.x + box.width * fx, y: box.y + box.height * fy };
        if (await page.evaluate(new Function("point", `const hit = document.elementFromPoint(point.x, point.y);
          return Boolean(hit) && (${accept})(hit);`), point)) return { point, box };
      }
    }
    throw new Error(`No usable drag point on ${selector}`);
  }

  // Drives a real mouse drag back and forth for runMs while recording every animation frame.
  async function dragRun(selector, accept, canvas) {
    const { point, box } = await pointOn(selector, accept);
    const amplitude = Math.min(140, box.width * .25);
    await page.evaluate((canvas) => {
      const record = { times: [], longTasks: 0, stop: false, canvas: canvas ? document.querySelector(canvas) : null };
      record.draws = record.canvas ? window.drawsOn(record.canvas) : 0;
      record.allDraws = window.allDraws();
      record.observer = new PerformanceObserver((list) => { record.longTasks += list.getEntries().length; });
      record.observer.observe({ type: "longtask" });
      const tick = (time) => {
        record.times.push(time);
        if (!record.stop) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      window.recording = record;
      window.pointerLog.length = 0;
    }, canvas);
    await page.mouse.move(point.x, point.y);
    await page.mouse.down();
    // Small first steps cross the 5px drag threshold on the canvas, as a real mouse does,
    // before the large oscillation can pass over overlay labels.
    await page.mouse.move(point.x + amplitude * Math.sin(.35), point.y + amplitude * .25 * Math.sin(.245), { steps: 8 });
    const start = Date.now();
    let phase = .35;
    while (Date.now() - start < runMs) {
      phase += .35;
      await page.mouse.move(point.x + amplitude * Math.sin(phase), point.y + amplitude * .25 * Math.sin(phase * .7));
    }
    await page.mouse.up();
    return page.evaluate(() => {
      const record = window.recording;
      record.stop = true;
      record.observer.disconnect();
      const intervals = record.times.slice(1).map((time, i) => time - record.times[i]);
      return { intervals, longTasks: record.longTasks,
        draws: record.canvas ? window.drawsOn(record.canvas) - record.draws : null, allDraws: window.allDraws() - record.allDraws,
        pointers: window.pointerLog.map(({ entry, count }) => `${entry}x${count}`).join(" ") };
    });
  }

  async function select(locate, before, expression, id) {
    await page.evaluate(() => { window.lastPointerDown = undefined; });
    await locate();
    return page.evaluate(async ({ expression, id, before }) => {
      const read = new Function(`return ${expression}`);
      const done = () => id === undefined ? read() !== before && read() !== undefined : read() === id;
      for (let i = 0; !done(); i++) {
        if (i > 120) throw new Error(`Selection did not change: ${expression}`);
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      await new Promise((resolve) => requestAnimationFrame(resolve));
      if (window.lastPointerDown === undefined) throw new Error("No pointerdown recorded");
      return performance.now() - window.lastPointerDown;
    }, { expression, id, before });
  }

  const results = [];
  const problems = [];
  for (const workload of workloads) {
    const result = { id: workload.id, chart: workload.chart, records: workload.records };
    results.push(result);
    try {
      const cold = [];
      for (let i = 0; i < coldSamples; i++) {
        await load();
        if (workload.solid) await page.locator("#sample-variant").click();
        await page.locator(workload.button).scrollIntoViewIfNeeded();
        cold.push(await page.evaluate(async ({ button, stage }) => {
          const control = document.querySelector(button);
          const start = performance.now();
          control.click();
          for (let i = 0; ; i++) {
            const canvas = document.querySelector(`${stage} canvas`);
            if (canvas && window.drawsOn(canvas) > 0) break;
            if (i > 600) throw new Error(`No first 3D frame for ${stage}`);
            await new Promise((resolve) => requestAnimationFrame(resolve));
          }
          await new Promise((resolve) => requestAnimationFrame(resolve));
          return performance.now() - start;
        }, { button: workload.button, stage: workload.stage }));
      }
      result.coldSwitchMs = stats(cold);

      const canvas = `${workload.stage} canvas`;
      const occlusion = await page.evaluate(async ({ chart, canvas, solid }) => {
        const { createSpatialRenderer, prepareMeshes } = await import("/dist/spatial-renderer.js");
        const { fitCamera, frameCamera, orbit, project } = await import("/dist/spatial-camera.js");
        const rect = document.querySelector(canvas).getBoundingClientRect();
        const size = { width: rect.width, height: rect.height };
        const unwrap = (result) => {
          if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
          return result.value;
        };
        let scene, marks, camera;
        if (chart === "timeline") {
          const { buildTimelineScene, fitTimelineFocus, timelineMarkId } = await import("/dist/timeline-scene.js");
          const { createTimeline } = await import("/dist/timeline.js");
          const fixtures = await import("/demo/fixtures.mjs");
          const data = canvas.includes("station-log") ? fixtures.stationLog : fixtures.longView;
          scene = buildTimelineScene(unwrap(createTimeline(data, fixtures.timelineOptions)));
          marks = [...scene.entries.map(({ id, pick }) => [timelineMarkId("node", id), pick]),
            ...scene.routes.map(({ id, midpoint }) => [timelineMarkId("edge", id), midpoint])];
          camera = frameCamera(fitCamera(scene.bounds, size, scene.pose),
            fitTimelineFocus(scene, null, size.width / size.height), size, scene.pose);
        } else if (chart === "pie") {
          const { buildPieScene } = await import("/dist/pie-3d.js");
          const { createPieModel } = await import("/dist/pie.js");
          const { sampleInventory } = await import("/demo/pie-fixtures.mjs");
          const model = unwrap(createPieModel(sampleInventory));
          scene = buildPieScene(unwrap(model.panel(model.initialState)), { outer: 1, inner: solid ? 0 : .58 });
          marks = [...scene.anchors];
          camera = fitCamera(scene.bounds, size, scene.pose);
        } else {
          const { layoutNetwork } = await import("/dist/network.js");
          const { buildNetworkScene } = await import("/dist/network-scene.js");
          const fixtures = await import("/demo/network-fixtures.mjs");
          const data = canvas.includes("recency") ? fixtures.recency : fixtures.frequency;
          scene = unwrap(buildNetworkScene(unwrap(layoutNetwork(data, fixtures.networkOptions))));
          marks = [...scene.anchors];
          camera = fitCamera(scene.bounds, size, scene.pose);
        }
        const probe = document.createElement("canvas");
        const renderer = createSpatialRenderer(probe);
        try {
          renderer.update(prepareMeshes(scene.meshes, scene.bounds));
          const count = (camera) => {
            const tally = { marks: marks.length, frontmost: 0, coveredByAnother: 0, noHit: 0, offscreen: 0 };
            for (const [key, at] of marks) {
              const point = project(camera, size, at);
              if (!point || point[0] < 0 || point[1] < 0 || point[0] >= size.width || point[1] >= size.height) {
                tally.offscreen++;
                continue;
              }
              const hit = renderer.pick(camera, size, point);
              if (hit === key) tally.frontmost++;
              else if (hit === undefined) tally.noHit++;
              else tally.coveredByAnother++;
            }
            return tally;
          };
          return { canvas: [Math.round(size.width), Math.round(size.height)],
            readingPose: count(camera), rotated: count(orbit(camera, .6, -.25)) };
        } finally {
          renderer.dispose();
        }
      }, { chart: workload.chart, canvas, solid: workload.solid });
      result.occlusion = occlusion;

      const reset = page.locator(workload.root).getByRole("button", { name: workload.reset, exact: true });
      const canvasHit = `(hit) => hit.tagName === "CANVAS" && hit.closest(${JSON.stringify(workload.stage)}) !== null`;
      const orbitRuns = [];
      for (let i = 0; i < runs; i++) {
        await reset.click();
        const before = await page.evaluate(({ handle, target }) =>
          JSON.stringify(new Function("target", `return ${handle}.locate(target)`)(target)),
        { handle: workload.handle, target: workload.picks[0] });
        const run = await dragRun(workload.stage, canvasHit, canvas);
        run.moved = before !== await page.evaluate(({ handle, target }) =>
          JSON.stringify(new Function("target", `return ${handle}.locate(target)`)(target)),
        { handle: workload.handle, target: workload.picks[0] });
        orbitRuns.push(run);
      }
      orbitRuns.forEach(({ draws, allDraws, intervals, moved, pointers }, i) => {
        if (!moved || draws <= intervals.length * .5) {
          problems.push(`${workload.id} orbit run ${i + 1}: moved=${moved}, canvas draws=${draws}, `
            + `all draws=${allDraws}, frames=${intervals.length}, pointers: ${pointers}`);
        }
      });
      const intervals3d = orbitRuns.flatMap(({ intervals }) => intervals);
      result.orbit3d = { runs, secondsPerRun: runMs / 1000, frameIntervalMs: stats(intervals3d),
        framesOver33Ms: intervals3d.filter((ms) => ms > 33.4).length,
        longTasks: orbitRuns.reduce((sum, { longTasks }) => sum + longTasks, 0),
        draws: orbitRuns.reduce((sum, { draws }) => sum + draws, 0) };

      await reset.click();
      const style = workload.chart === "timeline"
        ? await page.addStyleTag({ content: ".gt3d-overlay button { visibility: hidden !important; }" }) : null;
      const picks3d = [];
      for (let i = 0; i < selections; i++) {
        const target = workload.picks[i % 2];
        const id = typeof target === "string" ? target : target.id;
        picks3d.push(await select(async () => {
          await page.locator(canvas).scrollIntoViewIfNeeded();
          await frames();
          const local = await page.evaluate(({ handle, target }) =>
            new Function("target", `return ${handle}.locate(target)`)(target), { handle: workload.handle, target });
          assert.ok(local, `${workload.id}: ${id} is in view`);
          const box = await page.locator(canvas).boundingBox();
          const x = box.x + local.x;
          const y = box.y + local.y;
          assert.equal(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName, { x, y }), "CANVAS");
          await page.mouse.click(x, y);
        }, undefined, workload.selected, id));
      }
      await style?.evaluate((node) => node.remove());
      result.select3dMs = { kind: "canvas pick", ...stats(picks3d) };

      if (workload.chart === "pie") await page.locator("#sample-2d").click();
      else if (workload.chart === "timeline") {
        await page.getByRole("group", { name: workload.group }).getByRole("button", { name: "2D", exact: true }).click();
      } else await page.locator(workload.root).getByRole("button", { name: "2D", exact: true }).click();
      await frames();
      const picks2d = [];
      for (let i = 0; i < selections; i++) {
        const before = await evaluate(workload.flat.selected);
        const { locator, nth } = workload.flat.select(i);
        let target = page.locator(locator).nth(nth);
        if (workload.chart === "timeline") {
          // Labels move with selection; choose one that names a different record.
          const actions = await page.locator(locator).evaluateAll((nodes) =>
            nodes.map((node) => node.getAttribute("data-gt-action") ?? ""));
          const others = actions.flatMap((action, k) =>
            before !== undefined && action.includes(JSON.stringify(before)) ? [] : [k]);
          if (others.length) target = page.locator(locator).nth(others[i % Math.min(2, others.length)]);
          else {
            // Station log has only one isolated card. Pick another record via its cluster.
            await page.locator(`#${workload.id} .gt-group-label[data-gt-action*="east"]`).focus();
            target = page.locator(`#${workload.id} .gt-preview`).getByRole("button", { name: /^Show: East Beacon Lab/ });
          }
        }
        const expected = workload.chart === "timeline" ? undefined
          : workload.chart === "pie" ? `site-${1 + i % 2}` : workload.picks[i % 2].id;
        picks2d.push(await select(async () => {
          await target.scrollIntoViewIfNeeded();
          await target.click();
        }, before, workload.flat.selected, expected));
      }
      result.select2dMs = { kind: workload.flat.kind, ...stats(picks2d) };
      if (workload.flat.surface) {
        if (workload.flat.zoom) {
          await page.locator(workload.flat.zoom).click();
          await page.locator(workload.flat.zoom).click();
        }
        const flatRuns = [];
        for (let i = 0; i < runs; i++) {
          const before = await evaluate(workload.flat.changed);
          flatRuns.push(await dragRun(workload.flat.surface, `(hit) => hit.closest("button, select, a") === null
            && hit.closest(${JSON.stringify(workload.flat.surface)}) !== null`, null));
          assert.notEqual(await evaluate(workload.flat.changed), before, `${workload.id}: 2D drag pans`);
        }
        const intervals2d = flatRuns.flatMap(({ intervals }) => intervals);
        result.pan2d = { runs, secondsPerRun: runMs / 1000, frameIntervalMs: stats(intervals2d),
          framesOver33Ms: intervals2d.filter((ms) => ms > 33.4).length,
          longTasks: flatRuns.reduce((sum, { longTasks }) => sum + longTasks, 0) };
      } else result.pan2d = "not applicable: 2D pie/donut has no camera; drill is semantic zoom";

      result.targets = {
        coldSwitch: Math.max(...cold) <= targets.coldSwitchMs,
        frameP95: result.orbit3d.frameIntervalMs.p95 <= targets.frameP95Ms,
        selectionP95: result.select3dMs.p95 <= targets.selectionP95Ms,
      };
    } catch (error) {
      problems.push(`${workload.id}: ${error.message.split("\n")[0]}`);
    }
  }
  problems.push(...errors.map((error) => `page error: ${error}`));
  const renderer = await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    const info = gl?.getExtension("WEBGL_debug_renderer_info");
    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl?.getParameter(gl.RENDERER) ?? "unavailable";
  });
  console.log(JSON.stringify({
    environment: {
      platform: platform(), release: release(), arch: arch(), cpu: cpus()[0]?.model, logicalCpus: cpus().length,
      memoryBytes: totalmem(), node: process.version, browser: `Chromium ${browser.version()}`, renderer,
      viewport, deviceScaleFactor: 1, reducedMotion: "reduce", input: "Playwright mouse (CDP); headless",
    },
    mode: quick ? "quick" : "full", targets, coldSamples, selections,
    notes: [
      "coldSwitchMs: 3D button click to the next animation frame after the first WebGL2 draw on a fresh page.",
      "frameIntervalMs: requestAnimationFrame spacing during a continuous mouse drag; compositor presentation is not observed.",
      "select*Ms: pointerdown event timestamp to the animation frame after the selection state changes.",
      "occlusion: anchors per record/edge at the gallery canvas size; frontmost means the pick buffer returns that record.",
    ],
    problems,
    results,
  }, null, 2));
  assert.deepEqual(problems, [], "every measured interaction must take effect");
} finally {
  await browser?.close();
  if (server.listening) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
}
