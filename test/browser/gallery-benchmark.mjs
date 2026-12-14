import assert from "node:assert/strict";
import { once } from "node:events";
import { arch, cpus, platform, release, totalmem } from "node:os";
import { chromium } from "playwright";
import { createDemoServer } from "../../demo/server.mjs";

const viewport = { width: 1280, height: 900 };
const repetitions = 7;
const server = createDemoServer().listen(0, "127.0.0.1");
const samples = {};
let browser;

function add(name, duration) {
  assert.ok(Number.isFinite(duration) && duration >= 0, name);
  (samples[name] ??= []).push(duration);
}

try {
  await once(server, "listening");
  const origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport, reducedMotion: "reduce" });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("response", (response) => {
    if (!response.ok()) errors.push(`${response.status()} ${response.url()}`);
  });
  page.on("request", (request) => {
    if (new URL(request.url()).origin !== origin) errors.push(`Unexpected request: ${request.url()}`);
  });

  for (let i = 0; i <= repetitions; i++) {
    await page.goto(origin);
    const result = await page.evaluate(async () => {
      const nextFrame = () => new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)));
      function find(selector) {
        const node = document.querySelector(selector);
        if (!node) throw new Error(`Missing gallery element: ${selector}`);
        return node;
      }
      const logo = find(".brand img");
      if (logo.alt !== "Graphiti" || !logo.complete || !logo.naturalWidth ||
          !logo.currentSrc.endsWith("/graphiti-wordmark.svg")) throw new Error("Desktop wordmark did not load");
      const timeline = "#station-log";
      const network = "#recency-map";
      const pie = "#sample-inventory";
      for (const selector of [
        `${timeline} .gt-surface svg > g`, "#long-view .gt-surface svg > g",
        `${pie} .gp-chart svg > g > path`, "#frequency-map .gn-map svg > g",
        `${network} .gn-map svg > g`,
        "#observation-bars .gb-track",
        "#program-lineage [data-lineage-node]",
      ]) find(selector);
      await nextFrame();
      const timings = { galleryNavigation: performance.now() };

      async function interact(control, read) {
        const button = find(control);
        const before = read();
        const start = performance.now();
        button.click();
        await nextFrame();
        if (read() === before) throw new Error(`No state change from ${control}`);
        return performance.now() - start;
      }
      timings.timelineZoom = await interact(`${timeline} [aria-label="Zoom in"]`, () =>
        find(`${timeline} output`).textContent);
      timings.pieVariant = await interact("#sample-variant", () =>
        find(`${pie} .gp-chart svg > g > path`).getAttribute("d"));
      timings.networkZoom = await interact(`${network} .gn-controls button:first-child`, () =>
        find(`${network} .gn-map svg > g`).getAttribute("transform"));

      const { createTimeline } = await import("/dist/timeline.js");
      const { mountTimeline } = await import("/dist/timeline-browser.js");
      for (const [name, count, branching] of [
        ["timeline100", 100, false], ["timeline1000", 1000, false],
        ["timeline10000", 10000, false], ["timelineBranching", 100, true],
      ]) {
        const host = document.createElement("div");
        document.body.replaceChildren(host);
        const nodes = Array.from({ length: count }, (_, index) => ({
          kind: "event", id: `event-${index}`, label: `Synthetic entry ${index}`,
          at: { kind: "point", date: { value: new Date(Date.UTC(2000, 0,
            1 + (branching ? Math.floor(index / 4) : index))).toISOString().slice(0, 10) } },
        }));
        const edges = branching ? nodes.slice(1).map(({ id: target }, i) => ({
          kind: "branch", id: `edge-${i}`, target, source: `event-${i < 49 ? i : i - 49}`,
        })) : [];
        const start = performance.now();
        const model = createTimeline({ nodes, edges }, {
          placementOf: (node) => node.at, isStructural: () => true,
          ...(!branching && { lanes: { order: ["entries"], of: () => "entries" } }),
        });
        if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
        const view = mountTimeline(host, model.value, { name: "Benchmark timeline", nodeLabel: (node) => node.label });
        await nextFrame();
        timings[`${name}Mount`] = performance.now() - start;
        timings[`${name}Zoom`] = await interact('[aria-label="Zoom in"]', () => find("output").textContent);
        view.destroy();
      }
      return timings;
    });
    if (i > 0) for (const [name, duration] of Object.entries(result)) add(name, duration);
  }

  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(origin);
  const compact = page.getByRole("img", { name: "Graphiti", exact: true });
  assert.equal(await compact.count(), 1);
  assert.ok(await compact.evaluate((img) => img.complete && img.naturalWidth > 0 &&
    img.currentSrc.endsWith("/graphiti-mark.svg") && img.getBoundingClientRect().width === 32));
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({
    environment: {
      platform: platform(), release: release(), arch: arch(),
      cpu: cpus()[0]?.model, logicalCpus: cpus().length, memoryBytes: totalmem(),
      node: process.version, browser: `Chromium ${browser.version()}`,
      viewport, deviceScaleFactor: 1, reducedMotion: "reduce",
    },
    repetitions,
    milliseconds: Object.fromEntries(Object.entries(samples).map(([name, values]) => {
      const sorted = [...values].sort((a, b) => a - b);
      const round = (n) => Number(n.toFixed(1));
      return [name, { min: round(sorted[0]), median: round(sorted[Math.floor(sorted.length / 2)]), max: round(sorted.at(-1)) }];
    })),
  }, null, 2));
} finally {
  await browser?.close();
  if (server.listening) await new Promise((resolve, reject) =>
    server.close((error) => error ? reject(error) : resolve()));
}
