import assert from "node:assert/strict";
import { once } from "node:events";
import { after, before, test } from "node:test";
import { chromium } from "playwright";
import { createDemoServer } from "../../demo/server.mjs";

let browser;
let server;
let url;
before(async () => {
  server = createDemoServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  url = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ args: ["--disable-features=SyntheticPointerActions"] });
});
after(async () => {
  await browser?.close();
  if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

async function open(t, options = {}) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce", ...options });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  t.after(async () => {
    await page.context().close();
    assert.deepEqual(errors, []);
  });
  await page.goto(url);
  await page.locator("#frequency-map .gn-map svg").waitFor();
  return page;
}

const pickerFor = (root) => root.getByLabel("Find a node or relationship");
const key = (kind, id) => JSON.stringify([kind, id]);
const status = (root) => root.getByRole("status").textContent();
const transform = (root) => root.locator(".gn-map svg > g").getAttribute("transform");
const mapPoint = (map, x, y) => map.evaluate((e, [x, y]) => {
  const { left, top } = e.getBoundingClientRect();
  return { x: left + e.clientLeft + x * e.clientWidth, y: top + e.clientTop + y * e.clientHeight };
}, [x, y]);
const scenePoint = (map, { x, y }) => map.locator("svg > g").evaluate((g, { x, y }) => {
  const point = new DOMPoint(x, y).matrixTransform(g.getScreenCTM().inverse());
  return { x: point.x, y: point.y };
}, { x, y });

test("NET-A/B/C/D: all evidence is reachable and labels distinguish roles, coverage and duplicate names", async (t) => {
  const page = await open(t);
  const frequency = page.locator("#frequency-map");
  const recency = page.locator("#recency-map");
  const picker = pickerFor(frequency);
  assert.equal(await picker.locator("option").count(), 14);
  assert.equal(await pickerFor(recency).locator("option").count(), 110);
  for (const [id, evidence] of [
    ["mira-north", /5 of 10 direct/], ["mira-south", /2 of 10 direct/], ["oro", /lower bound/],
    ["juno", /no observed direct/], ["pax", /unknown, not zero/], ["sol", /0 direct active/],
  ]) {
    await picker.selectOption(key("node", id));
    assert.match(await frequency.locator(".gn-details").innerText(), evidence);
  }
  for (const [id, evidence] of [
    ["north-direct", /Observed direct:.*mira-north.*to.*station/s],
    ["juno-activity", /Observed thread activity:.*logbook:jun-08/s],
    ["pax-membership", /Thread membership:.*logbook:roster-4/s],
  ]) {
    await picker.selectOption(key("edge", id));
    assert.match(await frequency.locator(".gn-details").innerText(), evidence);
    assert.equal(await frequency.locator(`[data-network-edge="${id}"].gn-selected`).count(), 1);
  }
  await pickerFor(recency).selectOption(key("node", "relay-60"));
  const reveal = recency.getByRole("button", { name: "Reveal selection" });
  await reveal.scrollIntoViewIfNeeded();
  const scroll = await page.evaluate(() => scrollY);
  await reveal.click();
  assert.equal(await page.evaluate(() => scrollY), scroll);
  assert.match(await status(recency), /Revealed Relay 60/);
  assert.match(await status(frequency), /pax-membership/);
});

test("NET-F: pointer click, drag, two-axis wheel anchor, and keyboard focus return", async (t) => {
  const page = await open(t);
  const root = page.locator("#frequency-map");
  const map = root.locator(".gn-map");
  const station = map.locator('[data-network-node="station"] rect');
  await map.scrollIntoViewIfNeeded();
  const edgePoint = await map.locator('[data-network-edge="oro-direct"] .gn-edge-hit').evaluate((path) => {
    // Click past the shorter, collinear spokes. The picker covers overlapped edges.
    const point = path.getPointAtLength(path.getTotalLength() * .15).matrixTransform(path.getScreenCTM());
    return { x: point.x, y: point.y };
  });
  await page.mouse.click(edgePoint.x, edgePoint.y);
  assert.match(await status(root), /Selected Observed direct:.*oro-direct/);
  await station.click();
  assert.match(await status(root), /Selected Harbor Signal Desk/);
  await root.getByRole("button", { name: "Clear selection" }).click();
  assert.equal(await map.evaluate((e) => e === document.activeElement), true);

  await map.scrollIntoViewIfNeeded();
  const mark = await station.boundingBox();
  const x = mark.x + mark.width / 2;
  const y = mark.y + mark.height / 2;
  const initial = await transform(root);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 65, y + 34, { steps: 4 });
  await page.mouse.up();
  assert.notEqual(await transform(root), initial);
  assert.equal(await pickerFor(root).inputValue(), "");

  const wheelPoint = await mapPoint(map, .65, .35);
  const anchor = { x: Math.round(wheelPoint.x), y: Math.round(wheelPoint.y) };
  const before = await scenePoint(map, anchor);
  const panned = await transform(root);
  await page.mouse.move(anchor.x, anchor.y);
  await page.mouse.wheel(0, -180);
  await page.waitForFunction((previous) =>
    document.querySelector("#frequency-map .gn-map svg > g").getAttribute("transform") !== previous, panned);
  const after = await scenePoint(map, anchor);
  const drift = Math.hypot(before.x - after.x, before.y - after.y);
  assert.ok(drift < .02, `Wheel anchor drifted ${drift} layout units`);
  const zoomed = await transform(root);
  await map.press("ArrowRight");
  assert.notEqual(await transform(root), zoomed);
  await map.press("Home");
  assert.equal(await transform(root), initial);

  const picker = pickerFor(root);
  await picker.focus();
  await picker.press("ArrowDown");
  assert.notEqual(await picker.inputValue(), "");
  await picker.selectOption(key("node", "mira-north"));
  await root.getByLabel("Incident relationships").selectOption(key("edge", "north-direct"));
  assert.equal(await picker.inputValue(), key("edge", "north-direct"));
  await root.getByRole("button", { name: "Clear selection" }).click();
  assert.equal(await picker.evaluate((e) => e === document.activeElement), true);
});

test("NET-F: touch cancellation and pinch-to-one-finger continuation do not activate marks", async (t) => {
  const page = await open(t, { hasTouch: true });
  const root = page.locator("#frequency-map");
  const map = root.locator(".gn-map");
  await map.scrollIntoViewIfNeeded();
  const mark = await map.locator('[data-network-node="station"] rect').boundingBox();
  const x = Math.round(mark.x + mark.width / 2);
  const y = Math.round(mark.y + mark.height / 2);
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, ...touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  await touch("touchStart", { id: 1, x, y });
  const initial = await transform(root);
  await touch("touchMove", { id: 1, x: x + 24, y });
  await touch("touchCancel");
  assert.notEqual(await transform(root), initial);
  assert.equal(await pickerFor(root).inputValue(), "");
  await root.getByRole("button", { name: "Fit map" }).click();
  await map.scrollIntoViewIfNeeded();
  const midpoint = await mapPoint(map, .5, .5);
  const a = { id: 1, x: Math.round(midpoint.x - 25), y: Math.round(midpoint.y) };
  const b = { id: 2, x: a.x + 50, y: a.y };
  await touch("touchStart", a);
  await touch("touchStart", a, b);
  const left = { ...a, x: a.x - 16 };
  await touch("touchMove", left, { ...b, x: b.x + 16 });
  await page.waitForFunction((previous) =>
    document.querySelector("#frequency-map .gn-map svg > g").getAttribute("transform") !== previous, initial);
  const pinched = await transform(root);
  await touch("touchEnd", { ...b, x: b.x + 16 });
  assert.equal(await transform(root), pinched);
  await touch("touchMove", { ...left, y: left.y + 24 });
  await page.waitForFunction((previous) =>
    document.querySelector("#frequency-map .gn-map svg > g").getAttribute("transform") !== previous, pinched);
  await touch("touchEnd");
  assert.equal(await pickerFor(root).inputValue(), "");
  await root.getByRole("button", { name: "Fit map" }).click();
  await map.scrollIntoViewIfNeeded();
  const fitted = await mapPoint(map, .5, .5);
  await page.touchscreen.tap(fitted.x, fitted.y);
  assert.match(await status(root), /Selected Harbor Signal Desk/);
});

test("NET-E/G: atomic updates, serialized state, resize and independent cleanup", async (t) => {
  const page = await open(t);
  const probe = await page.evaluate(async () => {
    const { mountNetwork } = await import("/dist/network-browser.js");
    const { frequency, networkOptions } = await import("/demo/network-fixtures.mjs");
    const host = document.createElement("div");
    host.id = "probe";
    document.querySelector("main").prepend(host);
    const mounted = mountNetwork(host, frequency, { name: "Probe", layout: networkOptions });
    if (!mounted.ok) throw new Error(JSON.stringify(mounted.diagnostics));
    window.network = mounted.value;
    return mounted.value.getState();
  });
  assert.equal(probe.version, 1);
  const root = page.locator("#probe");
  const other = page.locator("#frequency-map");
  await pickerFor(other).selectOption(key("node", "pax"));
  const otherBefore = await transform(other);
  await root.getByRole("button", { name: "Zoom in" }).click();
  await pickerFor(root).selectOption(key("node", "mira-north"));
  const before = await page.evaluate(() => window.network.getState());
  const oldTransform = await transform(root);
  await root.evaluate((e) => { e.style.width = "420px"; });
  await page.waitForFunction((previous) =>
    document.querySelector("#probe .gn-map svg > g").getAttribute("transform") !== previous, oldTransform);
  assert.deepEqual(await page.evaluate(() => window.network.getState()), before);

  const updated = await page.evaluate(async (state) => {
    const { mountNetwork } = await import("/dist/network-browser.js");
    const { frequency, networkOptions } = await import("/demo/network-fixtures.mjs");
    const observation = { id: "replacement" };
    const nodes = frequency.nodes.map((node) =>
      node.id === "mira-north" ? { ...node, label: "<img src=broken> North" } : node);
    const invalid = window.network.update({ ...frequency, observation, nodes: [
      { ...nodes[0], observationId: frequency.observation.id }, ...nodes.slice(1),
    ] });
    const unchanged = window.network.getState();
    const next = { ...frequency, observation, nodes };
    if (!window.network.update(next).ok) throw new Error("Replacement rejected");
    const host = document.createElement("div");
    document.body.append(host);
    const restored = mountNetwork(host, next, { name: "Restored", layout: networkOptions, state });
    if (!restored.ok) throw new Error("Restore rejected");
    const roundTrip = restored.value.getState();
    restored.value.destroy();
    return { invalid, unchanged, roundTrip };
  }, before);
  assert.equal(updated.invalid.ok, false);
  assert.match(updated.invalid.diagnostics[0].code, /stale-observation/);
  assert.deepEqual(updated.unchanged, before);
  assert.deepEqual(updated.roundTrip, before);
  assert.match(await root.locator(".gn-details").innerText(), /<img src=broken>/);
  assert.equal(await root.locator("img").count(), 0);

  await root.getByRole("button", { name: "Clear selection" }).focus();
  await page.evaluate(() => {
    if (!window.network.update({ nodes: [], edges: [], bands: [], observation: { id: "empty" } }).ok) {
      throw new Error("Empty graph rejected");
    }
  });
  assert.match(await status(root), /Selection cleared: record is not in/);
  assert.equal(await root.getByText("No records for this observation.").isVisible(), true);
  assert.equal(await root.locator(".gn-map").evaluate((e) => e === document.activeElement), true);
  await page.evaluate(() => window.network.destroy());
  assert.equal(await root.locator(".gn").count(), 0);
  assert.equal(await transform(other), otherBefore);
  assert.equal(await pickerFor(other).inputValue(), key("node", "pax"));
});

test("NET-F: network gallery fits 320px, short landscape, and desktop in both themes", async (t) => {
  const page = await open(t);
  for (const [width, height] of [[320, 700], [667, 340], [1280, 900]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    for (const theme of ["light", "dark"]) {
      await page.evaluate((theme) => { document.documentElement.dataset.theme = theme; }, theme);
      const bounds = await page.evaluate(() => ({
        pageWidth: document.documentElement.scrollWidth,
        sections: [...document.querySelectorAll("#frequency-map, #recency-map")].map((element) => {
          const map = element.querySelector(".gn-map").getBoundingClientRect();
          const legend = element.querySelector(".gn-legend").getBoundingClientRect();
          return { left: map.left, right: map.right, height: map.height, legend: legend.height };
        }),
      }));
      assert.equal(bounds.pageWidth, width, `Gallery overflows at ${width}x${height} in ${theme} mode`);
      assert.equal(bounds.sections.length, 2);
      for (const map of bounds.sections) {
        assert.ok(map.left >= 0 && map.right <= width && map.height >= 170 && map.height <= Math.max(180, height));
        assert.ok(map.legend >= 15);
      }
    }
  }
});

test("NET-F: keyboard reveal brings an offscreen map and focus into view", async (t) => {
  const page = await open(t, { viewport: { width: 320, height: 360 } });
  const root = page.locator("#frequency-map");
  await pickerFor(root).selectOption(key("node", "mira-north"));
  const reveal = root.getByRole("button", { name: "Reveal selection" });
  await reveal.evaluate((e) => e.scrollIntoView({ block: "start" }));
  const map = root.locator(".gn-map");
  assert.ok(await map.evaluate((e) => e.getBoundingClientRect().bottom <= 0));
  await reveal.press("Enter");
  assert.ok(await map.evaluate((e) => {
    const bounds = e.getBoundingClientRect();
    return e === document.activeElement && bounds.top >= 0 && bounds.bottom <= innerHeight;
  }));
  assert.match(await status(root), /Revealed Mira Vale \[mira-north\]/);
});

test("NET-F: keyboard reveal also scrolls a clipped map within its host", async (t) => {
  const page = await open(t, { viewport: { width: 320, height: 900 } });
  const root = page.locator("#frequency-map");
  await root.evaluate((e) => {
    const panel = document.createElement("div");
    const spacer = document.createElement("div");
    panel.style.cssText = "position:fixed;top:520px;left:12px;width:296px;height:200px;overflow:auto;z-index:5";
    spacer.style.height = "240px";
    e.before(panel);
    panel.append(e, spacer);
  });
  await pickerFor(root).selectOption(key("node", "mira-north"));
  const reveal = root.getByRole("button", { name: "Reveal selection" });
  await reveal.evaluate((e) => e.scrollIntoView({ block: "start" }));
  const map = root.locator(".gn-map");
  const centerVisible = (e) => {
    const box = e.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    return { inViewport: y >= 0 && y < innerHeight, hit: document.elementsFromPoint(x, y).includes(e),
      focused: e === document.activeElement };
  };
  const before = await map.evaluate(centerVisible);
  assert.equal(before.inViewport, true);
  assert.equal(before.hit, false);
  await reveal.press("Enter");
  assert.deepEqual(await map.evaluate(centerVisible), { inViewport: true, hit: true, focused: true });
});

test("NET-D/F: fit preserves screen geometry when layout units change", async (t) => {
  const page = await open(t);
  await page.evaluate(async () => {
    const { mountNetwork } = await import("/dist/network-browser.js");
    const { frequency, networkOptions } = await import("/demo/network-fixtures.mjs");
    for (const [id, factor] of [["base-units", 1], ["small-units", 0.00001]]) {
      const host = document.createElement("div");
      host.id = id;
      document.querySelector("main").append(host);
      const layout = { nodeRadius: networkOptions.nodeRadius * factor, gap: networkOptions.gap * factor };
      if (!mountNetwork(host, frequency, { name: id, layout }).ok) throw new Error(`Could not mount ${id}`);
    }
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  const mark = (id) => page.locator(`#${id} [data-network-node="station"] rect`);
  const normal = await mark("base-units").boundingBox();
  const small = await mark("small-units").boundingBox();
  assert.ok(normal.width > 8 && Math.abs(normal.width - small.width) < .02,
    `Fitted center width changed from ${normal.width}px to ${small.width}px with layout units`);
});
