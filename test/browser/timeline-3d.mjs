import assert from "node:assert/strict";
import { once } from "node:events";
import { after, before, test } from "node:test";
import { chromium } from "playwright";
import { createDemoServer } from "../../demo/server.mjs";

let browser;
let server;
let url;
before(async () => {
  server = createDemoServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  url = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
});
after(async () => {
  await browser?.close();
  if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

async function pageFor(t) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce" });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  t.after(async () => {
    await page.context().close();
    assert.deepEqual(errors, []);
  });
  await page.goto(url);
  await page.locator("#station-log .gt-surface svg > g").waitFor({ state: "attached" });
  return page;
}

const percentile = (values, p) => [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * p))];
const summary = (values) => `n=${values.length}, median=${percentile(values, 0.5).toFixed(1)} ms, p95=${percentile(values, 0.95).toFixed(1)} ms`;
const frames = (page) => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));

// Hides overlay labels so a click reaches the canvas pick buffer at a record's own mark.
async function canvasOnly(page, run) {
  const style = await page.addStyleTag({ content: ".gt3d-overlay button { visibility: hidden !important; }" });
  try { return await run(); } finally { await style.evaluate((node) => node.remove()); }
}

// Page coordinates of a record's mark; `view` names a global expression for the mount.
const markAt = (page, view, canvas, selection) => page.evaluate(({ view, canvas, selection }) => {
  const p = new Function(`return ${view}`)().locate(selection);
  if (!p) return null;
  const rect = document.querySelector(canvas).getBoundingClientRect();
  const x = rect.left + p.x;
  const y = rect.top + p.y;
  return { x, y, top: document.elementFromPoint(x, y)?.tagName };
}, { view, canvas, selection });

test("3D-T/01/03/06: gallery 2D to 3D and back keeps selection and domain; canvas picks reach tiny and long spans", async (t) => {
  const page = await pageFor(t);
  await page.evaluate(() => window.graphitiTimelines[0].flat.reveal({ kind: "node", id: "atlas" }));
  await page.locator("#station-log .gt-inspector h3", { hasText: "Atlas Field Program" }).waitFor();
  const flatView = await page.evaluate(() => window.graphitiTimelines[0].flat.getView());
  const modes = page.getByRole("group", { name: "Station log timeline view" });
  const switchMs = await page.evaluate(async () => {
    const start = performance.now();
    const button = [...document.querySelectorAll("#station-log ~ * .mode-switch button, .mode-switch button")]
      .find((b) => b.textContent === "3D");
    button.click();
    while (!document.querySelector("#station-log-3d .gt3d-overlay .gt-node-label:not([hidden])")) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
    return performance.now() - start;
  });
  t.diagnostic(`Cold 2D-to-3D switch to first labelled frame, Chromium ${browser.version()} SwiftShader: ${switchMs.toFixed(1)} ms`);
  const region = page.getByRole("region", { name: "Station log timeline in 3D" });
  assert.equal(await page.locator("#station-log").isHidden(), true);
  assert.equal(await modes.getByRole("button", { name: "3D" }).getAttribute("aria-pressed"), "true");
  assert.equal(await region.locator(".gt-inspector h3").textContent(), "Atlas Field Program");
  await region.getByText("Drag to orbit, Shift+drag to pan").waitFor();
  await region.getByText(/Time runs left to right at one constant scale\./).waitFor();
  assert.deepEqual(await page.evaluate(() => window.graphitiTimelines[0].spatial.getView()), flatView);
  assert.ok(await region.locator(".gt3d-tick:not([hidden])").count() > 0, "time ticks are drawn");

  const view = "window.graphitiTimelines[0].spatial";
  const canvas = "#station-log-3d canvas";
  await page.locator(canvas).scrollIntoViewIfNeeded();
  await frames(page);
  const times = [];
  const shoal = await canvasOnly(page, async () => {
    for (const [id, name, dates] of [
      ["buoy", "Overnight buoy calibration", "1958-08-10 to 1958-08-11"],
      ["shoal", "Shoal Observatory", "1870-04-02 to 1969-06-20"],
    ]) {
      const at = await markAt(page, view, canvas, { kind: "node", id });
      assert.ok(at, `${id} is in view`);
      assert.equal(at.top, "CANVAS");
      await page.mouse.click(at.x, at.y);
      assert.equal(await region.locator(".gt-inspector h3").textContent(), name);
      await region.locator(".gt-inspector").getByText(dates, { exact: true }).waitFor();
    }
    for (let i = 0; i < 20; i++) {
      const id = i % 2 ? "shoal" : "buoy";
      const at = await markAt(page, view, canvas, { kind: "node", id });
      const start = performance.now();
      await page.mouse.click(at.x, at.y);
      await page.waitForFunction((id) => window.graphitiTimelines[0].spatial.getView().selection?.id === id, id);
      times.push(performance.now() - start);
    }
    const shoal = await markAt(page, view, canvas, { kind: "node", id: "shoal" });
    const box = await page.locator(canvas).boundingBox();
    await page.mouse.move(box.x + 12, box.y + 12);
    await page.mouse.down();
    await page.mouse.move(box.x + 80, box.y + 30, { steps: 5 });
    await page.mouse.up();
    await frames(page);
    return shoal;
  });
  t.diagnostic(`3D canvas click to selection state (driver wall clock), station log: ${summary(times)}`);
  const moved = await markAt(page, view, canvas, { kind: "node", id: "shoal" });
  assert.ok(!moved || Math.hypot(moved.x - shoal.x, moved.y - shoal.y) > 1, "drag orbits the camera");
  assert.equal(await page.evaluate(() => window.graphitiTimelines[0].spatial.getView().selection.id), "shoal",
    "a drag never changes selection");
  const orbit = region.getByRole("button", { name: "Orbit right" });
  await orbit.click();
  assert.equal(await orbit.evaluate((node) => node === document.activeElement), true);
  await region.getByRole("button", { name: "Fit timeline" }).click();
  assert.deepEqual((await page.evaluate(() => window.graphitiTimelines[0].spatial.getView())).domain, flatView.domain,
    "3D camera moves never rewrite the carried 2D domain");

  await region.locator(".gt-catalogue summary").click();
  await region.locator(".gt-catalogue").getByRole("button", { name: /^Overnight buoy calibration\. / }).click();
  await modes.getByRole("button", { name: "2D" }).click();
  assert.equal(await page.locator("#station-log-3d").isHidden(), true);
  assert.deepEqual(await page.evaluate(() => window.graphitiTimelines[0].flat.getView().selection), { kind: "node", id: "buoy" });
  await page.locator("#station-log .gt-inspector h3", { hasText: "Overnight buoy calibration" }).waitFor();

  const labels = page.locator("#station-log .gt-labels .gt-node-label:visible");
  const flatTimes = [];
  for (let i = 0; i < 20; i++) {
    const before = await page.evaluate(() => window.graphitiTimelines[0].flat.getView().selection?.id);
    const start = performance.now();
    await labels.nth(i % 2).click();
    await page.waitForFunction((before) => window.graphitiTimelines[0].flat.getView().selection?.id !== before, before);
    flatTimes.push(performance.now() - start);
  }
  t.diagnostic(`Matched 2D label click to selection state (driver wall clock), station log: ${summary(flatTimes)}`);
  const flatTitle = await page.locator("#station-log .gt-inspector h3").textContent();
  await page.locator("#theme").click();
  await modes.getByRole("button", { name: "3D" }).click();
  assert.equal(await region.locator(".gt-inspector h3").textContent(), flatTitle);
  assert.equal(await page.evaluate(() => window.graphitiTimelines[1].spatial), undefined, "the long view mounts 3D only on request");
});

test("3D-T/02/04/05: density collapse and expansion, keyboard, isolated lifecycle, context loss and WebGL2 fallback", async (t) => {
  const page = await pageFor(t);
  await page.evaluate(async () => {
    const { createTimeline } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const { mountTimeline3D } = await import("/dist/timeline-3d.js");
    const at = (value) => ({ kind: "point", date: { value } });
    const node = (id, label, value) => ({ id, label, kind: "event", ...(value && { at: at(value) }) });
    const options = {
      placementOf: (record) => record.at, edgePlacementOf: (record) => record.at,
      isStructural: () => false, lanes: { order: ["x"], of: () => "x" },
    };
    const result = createTimeline({
      nodes: [
        node("a", "Alpha survey", "2000-01-01"), node("b", "Beta survey", "2000-01-01"),
        node("c", "Gamma survey", "2000-01-01"), node("far", "Far marker", "2100-01-01"), node("lost", "Undated note"),
      ],
      edges: [{ id: "ab", source: "a", target: "b", kind: "source-citation", at: at("2000-01-02") }],
    }, options);
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    const huge = createTimeline({
      nodes: Array.from({ length: 9000 }, (_, i) => node(`n${i}`, "n", `20${String(i % 100).padStart(2, "0")}-01-01`)), edges: [],
    }, options);
    if (!huge.ok) throw new Error(JSON.stringify(huge.diagnostics));
    window.huge = huge.value;
    window.fallbacks = [];
    const labels = { nodeLabel: (record) => record.label, edgeLabel: () => "Field citation", edgeTypeLabel: () => "Citation" };
    const flat = document.createElement("div");
    flat.id = "probe-flat";
    document.querySelector("main").prepend(flat);
    mountTimeline(flat, result.value, labels);
    window.makeProbe = (id, extra = {}) => {
      const host = document.createElement("div");
      host.id = id;
      host.style.width = "900px";
      document.querySelector("main").prepend(host);
      return mountTimeline3D(host, result.value, {
        name: `Probe ${id}`, ...labels,
        onFallback: (error) => window.fallbacks.push([id, error.message]), ...extra,
      });
    };
    window.probes = ["probe-1", "probe-0"].map((id) => window.makeProbe(id)).reverse();
  });
  const probe = page.locator("#probe-0");
  await probe.scrollIntoViewIfNeeded();
  await page.waitForFunction(() => document.querySelectorAll("#probe-0 .gt3d-overlay button:not([hidden])").length > 0);
  const chip = probe.locator(".gt-group-label:visible");
  for (let i = 0; i < 16 && (await chip.count() !== 1 || await chip.textContent() !== "3 entries"); i++) {
    await probe.getByRole("button", { name: "Zoom out" }).click();
    await frames(page);
  }
  assert.equal(await chip.textContent(), "3 entries", "zooming out collapses overlapping same-date labels into one group");
  await chip.click();
  const details = probe.locator(".gt-inspector");
  await details.getByRole("heading", { name: "3 overlapping entries" }).waitFor();
  for (const name of ["Alpha survey", "Beta survey", "Gamma survey"]) {
    await details.getByRole("button", { name: `${name}. 2000-01-01`, exact: true }).waitFor();
  }
  const edgeName = "Alpha survey \u2192 Beta survey (Citation: Field citation) \u00b7 2000-01-02";
  await details.getByRole("button", { name: edgeName, exact: true }).waitFor();
  await page.evaluate(() => window.probes[0].reveal({ kind: "node", id: "a" }));
  await page.waitForFunction(() => !document.querySelector("#probe-0 .gt-group-label:not([hidden])"));
  assert.equal(await probe.locator(".gt3d-overlay .gt-node-label", { hasText: "Alpha survey" }).isVisible(), true,
    "zooming in expands the group");

  const stage = probe.locator(".gt3d-stage");
  const start = await page.evaluate(() => window.probes[0].locate({ kind: "node", id: "a" }));
  await stage.focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Shift+ArrowUp");
  await page.waitForFunction((b) => {
    const p = window.probes[0].locate({ kind: "node", id: "a" });
    return !p || Math.hypot(p.x - b.x, p.y - b.y) > 1;
  }, start);
  assert.equal(await stage.evaluate((node) => node === document.activeElement), true);

  await page.evaluate(() => window.probes[1].destroy());
  assert.equal(await page.locator("#probe-1 .gt3d").count(), 0);
  assert.equal(await page.evaluate(() => window.probes[0].available), true, "destroying one mount leaves the other running");
  await page.evaluate(() => window.probes[0].fit());
  await frames(page);
  await canvasOnly(page, async () => {
    const far = await markAt(page, "window.probes[0]", "#probe-0 canvas", { kind: "node", id: "far" });
    assert.equal(far?.top, "CANVAS");
    await page.mouse.click(far.x, far.y);
  });
  assert.equal(await details.locator("h3").textContent(), "Far marker");

  await assert.rejects(page.evaluate(() => window.probes[0].update(window.huge)), /limit is 300000/);
  assert.equal(await probe.locator(".gt3d-overlay .gt-node-label", { hasText: "Far marker" }).count(), 1,
    "a rejected update keeps the last valid view");
  assert.equal(await page.evaluate(() => window.probes[0].available), true);

  await stage.focus();
  await page.evaluate(() => {
    window.loss = document.querySelector("#probe-0 canvas").getContext("webgl2").getExtension("WEBGL_lose_context");
    window.loss.loseContext();
  });
  await probe.getByRole("status").getByText(/3D view unavailable: WebGL2 context lost/).waitFor();
  assert.equal(await page.evaluate(() => window.probes[0].available), false);
  assert.equal(await stage.isHidden(), true);
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute("aria-label")), "Far marker. 2100-01-01",
    "focus moves to the selected entry in the list");
  assert.deepEqual(await page.evaluate(() => window.fallbacks),
    [["probe-0", "WebGL2 context lost; use the list until retry is available"]]);
  await page.evaluate(() => window.loss.restoreContext());
  await probe.getByRole("button", { name: "Retry 3D" }).click();
  await page.waitForFunction(() => window.probes[0].available && window.probes[0].locate({ kind: "node", id: "far" }));
  assert.equal(await stage.isVisible(), true);

  const fallback = await page.evaluate(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      return type === "webgl2" ? null : original.call(this, type, ...rest);
    };
    try {
      return { available: window.makeProbe("probe-2").available, calls: window.fallbacks.filter(([id]) => id === "probe-2") };
    } finally {
      HTMLCanvasElement.prototype.getContext = original;
    }
  });
  assert.deepEqual(fallback, { available: false, calls: [["probe-2", "WebGL2 is unavailable"]] });
  const plain = page.locator("#probe-2");
  await plain.getByRole("status").getByText("3D view unavailable: WebGL2 is unavailable.").waitFor();
  await plain.locator(".gt-catalogue").getByRole("button", { name: "Undated note. Date not supplied", exact: true }).click();
  await plain.locator(".gt-inspector").getByText("Not plotted: no date supplied.", { exact: true }).waitFor();
  await plain.locator(".gt-catalogue").getByRole("button", { name: "Alpha survey. 2000-01-01", exact: true }).click();
  assert.equal(await plain.getByRole("button", { name: "Reveal in 3D" }).isDisabled(), true);
  const flat = page.locator("#probe-flat");
  await flat.locator(".gt-catalogue summary").click();
  for (const mount of [flat, plain]) {
    const edge = mount.locator(".gt-catalogue").getByRole("button", { name: edgeName, exact: true });
    await edge.click();
    await mount.getByRole("heading", { name: "Relationship: Field citation", exact: true }).waitFor();
    assert.equal(await edge.getAttribute("aria-pressed"), "true");
    await mount.getByRole("button", { name: "Close details" }).click();
    assert.equal(await edge.evaluate((node) => node === document.activeElement), true);
  }
});
