import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { node, packedConsumer } from "../packed-consumer.mjs";
import { compoundDashboard, ringDashboard } from "./network-compound-fixture.mjs";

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

function writeDashboard(consumer, name, script) {
  const file = join(consumer, name);
  node(["-e", `
    const assert = require("node:assert/strict");
    const { createHash } = require("node:crypto");
    const { readFileSync, writeFileSync } = require("node:fs");
    const read = (name) => readFileSync(require.resolve(name), "utf8");
    const bundle = read("graphiti/network-browser-classic.js");
    const css = read("graphiti/network-inline.css");
    const host = ${JSON.stringify(script.replace(/\r\n?/g, "\n"))};
    assert.doesNotMatch(bundle, /<\\/script|\\r|\\u0000|^\\uFEFF/i);
    assert.doesNotMatch(css, /<\\/style|@import|url\\(/i);
    const hash = (text) => "'sha256-" + createHash("sha256").update(text).digest("base64") + "'";
    writeFileSync(process.argv[1], '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">'
      + '<meta http-equiv="Content-Security-Policy" content="default-src \\'none\\'; script-src ' + hash(bundle) + ' ' + hash(host)
      + '; style-src ' + hash(css) + '; img-src data:"><style>' + css + '</style><title>Synthetic dashboard</title>'
      + '<main><p>Host content</p></main><button id="clear">Clear host details</button><aside></aside>'
      + '<script>' + bundle + '</script><script>' + host + '</script>');
  `, file], consumer);
  return file;
}

function focusedEdgesDashboard(mode) {
  const result = GraphitiNetwork.mountNetwork(document.querySelector("main"), {
    observation: { id: "synthetic" },
    bands: [{ id: "near", label: "Near" }],
    nodes: [
      { id: "hub", role: "center", kind: "station", label: "Hub" },
      { id: "peer", role: "peer", kind: "station", label: "Peer", bandId: "near" },
      { id: "team", role: "thread", kind: "team", label: "Team" },
      { id: "zz-team", role: "thread", kind: "team", label: "Other team", bandId: "near" },
    ],
    edges: [
      { id: "direct", role: "direct", kind: "signal", label: "Direct", source: "hub", target: "peer" },
      { id: "activity", role: "activity", kind: "signal", label: "Activity", source: "team", target: "hub" },
      { id: "hub-member", role: "membership", kind: "signal", label: "Hub membership", source: "hub", target: "zz-team" },
      { id: "membership", role: "membership", kind: "signal", label: "Membership", source: "peer", target: "team" },
    ],
  }, {
    name: "Focused edges", layout: { nodeRadius: 9, gap: 18, mode }, centerEdges: "focused", motion: { level: "off" },
    memberFan: mode === "packed-rings" ? "focus" : undefined,
    presentRing: mode === "packed-rings" ? (ring) => ({ label: ring.band?.label ?? "Threads",
      fill: { color: ring.band ? "#296745" : "#8c9397", opacity: .3 } }) : undefined,
    presentNode: ({ role }) => role === "thread" ? { group: { members: [{ id: "peer", label: "Peer" }] } } : undefined,
  });
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  window.network = result.value;
}

test("NET-PR-D / NET-S: installed classic mount renders shaded packed bands in offline hash-CSP HTML", async (t) => {
  const { consumer, cleanup } = packedConsumer(process.env.GRAPHITI_SMOKE_TARBALL);
  t.after(cleanup);
  const file = writeDashboard(consumer, "packed-rings.html", `(${focusedEdgesDashboard.toString()})("packed-rings");`);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 320, height: 640 }, offline: true });
  const requests = [];
  page.on("request", (request) => requests.push(request.url()));
  await page.goto(pathToFileURL(file).href);
  assert.equal(await page.locator(".gn-packed-boundary").count(), 2);
  assert.equal(await page.locator(".gn-packed-boundary.gn-thread-ring").count(), 1);
  assert.equal(await page.locator("[data-network-band-label]:visible").count(), 2);
  assert.deepEqual(await page.locator(".gn-band-shading path").evaluateAll((paths) =>
    paths.map((path) => getComputedStyle(path).fillOpacity)), ["0.3", "0.3"]);
  const picker = page.getByLabel("Find a node or relationship");
  await picker.selectOption(JSON.stringify(["node", "team"]));
  assert.equal(await page.locator(".gn-center-hint").count(), 1);
  assert.equal(await page.locator(".gn-band-shading").evaluate((layer) => getComputedStyle(layer).visibility), "hidden");
  assert.deepEqual(requests, [pathToFileURL(file).href]);
});

test("NET-N: focused center edges are passive and leave the camera alone", async (t) => {
  const { consumer, cleanup } = packedConsumer(process.env.GRAPHITI_SMOKE_TARBALL);
  t.after(cleanup);
  const file = writeDashboard(consumer, "focused-edges.html", `(${focusedEdgesDashboard.toString()})();`);
  const browser = await chromium.launch({ ignoreDefaultArgs: ["--hide-scrollbars"] });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1227, height: 870 }, offline: true });
  await page.goto(pathToFileURL(file).href);
  const map = page.locator(".gn-map");
  const scene = map.locator("svg > g[transform]");
  const hint = map.locator(".gn-center-hint");
  const peer = map.locator('[data-network-node="peer"] .gn-node-shape');
  const outside = page.locator("#clear");
  const picker = page.getByLabel("Find a node or relationship");
  await map.focus();
  await map.press("-");
  const transform = await scene.getAttribute("transform");
  assert.equal(await hint.count(), 0);
  assert.deepEqual(await map.locator("[data-network-edge]").evaluateAll(
    (marks) => marks.map((mark) => mark.dataset.networkEdge)), ["membership"]);
  assert.equal(await map.locator(".gn-arrow, .gn-edge-hit").count(), 2);
  assert.deepEqual(await picker.locator("optgroup[label=Relationships] option").evaluateAll(
    (options) => options.map(({ value }) => JSON.parse(value)[1])), ["membership"]);

  await peer.hover();
  assert.equal(await hint.count(), 1);
  const peerPath = await hint.getAttribute("d");
  assert.equal(await hint.evaluate((path) => getComputedStyle(path).pointerEvents), "none");
  await outside.hover();
  assert.equal(await hint.count(), 0);

  const gateway = map.getByRole("button", { name: /^Preview group: Team \[team\]\./ });
  const navigator = map.locator(".gn-group-focus");
  async function focusTeam() {
    await navigator.focus();
    if (!(await navigator.getAttribute("aria-label")).startsWith("Preview group: Team ")) {
      await page.keyboard.press("ArrowRight");
    }
    assert.equal(await gateway.count(), 1);
  }
  await focusTeam();
  assert.equal(await hint.count(), 1);
  assert.notEqual(await hint.getAttribute("d"), peerPath);
  assert.equal(await map.getByRole("group", { name: "Members of Team" }).getByRole("button").count(), 1);
  await outside.focus();
  assert.equal(await hint.count(), 0);

  await picker.selectOption(JSON.stringify(["node", "peer"]));
  await focusTeam();
  assert.equal(await hint.count(), 1);
  assert.equal(await hint.getAttribute("d"), peerPath);
  assert.equal(await page.getByLabel("Incident relationships").locator("option").count(), 2);
  assert.equal(await page.evaluate(() => window.network.select({ kind: "edge", id: "direct" })), false);
  await page.evaluate(() => window.network.clearSelection());
  assert.equal(await hint.count(), 0);
  assert.equal(await scene.getAttribute("transform"), transform);

  await map.focus();
  await peer.hover();
  assert.equal(await hint.count(), 1);
  await page.keyboard.press("+");
  assert.equal(await hint.count(), 0, "keyboard zoom clears hover without pointer movement");

  await map.press("-");
  await focusTeam();
  assert.match(await hint.getAttribute("class"), /gn-center-hint-activity/);
  for (let i = 0; i < 12 && !(await navigator.getAttribute("aria-label")).includes("Other team"); i += 1) {
    await page.keyboard.press("+");
  }
  assert.match(await navigator.getAttribute("aria-label"), /^Preview group: Other team/);
  assert.ok(await navigator.evaluate((button) => document.activeElement === button));
  assert.equal(await hint.count(), 1);
  assert.match(await hint.getAttribute("class"), /gn-center-hint-membership/);

  await picker.selectOption(JSON.stringify(["node", "peer"]));
  const groupLabel = await navigator.getAttribute("aria-label");
  await navigator.focus();
  assert.match(await hint.getAttribute("class"), /gn-center-hint-direct/);
  await page.evaluate(() => window.network.clearSelection());
  assert.equal(await hint.count(), 0);
  assert.ok(await navigator.evaluate((button) => document.activeElement === button));
  await page.keyboard.press("ArrowRight");
  assert.equal(await navigator.getAttribute("aria-label"), groupLabel, "the navigator has only one visible group");
  assert.equal(await hint.count(), 1);
  assert.match(await hint.getAttribute("class"), /gn-center-hint-membership/);
});

test("NET-L: rosters and labels run in the packed classic mount under hash CSP", async (t) => {
  const { consumer, cleanup } = packedConsumer(process.env.GRAPHITI_SMOKE_TARBALL);
  t.after(cleanup);
  const file = writeDashboard(consumer, "rings.html", `(${ringDashboard.toString()})({size: 40});`);
  const browser = await chromium.launch({ ignoreDefaultArgs: ["--hide-scrollbars"] });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 320, height: 824 }, offline: true });
  const requests = [];
  await page.addInitScript(() => {
    window.violations = [];
    document.addEventListener("securitypolicyviolation", ({ effectiveDirective }) => window.violations.push(effectiveDirective));
  });
  page.on("request", (request) => requests.push(request.url()));
  await page.goto(pathToFileURL(file).href);
  const map = page.locator(".gn-map");
  await map.getByRole("button", { name: /^Preview group: Field team\./ }).focus();
  assert.equal(await map.getByRole("group", { name: "Members of Field team" }).getByRole("button").count(), 40);
  assert.equal(await map.locator(".gn-member-page").count(), 0);
  assert.deepEqual(requests, [pathToFileURL(file).href]);
  assert.deepEqual(await page.evaluate(() => window.violations), []);
});

test("NET-J: installed classic mount runs from file HTML under exact script and style hashes", async (t) => {
  const { consumer, cleanup } = packedConsumer(process.env.GRAPHITI_SMOKE_TARBALL);
  t.after(cleanup);
  const file = writeDashboard(consumer, "dashboard.html", `(${dashboard.toString()})();`);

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

      await verifyScalarInputs({ map, hub, page, context, t, requests, errors, url, width, lastId });
    });
  }
});

test("NET-K: file HTML fits host-banded group marks and preserves evidence and input", async (t) => {
  const { consumer, cleanup } = packedConsumer(process.env.GRAPHITI_SMOKE_TARBALL);
  t.after(cleanup);
  const browser = await chromium.launch({ ignoreDefaultArgs: ["--hide-scrollbars"] });
  t.after(() => browser.close());
  const captures = process.env.GRAPHITI_BANDED_CAPTURES;
  for (const [width, height, deviceScaleFactor, size] of [[1440, 900, 1, 41], [1227, 870, 1.5, 333], [320, 700, 1, 8]]) {
    await t.test(`${size} records, ${width}x${height} at ${deviceScaleFactor}x`, async (t) => {
      const file = writeDashboard(consumer, `banded-${width}.html`,
        `(${compoundDashboard})({api:GraphitiNetwork,size:${size},circles:true,compoundCaptions:true,bandedThreads:true});`);
      const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor, offline: true, hasTouch: true });
      t.after(() => context.close());
      const page = await context.newPage();
      page.setDefaultTimeout(6000);
      const errors = [], requests = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("request", (request) => requests.push(request.url()));
      const url = pathToFileURL(file).href;
      await page.goto(url);
      const map = page.getByRole("region", { name: /Compound dashboard map/ });
      const fit = page.getByRole("button", { name: "Fit map" });
      const group = map.locator('[data-network-node="relay-a"]');
      const caption = map.locator(".gn-caption:visible").getByText("Northern relay", { exact: true });
      const member = map.locator('[data-network-member="kit-a"]');
      if (captures) {
        assert.equal(await page.evaluate(() => {
          const { handle, snapshot } = window.compound;
          return handle.update({ ...snapshot, nodes: snapshot.nodes.map((node) => {
            if (node.role !== "thread") return node;
            const { bandId, ...outerThread } = node;
            return outerThread;
          }) }).ok;
        }), true);
        await fit.click();
        await map.screenshot({ path: join(captures, `before-${width}.png`) });
        assert.equal(await page.evaluate(() => window.compound.handle.update(window.compound.snapshot).ok), true);
      }
      await fit.click();
      const geometry = await map.evaluate((element) => {
        const centerOf = (mark) => new DOMPoint(0, 0).matrixTransform(mark.getScreenCTM());
        const hub = centerOf(element.querySelector('[data-network-node="hub"]'));
        const { left, top, right, bottom } = element.getBoundingClientRect();
        const rings = [...element.querySelectorAll(".gn-ring")].map((ring) => ring.r.baseVal.value * ring.getScreenCTM().a);
        const marks = [...element.querySelectorAll("[data-network-node]")].map((mark) => {
          const shape = mark.querySelector(".gn-node-shape");
          const { x, y } = centerOf(mark);
          const box = shape.getBoundingClientRect();
          return [mark.dataset.networkNode, Math.hypot(x - hub.x, y - hub.y),
            box.width > 0 && box.height > 0 && box.left >= left && box.right <= right && box.top >= top && box.bottom <= bottom];
        });
        return { marks, rings };
      });
      assert.equal(geometry.marks.length, size);
      assert.ok(geometry.marks.every(([, , inView]) => inView), "Fit must contain every mark");
      assert.equal(geometry.rings.length, 4, "All threads opted in; only host bands should be visible");
      const radiusById = new Map(geometry.marks.map(([id, radius]) => [id, radius]));
      for (const [id, index] of [["station-0", 0], ["relay-a", 0], ["relay-b", 1], ["relay-c", 2], ["relay-d", 3]]) {
        assert.ok(Math.abs(radiusById.get(id) - geometry.rings[index]) < 0.01, `${id} is not painted on its band`);
      }
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.equal(await group.locator("circle.gn-node-shape").count(), 1);
      const portrait = group.locator("image[data-network-avatar-loaded]");
      await portrait.waitFor();
      assert.match(await portrait.evaluate((image) => getComputedStyle(image).clipPath), /^circle\(/);
      await caption.waitFor();
      assert.equal(await caption.evaluate((label) => getComputedStyle(label).fontSize), "12px");
      if (captures) await map.screenshot({ path: join(captures, `fit-${width}.png`) });

      const picker = page.getByLabel("Find a node or relationship");
      const picked = JSON.stringify(["node", "relay-a"]);
      await picker.selectOption(picked);
      assert.match(await picker.locator("option:checked").textContent(), /Thread; Today/);
      await member.waitFor();
      await member.tap();
      assert.deepEqual(await page.evaluate(() => window.compound.activations[0]), ["relay-a", "kit-a", "Kit Avery Mora", 1]);
      await member.focus();
      await member.press("Enter");
      assert.equal(await page.evaluate(() => window.compound.activations.length), 2);
      if (captures) await map.screenshot({ path: join(captures, `detail-${width}.png`) });

      await map.press("+");
      await map.press("ArrowRight");
      const invalid = await page.evaluate(() => {
        const { handle, snapshot, events } = window.compound;
        const inspect = () => [handle.getState(), events.length, document.querySelector(".gn-node.gn-selected")?.getAttribute("transform")];
        const before = inspect();
        const updates = ["absent", 12n].map((bandId) => {
          const result = handle.update({ ...snapshot, nodes: snapshot.nodes.map((node) =>
            node.id === "relay-a" ? { ...node, bandId } : node) });
          return { after: inspect(), result };
        });
        return { before, updates };
      });
      assert.ok(invalid.before[0].zoom > 1);
      assert.notEqual(invalid.before[0].center.x, 0);
      for (const { after, result } of invalid.updates) {
        assert.deepEqual(after, invalid.before);
        assert.equal(result.ok, false);
        assert.deepEqual(result.diagnostics.map(({ code, id, field }) => [code, id, field]),
          [["invalid-band", "relay-a", "bandId"]]);
      }
      assert.equal(await picker.inputValue(), picked);
      const selectedEvidence = await page.evaluate(() => {
        const { handle, snapshot } = window.compound;
        const layout = GraphitiNetwork.layoutNetwork(snapshot, { nodeRadius: 9, gap: 18 });
        const incident = layout.value.incidentEdges("relay-a").map(({ edge }) => [edge.role, edge.evidenceKeys]);
        const next = { ...snapshot, observation: { id: "synthetic", revision: 2 },
          nodes: snapshot.nodes.map((node) => node.id === "relay-a" ? { ...node, bandId: "older" } : node) };
        return { incident, updated: handle.update(next).ok };
      });
      assert.deepEqual(selectedEvidence, { incident: [
        ["activity", ["shared-chat-observation"]], ["membership", ["roster-observation"]],
      ], updated: true });
      await fit.click();
      assert.match(await picker.locator("option:checked").textContent(), /Thread; Older/);
      assert.equal(await map.locator(".gn-edge.gn-direct").count(), size - 5);
      assert.deepEqual(errors, []);
      assert.deepEqual(requests, [url]);
    });
  }
});

test("NET-K: a dense inner-band thread title uses nearby space only when its primary slots are blocked", async (t) => {
  const { consumer, cleanup } = packedConsumer(process.env.GRAPHITI_SMOKE_TARBALL);
  t.after(cleanup);
  const file = writeDashboard(consumer, "banded-title.html", `(${() => {
    const peerCounts = [5, 11, 12];
    const bands = peerCounts.map((_, index) => ({ id: `band-${index}`, label: `Band ${index + 1}` }));
    const center = { id: "hub", kind: "station", role: "center", label: "Hub" };
    const thread = { id: "relay", kind: "relay", role: "thread", bandId: bands[0].id, label: "Synthetic Weekend Research Circle" };
    const peers = bands.flatMap(({ id: bandId }, band) => Array.from({ length: peerCounts[band] }, (_, i) => ({
      id: `station-${band}-${i}`, kind: "station", role: "peer", bandId, label: `Station ${band}-${i}`,
    })));
    const observation = { id: "synthetic", revision: 1 };
    const snapshot = { observation, bands, nodes: [center, thread], edges: [] };
    const result = GraphitiNetwork.mountNetwork(document.querySelector("main"), snapshot, {
      name: "Banded title", layout: { nodeRadius: 9, gap: 18 }, showDetails: false,
      motion: { level: "off" }, nodeShape: "circle", readableLabels: true,
    });
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    window.densify = () => result.value.update({ ...snapshot, observation: { ...observation, revision: 2 },
      nodes: [...snapshot.nodes, ...peers] }).ok;
  }})();`);
  const browser = await chromium.launch({ ignoreDefaultArgs: ["--hide-scrollbars"] });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, offline: true });
  await page.goto(pathToFileURL(file).href);
  const map = page.getByRole("region", { name: /Banded title map/ });
  const title = "Synthetic Weekend Research Circle";
  const caption = map.locator(".gn-caption").filter({ hasText: title });
  const mark = map.locator('[data-network-node="relay"] .gn-node-shape');
  const primary = await caption.boundingBox();
  assert.ok(primary, "The unobstructed thread caption must paint");
  const anchor = await mark.boundingBox();
  assert.ok(Math.abs(primary.x + primary.width / 2 - anchor.x - anchor.width / 2) < 1);
  assert.ok(Math.abs(anchor.y - primary.y - primary.height - 3) < 1, "The primary position stays just above the mark");
  assert.equal(await map.locator(".gn-caption-leaders line:visible").count(), 0);

  assert.equal(await page.evaluate(() => window.densify()), true);
  await page.getByRole("button", { name: "Fit map" }).click();
  const placed = await caption.boundingBox();
  assert.ok(placed, "The dense inner-band title must paint even when the primary slots are blocked");
  const surface = await map.boundingBox();
  assert.ok(placed.x >= surface.x && placed.y >= surface.y &&
    placed.x + placed.width <= surface.x + surface.width && placed.y + placed.height <= surface.y + surface.height);
  assert.equal(placed.height, 30, "The full title paints across two horizontal lines");
  assert.ok(await caption.locator("span").evaluate((text) => text.scrollHeight === text.clientHeight),
    "The two-line caption does not truncate the title");
  const leader = map.locator('.gn-caption-leaders line:not([visibility="hidden"])');
  assert.equal(await leader.count(), 1, "The displaced title has a leader while the primary title did not");
  const [startX, startY, endX, endY] = await leader.evaluate((line) => {
    const matrix = line.getScreenCTM();
    return [new DOMPoint(line.x1.baseVal.value, line.y1.baseVal.value),
      new DOMPoint(line.x2.baseVal.value, line.y2.baseVal.value)]
      .flatMap((point) => { const { x, y } = point.matrixTransform(matrix); return [x, y]; });
  });
  const source = await mark.boundingBox();
  assert.ok(Math.abs(Math.hypot(startX - source.x - source.width / 2, startY - source.y - source.height / 2) -
    source.width / 2) < 1, "The leader starts on the same thread mark");
  assert.ok(endX >= placed.x - 1 && endX <= placed.x + placed.width + 1 &&
    endY >= placed.y - 1 && endY <= placed.y + placed.height + 1, "The leader reaches the displaced title");
  const overlaps = await caption.evaluate((label) => {
    const box = label.getBoundingClientRect();
    return [...label.closest(".gn-map").querySelectorAll(".gn-node-shape, .gn-caption:not([hidden])")]
      .filter((other) => other !== label).some((other) => {
        const rect = other.getBoundingClientRect();
        return box.left < rect.right && box.right > rect.left && box.top < rect.bottom && box.bottom > rect.top;
      });
  });
  assert.equal(overlaps, false);
  assert.equal(await page.getByLabel("Find a node or relationship").locator("option").filter({ hasText: title })
    .textContent(), `${title} [relay] - Thread; Band 1`);
});

test("NET-J: opt-in member and count captions paint together before activation", async (t) => {
  const { consumer, cleanup } = packedConsumer(process.env.GRAPHITI_SMOKE_TARBALL);
  t.after(cleanup);
  const browser = await chromium.launch({ ignoreDefaultArgs: ["--hide-scrollbars"] });
  t.after(() => browser.close());
  for (const [width, height, dpr, size, motion] of [[797, 824, 1.5, 333, "off"], [320, 700, 1, 41, "reduced"]]) {
    await t.test(`${size} records, ${width}x${height} at ${dpr}x`, async (t) => {
      const file = writeDashboard(consumer, `captions-${width}.html`,
        `(${compoundDashboard})({api:GraphitiNetwork,size:${size},motion:"${motion}",circles:${width === 320},compoundCaptions:true});`);
      const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: dpr, offline: true });
      t.after(() => page.close());
      page.setDefaultTimeout(4000);
      const requests = [], errors = [];
      page.on("request", (request) => requests.push(request.url()));
      page.on("pageerror", (error) => errors.push(error.message));
      await page.addInitScript(() => {
        window.violations = [];
        document.addEventListener("securitypolicyviolation", (event) => window.violations.push(event.effectiveDirective));
      });
      const url = pathToFileURL(file).href;
      await page.goto(url);
      const map = page.getByRole("region", { name: /Compound dashboard map/ });
      const preview = map.locator(".gn-preview");
      const member = (id) => map.locator(`[data-network-member="${id}"]`);
      const group = (id) => map.locator(`[data-network-node="${id}"] .gn-node-shape`);
      const bounds = await map.boundingBox();
      async function painted(kind, offset, entries) {
        const captions = map.locator(`.gn-caption-${kind}`);
        const leaders = map.locator(".gn-caption-leaders line");
        const badges = await map.locator(".gn-icon-badge:visible")
          .evaluateAll((chips) => chips.map((chip) => chip.getBoundingClientRect().toJSON()));
        const boxes = [];
        assert.equal(await captions.count(), entries.length);
        for (const [i, [text, anchor]] of entries.entries()) {
          const caption = captions.nth(i);
          assert.equal(await caption.textContent(), text);
          const box = await caption.boundingBox();
          const mark = await anchor.boundingBox();
          assert.ok(box && box.width > 30 && box.height >= 15 &&
            box.x >= bounds.x && box.y >= bounds.y &&
            box.x + box.width <= bounds.x + bounds.width && box.y + box.height <= bounds.y + bounds.height,
          `${text}: ${JSON.stringify({ box, bounds, mark, obstacles: !box && await map
            .locator(".gn-preview:visible, .gn-member:visible, .gn-caption-count:visible, .gn-caption-member:visible")
            .evaluateAll((elements) => elements.map((e) => [e.textContent?.slice(0, 30), e.getBoundingClientRect().toJSON()])) })}`);
          assert.ok(mark);
          for (const chip of badges) {
            assert.ok(box.x >= chip.right || box.x + box.width <= chip.left ||
              box.y >= chip.bottom || box.y + box.height <= chip.top, `${text} overlaps an icon badge`);
          }
          const leader = leaders.nth(i + offset);
          const line = await leader.evaluate((e) => {
            const { left, top } = e.ownerSVGElement.getBoundingClientRect();
            return [left + e.x1.baseVal.value, top + e.y1.baseVal.value,
              left + e.x2.baseVal.value, top + e.y2.baseVal.value, e.getAttribute("visibility")];
          });
          assert.equal(line[4], null);
          assert.ok(Math.hypot(line[0] - mark.x - mark.width / 2, line[1] - mark.y - mark.height / 2) <= mark.width / 2 + 3);
          assert.ok(line[2] >= box.x - 1 && line[2] <= box.x + box.width + 1 &&
            line[3] >= box.y - 1 && line[3] <= box.y + box.height + 1);
          for (const other of boxes) {
            assert.ok(box.x >= other.x + other.width || box.x + box.width <= other.x ||
              box.y >= other.y + other.height || box.y + box.height <= other.y);
          }
          boxes.push(box);
          const png = await caption.screenshot({ scale: "css" });
          assert.ok(await caption.evaluate(async (e, data) => {
            const image = new Image();
            image.src = `data:image/png;base64,${data}`;
            await image.decode();
            const canvas = document.createElement("canvas");
            canvas.width = image.width; canvas.height = image.height;
            const ctx = canvas.getContext("2d");
            ctx.drawImage(image, 0, 0);
            const pixels = ctx.getImageData(0, 0, image.width, image.height).data;
            const ink = getComputedStyle(e).color.match(/\d+/g).map(Number);
            let painted = 0;
            for (let j = 0; j < pixels.length; j += 4) {
              if (ink.every((channel, c) => Math.abs(channel - pixels[j + c]) <= 3)) painted++;
            }
            return painted > 4;
          }, png.toString("base64")), `expected painted text for ${text}`);
        }
      }
      assert.equal(await preview.isVisible(), false);
      assert.equal(await map.locator('[data-network-badges="relay-c"] .gn-icon-badge:visible').count(), 1);
      await painted("count", 0, [
        ["5 listed / 12 known", group("relay-a")], ["Roster size unknown", group("relay-b")],
        ["2 linked / 4 unlinked", group("relay-c")], ["3 listed", group("relay-d")],
      ]);
      const initial = await page.evaluate(() => window.compound.handle.getState());
      await group("relay-a").hover();
      assert.equal(await member("kit-c").locator(".gn-icon-badge:visible").count(), 1);
      const firstPage = [["Kit Mora", member("kit-a")], ["Kai Moon", member("kit-b")], ["Rae Singh", member("kit-c")]];
      await painted("member", 4, firstPage);
      assert.equal(await preview.locator(".gn-group-count").textContent(), "5 listed / 12 known");
      assert.deepEqual(await map.locator(".gn-member-face img:visible").evaluateAll(async (images) =>
        Promise.all(images.map(async (image) => { await image.decode(); return image.naturalWidth; }))), [68, 68, 68]);
      for (const id of ["kit-a", "kit-b", "kit-c"]) {
        const hit = await member(id).boundingBox();
        assert.equal(hit.width, 44);
        assert.equal(hit.height, 44);
        assert.ok(await member(id).evaluate((button) => {
          const { left, top } = button.getBoundingClientRect();
          return button.contains(document.elementFromPoint(left + 22, top + 22)) &&
            !button.contains(document.elementFromPoint(left + 1, top + 1));
        }));
      }
      await member("kit-b").hover();
      assert.equal(await preview.locator("strong").textContent(), "Kai Arden Moon");
      await member("kit-b").click();
      await map.getByRole("button", { name: "Next member page" }).click();
      await painted("member", 4, [
        ["Lee Neri of the International Observatory", member("operator-d")], ["Jules Soto", member("operator-e")],
      ]);
      assert.equal(await preview.locator("strong").textContent(), "Lee Neri of the International Observatory");
      await page.keyboard.press("ArrowRight");
      assert.match(await member("operator-e").getAttribute("aria-label"), /^Jules Adrian Soto/);
      assert.equal(await preview.locator("strong").textContent(), "Jules Adrian Soto");
      await page.keyboard.press("Enter");
      assert.deepEqual(await page.evaluate(() => window.compound.activations),
        [["relay-a", "kit-b", "Kai Arden Moon", 1], ["relay-a", "operator-e", "Jules Adrian Soto", 1]]);
      assert.deepEqual(await page.evaluate(() => window.compound.handle.getState()), initial);
      await page.keyboard.press("Escape");
      const detail = await page.evaluate(() => {
        const { handle } = window.compound;
        handle.select({ kind: "node", id: "relay-a" });
        handle.revealSelection();
        return handle.getState();
      });
      assert.ok(detail.zoom > initial.zoom);
      await painted("member", 4, firstPage);
      await page.getByRole("button", { name: "Fit map" }).click();
      assert.equal(await page.evaluate(() => window.compound.handle.getState().zoom), initial.zoom);
      assert.deepEqual(requests, [url]);
      assert.deepEqual(errors, []);
      assert.deepEqual(await page.evaluate(() => window.violations), []);
      if (width === 797) for (const custom of [true, false]) {
        const scalarFile = writeDashboard(consumer, `captions-scalar-${custom}.html`,
          `(${compoundDashboard})({api:GraphitiNetwork,compoundCaptions:true,readableLabels:false,
            centerCaption:${custom ? '"Observatory"' : "null"}});`);
        await page.goto(pathToFileURL(scalarFile).href);
        const counts = map.locator(".gn-caption-count:visible");
        assert.equal(await counts.count(), 4);
        assert.equal(await map.locator(custom ? ".gn-mark-text" : ".gn-label")
          .getByText(custom ? "Observatory" : "Central Observatory", { exact: true }).count(), 1);
        const collisions = await counts.evaluateAll((captions) => {
          const labels = [...document.querySelectorAll(".gn-mark-text, .gn-label")].map((e) => e.getBoundingClientRect());
          return captions.filter((e) => {
            const a = e.getBoundingClientRect();
            return labels.some((b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top);
          }).map((e) => e.textContent);
        });
        assert.deepEqual(collisions, [], "Opt-in count captions must not cover existing scalar node labels");
      }
    });
  }
});

test("NET-J: compound marks and exact names are painted and independently actionable offline", async (t) => {
  const { consumer, cleanup } = packedConsumer(process.env.GRAPHITI_SMOKE_TARBALL);
  t.after(cleanup);
  const browser = await chromium.launch({ ignoreDefaultArgs: ["--hide-scrollbars"],
    args: ["--disable-features=SyntheticPointerActions"] });
  t.after(() => browser.close());
  for (const [width, height, dpr, size, motion] of [[1440, 900, 1, 41, "off"], [1227, 870, 1.5, 333, "reduced"], [320, 700, 1, 41, "reduced"]]) {
    await t.test(`${size} records, ${width}x${height} at ${dpr}x, ${motion}`, async (t) => {
      const file = writeDashboard(consumer, `compound-${width}.html`,
        `(${compoundDashboard})({api:GraphitiNetwork,size:${size},motion:${JSON.stringify(motion)},circles:${width === 320}});`);
      const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr, offline: true, hasTouch: true });
      t.after(() => context.close());
      const page = await context.newPage();
      const requests = [], errors = [];
      page.setDefaultTimeout(6000);
      page.on("request", (request) => requests.push(request.url()));
      page.on("pageerror", (error) => errors.push(error.message));
      await page.addInitScript(() => {
        window.violations = [];
        document.addEventListener("securitypolicyviolation", ({ effectiveDirective, blockedURI }) =>
          window.violations.push([effectiveDirective, blockedURI]));
      });
      const url = pathToFileURL(file).href;
      await page.goto(url);
      const map = page.getByRole("region", { name: /Compound dashboard map/ });
      const group = map.locator('[data-network-node="relay-a"]');
      const preview = map.locator(".gn-preview");
      const captions = map.locator(".gn-caption:visible");
      const member = (id) => map.locator(`[data-network-member="${id}"]`);
      const gateway = map.locator(".gn-group-focus");
      const picker = page.getByLabel("Find a node or relationship");
      await page.waitForFunction(() => window.compound?.views.length > 0);
      const checkBounds = async (locator, minWidth, minHeight) => {
        await locator.waitFor();
        const box = await locator.boundingBox();
        const bounds = await map.boundingBox();
        assert.ok(box.width >= minWidth && box.height >= minHeight &&
          box.x >= bounds.x && box.y >= bounds.y &&
          box.x + box.width <= bounds.x + bounds.width && box.y + box.height <= bounds.y + bounds.height,
        JSON.stringify({ box, bounds }));
        return box;
      };
      const captured = process.env.GRAPHITI_COMPOUND_CAPTURES;
      if (captured) {
        const baseline = await context.newPage();
        const beforeFile = writeDashboard(consumer, `compound-before-${width}.html`,
          `(${compoundDashboard})({api:GraphitiNetwork,size:${size},legacy:true,motion:"off"});`);
        await baseline.goto(pathToFileURL(beforeFile).href);
        await baseline.getByRole("region", { name: /Compound dashboard map/ }).screenshot({ path: join(captured, `before-${width}.png`) });
        await baseline.close();
        await map.screenshot({ path: join(captured, `fit-${width}.png`) });
      }
      const paint = async (locator, colors) => {
        const screenshot = await locator.screenshot({ scale: "css" });
        const pixels = await page.evaluate(async (encoded) => {
          const image = new Image();
          image.src = `data:image/png;base64,${encoded}`;
          await image.decode();
          const canvas = document.createElement("canvas");
          canvas.width = image.width;
          canvas.height = image.height;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(image, 0, 0);
          return [ctx.getImageData(Math.floor(image.width / 2), Math.floor(image.height / 2), 1, 1).data,
            ctx.getImageData(2, 2, 1, 1).data].map((pixel) => Array.from(pixel).slice(0, 3));
        }, screenshot.toString("base64"));
        assert.deepEqual(pixels[0], colors, `painted center in ${JSON.stringify(pixels)}`);
        assert.notDeepEqual(pixels[1], colors, "portrait must not paint the clipped corner");
      };
      const state = () => page.evaluate(() => window.compound.handle.getState());
      const topology = () => map.locator("[data-network-node], [data-network-edge]").evaluateAll((marks) => marks.map((mark) =>
        [mark.getAttribute("data-network-node"), mark.getAttribute("data-network-edge"),
          mark.getAttribute("transform"), mark.querySelector(".gn-edge-line")?.getAttribute("d")]));
      const checkCount = async (n) => assert.equal(await map.locator(".gn-member:visible").count(), n);
      const scroll = () => page.evaluate(() => [window.scrollX, window.scrollY]);
      const before = await topology();
      assert.equal(before.length, 2 * size - 1);
      assert.equal(await picker.locator("option").count(), 2 * size);
      if (width === 320) {
        assert.equal(await map.locator("circle.gn-node-shape").count(), size);
        assert.equal(await map.locator('[data-network-node="hub"] .gn-portrait-initials').textContent(), "CO");
        assert.equal(await group.locator("image").evaluate((e) => getComputedStyle(e).clipPath), "circle(50%)");
      } else {
        assert.equal(await map.locator('[data-network-node="hub"] rect.gn-node-shape').count(), 1);
        assert.equal(await group.locator("path.gn-node-shape").count(), 1);
      }
      const title = captions.getByText("Northern relay", { exact: true });
      const centerCaption = captions.getByText("Observatory", { exact: true });
      await checkBounds(title, 55, 14);
      await checkBounds(centerCaption, 40, 14);
      assert.equal(await title.evaluate((node) => getComputedStyle(node).fontSize), "12px");
      const captionCount = await captions.count();
      assert.ok(captionCount >= 3);
      t.diagnostic(`${captionCount} collision-placed captions at fit; group and center captions are 12 CSS px`);
      const beforeState = await state();
      const beforeScroll = await scroll();
      await group.hover();
      await checkCount(3);
      await checkBounds(preview, 85, 26);
      assert.equal(await preview.locator("strong").textContent(), await page.evaluate(() => window.compound.fullname));
      assert.ok(await preview.evaluate((e) => e.scrollHeight <= e.clientHeight + 1 && e.scrollWidth <= e.clientWidth + 1));
      assert.equal(await preview.evaluate((e) => getComputedStyle(e).pointerEvents), "none");
      assert.equal(await preview.locator(".gn-group-count").textContent(), "3 members");
      assert.equal(await preview.locator("strong").evaluate((e) => getComputedStyle(e).fontSize), "13px");
      assert.deepEqual(await state(), beforeState);
      assert.deepEqual(await topology(), before);
      assert.deepEqual(await scroll(), beforeScroll);
      assert.deepEqual(await page.evaluate(() => window.compound.events), [["mount", null]]);
      assert.equal(await map.locator('[data-network-node="station-0"]').getAttribute("data-network-group-context"), "related");
      assert.equal(await map.locator('[data-network-node="station-1"]').getAttribute("data-network-group-context"), "other");
      assert.equal(await map.locator("[data-network-edge][data-network-group-context]").count(), 0);
      for (const id of ["kit-a", "kit-b", "kit-c"]) await checkBounds(member(id), 44, 44);
      assert.equal(await member("kit-c").locator("img").count(), 0);
      assert.equal(await member("kit-c").locator(".gn-member-face").textContent(), "KS");
      assert.equal(await member("kit-c").locator(".gn-member-badge").textContent(), "<C>");
      await member("kit-a").locator("img").waitFor();
      await member("kit-b").locator("img").waitFor();
      assert.deepEqual(await map.locator(".gn-member img").evaluateAll(async (images) =>
        Promise.all(images.map(async (image) => { await image.decode(); return [image.naturalWidth, image.naturalHeight]; }))),
      [[68, 44], [68, 44]]);
      await paint(member("kit-a"), [36, 95, 119]);
      await paint(member("kit-b"), [141, 60, 89]);
      await member("kit-b").hover();
      await checkCount(3);
      assert.equal(await preview.locator("strong").textContent(), "Kit Mora");
      await page.mouse.move(0, 0);
      await checkCount(0);
      assert.deepEqual(await state(), beforeState);

      await map.focus();
      await page.keyboard.press("Tab");
      assert.ok(await gateway.evaluate((e) => e === document.activeElement));
      await checkCount(3);
      assert.equal((await state()).selection, null);
      await page.keyboard.press("Tab");
      assert.ok(await member("kit-a").evaluate((e) => e === document.activeElement));
      await page.keyboard.press("Enter");
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("Space");
      assert.deepEqual(await page.evaluate(() => window.compound.activations),
        [["relay-a", "kit-a", "Kit Mora", 1], ["relay-a", "kit-b", "Kit Mora", 1]]);
      assert.deepEqual(await state(), beforeState);
      await page.keyboard.press("Escape");
      await checkCount(0);
      assert.ok(await map.evaluate((e) => e === document.activeElement));
      await page.keyboard.press("Tab");
      if (size === 333) {
        await gateway.press("ArrowRight");
        assert.equal(await preview.locator("strong").textContent(), "Southern Relay");
        await page.keyboard.press("Tab");
        const oldButton = await member("kit-a").elementHandle();
        const focusedMember = () => page.evaluate(() => document.activeElement?.dataset.networkMember);
        assert.equal(await focusedMember(), "kit-a");
        for (const id of ["kit-b", "kit-c", "operator-d"]) {
          await page.keyboard.press("ArrowRight");
          assert.equal(await focusedMember(), id);
        }
        assert.deepEqual(await state(), beforeState);
        await page.keyboard.press("Escape");
        await page.keyboard.press("Tab");
        await gateway.press("ArrowLeft");
        await oldButton.evaluate((button) => button.click());
        await oldButton.dispose();
        assert.equal(await page.evaluate(() => window.compound.activations.length), 2);
      }
      await gateway.press("Space");
      await checkCount(3);
      assert.deepEqual((await state()).selection, { kind: "node", id: "relay-a" });
      await page.mouse.move(0, 0);
      await picker.focus();
      await checkCount(3);
      await picker.selectOption(JSON.stringify(["node", "relay-b"]));
      await checkCount(size === 333 ? 3 : 0);
      assert.equal(await preview.locator(".gn-group-count").textContent(), "Roster size unknown");
      if (size === 333) {
        await map.getByRole("button", { name: "Next member page" }).click();
        await checkCount(2);
        await member("operator-e").click();
        assert.deepEqual((await page.evaluate(() => window.compound.activations)).at(-1),
          ["relay-b", "operator-e", "Jules Soto", 1]);
      }
      await picker.selectOption(JSON.stringify(["node", "relay-a"]));
      assert.equal((await state()).zoom, 1, "search selection must not move the camera");
      if (width === 1440) {
        await picker.selectOption(JSON.stringify(["node", "hub"]));
        await map.focus();
        await page.keyboard.press("Tab");
        await gateway.press("ArrowRight");
        assert.equal(await preview.locator("strong").textContent(), "Southern Relay");
        await gateway.press("r");
        assert.ok(await gateway.evaluate((e) => e === document.activeElement));
        assert.equal(await preview.locator("strong").textContent(), "Central Observatory");
        await checkBounds(map.locator('[data-network-node="relay-b"] .gn-node-shape'), 1, 1);
        await picker.selectOption(JSON.stringify(["node", "relay-a"]));
      }
      await map.press("r");
      await checkCount(3);
      await group.locator("image[data-network-avatar-loaded]").waitFor();
      await paint(group.locator(".gn-node-shape").first(), [59, 104, 47]);
      if (captured) await map.screenshot({ path: join(captured, `active-${width}.png`) });
      const box = await group.locator(".gn-node-shape").first().boundingBox();
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
      const target = await checkBounds(member("kit-c"), 44, 44);
      await page.touchscreen.tap(target.x + target.width / 2, target.y + target.height / 2);
      assert.deepEqual((await page.evaluate(() => window.compound.activations)).at(-1), ["relay-a", "kit-c", "Kit Singh", 1]);
      await map.press("Escape");
      await checkCount(0);
      assert.equal((await state()).selection.id, "relay-a");
      await map.press("Escape");
      await group.hover();
      await checkCount(3);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2 + 28, box.y + box.height / 2 + 12);
      await page.mouse.up();
      await checkCount(0);
      assert.equal((await state()).selection, null);

      assert.deepEqual(await page.evaluate(() => {
        const { handle, snapshot } = window.compound;
        const selected = handle.select({ kind: "node", id: "relay-a" });
        const revealed = handle.revealSelection();
        return [selected, revealed, handle.update({ ...snapshot, nodes: [] }).ok];
      }), [true, true, false]);
      await checkCount(3);
      assert.equal(await preview.locator("strong").textContent(), await page.evaluate(() => window.compound.fullname));
      const stale = await member("kit-a").elementHandle();
      assert.equal(await page.evaluate(() => window.compound.handle.update({
        ...window.compound.snapshot, observation: { id: "synthetic", revision: 2 },
        nodes: window.compound.snapshot.nodes.map((node) => node.id === "relay-a" ? { ...node, label: "Revised group" } : node),
      }).ok), true);
      await checkCount(2);
      assert.equal(await preview.locator("strong").textContent(), "Revised group");
      assert.equal(await member("kit-b").count(), 0);
      const beforeStale = await page.evaluate(() => window.compound.activations.length);
      await stale.evaluate((button) => button.click());
      await stale.dispose();
      assert.equal(await page.evaluate(() => window.compound.activations.length), beforeStale);
      await member("kit-a").locator("img").waitFor();
      await paint(member("kit-a"), [97, 49, 132]);
      await member("kit-a").click();
      assert.deepEqual((await page.evaluate(() => window.compound.activations)).at(-1),
        ["relay-a", "kit-a", "Kit Mora-Revised", 2]);
      if (width === 320) {
        const longLabel = await page.evaluate(() => window.compound.oversizedName);
        assert.equal(await page.evaluate(() => {
          const { handle, snapshot } = window.compound;
          return handle.update({ ...snapshot,
            observation: { ...snapshot.observation, revision: 3 },
            nodes: snapshot.nodes.map((node) => node.id === "relay-a" ? { ...node, label: window.compound.oversizedName } : node) }).ok;
        }), true);
        await page.evaluate(() => window.compound.handle.clearSelection());
        await map.focus();
        await page.keyboard.press("Tab");
        assert.ok(await gateway.evaluate((e) => e === document.activeElement));
        const previewInfo = await preview.evaluate((e) => ({
          hidden: e.hidden, height: e.clientHeight, scrollHeight: e.scrollHeight, ariaHidden: e.getAttribute("aria-hidden"),
        }));
        assert.equal(previewInfo.hidden, false);
        assert.ok(previewInfo.scrollHeight > previewInfo.height + 1, JSON.stringify(previewInfo));
        assert.equal(previewInfo.ariaHidden, "false", JSON.stringify(previewInfo));
        const fullName = map.getByRole("region", { name: "Full name" });
        await checkBounds(fullName, 85, 26);
        assert.equal(await fullName.locator("strong").textContent(), longLabel);
        const beforeRead = await state();
        const scrollBeforeRead = await scroll();
        const readPosition = () => fullName.evaluate((e) => e.scrollTop);
        const waitForPosition = (relation, limit) => page.waitForFunction(({ relation, limit }) => {
          const e = document.querySelector(".gn-preview");
          if (relation === "end") return e.scrollTop >= e.scrollHeight - e.clientHeight - 1;
          return relation === "less" ? e.scrollTop < limit : e.scrollTop > limit;
        }, { relation, limit });
        await page.keyboard.press("Tab");
        assert.ok(await fullName.evaluate((e) => e === document.activeElement));
        assert.equal(await fullName.locator("strong").textContent(), longLabel);
        await page.keyboard.press("End");
        await waitForPosition("end");
        const bottom = await readPosition();
        await fullName.hover();
        await page.mouse.wheel(0, -120);
        await waitForPosition("less", bottom);
        await fullName.press("Home");
        await waitForPosition("less", 1);
        const touch = await context.newCDPSession(page);
        const panel = await fullName.boundingBox();
        const x = panel.x + panel.width / 2;
        const y = panel.y + panel.height - 10;
        await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
        for (let i = 1; i <= 5; i++) {
          await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y - i * 12 }] });
        }
        await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
        await waitForPosition("more", 0);
        assert.deepEqual(await state(), beforeRead);
        assert.deepEqual(await scroll(), scrollBeforeRead);

        await map.focus();
        await map.evaluate(async (e) => {
          e.style.height = "176px";
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        });
        await page.evaluate(() => window.compound.handle.select({ kind: "node", id: "relay-a" }));
        await map.press("r");
        const shortNameBox = await checkBounds(fullName, 85, 26);
        const memberBox = await checkBounds(member("kit-a"), 44, 44);
        assert.ok(shortNameBox.y >= memberBox.y + memberBox.height ||
          memberBox.y >= shortNameBox.y + shortNameBox.height, "readable name must use the free strip on a short map");
        await page.touchscreen.tap(memberBox.x + memberBox.width / 2, memberBox.y + memberBox.height / 2);
        assert.deepEqual((await page.evaluate(() => window.compound.activations)).at(-1), ["relay-a", "kit-a", "Kit Mora", 3]);

        assert.equal(await page.evaluate(() => {
          const { handle, snapshot } = window.compound;
          return handle.update({ ...snapshot, observation: { ...snapshot.observation, revision: 3 },
            nodes: snapshot.nodes.map((node) => node.id === "relay-a" ? { ...node, label: "North" } : node) }).ok;
        }), true);
        await map.press("r");
        const shortMap = await map.boundingBox();
        await page.mouse.move(shortMap.x + 5, shortMap.y + 88);
        await page.mouse.down();
        await page.mouse.move(shortMap.x + 5, shortMap.y + 101);
        await page.mouse.up();
        await page.evaluate(() => window.compound.handle.select({ kind: "node", id: "relay-a" }));
        await checkCount(1);
        const shortPreview = await checkBounds(preview, 60, 26);
        const shortMember = await checkBounds(member("kit-a"), 44, 44);
        assert.equal(await preview.locator("strong").textContent(), "North");
        assert.ok(shortPreview.y >= shortMember.y + shortMember.height ||
          shortMember.y >= shortPreview.y + shortPreview.height, JSON.stringify({ shortMap, shortPreview, shortMember }));
        assert.equal(await preview.evaluate((e) => getComputedStyle(e).pointerEvents), "none");
        const beforeShortTap = await page.evaluate(() => window.compound.activations.length);
        await page.touchscreen.tap(shortMember.x + shortMember.width / 2, shortMember.y + shortMember.height / 2);
        assert.deepEqual(await page.evaluate((from) => window.compound.activations.slice(from), beforeShortTap),
          [["relay-a", "kit-a", "Kit Mora", 3]]);

        assert.equal(await page.evaluate(() => {
          const { handle, snapshot } = window.compound;
          return handle.update({ ...snapshot,
            observation: { ...snapshot.observation, revision: 4 },
            nodes: snapshot.nodes.map((node) => node.id === "relay-a" ? { ...node, label: "North relay" } : node) }).ok;
        }), true);
        await map.focus();
        await page.keyboard.press("Tab");
        assert.ok(await gateway.evaluate((e) => e === document.activeElement));
        assert.equal(await fullName.count(), 0, "the group name is short");
        await page.keyboard.press("Tab");
        assert.ok(await member("kit-a").evaluate((e) => e === document.activeElement));
        assert.ok(await map.getByRole("button", { name: "Next member page" }).isVisible());
        await page.keyboard.press("Shift+Tab");
        assert.ok(await fullName.evaluate((e) => e === document.activeElement));
        assert.equal(await fullName.locator("strong").textContent(), longLabel);
        await page.keyboard.press("End");
        await waitForPosition("end");

        await map.focus();
        await map.evaluate(async (e) => {
          e.style.height = "";
          await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        });
        await page.mouse.move(0, 0);
        await picker.selectOption(JSON.stringify(["node", "relay-a"]));
        assert.equal(await fullName.count(), 0);
        await member("kit-a").hover();
        assert.equal(await fullName.locator("strong").textContent(), longLabel);
        const memberPreview = await fullName.boundingBox();
        const beforeMemberScroll = await state();
        const beforePageScroll = await scroll();
        await page.mouse.move(memberPreview.x + memberPreview.width / 2, memberPreview.y + memberPreview.height / 2, { steps: 8 });
        assert.equal(await preview.locator("strong").textContent(), longLabel);
        await page.mouse.wheel(0, 120);
        await waitForPosition("more", 0);
        assert.deepEqual(await state(), beforeMemberScroll);
        assert.deepEqual(await scroll(), beforePageScroll);
        const mapBounds = await map.boundingBox();
        await page.mouse.move(mapBounds.x + 5, memberPreview.y + memberPreview.height / 2);
        assert.equal(await preview.locator("strong").textContent(), "North relay");
        assert.equal(await fullName.count(), 0);
      }
      const isolation = await page.evaluate(() => {
        const { handle, mount, snapshot } = window.compound;
        const secondary = document.createElement("section");
        document.body.append(secondary);
        const again = mount(secondary);
        const removed = handle.update({ ...snapshot,
          nodes: snapshot.nodes.filter(({ id }) => id !== "relay-a"),
          edges: snapshot.edges.filter(({ target }) => target !== "relay-a") }).ok;
        const stable = again.getState().selection === null && !secondary.querySelector(".gn-member");
        const cleared = handle.getState().selection === null && !document.querySelector("main .gn-member");
        handle.update(snapshot);
        handle.select({ kind: "node", id: "relay-a" });
        handle.revealSelection();
        const oldButton = document.querySelector("main .gn-member");
        const activationCount = window.compound.activations.length;
        handle.destroy();
        oldButton.click();
        const noStaleActivation = activationCount === window.compound.activations.length;
        const retained = secondary.querySelectorAll("[data-network-node]").length;
        again.destroy();
        return { removed, stable, cleared, retained, noStaleActivation };
      });
      assert.deepEqual(isolation, { removed: true, stable: true, cleared: true, retained: size, noStaleActivation: true });
      assert.deepEqual(await page.evaluate(() => window.violations), []);
      assert.deepEqual(errors, []);
      assert.deepEqual(requests, [url]);
    });
  }
});

async function verifyScalarInputs({ map, hub, page, context, t, requests, errors, url, width, lastId }) {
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
}
