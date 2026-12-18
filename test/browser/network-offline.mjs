import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { node, packedConsumer } from "../packed-consumer.mjs";

function dashboard() {
  const root = document.querySelector("main");
  const details = document.querySelector("aside");
  const bands = ["inner", "middle", "outer"].map((id) => ({ id, label: id }));
  const center = { id: "hub", kind: "station", role: "center", label: "Hub" };
  const peers = Array.from({ length: 320 }, (_, i) => ({
    id: `station-${i}`, kind: "station", label: `Station ${i}`,
    role: "peer", bandId: bands[i % bands.length].id,
  }));
  const threads = Array.from({ length: 12 }, (_, i) => ({
    id: `relay-${i}`, kind: "relay", label: `Relay ${i}`, role: "thread",
  }));
  const direct = peers.map(({ id }, i) => ({
    id: i === 0 ? "hub" : `signal-${i}`, kind: "signal", label: `Signal ${i}`,
    role: "direct", source: center.id, target: id,
  }));
  const memberships = peers.slice(0, 160).map(({ id }, i) => ({
    id: `member-${i}`, kind: "signal", label: `Relay membership ${i}`,
    role: "membership", source: id, target: threads[i % threads.length].id,
  }));
  const snapshot = {
    observation: { id: "synthetic", revision: 1 }, bands,
    nodes: [center, ...peers, ...threads],     edges: [...direct, ...memberships],
  };
  if (!GraphitiNetwork.layoutNetwork(snapshot, { nodeRadius: 9, gap: 18 }).ok) {
    throw new Error("Classic layout rejected the synthetic graph");
  }
  const events = [], views = [], violations = [];
  document.addEventListener("securitypolicyviolation", ({ blockedURI, effectiveDirective }) =>
    violations.push([effectiveDirective, blockedURI]));
  const options = {
    name: "Relay dashboard", layout: { nodeRadius: 9, gap: 18 }, showDetails: false,
    motion: { level: "off" },
    presentNode(record, observation) {
      if (record.id === "hub") return {
        label: `Hub v${observation.revision}`, badge: "<verified>", stroke: "#123456", strokeWidth: 2.5,
        avatar: "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
      };
      if (record.id === "station-0") return { avatar: "https://invalid.example/avatar.png", stroke: "url(https://invalid.example/stroke)" };
      if (record.id === "station-1") return { avatar: "data:image/svg+xml;base64,PHN2Zy8+" };
    },
    presentEdge: ({ id }) => id === "hub" ? { label: "<relay>", stroke: "#345678", strokeWidth: 2 } : undefined,
    presentRing: (ring) => ring.kind === "band" && ring.band.id === "inner" ? { stroke: "#56789a", strokeWidth: 2 } : undefined,
    onSelectionChange({ selection, observation, reason }) {
      events.push([reason, selection?.kind ?? null, selection?.record.id ?? null, observation.revision]);
      details.textContent = selection ? `${selection.record.label} / ${observation.revision}` : "No selection";
    },
    onViewChange: (view) => views.push(view),
  };
  function mount(state) {
    const result = GraphitiNetwork.mountNetwork(root, snapshot, { ...options, state });
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    return result.value;
  }
  window.dashboard = { handle: mount(), mount, snapshot, events, views, violations };
  document.querySelector("#clear").onclick = () => window.dashboard.handle.clearSelection();
}

test("NET-J: installed classic mount runs from file HTML under exact script and style hashes", async (t) => {
  const { consumer, cleanup } = packedConsumer(process.env.GRAPHITI_SMOKE_TARBALL);
  t.after(cleanup);
  const file = join(consumer, "dashboard.html");
  node(["-e", `
    const assert = require("node:assert/strict");
    const { createHash } = require("node:crypto");
    const { readFileSync, writeFileSync } = require("node:fs");
    const read = (name) => readFileSync(require.resolve(name), "utf8");
    const bundle = read("graphiti/network-browser-classic.js");
    const css = read("graphiti/network-inline.css");
    const host = ${JSON.stringify(`(${dashboard.toString().replace(/\r\n?/g, "\n")})();`)};
    assert.doesNotMatch(bundle, /<\\/script|\\r|\\u0000|^\\uFEFF/i);
    assert.doesNotMatch(css, /<\\/style|@import|url\\(/i);
    const hash = (text) => "'sha256-" + createHash("sha256").update(text).digest("base64") + "'";
    writeFileSync(process.argv[1], '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">'
      + '<meta http-equiv="Content-Security-Policy" content="default-src \\'none\\'; script-src ' + hash(bundle) + ' ' + hash(host)
      + '; style-src ' + hash(css) + '; img-src data:"><style>' + css + '</style><title>Synthetic dashboard</title>'
      + '<main><p>Host content</p></main><button id="clear">Clear host details</button><aside></aside>'
      + '<script>' + bundle + '</script><script>' + host + '</script>');
  `, file], consumer);

  const browser = await chromium.launch({ ignoreDefaultArgs: ["--hide-scrollbars"],
    args: ["--disable-features=SyntheticPointerActions"] });
  t.after(() => browser.close());
  for (const [width, height, deviceScaleFactor] of [[1440, 900, 1], [1227, 870, 1.5], [320, 700, 1]]) {
    await t.test(`${width}x${height} at ${deviceScaleFactor}x`, async (t) => {
      const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor, hasTouch: true, offline: true });
      t.after(() => context.close());
      const page = await context.newPage();
      const requests = [], errors = [], consoleErrors = [];
      page.on("request", (request) => requests.push(request.url()));
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => { if (message.type() === "error") consoleErrors.push(message.text()); });
      const url = pathToFileURL(file).href;
      await page.goto(url);
      assert.deepEqual(errors, []);
      assert.ok(await page.evaluate(() => Boolean(window.dashboard)), `Dashboard did not mount: ${consoleErrors.join("\n")}`);
      await page.waitForFunction(() => window.dashboard?.views.length > 0, undefined, { timeout: 5000 });
      const map = page.getByRole("region", { name: /Relay dashboard map/ });
      const picker = page.getByLabel("Find a node or relationship");
      const hub = map.locator('[data-network-node="hub"]');
      assert.equal(await map.locator("[data-network-node]").count(), 333);
      assert.equal(await map.locator("[data-network-edge]").count(), 480);
      assert.equal(await picker.locator("option").count(), 814);
      assert.equal(await page.locator(".gn-inspector").count(), 0);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.equal(await hub.locator(".gn-mark-text").allTextContents().then((labels) => labels.join("|")), "Hub v1|<verified>");
      assert.equal(await hub.locator(".gn-node-shape").evaluate((e) => getComputedStyle(e).stroke), "rgb(18, 52, 86)");
      assert.equal(await hub.locator(".gn-node-shape").evaluate((e) => getComputedStyle(e).strokeWidth), "2.5px");
      assert.equal(await map.locator("image").count(), 1);
      const paint = await map.locator('[data-network-edge="hub"] .gn-edge-line').evaluate((e) => getComputedStyle(e).stroke);
      assert.equal(paint, "rgb(52, 86, 120)");
      assert.equal(await map.locator('[data-network-edge="hub"] text').textContent(), "<relay>");
      assert.equal(await map.locator(".gn-ring[stroke]").evaluate((e) => getComputedStyle(e).stroke), "rgb(86, 120, 154)");

      // Keyboard reaches every typed entry and drives the same host details as marks.
      const last = await picker.locator("option").last().evaluate(({ label, value }) => ({ label, value }));
      const [lastKind, lastId] = JSON.parse(last.value);
      await picker.focus();
      await picker.press("End");
      assert.equal(lastKind, "edge");
      assert.ok(last.label.includes(lastId));
      assert.notEqual(await page.locator("aside").textContent(), "No selection");
      const selected = await page.evaluate(() => window.dashboard.handle.select({ kind: "edge", id: "hub" }));
      assert.equal(selected, true);
      assert.equal(await page.locator("aside").textContent(), "Signal 0 / 1");
      await page.locator("#clear").click();
      assert.equal(await page.locator("aside").textContent(), "No selection");
      assert.ok(await page.locator("#clear").evaluate((e) => e === document.activeElement));

      const mapCenter = () => map.evaluate((e) => {
        const box = e.getBoundingClientRect();
        return { x: Math.round(box.left + box.width / 2), y: Math.round(box.top + box.height / 2) };
      });
      const hubPoint = () => hub.locator(".gn-node-shape").evaluate((e) => {
        const box = e.getBoundingClientRect();
        return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
      });
      const worldAt = (point) => map.locator("svg > g").evaluate((e, p) =>
        new DOMPoint(p.x, p.y).matrixTransform(e.getScreenCTM().inverse()).toJSON(), point);
      const anchored = async (point, act) => {
        const before = await worldAt(point);
        await act();
        const after = await worldAt(point);
        assert.ok(Math.hypot(before.x - after.x, before.y - after.y) < 1, `${JSON.stringify({ before, after })}`);
      };
      const point = await mapCenter();
      const wheelAnchor = { x: point.x + 30, y: point.y + 20 };
      await anchored(wheelAnchor, async () => {
        await page.mouse.move(wheelAnchor.x, wheelAnchor.y);
        await page.mouse.wheel(0, -100);
        await page.waitForFunction(() => window.dashboard.views.at(-1).state.zoom > 1);
      });
      await map.press("Home");
      assert.equal(await page.evaluate(() => window.dashboard.handle.getState().zoom), 1);

      const touch = await context.newCDPSession(page);
      const dispatch = (type, ...touchPoints) => touch.send("Input.dispatchTouchEvent", { type, touchPoints });
      const first = { ...point, id: 1, x: point.x - 30 }, second = { ...point, id: 2, x: point.x + 30 };
      await anchored(point, async () => {
        await dispatch("touchStart", first);
        await dispatch("touchStart", first, second);
        await dispatch("touchMove", { ...first, x: first.x - 20 }, { ...second, x: second.x + 20 });
        await dispatch("touchEnd");
      });
      assert.ok(await page.evaluate(() => window.dashboard.handle.getState().zoom > 1));
      await map.press("Home");
      let hit = await hubPoint();
      await page.mouse.move(hit.x, hit.y);
      await page.mouse.down();
      await page.mouse.move(hit.x + 20, hit.y + 12);
      await page.mouse.up();
      assert.equal(await page.locator("aside").textContent(), "No selection");
      await map.press("Home");
      hit = await hubPoint();
      await page.touchscreen.tap(hit.x, hit.y);
      assert.equal(await page.locator("aside").textContent(), "Hub / 1");
      assert.ok(await map.evaluate((e) => document.activeElement === e));

      const replacement = await page.evaluate(() => {
        const { handle, snapshot, events } = window.dashboard;
        const invalid = handle.update({ ...snapshot, nodes: [] });
        const lastGood = { state: handle.getState(), events: events.length, rendered: document.querySelectorAll("[data-network-node]").length };
        const next = { ...snapshot, observation: { ...snapshot.observation, revision: 2 },
          nodes: snapshot.nodes.map((record) => record.id === "hub" ? { ...record, label: "Revised hub" } : record) };
        const started = performance.now();
        for (let i = 0; i < 3; i++) if (!handle.update(next).ok) throw new Error("Valid replacement rejected");
        return { rejected: !invalid.ok, lastGood, events: events.slice(0, 6), elapsed: performance.now() - started,
          retained: handle.getState().selection, absent: handle.select({ kind: "node", id: "missing" }) };
      });
      t.diagnostic(`${replacement.lastGood.rendered} nodes / 480 edges; three updates in ${replacement.elapsed.toFixed(1)} ms`);
      assert.deepEqual(replacement.events, [
        ["mount", null, null, 1], ["select", "edge", lastId, 1], ["select", "edge", "hub", 1],
        ["clear", null, null, 1], ["select", "node", "hub", 1], ["update", "node", "hub", 2],
      ]);
      assert.equal(replacement.rejected, true);
      assert.equal(replacement.lastGood.events, 5);
      assert.deepEqual(replacement.lastGood.state.selection, { kind: "node", id: "hub" });
      assert.deepEqual(replacement.retained, replacement.lastGood.state.selection);
      assert.equal(replacement.absent, false);
      assert.equal(await page.locator("aside").textContent(), "Revised hub / 2");
      assert.equal(await hub.locator(".gn-mark-text").first().textContent(), "Hub v2");

      await page.setViewportSize({ width: width === 320 ? 667 : 320, height: width === 320 ? 340 : 700 });
      const nextCenter = await mapCenter();
      await anchored(nextCenter, async () => {
        await page.mouse.move(nextCenter.x, nextCenter.y);
        await page.mouse.wheel(0, -90);
        await page.waitForFunction(() => window.dashboard.handle.getState().zoom > 1);
      });
      assert.deepEqual(await page.evaluate(() => {
        const { handle } = window.dashboard;
        const focused = document.activeElement;
        const revealed = handle.revealSelection();
        return [revealed, document.activeElement === focused];
      }), [true, true]);
      await map.press("Escape");
      assert.ok(await map.evaluate((e) => document.activeElement === e));
      const teardown = await page.evaluate(async () => {
        const { handle, mount, events, views, violations, snapshot } = window.dashboard;
        if (!handle.select({ kind: "edge", id: "hub" })) throw new Error("Edge select failed");
        const removed = handle.update({ ...snapshot, nodes: [snapshot.nodes[0]], edges: [] });
        if (!removed.ok || handle.getState().selection) throw new Error("Removed selection persisted");
        const restored = mount({ ...handle.getState(), selection: { kind: "edge", id: "hub" } });
        const saved = restored.getState().selection;
        const counts = [events.length, views.length];
        handle.destroy();
        handle.destroy();
        restored.destroy();
        const sentinel = new Error("Intentional mount notification failure");
        let failedMountViews = 0, mountThrew = false;
        try {
          GraphitiNetwork.mountNetwork(document.querySelector("main"),
            { ...snapshot, nodes: [snapshot.nodes[0]], edges: [] },
            { name: "Throwing observer", layout: { nodeRadius: 9, gap: 18 },
              onSelectionChange() { throw sentinel; }, onViewChange() { failedMountViews++; } });
        } catch (error) {
          if (error !== sentinel) throw error;
          mountThrew = true;
        }
        await new Promise(requestAnimationFrame);
        return { saved, counts, after: [events.length, views.length], violations, mountThrew, failedMountViews,
          last: events.slice(-2), remaining: document.querySelector("main").textContent };
      });
      assert.deepEqual(teardown.saved, { kind: "edge", id: "hub" });
      assert.deepEqual(teardown.counts, teardown.after);
      assert.equal(teardown.mountThrew, true);
      assert.equal(teardown.failedMountViews, 0);
      assert.deepEqual(teardown.last, [["update", null, null, 1], ["mount", "edge", "hub", 1]]);
      assert.deepEqual(teardown.violations, []);
      assert.equal(teardown.remaining, "Host content");
      assert.deepEqual(errors, []);
      assert.deepEqual(requests, [url]);
    });
  }
});
