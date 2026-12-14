import assert from "node:assert/strict";
import { once } from "node:events";
import { after, before, test } from "node:test";
import { chromium } from "playwright";
import { createDemoServer } from "../../demo/server.mjs";

let server, browser, url;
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
  page.on("response", (response) => { if (!response.ok()) errors.push(`${response.status()} ${response.url()}`); });
  t.after(async () => { await page.context().close(); assert.deepEqual(errors, []); });
  await page.goto(url);
  await page.locator("#program-lineage [data-lineage-node]").first().waitFor();
  return page;
}
const focused = (page, attribute) => page.evaluate((attribute) => document.activeElement?.getAttribute(attribute), attribute);

test("LIN-E: connected keyboard navigation, edge activation, active names and aggregate drill/up preserve the mount", async (t) => {
  const page = await open(t);
  const root = page.locator("#program-lineage");
  await root.locator('[data-lineage-node="beacon"]').focus();
  await page.keyboard.press("ArrowRight");
  assert.equal(await focused(page, "data-lineage-node"), "coast-family");
  assert.match(await root.locator('[data-lineage-node="coast-family"]').getAttribute("aria-label"), /active today; 3 members/);
  await page.keyboard.press("ArrowDown");
  assert.equal(await focused(page, "data-lineage-edge"), "coast-origin");
  await page.keyboard.press("ArrowDown");
  assert.equal(await focused(page, "data-lineage-edge"), "inland-origin");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ArrowRight");
  assert.equal(await focused(page, "data-lineage-node"), "coast-family");
  await page.keyboard.press("ArrowUp");
  assert.equal(await focused(page, "data-lineage-edge"), "relay-context");
  await page.keyboard.press("Space");
  assert.match(await root.getByRole("status").innerText(), /3 hidden relationships; not a direct split/);
  assert.match(await root.locator(".gl-collapsed-ancestry .gl-edge-line").evaluate((e) => getComputedStyle(e).strokeDasharray), /6/);
  await root.getByRole("button", { name: "Clear selection", exact: true }).click();
  assert.equal(await focused(page, "data-lineage-edge"), "relay-context");
  const identity = await root.locator("section").elementHandle();
  await root.locator('[data-lineage-node="coast-family"]').focus();
  await page.keyboard.press("Enter");
  assert.equal(await root.locator("[data-lineage-node]").count(), 4);
  assert.equal(await focused(page, "data-lineage-node"), "beacon");
  assert.equal(await page.locator("#lineage-scope").innerText(), "Coastal watch programs");
  assert.equal(await identity.evaluate((e) => e === document.querySelector("#program-lineage section")), true);
  await page.locator("#lineage-up").press("Enter");
  assert.equal(await root.locator('[data-lineage-node="coast-family"]').count(), 1);
  assert.equal(await focused(page, "data-lineage-node"), "coast-family");
  await root.locator('[data-lineage-node="coast-family"]').click();
  assert.equal(await root.locator('[data-lineage-node="tide"]').count(), 1);
});

test("LIN-F: atomic replacement, fresh selections, safe full wrapping, focus fallback and independent destroy", async (t) => {
  const page = await open(t);
  const result = await page.evaluate(async () => {
    const { mountLineage } = await import("/dist/lineage-browser.js");
    const { lineageOverview } = await import("/demo/lineage-fixtures.mjs");
    const host = document.createElement("div"); document.body.append(host);
    const events = [];
    const mounted = mountLineage(host, lineageOverview, { name: "Isolated lineage", onSelect: (s) => events.push(s?.record.label ?? null) });
    if (!mounted.ok) throw new Error(JSON.stringify(mounted.diagnostics));
    const view = mounted.value;
    const outside = document.querySelector('#program-lineage [data-lineage-node="beacon"]');
    outside.focus();
    view.update(lineageOverview);
    const outsideFocusPreserved = document.activeElement === outside;
    const card = host.querySelector('[data-lineage-node="beacon"]');
    card.focus(); card.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
    const invalid = view.update({ ...lineageOverview, edges: [...lineageOverview.edges, { ...lineageOverview.edges[0], id: "bad", target: "missing" }] });
    const unchanged = document.activeElement === card && host.querySelector('[data-lineage-node="beacon"]') === card;
    const label = "<img onerror=alert(1)> " + "LongWrappedWord".repeat(12) + " additional words ".repeat(20);
    const replacement = { ...lineageOverview, nodes: lineageOverview.nodes.map((n) => n.id === "beacon" ? { ...n, label } : n) };
    const updated = view.update(replacement);
    const freshSelection = view.getSelection()?.record === replacement.nodes[0];
    const focusRetained = document.activeElement?.getAttribute("data-lineage-node") === "beacon";
    const safe = !host.querySelector("img");
    const wrapped = [...host.querySelectorAll(".gl-card")].every((g) => {
      const rect = g.querySelector("rect").getBBox();
      return [...g.querySelectorAll("text")].every((e) => {
        const box = e.getBBox();
        return box.x >= rect.x && box.y >= rect.y && box.x + box.width <= rect.x + rect.width && box.y + box.height <= rect.y + rect.height;
      });
    });
    view.update({ nodes: [], edges: [], lanes: [] });
    const fallback = document.activeElement === host.querySelector(".gl-surface");
    const cleared = view.getSelection() === null && events.at(-1) === null;
    view.destroy(); view.destroy();
    const afterDestroy = view.update(lineageOverview);
    const initialFailure = mountLineage(host, { ...lineageOverview, nodes: [...lineageOverview.nodes, lineageOverview.nodes[0]] }, { name: "Invalid" });
    const clean = host.children.length === 0;
    host.remove();
    return { invalid: invalid.ok, unchanged, updated: updated.ok, freshSelection, focusRetained, outsideFocusPreserved, safe, wrapped,
      fallback, cleared, afterDestroy: afterDestroy.ok, initialFailure: initialFailure.ok, clean,
      independent: !!document.querySelector("#program-lineage svg") };
  });
  assert.deepEqual(result, { invalid: false, unchanged: true, updated: true, freshSelection: true, focusRetained: true,
    outsideFocusPreserved: true, safe: true, wrapped: true, fallback: true, cleared: true, afterDestroy: false, initialFailure: false, clean: true, independent: true });

  const shadowFocus = await page.evaluate(async () => {
    const { mountLineage } = await import("/dist/lineage-browser.js");
    const { lineageOverview } = await import("/demo/lineage-fixtures.mjs");
    const container = document.body.appendChild(document.createElement("div"));
    const shadow = container.attachShadow({ mode: "open" });
    const host = shadow.appendChild(document.createElement("div"));
    const mounted = mountLineage(host, lineageOverview, { name: "Shadow lineage" });
    if (!mounted.ok) throw new Error(JSON.stringify(mounted.diagnostics));
    shadow.querySelector('[data-lineage-node="relay-family"]').focus();
    const initial = shadow.activeElement?.getAttribute("data-lineage-node");
    mounted.value.update(lineageOverview);
    const retained = shadow.activeElement?.getAttribute("data-lineage-node");
    mounted.value.update({ nodes: [], edges: [], lanes: [] });
    const fallback = shadow.activeElement === shadow.querySelector(".gl-surface");
    mounted.value.destroy();
    container.remove();
    return { initial, retained, fallback };
  });
  assert.deepEqual(shadowFocus, { initial: "relay-family", retained: "relay-family", fallback: true });
});

test("LIN-G: 360px controls, drag-versus-click, touch/pinch, resize and rendered screenshots", async (t) => {
  const page = await open(t, { viewport: { width: 360, height: 800 }, hasTouch: true });
  const root = page.locator("#program-lineage");
  const surface = root.locator(".gl-surface");
  await surface.scrollIntoViewIfNeeded();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.equal(await root.locator("section").getAttribute("data-reduced-motion"), "true");
  const transform = () => root.locator("svg > g").getAttribute("transform");
  const before = await transform();
  const box = await surface.boundingBox();
  await page.mouse.move(box.x + 30, box.y + 60);
  await page.mouse.down(); await page.mouse.move(box.x + 90, box.y + 80, { steps: 4 }); await page.mouse.up();
  assert.notEqual(await transform(), before);
  assert.doesNotMatch(await root.getByRole("status").innerText(), /^Selected/);
  const cdp = await page.context().newCDPSession(page);
  const a = { id: 1, x: Math.round(box.x + 80), y: Math.round(box.y + 80) };
  const b = { id: 2, x: a.x + 50, y: a.y };
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [a] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [a, b] });
  const panned = await transform();
  await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ ...a, x: a.x - 15 }, { ...b, x: b.x + 15 }] });
  assert.notEqual(await transform(), panned);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
  await root.getByRole("combobox").selectOption(JSON.stringify(["node", "relay-family"]));
  assert.equal(await focused(page, "data-lineage-node"), "relay-family");
  await page.setViewportSize({ width: 720, height: 800 });
  assert.equal(await focused(page, "data-lineage-node"), "relay-family");
  await root.getByRole("button", { name: "Fit lineage", exact: true }).click();
  const relay = root.locator('[data-lineage-node="relay-family"]');
  await relay.focus();
  const visible = () => relay.locator("rect").evaluate((card) => {
    const bounds = card.getBoundingClientRect();
    const viewport = card.closest(".gl-surface").getBoundingClientRect();
    return bounds.left >= viewport.left && bounds.right <= viewport.right &&
      bounds.top >= viewport.top && bounds.bottom <= viewport.bottom;
  });
  async function narrowWithFocus() {
    const desktopCamera = await transform();
    await page.setViewportSize({ width: 360, height: 800 });
    await page.waitForFunction((previous) =>
      document.querySelector("#program-lineage svg > g").getAttribute("transform") !== previous, desktopCamera);
    assert.equal(await focused(page, "data-lineage-node"), "relay-family");
    assert.equal(await visible(), true);
  }
  await narrowWithFocus();
  await page.setViewportSize({ width: 720, height: 800 });
  const zoomIn = root.getByRole("button", { name: "Zoom in", exact: true });
  for (let i = 0; i < 5; i++) await zoomIn.click();
  await relay.focus();
  assert.ok((await relay.locator("rect").boundingBox()).width > 360, "Zoomed card must require zoom reduction when narrowed");
  await narrowWithFocus();
  await page.keyboard.press("Space");
  assert.equal(await root.locator('[data-lineage-node="north"]').count(), 1);
  const screenshot = await root.screenshot({ animations: "disabled" });
  assert.equal(screenshot.subarray(1, 4).toString(), "PNG");
  assert.ok(screenshot.length > 5000, "Screenshot contains rendered SVG and controls");
});
