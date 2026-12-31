import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { errors } from "playwright";
import { useBrowser } from "./harness.mjs";
import { assertCitations } from "./citations-helpers.mjs";
import { compoundDashboard, focusDashboard, ringDashboard } from "./network-compound-fixture.mjs";

const open = useBrowser({
  launchOptions: { args: ["--disable-features=SyntheticPointerActions", "--enable-unsafe-swiftshader"] },
  ready: (page) => page.locator("#frequency-map .gn-map svg").waitFor(),
});

const pickerFor = (root) => root.getByLabel("Find a node or relationship");
const key = (kind, id) => JSON.stringify([kind, id]);

async function focusRosterGroup(gateway, target, context) {
  await gateway.focus();
  const seen = new Set();
  for (;;) {
    const label = await gateway.getAttribute("aria-label");
    assert.ok(label && !seen.has(label),
      `${context}: keyboard roster did not reach ${target}; visited: ${[...seen].join("; ") || "none"}`);
    if (label.includes(target)) return;
    seen.add(label);
    await gateway.press("ArrowRight");
  }
}

async function waitForInitialNetworkFade(root, timeout = 6_000) {
  try {
    await root.locator("[data-network-fading]").first().waitFor({ state: "detached", timeout });
  } catch (error) {
    if (!(error instanceof errors.TimeoutError)) throw error;
    throw new Error(`Initial network fade did not finish within ${timeout}ms before rapid scrubbing`, { cause: error });
  }
}
const status = (root) => root.getByRole("status").textContent();
const transform = (root) => root.locator(".gn-map svg > g").getAttribute("transform");
const mapPoint = (map, x, y) => map.evaluate((e, [x, y]) => {
  const { left, top } = e.getBoundingClientRect();
  return { x: left + e.clientLeft + x * e.clientWidth, y: top + e.clientTop + y * e.clientHeight };
}, [x, y]);
const waitForMapLayout = (map) => map.evaluate((element) => new Promise((resolve) => {
  const observer = new ResizeObserver(() => {
    observer.disconnect();
    resolve();
  });
  observer.observe(element);
}));

test("NET-PR-A: changing caller options does not switch a mounted radar layout", async (t) => {
  const page = await open(t);
  const placements = await page.evaluate(async () => {
    const { mountNetwork } = await import("/dist/network-browser.js");
    const host = document.createElement("main");
    document.body.append(host);
    const snapshot = {
      observation: { id: "snapshot" }, bands: [{ id: "band", label: "Band" }], edges: [],
      nodes: [{ id: "center", role: "center", kind: "person", label: "Center" },
        ...Array.from({ length: 7 }, (_, i) => ({
          id: `peer-${i}`, role: "peer", kind: "person", label: `Peer ${i}`, bandId: "band",
        }))],
    };
    const layout = { nodeRadius: 28, gap: 40 };
    const mounted = mountNetwork(host, snapshot, { name: "Radar", layout });
    if (!mounted.ok) throw new Error(JSON.stringify(mounted.diagnostics));
    const coordinates = () => [...host.querySelectorAll(".gn-node")].map((node) => node.getAttribute("transform"));
    const before = coordinates();
    layout.mode = "packed-rings";
    const updated = mounted.value.update(snapshot);
    if (!updated.ok) throw new Error(JSON.stringify(updated.diagnostics));
    const after = coordinates();
    mounted.value.destroy();
    return { before, after };
  });
  assert.equal(placements.before.length, 8);
  assert.equal(new Set(placements.before).size, 8);
  assert.deepEqual(placements.after, placements.before);
});

test("NET-PR-D/F: packed boundaries, whole labels and ordered picker", async (t) => {
  for (const width of [797, 320]) {
    await t.test(`${width}px`, async (t) => {
      const page = await open(t, { viewport: { width, height: 824 } });
      const model = await page.evaluate(async () => {
        const { layoutNetwork, mountNetwork } = await import("/dist/network-browser.js");
        const { packedNetwork: fixture, packedNetworkOptions: options } = await import("/demo/network-fixtures.mjs");
        const nodes = fixture.nodes.toReversed().map((node) =>
          ["relay-0-002", "relay-0-003"].includes(node.id) ? { ...node, label: "Twin relay" } : node);
        nodes.push(...Array.from({ length: 120 }, (_, i) =>
          ({ id: `unbanded-${i}`, role: "thread", kind: "crew", label: `Crew ${i}` })));
        const data = { ...fixture, nodes,
          edges: [...fixture.edges.toReversed(), { ...fixture.edges.at(-1), id: "reverse", source: "relay-0-000", target: "relay-0-002" }],
          bands: [...fixture.bands.slice(0, 2), { id: "empty", label: "Empty" }, ...fixture.bands.slice(2)],
        };
        const layout = layoutNetwork(data, options.layout).value;
        const host = document.createElement("main");
        host.id = "packed-test";
        document.body.replaceChildren(host);
        const callbacks = [];
        const long = "A deliberately long band name that must stay whole in the wrapping key ".repeat(7).trim();
        const mounted = mountNetwork(host, data, {
          ...options, showDetails: false, bandLabels: "on-ring",
          presentRing(ring, observation) {
            callbacks.push([ring.kind, ring.band?.id ?? "", ring.packed.radius,
              ring.packed.members.map(({ node }) => node.id), observation.id]);
            return { label: ring.band?.id === "empty" ? long : ring.band?.label ?? "Threads" };
          },
        });
        if (!mounted.ok) throw new Error(JSON.stringify(mounted.diagnostics));
        return {
          callbacks, expected: [...layout.bands, layout.threads].map(({ id, radius, members }) =>
            [id ? "band" : "threads", id ?? "", radius, members.map(({ node }) => node.id), data.observation.id]),
          guides: [...layout.bands, layout.threads].flatMap(({ lanes }, i, all) => lanes.map(({ radius }, j) =>
            [radius, j === lanes.length - 1, i === all.length - 1 && j === lanes.length - 1])),
          picker: [...layout.nodes.map(({ node }) => ["node", node.id]), ["edge", "reverse"], ["edge", "watch-relay"]],
          labels: [...data.bands.map(({ id, label }) => [id, id === "empty" ? long : label]), ["", "Threads"]],
        };
      });
      const root = page.locator("#packed-test");
      const map = root.getByRole("region", { name: /^Relay registry map/ });
      await waitForMapLayout(map);
      assert.deepEqual(model.callbacks, model.expected);
      const guides = map.locator(".gn-ring");
      assert.deepEqual(await guides.evaluateAll((rings) => rings.map((ring) => [
        Number(ring.getAttribute("r")), ring.matches(".gn-packed-boundary"), ring.matches(".gn-thread-ring"),
      ])), model.guides);
      assert.ok(await guides.evaluateAll((rings) => rings.every((ring) =>
        ring.getAttribute("aria-hidden") === "true" && ring.tabIndex === -1 && getComputedStyle(ring).pointerEvents === "none")));
      const picker = pickerFor(root);
      assert.deepEqual(await picker.locator("optgroup option").evaluateAll((options) =>
        options.map(({ value }) => JSON.parse(value))), model.picker);
      assert.match(await picker.locator("option").filter({ hasText: "reverse" }).textContent(), /Harbor watch .* to Twin relay/);
      assert.equal(await picker.locator("option").filter({ hasText: /^Twin relay \[relay-0-00[23]\]/ }).count(), 2);
      const size = await map.evaluate(({ clientWidth, clientHeight }) => [clientWidth, clientHeight]);
      for (const detail of [false, true]) {
        if (detail) await map.press("+");
        const visible = await root.locator("[data-network-band-label]:visible").evaluateAll((labels) => {
          const bounds = document.querySelector(".gn-map").getBoundingClientRect();
          const placed = [];
          return labels.map((label) => {
            if (label.closest(".gn-map")) {
              const box = label.getBoundingClientRect();
              const clear = placed.every((other) => box.right <= other.left || box.left >= other.right ||
                box.bottom <= other.top || box.top >= other.bottom);
              placed.push(box);
              if (!clear || box.left < bounds.left || box.right > bounds.right ||
                box.top < bounds.top || box.bottom > bounds.bottom) throw new Error("Band label collides or clips");
            }
            return [label.dataset.networkBandLabel, label.textContent];
          });
        });
        assert.deepEqual(visible.sort(), model.labels.toSorted());
        assert.ok(await root.locator('.gn-band-overflow [data-network-band-label="empty"]').isVisible());
        assert.deepEqual(await map.evaluate(({ clientWidth, clientHeight }) => [clientWidth, clientHeight]), size);
      }
    });
  }
});

test("NET-S: band fills sit below guides, nodes and passive focus lines at desktop and phone widths", async (t) => {
  for (const width of [797, 320]) {
    await t.test(`${width}px`, async (t) => {
      const page = await open(t, { viewport: { width, height: 824 }, reducedMotion: "reduce" });
      await page.addStyleTag({ content: `[data-bs-theme="dark"] .gn {
        --gn-panel: #222; --gn-ink: #fff; --gn-muted: #bbb; --gn-accent: #9bf;
      }` });
      const observations = await page.evaluate(async () => {
        const { layoutNetwork, mountNetwork } = await import("/dist/network-browser.js");
        const { packedNetwork: fixture, packedNetworkOptions: options } = await import("/demo/network-fixtures.mjs");
        const host = document.createElement("main");
        document.body.replaceChildren(host);
        const data = {
          ...fixture,
          nodes: [fixture.nodes[0], ...fixture.nodes.filter(({ bandId }) => bandId === "band-0"),
            { id: "thread", role: "thread", kind: "crew", label: "Unbanded" }],
          edges: fixture.edges.filter(({ target, source }) => target.startsWith("relay-0-") && source === "desk"),
        };
        const results = [];
        const rgb = (css) => css.match(/\d+(\.\d+)?/g).map(Number);
        const luminance = (components) => components.map((c) => c / 255)
          .map((c) => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4)
          .reduce((sum, c, i) => sum + c * [.2126, .7152, .0722][i], 0);
        const contrast = (color, background) => {
          const fg = luminance(rgb(color)), bg = luminance(background);
          return (Math.max(fg, bg) + .05) / (Math.min(fg, bg) + .05);
        };
        for (const mode of ["radar", "packed-rings"]) {
          let shade = false;
          const layout = { ...options.layout, mode };
          const mounted = mountNetwork(host, data, {
            layout, name: "Band shading", centerEdges: "focused", showDetails: false,
            presentNode(node) {
              if (node.id === "relay-0-002") return { label: node.label };
              if (node.id === "thread") return { group: {
                members: [{ id: "relay-0-002", label: "Relay 1-3" }], relatedNodeIds: ["relay-0-002"],
              } };
            },
            presentRing(ring) {
              if (!shade) return;
              if (ring.kind === "threads") return { fill: { color: "#999", opacity: .3 } };
              if (ring.band.id === "band-0") return { fill: { color: "#123", opacity: 1 } };
              if (ring.band.id === "band-1") return { fill: { color: "#987", opacity: .3 } };
              if (ring.band.id === "band-2") return { fill: { color: "url(https://invalid.example/tint)", opacity: .4 } };
              if (ring.band.id === "band-3") return { fill: { color: "#abc", opacity: Infinity } };
              if (ring.band.id === "band-4") return { fill: { color: "#abc", opacity: 0 } };
            },
          });
          if (!mounted.ok) throw new Error(JSON.stringify(mounted.diagnostics));
          const map = host.querySelector(".gn-map");
          const scene = map.querySelector(":scope > svg > g");
          const baseline = scene.innerHTML;
          shade = true;
          mounted.value.update(data);
          const layer = scene.querySelector(".gn-band-shading");
          const paths = [...layer.children];
          const band = layoutNetwork(data, layout).value.bands[0];
          const includes = (x) => paths[0].isPointInFill(new DOMPoint(x, 0));
          const lanes = band.lanes ?? [band];
          const annulus = !includes(0) && lanes.every(({ radius }) => includes(radius));
          const preset = paths.map((path) => path.getAttribute("fill"));
          mounted.value.select({ kind: "node", id: "relay-0-002" });
          const hint = scene.querySelector(".gn-center-hint");
          const passive = layer === scene.firstElementChild && layer.nextElementSibling === hint &&
            layer.getAttribute("aria-hidden") === "true" && paths.every((path) =>
              path.tabIndex === -1 && getComputedStyle(path).pointerEvents === "none");
          const measure = () => {
            const panel = rgb(getComputedStyle(map).backgroundColor);
            const label = getComputedStyle(scene.querySelector(".gn-mark-text")).fill;
            const selected = getComputedStyle(scene.querySelector(".gn-selected .gn-node-shape")).stroke;
            const ordinary = getComputedStyle(scene.querySelector('[data-network-node="relay-0-003"] .gn-node-shape')).stroke;
            const { stroke, strokeOpacity } = getComputedStyle(hint);
            return paths.map((path) => {
              const { fill, fillOpacity } = getComputedStyle(path);
              const opacity = Number(fillOpacity);
              const background = rgb(fill).map((c, i) => Math.round(c * opacity + panel[i] * (1 - opacity)));
              return { opacity, strokeOpacity: Number(strokeOpacity),
                label: contrast(label, background), marks: Math.min(...[selected, ordinary, stroke].map((c) =>
                  contrast(c, background))) };
            });
          };
          const light = measure();
          document.documentElement.dataset.bsTheme = "dark";
          await new Promise((resolve) => requestAnimationFrame(resolve));
          const dark = measure();
          delete document.documentElement.dataset.bsTheme;
          await new Promise((resolve) => requestAnimationFrame(resolve));
          mounted.value.select({ kind: "node", id: "thread" });
          const other = scene.querySelector('.gn-node[data-network-group-context="other"]');
          const groupTintHidden = other && getComputedStyle(other).opacity === "0.6" &&
            getComputedStyle(layer).visibility === "hidden";
          mounted.value.clearSelection();
          const tintReturns = getComputedStyle(layer).visibility === "visible";
          shade = false;
          mounted.value.update(data);
          results.push({ annulus, passive, preset, light, dark, groupTintHidden, tintReturns,
            restored: baseline === scene.innerHTML });
          mounted.value.destroy();
        }
        return results;
      });
      for (const { annulus, passive, preset, light, dark, groupTintHidden, tintReturns, restored } of observations) {
        assert.ok(annulus && passive && restored);
        assert.ok(groupTintHidden && tintReturns, "tint is absent while peer outlines are dimmed by group context");
        assert.deepEqual(preset, ["#123", "#987", "#999"], "empty named and unbanded thread rings can be shaded");
        for (const { opacity, strokeOpacity, label, marks } of [...light, ...dark]) {
          assert.ok(opacity > 0 && opacity <= 1);
          assert.equal(strokeOpacity, 1);
          assert.ok(label >= 4.5, `text: ${label}`);
          assert.ok(marks >= 3, `marks and focus: ${marks}`);
        }
        assert.ok(light[0].opacity < dark[0].opacity, "theme changes resolve existing fills again");
      }
    });
  }
});

test("NET-PR-D / NET-S: dated packed boundaries and fills refresh without moving the map", async (t) => {
  const page = await open(t, { viewport: { width: 320, height: 824 }, reducedMotion: "reduce" });
  const result = await page.evaluate(async () => {
    const { mountNetwork } = await import("/dist/network-browser.js");
    const { frequency, networkOptions } = await import("/demo/network-fixtures.mjs");
    const peer = frequency.nodes.find(({ role }) => role === "peer");
    const [from, to] = frequency.bands;
    const periods = [
      { date: "2042-06-02", observedEdgeIds: [], peerBands: { [peer.id]: from.id } },
      { date: "2042-06-06", observedEdgeIds: [], peerBands: { [peer.id]: to.id } },
    ];
    const host = document.createElement("main");
    document.body.replaceChildren(host);
    const mounted = mountNetwork(host, { ...frequency, periods }, {
      layout: { ...networkOptions, mode: "packed-rings" }, stableCamera: true,
      motion: { networkTime: true },
      presentRing(ring) {
        if (ring.band?.id === from.id && ring.packed.members.some(({ node }) => node.id === peer.id)) {
          return { label: "Custom inner band", stroke: "#123456", strokeWidth: 3,
            fill: { color: "#123456", opacity: .3 } };
        }
      },
    });
    if (!mounted.ok) throw new Error(JSON.stringify(mounted.diagnostics));
    const map = host.querySelector(".gn-map");
    const boundary = map.querySelector(".gn-packed-boundary");
    const defaultKey = host.querySelector(".gn-band-key");
    const snapshot = () => {
      const { x, y, width, height } = map.getBoundingClientRect();
      return { bounds: [x, y, width, height], stroke: boundary.getAttribute("stroke"),
        width: boundary.getAttribute("stroke-width"), key: defaultKey.textContent,
        fill: map.querySelector(".gn-band-shading path")?.getAttribute("fill") ?? null };
    };
    const first = mounted.value.setDate(periods[0].date);
    const before = snapshot();
    const second = mounted.value.setDate(periods[1].date);
    return { first, second, before, after: snapshot(), from: from.label,
      reused: boundary === map.querySelector(".gn-packed-boundary"),
      keyFollowsMap: map.nextElementSibling?.nextElementSibling === defaultKey };
  });
  assert.ok(result.first && result.second && result.reused && result.keyFollowsMap);
  assert.equal(result.before.stroke, "#123456");
  assert.equal(result.before.width, "3");
  assert.equal(result.before.fill, "#123456");
  assert.ok(!result.before.key.startsWith("Ring 1:"));
  assert.equal(result.after.stroke, null);
  assert.equal(result.after.width, null);
  assert.equal(result.after.fill, null);
  assert.ok(result.after.key.startsWith(`Ring 1: ${result.from}`));
  assert.deepEqual(result.after.bounds, result.before.bounds);
});

test("NET-I: dated placement preserves the original peer in host callbacks", async (t) => {
  const page = await open(t, { reducedMotion: "reduce" });
  const result = await page.evaluate(async () => {
    const { mountNetwork } = await import("/dist/network-browser.js");
    const host = document.createElement("main");
    document.body.replaceChildren(host);
    class Peer {
      id = "peer";
      role = "peer";
      kind = "relay";
      label = "Peer";
      bandId = "near";
      describe() { return "Original peer"; }
    }
    const peer = Object.freeze(new Peer());
    const ordinary = { id: "ordinary", role: "peer", kind: "relay", label: "Ordinary", bandId: "near" };
    const undated = { id: "undated", role: "direct", kind: "relay", label: "Undated", source: "hub", target: "peer" };
    const first = "2042-06-02", last = "2042-06-06";
    const data = {
      observation: { id: "Relay history" },
      bands: [{ id: "near", label: "Near" }, { id: "far", label: "Far" }],
      nodes: [{ id: "hub", role: "center", kind: "relay", label: "Hub" }, peer, ordinary],
      edges: [undated],
      periods: [{ date: first, observedEdgeIds: [] }, { date: last, observedEdgeIds: [], peerBands: { peer: "far" } }],
    };
    let presentation, selection, details, ordinaryRecord, undatedRecord;
    const peerRecord = (node) => [node === peer, node.describe?.(), node.bandId];
    const mounted = mountNetwork(host, data, {
      name: "Relay history", layout: { nodeRadius: 10, gap: 8 },
      motion: { level: "reduced", networkTime: true },
      presentNode(node) {
        if (node.id === peer.id) presentation = peerRecord(node);
        if (node.id === ordinary.id) ordinaryRecord = node === ordinary;
      },
      presentEdge(edge) { undatedRecord = edge === undated; },
      onSelectionChange(change) {
        if (change.selection?.record.id === peer.id) selection = peerRecord(change.selection.record);
      },
      renderDetails(container, entry) {
        if (entry.record.id === peer.id) details = peerRecord(entry.record);
      },
    });
    if (!mounted.ok) throw new Error(JSON.stringify(mounted.diagnostics));
    const mark = (id) => host.querySelector(`[data-network-node="${id}"]`);
    const read = () => ({
      presentation, selection, details, ordinaryRecord, undatedRecord,
      undatedVisible: Boolean(host.querySelector('[data-network-edge="undated"]')),
      peerTransform: mark(peer.id).getAttribute("transform"),
      ordinaryTransform: mark(ordinary.id).getAttribute("transform"),
      label: mark(peer.id).querySelector("title").textContent,
      heading: host.querySelector("h3").textContent,
    });
    mounted.value.select({ kind: "node", id: peer.id });
    const firstView = read();
    mounted.value.setDate(last);
    const lastView = read();
    mounted.value.setMotion({ level: "reduced", networkTime: false });
    return [firstView, lastView, read()];
  });
  const [first, last, unsliced] = result;
  assert.notEqual(last.peerTransform, first.peerTransform);
  assert.equal(last.ordinaryTransform, first.ordinaryTransform);
  for (const [view, band] of [[first, "Near"], [last, "Far"], [unsliced, "Near"]]) {
    assert.equal(view.label, `Peer [peer] - ${band}`);
    assert.equal(view.heading, view.label);
    for (const record of [view.presentation, view.selection, view.details]) {
      assert.deepEqual(record, [true, "Original peer", "near"]);
    }
    assert.ok(view.ordinaryRecord && view.undatedRecord && view.undatedVisible);
  }
});

test("NET-S: dated band tint returns after faded marks leave", async (t) => {
  const page = await open(t, { viewport: { width: 320, height: 824 }, reducedMotion: "no-preference" });
  await page.addStyleTag({ content: `.gn {
    --gn-panel: #fff; --gn-ink: #111; --gn-muted: #222; --gn-accent: #333;
  }` });
  const first = "2042-06-02", last = "2042-06-06";
  await page.evaluate(async ({ first, last }) => {
    const { mountNetwork } = await import("/dist/network-browser.js");
    const host = document.createElement("main");
    document.body.replaceChildren(host);
    const data = {
      observation: { id: "Relay history" },
      bands: [{ id: "near", label: "Near" }, { id: "far", label: "Far" }],
      nodes: [{ id: "hub", role: "center", kind: "relay", label: "Hub" },
        { id: "peer", role: "peer", kind: "relay", label: "Peer", bandId: "near" }],
      edges: [],
      periods: [{ date: first, observedEdgeIds: [], peerBands: { peer: "near" } },
        { date: last, observedEdgeIds: [], peerBands: { peer: "far" } }],
    };
    let showAccent = true;
    const result = mountNetwork(host, data, {
      name: "Relay history", layout: { mode: "packed-rings", nodeRadius: 10, gap: 8 }, stableCamera: true,
      motion: { level: "full", networkTime: true },
      presentNode: (node) => node.id === "peer" && showAccent ? { stroke: "#949497" } : undefined,
      presentRing: (ring) => ring.band?.id === "far" ? { fill: { color: "#000", opacity: .4 } } : undefined,
    });
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    window.bandHistory = {
      setDate(date) {
        showAccent = date === first;
        result.value.setDate(date);
      },
      setMotion: result.value.setMotion,
    };
  }, { first, last });
  const fading = page.locator("[data-network-fading]");
  await fading.waitFor({ state: "detached" });
  const during = await page.evaluate((date) => {
    window.bandHistory.setDate(date);
    const outgoing = document.querySelector(".gn-node[data-network-exiting] .gn-node-shape");
    const tint = document.querySelector(".gn-band-shading");
    return { stroke: outgoing?.getAttribute("stroke"), visibility: getComputedStyle(tint).visibility };
  }, last);
  assert.deepEqual(during, { stroke: "#949497", visibility: "hidden" });
  await fading.waitFor({ state: "detached" });
  const readableTint = () => page.locator(".gn-band-shading path").evaluate((path) => {
    const { fillOpacity, visibility } = getComputedStyle(path);
    return { fillOpacity, visibility };
  });
  assert.deepEqual(await readableTint(), { fillOpacity: "0.4", visibility: "visible" });
  await page.evaluate((date) => window.bandHistory.setDate(date), first);
  await fading.waitFor({ state: "detached" });
  const snapped = await page.evaluate((date) => {
    window.bandHistory.setDate(date);
    const fading = Boolean(document.querySelector("[data-network-fading]"));
    window.bandHistory.setMotion({ level: "reduced", networkTime: true });
    return fading;
  }, last);
  assert.ok(snapped, "switching to reduced motion finishes an active fade");
  assert.equal(await fading.count(), 0);
  assert.deepEqual(await readableTint(), { fillOpacity: "0.4", visibility: "visible" });
});

test("NET-PR-E/F: stationary packed roster, focus hints, camera updates and Fit", async (t) => {
  for (const width of [797, 320]) {
    await t.test(`${width}px`, async (t) => {
      const page = await open(t, { viewport: { width, height: 824 }, hasTouch: true });
      const root = page.locator("#packed-network-map");
      await page.locator("#recency-map .gn-map").scrollIntoViewIfNeeded();
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.equal(await root.locator(".gn-map").count(), 0);
      await root.locator(".packed-map-trigger").evaluate((trigger) => trigger.scrollIntoView({ block: "center" }));
      const map = root.getByRole("region", { name: /^Relay registry map/ });
      const picker = pickerFor(root);
      const hint = map.locator(".gn-center-hint");
      const group = map.locator('[data-network-node="relay-0-000"] .gn-node-shape');
      const capture = () => map.evaluate((element) => ({
        state: window.graphitiPackedNetwork.getState(),
        scene: element.querySelector(":scope > svg > g > g").getAttribute("transform"),
        offset: element.querySelector(":scope > svg > g").getAttribute("transform"),
      }));
      await map.scrollIntoViewIfNeeded();
      await waitForMapLayout(map);
      const base = await capture();
      assert.equal(await root.locator("[data-network-node]").count(), 813);
      assert.equal(await hint.count(), 0);
      await group.hover();
      const watch = map.getByRole("group", { name: "Members of Harbor watch" });
      await watch.waitFor();
      assert.equal(await watch.locator("button.gn-member").count(), 12);
      assert.match(await hint.getAttribute("d"), / Q /);
      assert.deepEqual(await capture(), base);
      await page.mouse.move(0, 0);
      await watch.waitFor({ state: "hidden" });
      assert.equal(await hint.count(), 0);
      await group.tap();
      await watch.waitFor();
      const selected = await capture();
      assert.deepEqual({ ...selected.state, selection: null }, base.state);
      assert.equal(selected.scene, base.scene);
      assert.equal(selected.offset, base.offset);
      assert.match(await status(root), /Selected Harbor watch/);
      await picker.selectOption(key("node", "relay-0-001"));
      const crews = map.getByRole("group", { name: "Members of Relay crews" });
      const members = crews.locator("button.gn-member");
      await crews.waitFor();
      assert.deepEqual(await members.evaluateAll((buttons) => buttons.map((button) => button.dataset.networkMember)),
        Array.from({ length: 40 }, (_, i) => `relay-1-${String(i).padStart(3, "0")}`));
      assert.ok(await members.evaluateAll((buttons) => buttons.every((button) =>
        button.getBoundingClientRect().width >= 44 && button.getAttribute("aria-label"))));
      await members.first().focus();
      await page.keyboard.press("ArrowRight");
      assert.ok(await members.nth(1).evaluate((button) => document.activeElement === button));
      await members.first().press("Escape");
      await crews.waitFor({ state: "hidden" });
      await map.press("Escape");
      assert.equal(await hint.count(), 0);
      assert.ok(await picker.evaluate((select) => document.activeElement === select));
      assert.deepEqual(await capture(), base);
      await map.press("+");
      const zoomed = await capture();
      assert.notEqual(zoomed.scene, base.scene);
      const updated = await page.evaluate(async () => {
        const { packedNetwork: data } = await import("/demo/network-fixtures.mjs");
        const handle = window.graphitiPackedNetwork;
        const smaller = { ...data, nodes: data.nodes.slice(0, 100), edges: data.edges.slice(0, 99) };
        return [handle.update(smaller).ok, handle.update(data).ok];
      });
      assert.deepEqual(updated, [true, true]);
      assert.deepEqual(await capture(), zoomed);
      await map.press("Home");
      assert.deepEqual(await capture(), base);
    });
  }
});

test("NET-Q: band pills and atomic name/count blocks fit or retain their mark in the key", async (t) => {
  const captures = process.env.GRAPHITI_LABEL_CAPTURES;
  for (const [width, height, deviceScaleFactor] of [[1440, 900, 1], [1227, 870, 1.5], [797, 824, 1.5], [320, 824, 1]]) {
    await t.test(`${width}px`, async (t) => {
      const page = await open(t, { viewport: { width, height }, deviceScaleFactor },
        { launch: { ignoreDefaultArgs: ["--hide-scrollbars"] } });
      await page.evaluate(async () => {
        window.GraphitiNetwork = await import("/dist/network-browser.js");
        const root = document.createElement("main");
        root.id = "labels-test";
        const baseline = document.createElement("main");
        baseline.id = "labels-baseline";
        document.body.replaceChildren(root, baseline);
        document.body.style.margin = "8px";
        document.documentElement.style.overflowY = "scroll";
      });
      const host = page.locator("#labels-test");
      const map = host.locator(".gn-map");
      const baseline = page.locator("#labels-baseline");
      const baselineMap = baseline.locator(".gn-map");
      const fixture = { hostId: "labels-test", longBand: true, dense: width > 800, crowded: true };
      const capture = async (stage, target = host) => {
        if (!captures) return;
        if (width > 800) await target.evaluate((element) => element.scrollIntoView({ block: "start" }));
        await (width > 800 ? page : target).screenshot({ path: join(captures, `${stage}-${width}.png`) });
      };
      const cameras = () => page.evaluate(async () => {
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        return ["labels-test", "labels-baseline"].map((id) => {
          const svg = document.querySelector(`#${id} .gn-map > svg`);
          const { width, height } = svg.getBoundingClientRect();
          const dashboard = id === "labels-test" ? window.focusDashboard : window.labelsBaseline;
          return { state: dashboard.handle.getState(),
            transform: svg.querySelector("g > g").getAttribute("transform"), size: [width, height] };
        });
      });
      await page.evaluate(focusDashboard, { ...fixture, hostId: "labels-baseline" });
      await page.evaluate(() => { window.labelsBaseline = window.focusDashboard; });
      await page.evaluate(focusDashboard, { ...fixture, anchoredLabels: true });
      const [fitCamera, baselineFit] = await cameras();
      assert.deepEqual(fitCamera, baselineFit, "Fit geometry and saved camera do not change");

      const geometry = () => host.evaluate((root) => {
        const map = root.querySelector(".gn-map");
        const outside = (inner, outer) => inner.left < outer.left - .5 || inner.right > outer.right + .5 ||
          inner.top < outer.top - .5 || inner.bottom > outer.bottom + .5;
        const overlap = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
        const midpoint = (r) => [(r.left + r.right) / 2, (r.top + r.bottom) / 2];
        const mapBounds = map.getBoundingClientRect();
        const viewport = map.querySelector(":scope > svg").getBoundingClientRect();
        const keyBounds = root.querySelector(".gn-band-overflow").getBoundingClientRect();
        const marks = [...map.querySelectorAll("[data-network-node]")].map((node) => {
          const bounds = node.querySelector(".gn-node-shape").getBoundingClientRect();
          return { id: node.dataset.networkNode, bounds, center: midpoint(bounds) };
        });
        const nodesInMap = marks.filter(({ center: [x, y] }) =>
          x >= viewport.left && x <= viewport.right && y >= viewport.top && y <= viewport.bottom);
        const records = Object.fromEntries(marks.map((mark) => [mark.id, mark]));
        const { bands, names } = window.focusDashboard;
        const namesById = Object.fromEntries(Object.entries(names).map(([name, id]) => [id, name]));
        const rings = [...map.querySelectorAll(".gn-ring")];
        const entries = [...root.querySelectorAll("[data-network-label-node]:not([hidden]), [data-network-band-label]:not([hidden])")]
          .map((entry) => ({ entry, bounds: entry.getBoundingClientRect() }));
        const memberBounds = [...map.querySelectorAll(".gn-member:not([hidden]), .gn-member-name:not([hidden]), .gn-caption-member:not([hidden])")]
          .map((member) => member.getBoundingClientRect());
        const lines = new Map([...root.querySelectorAll("[data-network-label-for]:not([visibility])")]
          .map((line) => [line.dataset.networkLabelFor, line]));
        const errors = [];
        const seenNodes = [], seenBands = [];
        let inMap = 0, inKey = 0, pills = 0, angle;
        const distance = (x, y, [u, v]) => Math.hypot(u - x, v - y);
        for (const [i, { entry, bounds }] of entries.entries()) {
          const onMap = map.contains(entry);
          const id = entry.dataset.networkLabelNode;
          const band = entry.dataset.networkBandLabel;
          const identity = id ?? band;
          const text = document.createRange();
          text.selectNodeContents(entry);
          if (outside(bounds, onMap ? mapBounds : keyBounds) ||
            bounds.left < 0 || bounds.right > document.documentElement.clientWidth) errors.push(`${identity}: entry clipping`);
          if (outside(text.getBoundingClientRect(), bounds)) {
            errors.push(`${identity}: text clipping (${JSON.stringify(text.getBoundingClientRect())} in ${JSON.stringify(bounds)})`);
          }
          if (entries.slice(0, i).some((other) => overlap(other.bounds, bounds))) errors.push(`${identity}: overlaps label`);
          if (onMap && marks.some(({ bounds: mark }) => overlap(mark, bounds))) errors.push(`${identity}: overlaps mark`);
          if (onMap && memberBounds.some((member) => overlap(member, bounds))) errors.push(`${identity}: overlaps roster`);
          if (id !== undefined) {
            seenNodes.push(id);
            if (entry.firstElementChild.textContent !== namesById[id]) errors.push(`${id}: altered name`);
            const owner = records[id];
            if (onMap) {
              inMap++;
              for (const x of [bounds.left, bounds.right]) for (const y of [bounds.top, bounds.bottom]) {
                if (marks.some(({ id: other, center }) => other !== id &&
                  distance(x, y, center) < distance(x, y, owner.center) - .05)) errors.push(`${id}: not nearest`);
              }
            } else {
              inKey++;
              const line = lines.get(id);
              const matrix = line?.getScreenCTM();
              if (!matrix) errors.push(`${id}: missing connector`);
              else {
                const start = new DOMPoint(line.x1.baseVal.value, line.y1.baseVal.value).matrixTransform(matrix);
                const end = new DOMPoint(line.x2.baseVal.value, line.y2.baseVal.value).matrixTransform(matrix);
                const startDistance = distance(start.x, start.y, owner.center);
                const maxStart = Math.hypot(owner.bounds.width, owner.bounds.height) / 2 + 1;
                if (!(startDistance <= maxStart)) errors.push(`${id}: connector starts ${startDistance.toFixed(2)}px from mark (max ${maxStart.toFixed(2)}px)`);
                if (!(end.x >= bounds.left && end.x <= bounds.right && Math.abs(end.y - bounds.top) <= .5)) {
                  errors.push(`${id}: connector misses key (x=${(end.x - bounds.left).toFixed(2)}/${bounds.width.toFixed(2)}px, y=${(end.y - bounds.top).toFixed(2)}px from top)`);
                }
                if (!(Number(getComputedStyle(line).strokeOpacity) > 0)) errors.push(`${id}: invisible connector`);
              }
            }
            const secondary = { greece: "12 listed", choir: "5 listed", team: "Members unlinked", p0: "Field contact" }[id];
            if (secondary && entry.querySelector(".gn-record-secondary")?.textContent !== secondary) errors.push(`${id}: split caption`);
          } else {
            seenBands.push(band);
            const index = bands.findIndex(({ id }) => id === band);
            if (entry.textContent !== bands[index]?.label) errors.push(`${band}: altered band label`);
            if (onMap) {
              pills++;
              const ring = rings[index].getBoundingClientRect();
              const [x, y] = midpoint(bounds), [cx, cy] = midpoint(ring);
              const direction = Math.atan2(y - cy, x - cx);
              angle ??= direction;
              if (Math.abs(Math.hypot(x - cx, y - cy) - ring.width / 2) > 1 || Math.abs(direction - angle) > .02) {
                errors.push(`${band}: not on the shared angle`);
              }
            }
          }
        }
        return { errors, inMap, inKey, pills, seenBands, seenNodes,
          expectedBands: bands.map(({ id }) => id), expectedNodes: nodesInMap.map(({ id }) => id),
          lines: lines.size, scrollWidth: document.documentElement.scrollWidth, viewport: document.documentElement.clientWidth };
      });
      async function assertGeometry() {
        const measured = await geometry();
        assert.deepEqual(measured.errors, []);
        assert.deepEqual(measured.seenNodes.sort(), measured.expectedNodes.sort());
        assert.deepEqual(measured.seenBands.sort(), measured.expectedBands.sort());
        assert.equal(measured.inKey, measured.lines);
        assert.ok(measured.scrollWidth <= measured.viewport);
        return measured;
      }
      const fit = await assertGeometry();
      assert.ok(fit.inKey > 0 && fit.inMap > 0, "The dense fixture exercises both node label placements");
      await capture("before", baseline);
      await capture("fit");
      await map.press("+");
      await baselineMap.press("+");
      const [detailCamera, baselineDetail] = await cameras();
      assert.ok(detailCamera.state.zoom > fitCamera.state.zoom);
      assert.deepEqual(detailCamera, baselineDetail, "Zoomed geometry and saved camera do not change");
      const detail = await assertGeometry();
      await capture("detail");
      await map.press("Home");
      await baselineMap.press("Home");
      const [restored, baselineRestored] = await cameras();
      assert.deepEqual(restored, baselineRestored, "Fit restores the original geometry");
      assert.deepEqual(restored.state, fitCamera.state, "Fit restores the saved state");
      await page.evaluate(() => {
        window.labelsBaseline.handle.destroy();
        document.getElementById("labels-baseline").remove();
      });
      t.diagnostic(`Fit: ${fit.inMap} map labels, ${fit.inKey} keyed labels, ${fit.pills} pills; ` +
        `detail: ${detail.inMap} map labels, ${detail.inKey} keyed labels, ${detail.pills} pills`);
      if (width === 797) {
        const overflow = host.locator(".gn-record-overflow:not([hidden])").first();
        const id = await overflow.getAttribute("data-network-label-node");
        const connector = host.locator(`[data-network-label-for="${id}"]`);
        await overflow.hover();
        assert.equal(await connector.evaluate((line) => getComputedStyle(line).strokeOpacity), "1");
        await page.mouse.move(0, 0);
        assert.ok(Number(await connector.evaluate((line) => getComputedStyle(line).strokeOpacity)) < 1);
        await map.locator('[data-network-node="greece"]').hover();
        await map.getByRole("group", { name: "Members of Greece trip" }).waitFor();
        await assertGeometry();
        await capture("focus");
        await page.evaluate(() => window.focusDashboard.handle.destroy());
        await page.evaluate(focusDashboard, { ...fixture, crowded: false, anchoredLabels: true });
        await waitForMapLayout(map);
        const mixed = await assertGeometry();
        assert.ok(mixed.pills > 0 && mixed.pills < mixed.expectedBands.length, "Both band placements are exercised");
        await capture("mixed-bands");
        await page.evaluate(() => window.focusDashboard.handle.destroy());
        await page.evaluate(focusDashboard, { ...fixture, crowded: false, anchoredLabels: true,
          bandPills: false, countPillContracts: true });
        await waitForMapLayout(map);
        const record = (id) => host.locator(`[data-network-label-node="${id}"]:not([hidden])`);
        assert.equal(await record("book").textContent(), "Book club3 members");
        assert.equal(await map.locator('.gn-count-pill[data-network-count-pill="book"]').count(), 0);
        assert.equal(await record("choir").count(), 0);
        assert.equal(await map.locator('.gn-count-pill[data-network-count-pill="choir"]').textContent(), "5");
        await pickerFor(host).selectOption(key("node", "book"));
        assert.equal(await map.locator(".gn-group-focus").getAttribute("aria-description"), "3 listed members");

        await host.evaluate((element) => {
          window.focusDashboard.handle.destroy();
          element.style.transformOrigin = "top left";
          element.style.transform = "translate(7.25px, 12.5px) scale(.9)";
        });
        await page.evaluate(focusDashboard, { ...fixture, anchoredLabels: true });
        await waitForMapLayout(map);
        const scaled = await assertGeometry();
        assert.ok(scaled.inKey > 0, "The scaled host exercises keyed connectors");
        await map.locator('[data-network-node="greece"]').hover();
        await map.getByRole("group", { name: "Members of Greece trip" }).waitFor();
        const scaledFocus = await assertGeometry();
        assert.ok(scaledFocus.inKey > 0, "The scaled roster also exercises keyed connectors");
      }
    });
  }
});

test("NET-R: person focus stays in the map and every visible group keeps its name", async (t) => {
  const captures = process.env.GRAPHITI_PERSON_FOCUS_CAPTURES;
  for (const [width, height, deviceScaleFactor] of [[1440, 900, 1], [1227, 870, 1.5], [320, 824, 1]]) {
    await t.test(`${width}px`, { timeout: 30_000 }, async (t) => {
      const page = await open(t, { viewport: { width, height }, deviceScaleFactor },
        { launch: { ignoreDefaultArgs: ["--hide-scrollbars"] } });
      await page.evaluate(async () => {
        window.GraphitiNetwork = await import("/dist/network-browser.js");
        const root = document.createElement("main");
        root.id = "person-focus-test";
        document.body.replaceChildren(root);
        document.body.style.margin = "8px";
        document.documentElement.style.overflowY = "scroll";
      });
      const host = page.locator("#person-focus-test");
      const map = host.locator(".gn-map");
      const picker = pickerFor(host);
      const person = map.locator('[data-network-node="p0"] .gn-node-shape');
      const hints = map.locator("line[data-network-focus-source]");
      const state = () => page.evaluate(() => window.focusDashboard.handle.getState());
      const fixture = { hostId: "person-focus-test", dense: true, anchoredLabels: true,
        personFocusCase: true, focusPreview: "stationary", stableCamera: true };
      const capture = async (phase) => {
        if (captures && width === 320) await map.evaluate((element) => element.scrollIntoView({ block: "start" }));
        if (captures) await page.screenshot({ path: join(captures, `${phase}-${width}.png`) });
      };
      await page.evaluate(focusDashboard, fixture);
      await waitForMapLayout(map);
      await picker.selectOption(key("node", "p0"));
      assert.equal(await hints.count(), 0, "Default mode draws no straight person hints");
      assert.match(await map.locator(".gn-center-hint").getAttribute("d"), / Q /);
      const geometry = async () => map.evaluate((element) => {
        const svg = element.querySelector(":scope > svg");
        return { transform: svg.querySelector("g > g").getAttribute("transform"), width: svg.clientWidth, height: svg.clientHeight };
      });
      const baselineFit = { camera: await state(), geometry: await geometry() };
      if (width === 320) {
        const defaultKey = await host.locator(".gn-band-overflow [data-network-label-node]:not([hidden])").evaluateAll((entries) =>
          entries.some(({ dataset }) => /^(greece|book|choir|team)/.test(dataset.networkLabelNode)));
        assert.ok(defaultKey, "The same dense map otherwise sends named groups to the key");
      }
      await capture("before-fit");
      await map.press("+");
      const baselineDetail = { camera: await state(), geometry: await geometry() };
      await capture("before-detail");
      await page.evaluate(() => window.focusDashboard.handle.destroy());

      await page.evaluate(focusDashboard, { ...fixture, personFocusConnectors: "straight", priorityGroups: true });
      await waitForMapLayout(map);
      assert.equal(await hints.count(), 0, "No person lines at rest");
      const readMap = () => host.evaluate((root) => {
        const map = root.querySelector(".gn-map");
        const bounds = map.querySelector(":scope > svg").getBoundingClientRect();
        const visible = ({ x, y }, slack = 0) => x >= bounds.left - slack && y >= bounds.top - slack &&
          x <= bounds.right + slack && y <= bounds.bottom + slack;
        const marks = Object.fromEntries([...map.querySelectorAll("[data-network-node]")].map((node) => [
          node.dataset.networkNode, new DOMPoint().matrixTransform(node.getScreenCTM()),
        ]));
        const allGroups = new Set(window.focusDashboard.data.nodes.filter(({ role }) => role === "thread").map(({ id }) => id));
        const groupIds = [...allGroups].filter((id) => visible(marks[id]));
        const labels = [...root.querySelectorAll(":is(.gn-map, .gn-priority-group-rail) [data-network-label-node]:not([hidden])")];
        const groupLabels = labels.filter((entry) => allGroups.has(entry.dataset.networkLabelNode));
        const mapLabels = groupLabels.filter((entry) => map.contains(entry));
        const rail = root.querySelector(".gn-priority-group-rail");
        const boxes = mapLabels.map((entry) => entry.getBoundingClientRect());
        const lineErrors = [];
        const targets = [...map.querySelectorAll("line[data-network-focus-source]")].map((line) => {
          const matrix = line.getScreenCTM();
          const { networkFocusSource: from, networkFocusTarget: to } = line.dataset;
          const start = new DOMPoint(line.x1.baseVal.value, line.y1.baseVal.value).matrixTransform(matrix);
          const end = new DOMPoint(line.x2.baseVal.value, line.y2.baseVal.value).matrixTransform(matrix);
          const a = marks[from], b = marks[to];
          const length = Math.hypot(b.x - a.x, b.y - a.y);
          const along = (p) => Math.abs((p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x)) / length;
          const style = getComputedStyle(line);
          if (from !== "p0" || !visible(a) || !visible(b) || along(start) > .5 || along(end) > .5 ||
            Math.hypot(start.x - a.x, start.y - a.y) > 15 || Math.hypot(end.x - b.x, end.y - b.y) > 15 ||
            style.visibility !== "visible" || style.pointerEvents !== "none" || style.strokeDasharray !== "none" ||
            (to === "me" && Number(style.strokeOpacity) >= 1)) lineErrors.push(`${from}/${to}`);
          return to;
        });
        const centerLink = window.focusDashboard.data.edges.some(({ id }) => id === "e-p0");
        return {
          groupIds, names: groupLabels.map((entry) => entry.dataset.networkLabelNode),
          rail: groupLabels.length - mapLabels.length,
          rosterOpen: Boolean(map.querySelector(".gn-member-fan:not([hidden])")),
          railFits: rail.hidden || (rail.scrollHeight === rail.clientHeight && rail.scrollWidth === rail.clientWidth),
          clipped: boxes.filter((box) => !visible(box, .5) || !visible({ x: box.right, y: box.bottom }, .5)).length,
          overlapping: boxes.some((a, i) => boxes.slice(i + 1).some((b) =>
            a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)),
          groupKey: [...root.querySelectorAll(".gn-band-overflow [data-network-label-node]:not([hidden])")]
            .filter((entry) => groupIds.includes(entry.dataset.networkLabelNode)).length,
          targets, expected: [...(centerLink ? ["me"] : []), "greece", "choir", "team"]
            .filter((id) => visible(marks.p0) && visible(marks[id])),
          lineErrors, keyLeader: [...root.querySelectorAll(".gn-overflow-leaders line:not([visibility])")]
            .some((line) => getComputedStyle(line).visibility === "visible"),
        };
      });
      const verifyFocus = async (phase) => {
        const view = await readMap();
        assert.deepEqual(view.names.sort(), view.groupIds.sort(), "Every visible group has exactly one name on the chart");
        if (width > 320) assert.equal(view.rail, 0, "The desktop maps fit without a reading rail");
        else if (!view.rosterOpen) {
          assert.ok(view.rail > 0 && view.rail < view.groupIds.length / 2,
            "The saturated phone plot keeps most names beside their marks before using the rail");
        }
        assert.ok(view.railFits, "The rail adds no nested scrolling or clipped content");
        assert.equal(view.clipped, 0);
        assert.equal(view.overlapping, false, "Group captions do not overlap");
        assert.equal(view.groupKey, 0);
        assert.deepEqual(view.targets.sort(), view.expected.sort(), "Only visible related groups and You are connected once");
        assert.deepEqual(view.lineErrors, [], "Solid SVG lines join the correct endpoints");
        assert.equal(view.keyLeader, false, "Person focus draws no map-to-key connectors");
        t.diagnostic(`${phase}: ${view.groupIds.length} named groups (${view.rail} on the rail), ${view.targets.length} straight connectors`);
        return view.targets.length;
      };
      await person.hover();
      assert.equal(await verifyFocus("Fit hover"), 4, "Fit exercises the center, roster, edge and explicit group relationships");
      assert.equal((await state()).selection, null);
      const peerEdge = map.locator('[data-network-edge="p0-p2"]');
      const hitsPeerEdge = () => peerEdge.locator(".gn-edge-hit").evaluate((path) => {
        const length = path.getTotalLength(), matrix = path.getScreenCTM();
        return [.25, .5, .75].some((fraction) => {
          const point = path.getPointAtLength(fraction * length).matrixTransform(matrix);
          return document.elementsFromPoint(point.x, point.y).includes(path);
        });
      });
      assert.equal(await peerEdge.evaluate((edge) => getComputedStyle(edge).visibility), "hidden");
      assert.equal(await hitsPeerEdge(), false, "The hidden peer route cannot intercept a click");
      await page.mouse.move(0, 0);
      assert.equal(await hints.count(), 0);
      assert.equal(await peerEdge.evaluate((edge) => getComputedStyle(edge).visibility), "visible");
      assert.equal(await hitsPeerEdge(), true, "The ordinary route becomes interactive again");
      await picker.selectOption(key("node", "p0"));
      assert.deepEqual({ camera: await state(), geometry: await geometry() }, baselineFit);
      assert.equal(await host.locator(':is(.gn-map, .gn-priority-group-rail) [data-network-label-node="team"]:not([hidden]) .gn-record-secondary')
        .textContent(), "Members unlinked");
      await verifyFocus("Fit selected");
      await capture("after-fit");
      await map.press("+");
      assert.deepEqual({ camera: await state(), geometry: await geometry() }, baselineDetail);
      await verifyFocus("Detail selected");
      await capture("after-detail");
      await picker.selectOption("");
      await map.press("Home");
      const home = await geometry();
      const roster = map.getByRole("group", { name: "Members of Greece trip" });
      if (width === 320) {
        await map.locator('[data-network-node="greece"] .gn-node-shape').hover();
        await roster.waitFor({ timeout: 6_000 });
        await person.hover();
        await verifyFocus("Peer hover inside the roster bridge");
        assert.ok(await roster.isVisible(), "Person lines do not dismiss the hovered roster");
        await page.mouse.move(0, 0);
        assert.equal(await hints.count(), 0);
      }
      await picker.selectOption(key("node", "greece"));
      await roster.waitFor({ timeout: 6_000 });
      assert.equal(await roster.locator("button.gn-member").count(), 12);
      if (width === 320) {
        await map.press("Tab");
        const navigator = map.getByRole("button", { name: /^Preview group: Greece trip/ });
        await navigator.focus();
        const overlapping = await navigator.evaluate((button) => {
          const style = getComputedStyle(button);
          if (!button.matches(":focus-visible") || style.outlineStyle === "none") throw new Error("Missing keyboard focus outline");
          const padding = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
          const outline = button.getBoundingClientRect();
          return [...button.closest(".gn-map").querySelectorAll(".gn-caption-priority-group:not([hidden])")].some((label) => {
            const box = label.getBoundingClientRect();
            return box.left < outline.right + padding && box.right > outline.left - padding &&
              box.top < outline.bottom + padding && box.bottom > outline.top - padding;
          });
        });
        assert.equal(overlapping, false, "Priority names clear the keyboard navigator's focus outline");
      }
      await roster.locator('button[data-network-member="p0"]').focus();
      await verifyFocus("Roster keyboard focus");
      assert.deepEqual(await geometry(), home, "Roster focus does not move the camera");
      if (width === 320) {
        const rosterOnly = roster.locator('button[data-network-member="m4"]');
        await rosterOnly.focus();
        assert.equal(await hints.count(), 0, "Roster-only focus has no map endpoint");
        await person.hover();
        assert.equal(await verifyFocus("Peer hover with roster-only keyboard focus"), 4);
        assert.ok(await rosterOnly.evaluate((button) => document.activeElement === button), "Hover preserves keyboard focus");
      }
      await picker.focus();
      await page.mouse.move(0, 0);
      assert.equal(await hints.count(), 0);

      await page.evaluate(() => {
        const dashboard = window.focusDashboard;
        const data = { ...dashboard.data, edges: dashboard.data.edges.filter(({ id }) => id !== "e-p0") };
        const updated = dashboard.handle.update(data);
        if (!updated.ok) throw new Error(JSON.stringify(updated.diagnostics));
        dashboard.data = data;
      });
      await picker.selectOption(key("node", "p0"));
      assert.equal(await verifyFocus("Direct edge omitted"), 3, "The host can remove only the center link");

      if (width === 320) {
        await page.evaluate(async () => {
          window.focusDashboard.handle.destroy();
          const { mountNetwork3D } = await import("/dist/network-3d.js");
          window.GraphitiNetwork = { mountNetwork: (host, data, options) =>
            mountNetwork3D(host, data, { ...options, initialMode: "2d" }) };
        });
        await page.evaluate(focusDashboard, { ...fixture, priorityGroups: true });
        await waitForMapLayout(map);
        const rail = host.locator(".gn-priority-group-rail");
        assert.ok(await rail.isVisible(), "Saturated labels are present in the integrated 2D view");
        assert.ok(await page.evaluate(() => window.focusDashboard.handle.setMode("3d")));
        assert.equal(await rail.isVisible(), false, "The 2D label rail does not persist in 3D");
        assert.ok(await page.evaluate(() => window.focusDashboard.handle.setMode("2d")));
        await rail.waitFor({ timeout: 6_000 });
      }
    });
  }
});

test("NET-Q: standalone labels clear SVG text and connect displaced records without a member fan", async (t) => {
  const page = await open(t, { viewport: { width: 1000, height: 824 } });
  const host = page.locator("#pill-case");
  const map = host.locator(".gn-map");
  const band = map.locator('[data-network-band-label="inner"]:not([hidden])');
  const overlap = (a, b) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
  for (const [edgeLabel, scaled] of [[false, false], [true, false], [true, true]]) {
    if (scaled) await page.setViewportSize({ width: 797, height: 824 });
    await page.evaluate(async ({ edgeLabel, scaled }) => {
      window.pillMount?.destroy();
      const root = document.createElement("main");
      root.id = "pill-case";
      if (scaled) {
        root.style.transformOrigin = "top left";
        root.style.transform = "scale(.9)";
      }
      document.body.replaceChildren(root);
      const { mountNetwork } = await import("/dist/network-browser.js");
      const result = mountNetwork(root, {
        nodes: [
          { id: "hub", role: "center", kind: "person", label: "Hub" },
          { id: "outer", role: "peer", kind: "person", bandId: "outer",
            label: scaled ? "Synthetic outer contact ".repeat(48).trim() : "Synthetic outer network contact with a long display name" },
        ],
        edges: [{ id: "route", source: "hub", target: "outer", role: "direct", kind: "signal", label: "Signal" }],
        bands: [{ id: "inner", label: "First interval" },
          { id: "outer", label: "Second interval", rotationOffset: edgeLabel ? Math.PI / 6 : .94 }],
        observation: { id: "synthetic" },
      }, {
        bandLabels: "on-ring", nodeLabels: scaled ? "anchored" : undefined,
        motion: { level: "off" }, layout: { nodeRadius: 9, gap: 18 },
        presentRing: (ring) => ring.kind === "band" && ring.band.id === "inner" ? { label: ring.band.label } : undefined,
        presentEdge: () => edgeLabel ? { label: "Signal" } : undefined,
      });
      if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
      window.pillMount = result.value;
    }, { edgeLabel, scaled });
    await waitForMapLayout(map);
    const preferred = await band.count() ? await band.boundingBox() : null;
    if (edgeLabel) {
      const label = await map.locator('[data-network-edge="route"] .gn-mark-text').boundingBox();
      assert.ok(label && (!preferred || !overlap(preferred, label)),
        `ring pill clears the relationship text at host scale ${scaled ? .9 : 1}`);
      assert.equal(await host.locator('[data-network-band-label="inner"]:not([hidden])').count(), 1);
    } else {
      assert.ok(preferred, "the resting ring pill fits on the map");
      const before = await transform(host);
      await pickerFor(host).selectOption(key("node", "outer"));
      const label = await map.locator("text.gn-label").boundingBox();
      const placed = await band.count() ? await band.boundingBox() : null;
      assert.ok(overlap(preferred, label), "the selected name conflicts with the old slot");
      assert.ok(!placed || !overlap(placed, label), "the pill moves clear of the selected name");
      assert.equal(await transform(host), before);
    }
    if (scaled) {
      const entry = host.locator('.gn-band-overflow [data-network-label-node="outer"]:not([hidden])');
      const line = host.locator('[data-network-label-for="outer"]:not([visibility])');
      const target = await entry.boundingBox();
      assert.ok(target, "the long standalone label moves to the key");
      assert.equal(await line.count(), 1, "the standalone label retains a visible association");
      const end = await line.evaluate((line) => {
        const point = new DOMPoint(line.x2.baseVal.value, line.y2.baseVal.value).matrixTransform(line.getScreenCTM());
        return { x: point.x, y: point.y };
      });
      assert.ok(end.x >= target.x && end.x <= target.x + target.width && Math.abs(end.y - target.y) <= .5,
        "the standalone leader reaches the rendered key entry");
    }
  }
});

test("NET-Q: mark-bound labels wait for full-motion focus glides to settle", async (t) => {
  const page = await open(t, { viewport: { width: 797, height: 824 }, reducedMotion: "no-preference" });
  await page.evaluate(async () => {
    window.GraphitiNetwork = await import("/dist/network-browser.js");
    const root = document.createElement("main");
    root.id = "label-motion";
    document.body.replaceChildren(root);
    window.labelGlides = [];
    root.addEventListener("transitionrun", ({ target, propertyName }) => {
      if (!target.matches(".gn-display-glide") || propertyName !== "transform") return;
      const labels = root.querySelectorAll(".gn-captions :is(.gn-caption-record, .gn-band-pill):not([hidden])");
      const connectors = root.querySelector(".gn-overflow-leaders");
      window.labelGlides.push({ visibleLabels: [...labels].filter((label) => getComputedStyle(label).visibility === "visible").length,
        connectors: getComputedStyle(connectors).opacity });
    });
  });
  await page.evaluate(focusDashboard, { hostId: "label-motion", longBand: true, crowded: true, anchoredLabels: true, motion: "full" });
  const map = page.locator("#label-motion .gn-map");
  await waitForMapLayout(map);
  for (let i = 0; i < 4; i++) await map.press("+");
  await map.locator('[data-network-node="greece"]').hover();
  await page.waitForFunction(() => window.labelGlides.length === 1 && !document.querySelector(".gn-labels-gliding"));
  assert.deepEqual(await page.evaluate(() => window.labelGlides), [{ visibleLabels: 0, connectors: "0" }]);
  const before = await page.locator('.gn-overflow-leaders [data-network-label-for]:not([visibility])').count();
  assert.ok(before > 0, "keyed association returns once the roster settles");
  await page.mouse.move(0, 0);
  await page.waitForFunction(() => window.labelGlides.length === 2 && !document.querySelector(".gn-labels-gliding"));
  assert.deepEqual(await page.evaluate(() => window.labelGlides[1]), { visibleLabels: 0, connectors: "0" });
});

test("NET-09: the ESM mount exposes the same compound member contract", async (t) => {
  const page = await open(t);
  await page.evaluate(async () => {
    window.compoundAPI = await import("/dist/network-browser.js");
    const root = document.createElement("div");
    root.id = "compound-esm";
    document.body.prepend(root);
  });
  await page.evaluate(compoundDashboard, { hostId: "compound-esm" });
  const map = page.locator("#compound-esm .gn-map");
  await map.locator('[data-network-node="relay-a"]').hover();
  await map.getByRole("button", { name: "Kit Mora [kit-a], A" }).click();
  assert.deepEqual(await page.evaluate(() => [window.compound.activations, window.compound.handle.getState().selection]),
    [[["relay-a", "kit-a", "Kit Mora", 1]], null]);
});

test("NET-L: ESM roster rings fit and expose every member without paging", async (t) => {
    const page = await open(t, { hasTouch: true });
    await page.evaluate(async () => {
      window.GraphitiNetwork = await import("/dist/network-browser.js");
      const root = document.createElement("main");
      root.id = "ring-test";
      document.body.replaceChildren(root);
      document.body.style.margin = "8px";
      window.addEventListener("pointermove", ({ clientX, clientY }) => { window.ringPointer = [clientX, clientY]; });
    });
    const host = page.locator("#ring-test");
    const map = host.locator(".gn-map");
    const mark = (id) => map.locator(`[data-network-node="${id}"]`);
    for (const width of [797, 320]) {
      await page.setViewportSize({ width, height: 824 });
      for (const size of [3, 12, 20, 40, 42]) {
        await page.evaluate(ringDashboard, { hostId: "ring-test", size });
        const group = mark("relay");
        if (size === 12) {
          await group.scrollIntoViewIfNeeded();
          await group.locator("image[data-network-avatar-loaded]").waitFor();
          const missed = await group.evaluate((node) => {
            const { x, y, width, height } = node.querySelector(".gn-node-shape").getBoundingClientRect();
            return [0.19, 0.81].flatMap((u) => [0.19, 0.81].flatMap((v) => {
              const hit = document.elementFromPoint(x + width * u, y + height * v);
              return node.contains(hit) ? [] : [hit?.outerHTML.slice(0, 100) ?? "outside viewport"];
            }));
          });
          assert.deepEqual(missed, [], `${width}px: the visible circular portrait is a hit target`);
        }
        const nav = map.getByRole("button", { name: /^Preview group: Field team\./ });
        const fan = map.getByRole("group", { name: "Members of Field team" });
        const members = fan.getByRole("button");
        const visible = Math.min(size, 40);
        const before = await page.evaluate(() => window.ringDashboard.handle.getState());
        await group.hover();
        assert.equal(await members.count(), visible);
        assert.deepEqual(await page.evaluate(() => window.ringDashboard.handle.getState()), before);
        await page.mouse.move(0, 0);
        assert.equal(await fan.isVisible(), false);
        await group.hover();
        await page.mouse.click(...await page.evaluate(() => window.ringPointer));
        await page.mouse.move(0, 0);
        assert.equal(await members.count(), visible);
        await map.press("Escape");
        assert.equal(await fan.isVisible(), false);
        await nav.focus();
        assert.equal(await members.count(), visible);
        await nav.press("Enter");
        await host.getByRole("button", { name: "Fit map" }).click();
        assert.equal(await members.count(), visible);
        assert.equal(await map.locator(".gn-member-page").count(), 0);
        assert.equal(await fan.getByRole("button", { name: "Ada Reed", exact: true }).count(), 1);
        assert.equal(await fan.locator("ellipse").count(), visible <= 16 ? 1 : visible <= 23 ? 2 : 3);
        assert.equal(await fan.locator(".gn-fan-overflow").count(), size > 40 ? 1 : 0);
        if (size > 40) assert.equal(await fan.getByRole("status").textContent(), "+2 more members");
        const { targets, captions, bandLabels, mapWidth, overflowClear } = await map.evaluate((element) => {
          const rect = element.getBoundingClientRect();
          const within = (b) => b.left >= rect.left && b.right <= rect.right && b.top >= rect.top && b.bottom <= rect.bottom;
          const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
          const boxes = [...element.querySelectorAll(".gn-ring-fan .gn-member")].map((button) => {
            const bounds = button.getBoundingClientRect();
            const hit = document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
            return [bounds, button.contains(hit)];
          });
          const names = [...element.querySelectorAll(".gn-member-name:not([hidden]), .gn-caption-member:not([hidden])")];
          const bounds = names.map((name) => name.getBoundingClientRect());
          const nodes = [...element.querySelectorAll(".gn-node-shape")].map((node) => node.getBoundingClientRect());
          const overflow = element.querySelector(".gn-fan-overflow")?.getBoundingClientRect();
          const faces = [...element.querySelectorAll(".gn-member-face")].map((face) => face.getBoundingClientRect());
          return {
            overflowClear: !overflow || {
              within: within(overflow),
              collisions: [...faces, ...bounds].filter((box) => overlaps(box, overflow)).length,
            },
            targets: boxes.every(([b, hit]) => within(b) && b.width >= 44 && b.height >= 44 && hit),
            captions: { count: names.length, clipped: names.filter((_, i) => !within(bounds[i])).map((name) => name.textContent),
              overlaps: names.flatMap((name, i) => names.slice(i + 1).filter((_, j) =>
                overlaps(bounds[i], bounds[i + j + 1])).map((other) => [name, other].map((n) => ({
                  name: n.textContent, class: n.className, box: n.getBoundingClientRect().toJSON(),
                })))) },
            mapWidth: element.clientWidth,
            bandLabels: [...element.querySelectorAll(".gn-caption-band:not([hidden])")].filter((label) =>
              nodes.every((node) => !overlaps(node, label.getBoundingClientRect()))).map((label) => label.textContent),
          };
        });
        assert.ok(targets, `${width}px / ${size}: contained, hittable 44px targets`);
        assert.deepEqual(overflowClear, size > 40 ? { within: true, collisions: 0 } : true,
          `${width}px / ${size}: overflow notice does not cover a roster portrait or name`);
        assert.deepEqual(captions, { count: visible, clipped: [], overlaps: [] },
          `${width}px (${mapWidth}px map) / ${size}: simultaneous, nonoverlapping captions`);
        if (size === 12) assert.deepEqual(bandLabels, ["Recent", "Earlier"]);
        await members.first().focus();
        await members.first().press("ArrowLeft");
        assert.equal(await page.locator(":focus").getAttribute("data-network-member"), `secret-${visible - 1}`);
        await page.locator(":focus").press("Enter");
        await members.first().tap();
        assert.deepEqual(await page.evaluate(() => window.ringDashboard.activated),
          [["relay", `secret-${visible - 1}`], ["relay", "secret-0"]]);
        await map.press("Escape");
        assert.equal(await fan.isVisible(), false);
        await group.tap();
        assert.equal(await members.count(), visible);
        assert.equal(await group.locator("image[data-network-avatar-loaded]").count(), 1);
        assert.equal(await group.locator("image").evaluate((image) => getComputedStyle(image).clipPath), "circle(50%)");
        assert.equal(await mark("broken").locator(".gn-portrait-initials").textContent(), "BT");
        assert.equal(await mark("absent").locator(".gn-portrait-initials").textContent(), "RT");
        const picker = pickerFor(host);
        assert.equal(await picker.locator(`option[value='${key("edge", "private-link")}']`).textContent(), "Field team signal");
        assert.equal(await picker.locator(`option[value='${key("node", "relay")}']`).textContent(), "Field team");
        await picker.selectOption(key("edge", "private-link"));
        assert.deepEqual(await page.evaluate(() => window.ringDashboard.handle.getState().selection),
          { kind: "edge", id: "private-link" });
        await page.evaluate(() => window.ringDashboard.handle.destroy());
      }
    }
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.evaluate(ringDashboard, { hostId: "ring-test", size: 12 });
    // The mount's resize observer lays out the map before this later observer fires.
    // Focusing the gateway at its provisional position can leave the key on the page.
    await waitForMapLayout(map);
    const gateway = map.locator(".gn-group-focus");
    await gateway.focus();
    await page.keyboard.press("ArrowRight");
    assert.match(await gateway.getAttribute("aria-label"), /Reserve team/);
    for (let i = 0; i < 5; i++) await page.keyboard.press("+");
    assert.deepEqual(errors, [], "Zooming a focused empty group offscreen does not throw");
    await page.evaluate(() => window.ringDashboard.handle.destroy());
    await page.evaluate(ringDashboard, { hostId: "ring-test", size: 12, legacy: true });
    await mark("relay").hover();
    assert.equal(await map.locator(".gn-member").count(), 3);
    assert.equal(await map.locator(".gn-member-page").textContent(), "1/4");
    assert.match(await pickerFor(host).locator(`option[value='${key("node", "relay")}']`).textContent(), /\[relay\]/);
});

// Geometry of the focus view: what overlaps what, how far captions sit from their marks, and what is faded.
const inspectFocus = (map) => map.evaluate((element) => {
  const { members, names, counts, bands: configuredBands } = window.focusDashboard;
  const box = (e) => e.getBoundingClientRect();
  const overlaps = (a, b) => a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5;
  const gap = (b, { x, y }) => Math.hypot(Math.max(b.left - x, 0, x - b.right), Math.max(b.top - y, 0, y - b.bottom));
  const center = (b) => ({ x: b.left + b.width / 2, y: b.top + b.height / 2 });
  const shown = (selector) => [...element.querySelectorAll(selector)].filter((e) => !e.closest("[hidden]") && e.getClientRects().length);
  const opacity = (e) => Number(getComputedStyle(e).opacity);
  const shapes = new Map([...element.querySelectorAll("[data-network-node]")].map((mark) =>
    [mark.dataset.networkNode, box(mark.querySelector(".gn-node-shape"))]));
  const kept = new Set(["me", "greece", ...members.map(({ id }) => id)]);
  const faces = shown(".gn-member-face").map(box);
  const buttons = shown(".gn-ring-fan .gn-member");
  const memberText = shown(".gn-caption-member, .gn-member-name");
  const bands = shown(".gn-caption-band");
  const resting = shown(".gn-caption:not(.gn-caption-band, .gn-caption-member, .gn-caption-group)");
  const named = (list, pick) => list.map((label) => [label.textContent, box(label), pick(label)]);
  const pairs = (list) => list.flatMap((a, i) => list.slice(i + 1).filter((b) => overlaps(a[1], b[1])).map((b) => [a[0], b[0]]));
  const hits = (list, boxes) => list.flatMap(([text, b]) => boxes.filter(([, other]) => overlaps(b, other)).map(([id]) => [text, id]));
  const memberCaptions = named(memberText, (label) => {
    const button = buttons.find((item) => item.title === label.textContent);
    return button ? center(box(button)) : undefined;
  });
  const restingCaptions = named(resting, (label) => {
    const id = names[label.textContent] ?? counts[label.textContent];
    return id && { ...center(shapes.get(id)), r: shapes.get(id).width / 2 };
  });
  const keptShapes = [...shapes].filter(([id]) => kept.has(id));
  const marks = (list) => list.map((b, i) => [`face ${i}`, b]);
  return {
    focused: element.classList.contains("gn-focus-view"),
    marked: element.querySelectorAll("[data-network-focus]").length,
    display: element.querySelector("svg > g").style.transform,
    leaders: element.querySelectorAll(".gn-caption-leaders line:not([visibility])").length,
    faces: faces.length,
    connectors: [...element.querySelectorAll(".gn-member-connector")].filter((line) => !line.closest("[hidden]"))
      .map((line) => line.dataset.networkMember).sort(),
    faceCollisions: [...pairs(marks(faces)), ...hits(marks(faces), keptShapes)],
    memberCollisions: [...pairs(memberCaptions), ...hits(memberCaptions, [...keptShapes, ...marks(faces)])],
    memberReach: Math.max(0, ...memberCaptions.map(([, b, anchor]) => anchor ? gap(b, anchor) - 22 : Infinity)),
    restingCollisions: [...pairs(restingCaptions), ...hits(restingCaptions, [...shapes])],
    restingReach: Math.max(0, ...restingCaptions.map(([, b, anchor]) => anchor ? gap(b, anchor) - anchor.r : Infinity)),
    bands: bands.map((label) => label.textContent),
    expectedBands: configuredBands.map(({ label }) => label),
    overflowBands: [...element.parentElement.querySelectorAll(".gn-band-overflow li")]
      .filter((entry) => entry.checkVisibility()).map((entry) => entry.textContent),
    clippedBands: bands.filter(({ firstElementChild: text }) =>
      text.scrollWidth > text.clientWidth || text.scrollHeight > text.clientHeight).map((label) => label.textContent),
    bandCollisions: [...pairs(named(bands, () => 0)),
      ...hits(named(bands, () => 0), [...shapes,
        ...named([...memberText, ...resting, ...shown(".gn-caption-group")], () => 0), ...marks(faces)])],
    faded: {
      nodes: [...shapes.keys()].filter((id) => !kept.has(id))
        .map((id) => opacity(element.querySelector(`[data-network-node="${id}"]`))),
      owner: opacity(element.querySelector('[data-network-node="me"]')),
      group: opacity(element.querySelector('[data-network-node="greece"]')),
      edges: [...element.querySelectorAll("[data-network-edge]")].filter(({ dataset }) =>
        !kept.has(dataset.networkEdge.slice(2)))
        .map(opacity),
      captions: resting.map(opacity),
      bands: bands.map(opacity),
    },
  };
});

function assertFocusBandCoverage(view, label) {
  assert.deepEqual(view.overflowBands, view.expectedBands.flatMap((name, i) =>
    view.bands.includes(name) ? [] : [`Ring ${i + 1}: ${name}`]), `${label}: every missed band label is painted in the key`);
  assert.equal(view.bands.length + view.overflowBands.length, view.expectedBands.length, `${label}: each band is painted once`);
  assert.deepEqual(view.clippedBands, [], `${label}: in-map labels are not clipped`);
  assert.deepEqual(view.bandCollisions, [], `${label}: in-map labels avoid marks and captions`);
}

test("NET-M: a focused group's whole roster reads as a ring apart from the rest of the map", async (t) => {
  const page = await open(t, { hasTouch: true });
  await page.evaluate(async () => {
    window.GraphitiNetwork = await import("/dist/network-browser.js");
    const root = document.createElement("main");
    root.id = "focus-test";
    document.body.replaceChildren(root);
    document.body.style.margin = "8px";
  });
  const host = page.locator("#focus-test");
  const map = host.locator(".gn-map");
  const group = map.locator('[data-network-node="greece"]');
  const fan = map.getByRole("group", { name: "Members of Greece trip" });
  const memberIds = (await page.evaluate(focusDashboard, { hostId: "focus-test" }),
    await page.evaluate(() => window.focusDashboard.members.map(({ id }) => id).sort()));
  await page.evaluate(() => window.focusDashboard.handle.destroy());
  const restored = (state, label) => {
    assert.equal(state.focused, false, `${label}: focus class removed`);
    assert.equal(state.marked, 0, `${label}: no focus residue`);
    assert.match(state.display, /^(|translate\(0px, 0px\) scale\(1\))$/, `${label}: display camera restored`);
    assert.equal(state.faces, 0, `${label}: roster closed`);
    assert.ok([...state.faded.nodes, ...state.faded.edges, ...state.faded.captions, ...state.faded.bands]
      .every((value) => value === 1), `${label}: full emphasis restored`);
  };
  for (const width of [797, 320]) {
    await page.setViewportSize({ width, height: 824 });
    await page.evaluate(focusDashboard, { hostId: "focus-test" });
    const rest = await inspectFocus(map);
    restored(rest, `${width}px rest`);
    assert.equal(rest.leaders, 0, `${width}px: resting captions need no leaders to reach their marks`);
    assert.deepEqual(rest.restingCollisions, [], `${width}px: resting captions and counts avoid every mark`);
    assert.ok(rest.restingReach <= 10, `${width}px: resting captions sit beside their marks (${rest.restingReach}px)`);
    assertFocusBandCoverage(rest, `${width}px rest`);

    await group.hover();
    const open = await inspectFocus(map);
    const label = `${width}px focus`;
    assert.equal(open.focused, true, `${label}: focus view`);
    assert.equal(open.faces, 12, `${label}: whole roster`);
    assert.deepEqual(open.connectors, memberIds, `${label}: one connector per member`);
    assert.deepEqual(open.faceCollisions, [], `${label}: portraits clear the owner, group, members and each other`);
    assert.deepEqual(open.memberCollisions, [], `${label}: member names clear every kept mark and each other`);
    assert.ok(open.memberReach <= 6, `${label}: member names attach to their portrait (${open.memberReach}px)`);
    assertFocusBandCoverage(open, label);
    assert.equal(open.faded.group, 1);
    assert.ok(open.faded.owner > 0.3 && open.faded.owner < 0.6, `${label}: owner muted`);
    for (const [kind, values] of Object.entries(open.faded)) {
      // In-map band labels fade with the background; overflow labels are outside the map.
      if (Array.isArray(values)) assert.ok((values.length || kind === "bands") && values.every((value) => value <= 0.2), `${label}: ${kind} faded`);
    }
    await page.mouse.move(0, 0);
    restored(await inspectFocus(map), `${label} hover-out`);

    await group.hover();
    await map.press("Escape");
    restored(await inspectFocus(map), `${label} Escape`);

    await group.tap();
    assert.equal((await inspectFocus(map)).faces, 12, `${label}: touch pins the roster`);
    await fan.getByRole("button", { name: "Ana A." }).click();
    assert.deepEqual(await page.evaluate(() => window.focusDashboard.handle.getState().selection), { kind: "node", id: "p0" });
    await map.press("Escape");
    await map.press("Escape");

    await focusRosterGroup(map.locator(".gn-group-focus"), "Greece trip", label);
    assert.equal((await inspectFocus(map)).focused, true, `${label}: keyboard focus opens the view`);
    await page.keyboard.press("Tab");
    assert.equal(await page.locator(":focus").getAttribute("data-network-member"), "p0");
    await page.keyboard.press("Escape");
    restored(await inspectFocus(map), `${label} keyboard Escape`);
    await page.evaluate(() => window.focusDashboard.handle.destroy());
  }
});

test("NET-M: dense focus maps paint every band once, using ring-keyed overflow", async (t) => {
  const page = await open(t, { hasTouch: true });
  await page.evaluate(async () => {
    window.GraphitiNetwork = await import("/dist/network-browser.js");
    const root = document.createElement("main");
    root.id = "focus-test";
    document.body.replaceChildren(root);
    document.body.style.margin = "8px";
  });
  const host = page.locator("#focus-test");
  const map = host.locator(".gn-map");
  for (const width of [797, 320]) {
    await page.setViewportSize({ width, height: 824 });
    await page.evaluate(focusDashboard, { hostId: "focus-test", dense: true });
    const before = await map.boundingBox();
    for (const focused of [false, true]) {
      if (focused) await map.locator('[data-network-node="greece"]').tap();
      const view = await inspectFocus(map);
      const label = `${width}px ${focused ? "focused" : "resting"}`;
      assert.equal(view.focused, focused, label);
      assert.deepEqual(await map.boundingBox(), before, `${label}: legend does not move or shrink the map`);
      assertFocusBandCoverage(view, label);
      const { separate, unclipped } = await host.evaluate((element) => {
        const entries = [...element.querySelectorAll(".gn-band-overflow li")].filter((entry) => entry.checkVisibility());
        const legend = element.querySelector(".gn-band-overflow").getBoundingClientRect();
        const map = element.querySelector(".gn-map").getBoundingClientRect();
        const separate = !entries.length || legend.top >= map.bottom;
        const unclipped = entries.every((entry, i) => {
          const range = document.createRange();
          range.selectNodeContents(entry);
          return [...range.getClientRects()].every((rect) => rect.width > 0 && rect.height > 0 &&
            rect.left >= legend.left && rect.right <= legend.right && rect.top >= legend.top - 2 && rect.bottom <= legend.bottom + 2 &&
            entries.slice(i + 1).every((other) => {
              const box = other.getBoundingClientRect();
              return rect.right <= box.left || rect.left >= box.right || rect.bottom <= box.top || rect.top >= box.bottom;
            }));
        });
        return { separate, unclipped };
      });
      assert.ok(view.overflowBands.length > 0, `${label}: fixture exercises the fallback`);
      assert.ok(separate && unclipped, `${label}: legend text fits without overlapping marks, captions, or other entries`);
    }
    await page.evaluate(() => window.focusDashboard.handle.destroy());
    assert.equal(await host.locator(".gn-band-overflow").count(), 0);
  }
  await page.setViewportSize({ width: 797, height: 824 });
  await page.evaluate(focusDashboard, { hostId: "focus-test", longBand: true });
  const longName = await page.evaluate(() => window.focusDashboard.bands[4].label);
  await host.getByRole("list", { name: "Band labels" }).getByText(`Ring 5: ${longName}`, { exact: true }).waitFor();
  await map.locator(".gn-caption-band:not([hidden])").first().waitFor();
  const sparse = await inspectFocus(map);
  assert.ok(sparse.bands.length > 0, "sparse map still uses available gutter space");
  assert.ok(!sparse.bands.includes(longName), "initial attachment measures the full label before keeping it on the map");
  await page.evaluate(() => window.focusDashboard.handle.destroy());
});

test("NET-M: the focus camera glides only at full motion", async (t) => {
  const page = await open(t, { reducedMotion: "no-preference" });
  await page.evaluate(async () => {
    window.GraphitiNetwork = await import("/dist/network-browser.js");
    const root = document.createElement("main");
    root.id = "focus-motion";
    document.body.replaceChildren(root);
  });
  await page.setViewportSize({ width: 797, height: 824 });
  await page.evaluate(focusDashboard, { hostId: "focus-motion", motion: "full", periods: 2 });
  const map = page.locator("#focus-motion .gn-map");
  const layer = map.locator("svg > g").first();
  for (let i = 0; i < 4; i++) await map.press("+");
  await map.locator('[data-network-node="greece"]').hover();
  assert.notEqual(await layer.evaluate((g) => g.style.transform), "");
  assert.equal(await layer.evaluate((g) => g.classList.contains("gn-display-glide")), true);
  // The date slider writes inline opacity on every mark; the focus fade still applies over it.
  assert.equal(await map.locator('[data-network-node="p1"]').evaluate((mark) => mark.style.opacity), "1");
  const { faded } = await inspectFocus(map);
  assert.ok(faded.owner > 0.3 && faded.owner < 0.6, "owner muted under the date slider");
  assert.ok([...faded.nodes, ...faded.edges].every((value) => value <= 0.2), "other marks faded under the date slider");
  await page.mouse.move(0, 0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await map.locator('[data-network-node="greece"]').hover();
  assert.equal(await layer.evaluate((g) => g.classList.contains("gn-display-glide")), false);
});

// The rendered base scene relative to the map box, including the display layer, the SVG and other ancestor transforms.
const sceneMatrix = (map) => map.evaluate((element) => {
  const scene = element.querySelector('[data-network-node="greece"]').parentElement;
  const { a, b, c, d, e, f } = scene.getScreenCTM();
  const box = element.getBoundingClientRect();
  const shape = element.querySelector('[data-network-node="greece"] .gn-node-shape').getBoundingClientRect();
  return { a, b, c, d, e: e - box.x, f: f - box.y, greece: [shape.x - box.x, shape.y - box.y, shape.width, shape.height] };
});
const assertSameMatrix = (actual, expected, label) => {
  for (const key of ["a", "b", "c", "d", "e", "f"]) {
    assert.ok(Math.abs(actual[key] - expected[key]) < 1e-6, `${label}: ${key} ${actual[key]} vs ${expected[key]}`);
  }
  actual.greece.forEach((value, i) => assert.ok(Math.abs(value - expected.greece[i]) < 0.01, `${label}: group mark`));
};

test("NET-N: a stable camera keeps the rendered scene across changed bounds until an explicit fit", async (t) => {
  const page = await open(t);
  await page.evaluate(async () => {
    window.GraphitiNetwork = await import("/dist/network-browser.js");
    const root = document.createElement("main");
    root.id = "stable-test";
    document.body.replaceChildren(root);
  });
  await page.setViewportSize({ width: 797, height: 824 });
  const host = page.locator("#stable-test");
  const map = host.locator(".gn-map");
  // Drop the outer band's peers, then restore them: the layout bounds shrink and grow again.
  const change = (shrink) => page.evaluate((shrink) => {
    const { data, handle } = window.focusDashboard;
    const dropped = new Set(data.nodes.filter(({ bandId }) => bandId === "unknown" || bandId === "month").map(({ id }) => id));
    const next = shrink ? { ...data, bands: data.bands.filter(({ id }) => id !== "unknown" && id !== "month"),
      nodes: data.nodes.filter(({ id }) => !dropped.has(id)),
      edges: data.edges.filter(({ target }) => !dropped.has(target)) } : data;
    if (!handle.update(next).ok) throw new Error("update rejected");
  }, shrink);
  const results = {};
  for (const stableCamera of [false, true]) {
    await page.evaluate(focusDashboard, { hostId: "stable-test", stableCamera });
    await map.press("+");
    await map.press("+");
    await map.press("ArrowLeft");
    const before = await sceneMatrix(map);
    const state = await page.evaluate(() => window.focusDashboard.handle.getState());
    await change(true);
    const shrunk = await sceneMatrix(map);
    const shrunkState = await page.evaluate(() => window.focusDashboard.handle.getState());
    await change(false);
    const restored = await sceneMatrix(map);
    await change(true);
    await host.getByRole("button", { name: "Fit map" }).click();
    const fitted = await sceneMatrix(map);
    await change(false);
    const grown = await sceneMatrix(map);
    await map.press("Home");
    const home = await sceneMatrix(map);
    results[stableCamera] = { before, shrunk, restored, fitted, grown, home, state, shrunkState };
    await page.evaluate(() => window.focusDashboard.handle.destroy());
  }
  const [standard, stable] = [results.false, results.true];
  // Default callers keep refitting relative zoom to the changed bounds.
  assert.ok(Math.abs(standard.shrunk.a - standard.before.a) > 1e-3, "fixture bounds change the default rendered scale");
  assertSameMatrix(standard.restored, standard.before, "default: same bounds, same scene");
  assertSameMatrix(stable.before, standard.before, "stable mounts render the same first view");
  assertSameMatrix(stable.shrunk, stable.before, "stable: smaller bounds");
  assertSameMatrix(stable.restored, stable.before, "stable: larger bounds");
  assert.deepEqual(stable.shrunkState, stable.state, "stable: same world center and zoom state");
  // An explicit fit, from the button or Home, uses the current bounds exactly as the default does.
  assertSameMatrix(stable.fitted, standard.fitted, "Fit map");
  assertSameMatrix(stable.grown, stable.fitted, "stable after fit: larger bounds");
  assertSameMatrix(stable.home, standard.home, "Home");
});

test("NET-N: a stationary focus preview waits for intent and never moves the scene", async (t) => {
  const page = await open(t, { reducedMotion: "no-preference" });
  await page.evaluate(async () => {
    window.GraphitiNetwork = await import("/dist/network-browser.js");
    const root = document.createElement("main");
    root.id = "stationary-test";
    document.body.replaceChildren(root);
  });
  await page.setViewportSize({ width: 797, height: 824 });
  const host = page.locator("#stationary-test");
  const map = host.locator(".gn-map");
  // Record every roster opening, with its fade animations at that moment.
  const watchFan = () => page.evaluate(() => {
    window.opened = [];
    const fans = document.querySelector("#stationary-test .gn-member-fan");
    let shown = false;
    new MutationObserver(() => {
      if (fans.hidden) shown = false;
      else if (!shown) {
        shown = true;
        window.opened.push({ label: fans.getAttribute("aria-label"), animated: fans.getAnimations().length });
      }
    }).observe(fans, { attributes: true, attributeFilter: ["hidden"] });
  });
  for (const size of [12, 40]) {
    await page.evaluate(focusDashboard, { hostId: "stationary-test", motion: "full", focusPreview: "stationary", size });
    // Each remount starts with a provisional camera until its first resize.
    await waitForMapLayout(map);
    const fan = map.getByRole("group", { name: "Members of Greece trip" });
    const members = fan.getByRole("button");
    const still = await sceneMatrix(map);
    await watchFan();
    const centerOf = async (id) => {
      const box = await map.locator(`[data-network-node="${id}"] .gn-node-shape`).boundingBox();
      return [box.x + box.width / 2, box.y + box.height / 2];
    };
    const groups = await Promise.all(["greece", "book", "choir", "team"].map(centerOf));
    for (const [x, y] of groups) await page.mouse.move(x, y);
    await page.mouse.move(0, 0);
    await page.waitForTimeout(400);
    assert.deepEqual(await page.evaluate(() => window.opened), [], `${size}: rapid traversal opens nothing`);
    assertSameMatrix(await sceneMatrix(map), still, `${size}: rapid traversal`);

    await page.mouse.move(...groups[0]);
    assert.equal(await fan.isVisible(), false, `${size}: no roster before intent`);
    await fan.waitFor();
    assert.equal(await members.count(), Math.min(size, 40), `${size}: whole roster`);
    assert.equal(await fan.locator(".gn-member-connector").count(), Math.min(size, 40));
    const emphasis = await map.evaluate((element) => ({
      view: element.classList.contains("gn-focus-view"),
      group: element.querySelector('[data-network-node="greece"]').dataset.networkFocus,
      edge: element.querySelector('[data-network-edge="e-greece"]').dataset.networkFocus,
      inside: [...element.querySelectorAll(".gn-ring-fan .gn-member")].every((button) => {
        const box = button.getBoundingClientRect(), map = element.getBoundingClientRect();
        return box.left >= map.left && box.right <= map.right && box.top >= map.top && box.bottom <= map.bottom;
      }),
    }));
    assert.deepEqual(emphasis, { view: true, group: "group", edge: "group", inside: true }, `${size}: settled hover`);
    assert.deepEqual(await page.evaluate(() => window.opened), [{ label: "Members of Greece trip", animated: 1 }],
      `${size}: one fading preview`);
    assertSameMatrix(await sceneMatrix(map), still, `${size}: settled hover`);
    await page.mouse.move(0, 0);
    assert.equal(await fan.isVisible(), false, `${size}: departure closes at once`);
    assert.equal(await map.evaluate((element) => element.classList.contains("gn-focus-view")), false);

    await map.getByRole("button", { name: /^Preview group: Greece trip/ }).focus();
    assert.equal(await fan.isVisible(), true, `${size}: keyboard focus opens without intent`);
    assertSameMatrix(await sceneMatrix(map), still, `${size}: keyboard focus`);
    await map.press("Escape");
    await map.focus();

    await page.mouse.click(...groups[0]);
    assert.equal(await page.evaluate(() => window.focusDashboard.selections.at(-1)), "greece");
    assert.equal(await fan.isVisible(), true, `${size}: click pins the roster`);
    assertSameMatrix(await sceneMatrix(map), still, `${size}: click`);
    await page.mouse.move(0, 0);
    await page.waitForTimeout(250);
    assertSameMatrix(await sceneMatrix(map), still, `${size}: after click`);
    assert.equal(await map.locator("svg > g").first().evaluate((g) => g.style.transform), "");
    await page.evaluate(() => window.focusDashboard.handle.destroy());
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.evaluate(focusDashboard, { hostId: "stationary-test", motion: "full", focusPreview: "stationary" });
  await watchFan();
  await map.locator('[data-network-node="greece"]').hover();
  const fan = map.getByRole("group", { name: "Members of Greece trip" });
  await fan.waitFor();
  assert.deepEqual(await page.evaluate(() => window.opened), [{ label: "Members of Greece trip", animated: 0 }],
    "reduced motion shows without a fade");
  // Near the map edge, keep-outs that grow the ring still leave every member inside the map.
  await page.mouse.move(0, 0);
  await page.evaluate(() => window.focusDashboard.handle.destroy());
  for (const size of [6, 12]) {
    await page.evaluate(focusDashboard, { hostId: "stationary-test", focusPreview: "stationary", size });
    // Before the first resize, the mark can appear near zero and a pan uses the provisional scale.
    await waitForMapLayout(map);
    const mark = map.locator('[data-network-node="greece"] .gn-node-shape');
    for (let i = 0; i < 20; i++) {
      const box = await mark.boundingBox(), area = await map.boundingBox();
      if (box.x - area.x < 70) break;
      await map.press("ArrowRight");
    }
    const still = await sceneMatrix(map);
    assert.ok(still.greece[0] < 70 && still.greece[0] > 0, `${size}: group sits near the left edge`);
    await mark.hover();
    await map.getByRole("group", { name: "Members of Greece trip" }).waitFor();
    assert.equal(await map.evaluate((element) => [...element.querySelectorAll(".gn-ring-fan .gn-member")].every((button) => {
      const box = button.getBoundingClientRect(), map = element.getBoundingClientRect();
      return box.left >= map.left && box.right <= map.right && box.top >= map.top && box.bottom <= map.bottom;
    })), true, `${size}: near-edge roster stays inside the map`);
    assertSameMatrix(await sceneMatrix(map), still, `${size}: near-edge hover`);
    await page.mouse.move(0, 0);
    await page.evaluate(() => window.focusDashboard.handle.destroy());
  }
});

test("M10: disabled and off match the static mount; runtime enable, disable and both reduced modes", async (t) => {
  const page = await open(t);
  const result = await page.evaluate(async () => {
    const { mountNetwork } = await import("/dist/network-browser.js");
    const { frequency, networkOptions } = await import("/demo/network-fixtures.mjs");
    const periods = [
      { date: "2042-06-02", observedEdgeIds: ["north-direct"], peerBands: { "mira-north": "zero" } },
      { date: "2042-06-06", observedEdgeIds: ["oro-direct"] },
    ];
    const data = { ...frequency, periods };
    const options = { name: "Time test", layout: networkOptions };
    const root = document.createElement("div");
    document.body.append(root);
    const counts = { listeners: 0, media: 0, timers: 0, frames: 0, animations: 0 };
    const originals = [
      [EventTarget.prototype, "addEventListener", "listeners"], [window, "matchMedia", "media"],
      [window, "setTimeout", "timers"], [window, "setInterval", "timers"],
      [window, "requestAnimationFrame", "frames"], [Element.prototype, "animate", "animations"],
    ].map(([object, key, counter]) => {
      const original = object[key];
      object[key] = function (...args) {
        counts[counter]++;
        return original.apply(this, args);
      };
      return () => { object[key] = original; };
    });
    const snapshot = () => ({ html: root.innerHTML, counts: { ...counts }, animations: root.getAnimations({ subtree: true }).length });
    // Entrance and feedback default on; chart-appearance.mjs proves their own off state.
    // Glide (M8) is on by default and has its own resource test; hold it off so only networkTime varies.
    const still = { entrance: false, feedback: false, glide: false, dataChanges: false };
    const cases = [still, { ...still, networkTime: false }, { level: "off", networkTime: true }].map((motion, i) => {
      for (const key of Object.keys(counts)) counts[key] = 0;
      const handle = mountNetwork(root, i === 0 ? frequency : data, { ...options, motion }).value;
      const value = snapshot();
      handle.destroy();
      return value;
    });
    originals.forEach((restore) => restore());
    const handle = mountNetwork(root, data, options).value;
    const staticMap = root.querySelector(".gn-map");
    const disabled = handle.setDate(periods[1].date);
    const invalid = handle.update({ ...data, periods: [{ ...periods[0], date: "2042-02-30" }] });
    handle.setMotion({ level: "full", networkTime: true });
    const slider = root.querySelector("input[type=range]");
    slider.focus();
    const before = root.querySelector('[data-network-node="mira-north"]').getAttribute("transform");
    const undated = [...root.querySelectorAll("option")].some((option) => /pax-membership.*undated/.test(option.textContent));
    const accepted = handle.setDate(periods[1].date);
    const osReduced = root.querySelectorAll("[data-network-fading]").length;
    const focus = document.activeElement === slider;
    const after = root.querySelector('[data-network-node="mira-north"]').getAttribute("transform");
    const filtered = !root.querySelector('[data-network-edge="north-direct"]') && !!root.querySelector('[data-network-edge="oro-direct"]');
    handle.setMotion({ level: "reduced", networkTime: true });
    handle.setDate(periods[0].date);
    const hostReduced = root.querySelectorAll("[data-network-fading]").length;
    handle.setMotion({ level: "off", networkTime: true });
    return { cases, disabled, invalid: invalid.diagnostics[0].code, undated, accepted, osReduced, hostReduced, focus, filtered,
      differentBand: before !== after, unchanged: root.innerHTML === cases[0].html, sameMap: staticMap === root.querySelector(".gn-map") };
  });
  assert.deepEqual(result.cases[1], result.cases[0]);
  assert.deepEqual(result.cases[2], result.cases[0]);
  assert.deepEqual(result.cases[0].counts, { listeners: result.cases[0].counts.listeners, media: 0, timers: 0, frames: 0, animations: 0 });
  const { cases, ...behavior } = result;
  assert.deepEqual(behavior, { disabled: false, invalid: "invalid-network-time", undated: true, accepted: true,
    osReduced: 0, hostReduced: 0, focus: true, filtered: true, differentBand: true, unchanged: true, sameMap: true });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const lifecycle = await page.evaluate(async () => {
    const { recency } = await import("/demo/network-fixtures.mjs");
    const { view } = window.graphitiNetworks.find(({ id }) => id === "recency-map");
    const root = document.querySelector("#recency-map");
    const slider = () => root.querySelector("input[type=range]");
    const picker = root.querySelector(".gn-info select");
    view.setMotion({ level: "reduced", networkTime: true });
    view.setDate("2042-06-09");
    const animations = root.querySelectorAll("[data-network-fading]").length;
    picker.value = JSON.stringify(["edge", "relay-36-signal"]);
    picker.dispatchEvent(new Event("change"));
    root.querySelector(".gn-inspector button").focus();
    view.setDate("2042-06-12");
    const hiddenInspectorFallback = document.activeElement === picker;
    slider().focus();
    view.update(recency);
    const updatedSlider = document.activeElement === slider();
    view.setMotion({ networkTime: false });
    const disabledFallback = document.activeElement === picker;
    view.setMotion({ networkTime: true });
    slider().focus();
    const entered3D = view.setMode("3d");
    const spatialFallback = document.activeElement === picker && !slider();
    const focusIncident = () => {
      view.setDate("2042-06-09");
      picker.value = JSON.stringify(["node", "relay-36"]);
      picker.dispatchEvent(new Event("change"));
      root.querySelector(".gn-inspector select").focus();
    };
    const reveal = [...root.querySelectorAll(".gn-inspector button")].find((button) => button.textContent === "Reveal selection");
    view.setMode("2d");
    focusIncident();
    view.setMotion({ level: "off", networkTime: true });
    const disabledInspectorFallback = document.activeElement === reveal;
    view.setMotion({ networkTime: true });
    focusIncident();
    view.setMode("3d");
    return { animations, hiddenInspectorFallback, updatedSlider, disabledFallback, entered3D,
      spatialFallback, disabledInspectorFallback, spatialInspectorFallback: document.activeElement === reveal };
  });
  assert.deepEqual(lifecycle, { animations: 0, hiddenInspectorFallback: true, updatedSlider: true, disabledFallback: true,
    entered3D: true, spatialFallback: true, disabledInspectorFallback: true, spatialInspectorFallback: true });
});

test("Network checks report a missing keyboard roster group and a persistent initial fade", async (t) => {
  const page = await open(t);
  await page.setContent(`
    <main><button aria-label="Book club"></button><span data-network-fading></span></main>
    <script>
      const gateway = document.querySelector("button");
      gateway.addEventListener("keydown", (event) => {
        if (event.key !== "ArrowRight") return;
        gateway.ariaLabel = gateway.ariaLabel === "Book club" ? "Choir" : "Book club";
      });
    </script>
  `);
  await assert.rejects(focusRosterGroup(page.locator("button"), "Greece trip", "Synthetic roster"),
    /keyboard roster did not reach Greece trip; visited: Book club; Choir/);
  await assert.rejects(waitForInitialNetworkFade(page.locator("main"), 250),
    /Initial network fade did not finish within 250ms before rapid scrubbing/);
});

test("M10: rapid scrubbing retargets opacity and stays within the largest network fixture budget", async (t) => {
  const page = await open(t, { viewport: { width: 1440, height: 900 }, reducedMotion: "no-preference" });
  const recency = page.locator("#recency-map");
  const slider = recency.getByRole("slider", { name: /Observation date/ });
  await page.locator("#motion-panel summary").click();
  await page.getByLabel("networkTime", { exact: true }).check();
  await slider.focus();
  await slider.press("End");
  assert.match(await slider.getAttribute("aria-valuetext"), /2042-06-12/);
  await waitForInitialNetworkFade(recency);
  const metrics = await page.evaluate(async () => {
    const root = document.querySelector("#recency-map");
    const slider = root.querySelector("input[type=range]");
    const step = (index) => {
      slider.value = String(index);
      slider.dispatchEvent(new Event("input", { bubbles: true }));
    };
    const frame = () => new Promise(requestAnimationFrame);
    const tasks = [];
    const observer = new PerformanceObserver((list) => tasks.push(...list.getEntries()));
    observer.observe({ type: "longtask" });
    let activeFrame = await frame();
    const start = activeFrame;
    const frames = [];
    let eased, retarget, fixedGeometry;
    const durations = [];
    for (const index of [0, 6, 8, 4, 1, 6, 0, 9]) {
      const begin = performance.now();
      step(index);
      durations.push(performance.now() - begin);
      const ghost = root.querySelector('[data-network-node="relay-36"][data-network-exiting]');
      const transform = ghost?.getAttribute("transform");
      for (let i = 0; i < 4; i++) {
        const now = await frame();
        frames.push(now - activeFrame);
        activeFrame = now;
      }
      if (index === 0 && eased === undefined && ghost) {
        eased = Number(getComputedStyle(ghost).opacity);
        step(9);
        retarget = Number(ghost.style.opacity);
        fixedGeometry = ghost.getAttribute("transform") === transform;
      }
    }
    while (root.querySelector("[data-network-fading]") && activeFrame - start < 1500) {
      const now = await frame();
      frames.push(now - activeFrame);
      activeFrame = now;
    }
    const end = await frame();
    frames.push(end - activeFrame);
    await new Promise((resolve) => setTimeout(resolve, 0));
    tasks.push(...observer.takeRecords());
    observer.disconnect();
    frames.sort((a, b) => a - b);
    return { eased, retarget, fixedGeometry, frames: frames.length, p95: frames[Math.ceil(frames.length * .95) - 1],
      maxTask: Math.max(0, ...tasks.filter((task) => task.startTime < end && task.startTime + task.duration > start)
        .map(({ duration }) => duration)), maxInput: Math.max(...durations),
      marks: root.querySelectorAll("[data-network-node]").length, exiting: root.querySelectorAll("[data-network-exiting]").length,
      animations: root.querySelectorAll("[data-network-fading]").length };
  });
  t.diagnostic(JSON.stringify({ chromium: page.context().browser().version(), viewport: "1440x900", ...metrics }));
  assert.ok(metrics.eased > 0 && metrics.eased < 1);
  assert.ok(Math.abs(metrics.eased - metrics.retarget) < .02);
  assert.equal(metrics.fixedGeometry, true);
  assert.deepEqual([metrics.marks, metrics.exiting, metrics.animations], [61, 0, 0]);
  assert.ok(metrics.frames >= 32 && metrics.p95 < 20 && metrics.maxTask <= 50 && metrics.maxInput <= 50);
});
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

test("3D-N: both exhibits keep valid evidence, picker selection and keyboard access in either view", async (t) => {
  const page = await open(t, { viewport: { width: 320, height: 640 }, colorScheme: "dark" });
  const frequency = page.locator("#frequency-map");
  const recency = page.locator("#recency-map");
  const details = (root) => root.locator(".gn-details").innerText();
  const enter = (root) => root.getByRole("button", { name: "3D", exact: true });
  for (const [root, options] of [[frequency, 14], [recency, 110]]) {
    await enter(root).focus();
    await enter(root).press("Enter");
    assert.equal(await enter(root).getAttribute("aria-pressed"), "true");
    const stage = root.locator(".gn-spatial-stage");
    await stage.waitFor();
    await stage.press("ArrowRight");
    await stage.press("Shift+ArrowUp");
    await stage.press("Equal");
    await stage.press("Home");
    assert.ok(await stage.evaluate((e) => e === document.activeElement));
    assert.equal(await pickerFor(root).locator("option").count(), options);
  }
  assert.match(await frequency.locator(".gn-observation").innerText(), /Period:.*UTC.*As of.*revision 1/);
  assert.match(await recency.locator(".gn-observation").innerText(), /Snapshot:.*UTC.*revision 2/);
  for (const [id, expected] of [
    ["mira-north", /mira-north.*5 of 10/s], ["mira-south", /mira-south.*2 of 10/s],
    ["pax", /unknown, not zero/], ["sol", /0 direct active dates/], ["oro", /lower bound/],
  ]) {
    await pickerFor(frequency).selectOption(key("node", id));
    assert.match(await details(frequency), expected);
  }
  for (const [id, expected] of [
    ["juno-activity", /Observed thread activity:.*juno.*to.*logbook.*logbook:jun-08/s],
    ["pax-membership", /Thread membership:.*logbook.*to.*pax.*logbook:roster-4/s],
  ]) {
    await pickerFor(frequency).selectOption(key("edge", id));
    assert.match(await details(frequency), expected);
  }
  await pickerFor(recency).selectOption(key("node", "relay-60"));
  assert.match(await details(recency), /unknown; not evidence of inactivity/);
  await recency.getByRole("button", { name: "Reveal selection" }).click();
  assert.match(await status(recency), /Revealed Relay 60/);
  await recency.getByRole("button", { name: "2D", exact: true }).click();
  assert.equal(await pickerFor(recency).inputValue(), key("node", "relay-60"));
  assert.equal(await pickerFor(frequency).inputValue(), key("edge", "pax-membership"));
  assert.equal(await enter(frequency).getAttribute("aria-pressed"), "true");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
});

test("3D-N: native depth picks the overlapping foreground node and the original directed edge", async (t) => {
  const page = await open(t);
  const picks = await page.evaluate(async () => {
    const { layoutNetwork } = await import("/dist/network.js");
    const { buildNetworkScene, networkKey } = await import("/dist/network-scene.js");
    const { fitCamera, frameCamera, project } = await import("/dist/spatial-camera.js");
    const { createSpatialRenderer, prepareMeshes } = await import("/dist/spatial-renderer.js");
    const data = { observation: { id: "pick" }, bands: [{ id: "b", label: "Observed" }],
      nodes: [{ id: "a-back", label: "Same label", role: "peer", kind: "person", bandId: "b" },
        { id: "z-front", label: "Same label", role: "center", kind: "person" }],
      edges: [{ id: "signal", label: "Signal", role: "direct", kind: "signal", source: "a-back", target: "z-front" }] };
    const model = layoutNetwork(data, { gap: 20, nodeRadius: 9 });
    const scene = buildNetworkScene(model.value).value;
    const canvas = document.createElement("canvas");
    const renderer = createSpatialRenderer(canvas);
    const size = { width: 500, height: 480 };
    const anchor = (kind, id) => scene.anchors.get(networkKey({ kind, id }));
    const back = anchor("node", "a-back"), front = anchor("node", "z-front");
    const canonical = fitCamera(scene.bounds, size, scene.pose);
    const overlap = frameCamera(canonical, { center: back, radius: scene.bounds.radius }, size,
      { yaw: 0, pitch: Math.atan2(front[1] - back[1], front[2] - back[2]) });
    const pick = (camera, point) => JSON.parse(renderer.pick(camera, size, project(camera, size, point)) ?? "null");
    try {
      renderer.update(prepareMeshes(scene.meshes, scene.bounds));
      return [pick(overlap, back), pick(canonical, back), pick(canonical, anchor("edge", "signal"))];
    } finally {
      renderer.dispose();
    }
  });
  assert.deepEqual(picks, [["node", "z-front"], ["node", "a-back"], ["edge", "signal"]]);
});

test("3D-N: camera controls preserve selection; update, context retry and destroy keep equivalent 2D access", async (t) => {
  const page = await open(t);
  await page.evaluate(async () => {
    const { mountNetwork3D } = await import("/dist/network-3d.js");
    const { frequency, networkOptions } = await import("/demo/network-fixtures.mjs");
    const host = document.createElement("div");
    host.id = "network-spatial-probe";
    document.querySelector("main").prepend(host);
    const mounted = mountNetwork3D(host, frequency, { name: "Probe", layout: networkOptions,
      describeObservation: ({ description }) => description,
      citations: ({ record }) => record.id === "mira-north"
        ? [{ marker: 3, name: "Frequency ledger", href: "#ledger" }] : undefined });
    if (!mounted.ok) throw new Error(JSON.stringify(mounted.diagnostics));
    window.networkProbe = { view: mounted.value, frequency };
  });
  const root = page.locator("#network-spatial-probe");
  const stage = root.locator(".gn-spatial-stage");
  const picker = pickerFor(root);
  const canvas = stage.locator("canvas");
  const locate = () => page.evaluate(() => window.networkProbe.view.locate({ kind: "node", id: "mira-north" }));
  await stage.waitFor();
  await picker.selectOption(key("node", "mira-north"));
  await assertCitations(root.locator(".gn-details h3"), [[3, "Frequency ledger", "#ledger"]]);
  const initial = await locate();
  assert.ok(initial);
  await stage.press("ArrowRight");
  assert.notDeepEqual(await locate(), initial);
  await stage.press("Shift+ArrowLeft");
  assert.notDeepEqual(await locate(), initial);
  const angled = await locate();
  await page.evaluate(() => window.networkProbe.view.fit());
  const fitted = await locate();
  assert.notDeepEqual(fitted, angled);
  await stage.press("Shift+ArrowLeft");
  assert.notDeepEqual(await locate(), fitted);
  await root.getByRole("button", { name: "Fit 3D" }).click();
  assert.deepEqual(await locate(), fitted);
  await root.getByRole("button", { name: "Reset 3D" }).click();
  assert.deepEqual(await locate(), initial);
  assert.equal(await picker.inputValue(), key("node", "mira-north"));
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  const station = await page.evaluate(() => window.networkProbe.view.locate({ kind: "node", id: "station" }));
  assert.ok(station);
  await page.mouse.click(box.x + station.x, box.y + station.y);
  assert.equal(await picker.inputValue(), key("node", "station"));
  await picker.selectOption(key("node", "mira-north"));
  const result = await page.evaluate(() => {
    const { view, frequency } = window.networkProbe;
    const invalid = view.update({ ...frequency, edges: [...frequency.edges,
      { ...frequency.edges[0], id: "broken", target: "absent" }] });
    const afterRejection = view.getState().selection;
    const updated = view.update({ ...frequency,
      observation: { id: "new-source", description: "New source; as of 14 June; revision 3." } });
    view.resize();
    return { invalid, afterRejection, updated, retained: view.getState().selection };
  });
  assert.equal(result.invalid.diagnostics[0].id, "broken");
  assert.deepEqual(result.afterRejection, { kind: "node", id: "mira-north" });
  assert.equal(result.updated.ok, true);
  assert.deepEqual(result.retained, result.afterRejection);
  assert.match(await root.locator(".gn-observation").innerText(), /New source/);
  await stage.focus();
  await canvas.evaluate((element) => {
    window.networkContext = element.getContext("webgl2").getExtension("WEBGL_lose_context");
    window.networkContext.loseContext();
  });
  await root.getByText(/3D unavailable:/).waitFor();
  assert.ok(await picker.evaluate((e) => e === document.activeElement));
  assert.equal(await picker.inputValue(), key("node", "mira-north"));
  assert.ok(await root.locator(".gn-map").isVisible());
  await page.evaluate(() => window.networkContext.restoreContext());
  await root.getByText(/3D is available to retry/).waitFor();
  await root.getByRole("button", { name: "3D", exact: true }).click();
  await stage.waitFor();
  assert.equal(await picker.inputValue(), key("node", "mira-north"));
  await page.evaluate(() => window.networkProbe.view.destroy());
  assert.equal(await root.locator(".gn").count(), 0);
  assert.equal(await pickerFor(page.locator("#frequency-map")).locator("option").count(), 14);
});

test("3D-N: first-entry WebGL2 fallback can destroy the network without leaving spatial listeners", async (t) => {
  const page = await open(t);
  const result = await page.evaluate(async () => {
    const { mountNetwork3D } = await import("/dist/network-3d.js");
    const { frequency, networkOptions } = await import("/demo/network-fixtures.mjs");
    const host = document.createElement("div");
    document.querySelector("main").prepend(host);
    const failures = [];
    const mounted = mountNetwork3D(host, frequency, { name: "Probe", layout: networkOptions, initialMode: "2d",
      onFallback(error) {
        failures.push(error.message);
        mounted.value.destroy();
      } });
    if (!mounted.ok) throw new Error(JSON.stringify(mounted.diagnostics));
    const canvas = host.querySelector(".gn-spatial-stage canvas");
    canvas.getContext = () => null;
    const entered = mounted.value.setMode("3d");
    const lost = new Event("webglcontextlost", { cancelable: true });
    canvas.dispatchEvent(lost);
    return { entered, failures, removed: !host.hasChildNodes(), intercepted: lost.defaultPrevented };
  });
  assert.equal(result.entered, false);
  assert.equal(result.failures.length, 1);
  assert.match(result.failures[0], /WebGL2/);
  assert.equal(result.removed, true);
  assert.equal(result.intercepted, false);
});

test("3D-N: a period notification can destroy the mount before spatial allocation", async (t) => {
  const page = await open(t);
  const result = await page.evaluate(async () => {
    const { mountNetwork3D } = await import("/dist/network-3d.js");
    const { frequency, networkOptions } = await import("/demo/network-fixtures.mjs");
    const host = document.createElement("div");
    document.body.append(host);
    const result = mountNetwork3D(host, {
      ...frequency, periods: [{ date: "2042-06-02", observedEdgeIds: ["north-direct"] }],
    }, {
      name: "Disposable period view", layout: networkOptions, initialMode: "2d",
      motion: { level: "reduced", networkTime: true },
      onSelectionChange({ reason }) {
        if (reason === "period") result.value.destroy();
      },
    });
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    const periodVisible = !!host.querySelector(".gn-time");
    let allocations = 0;
    const prototype = HTMLCanvasElement.prototype;
    const original = prototype.getContext;
    prototype.getContext = function (kind, ...args) {
      if (kind === "webgl2") allocations++;
      return original.call(this, kind, ...args);
    };
    try {
      const switched = result.value.setMode("3d");
      return { periodVisible, switched, allocations, attached: host.childElementCount };
    } finally {
      prototype.getContext = original;
      host.remove();
    }
  });
  assert.deepEqual(result, { periodVisible: true, switched: false, allocations: 0, attached: 0 });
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
    const mounted = mountNetwork(host, frequency, { name: "Probe", layout: networkOptions,
      citations: (_selection, observation) => [{ name: "Observation ledger", href: `#${observation.id}` }] });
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
  await assertCitations(root.locator(".gn-details h3"), [[1, "Observation ledger", "#replacement"]]);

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

test("M8: network pans glide after release, zoom settles to a round scale, and off or reduced change nothing", async (t) => {
  const runs = {};
  for (const [label, motion, reducedMotion] of [
    ["full", undefined, "no-preference"], ["glide false", { glide: false }, "no-preference"],
    ["level off", { level: "off" }, "no-preference"], ["OS reduce", undefined, "reduce"],
  ]) {
    const page = await open(t, { reducedMotion });
    await page.evaluate(async (motion) => {
      const { mountNetwork } = await import("/dist/network-browser.js");
      const { frequency, networkOptions } = await import("/demo/network-fixtures.mjs");
      const host = document.createElement("div");
      host.id = "glide-probe";
      document.querySelector("main").prepend(host);
      const timers = window.settleTimers = [];
      const timeout = window.setTimeout;
      window.setTimeout = (handler, delay, ...rest) => {
        if (delay === 260) timers.push(delay);
        return timeout(handler, delay, ...rest);
      };
      const mounted = mountNetwork(host, frequency, { name: "Glide probe", layout: networkOptions, motion });
      if (!mounted.ok) throw new Error(JSON.stringify(mounted.diagnostics));
      window.network = mounted.value;
    }, motion);
    const map = page.locator("#glide-probe .gn-map");
    await map.scrollIntoViewIfNeeded();
    const state = () => page.evaluate(() => window.network.getState());
    const from = await mapPoint(map, .7, .5);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x - 120, from.y, { steps: 4 });
    await page.mouse.up();
    const released = await state();
    await page.waitForTimeout(1800);
    const rested = await state();
    await page.mouse.move(from.x, from.y);
    await page.mouse.wheel(0, -130);
    await page.waitForTimeout(700);
    runs[label] = { released, rested, zoomed: await state(),
      timers: await page.evaluate(() => window.settleTimers.length) };
  }
  const { full } = runs;
  assert.ok(full.rested.center.x > full.released.center.x, "the pan keeps travelling after release");
  assert.ok([1, 1.5, 2, 3, 4, 5, 6, 8].includes(full.zoomed.zoom), `wheel zoom settles round: ${full.zoomed.zoom}`);
  assert.ok(full.timers > 0);
  for (const label of ["glide false", "level off", "OS reduce"]) {
    const run = runs[label];
    assert.deepEqual(run.rested, run.released, `${label}: no movement after release`);
    assert.equal(run.timers, 0, `${label}: no settle timer`);
    assert.deepEqual(run.zoomed, runs["glide false"].zoomed, `${label}: same end state as glide false`);
  }
  assert.ok(!Number.isInteger(runs["glide false"].zoomed.zoom * 2), "the unsettled zoom is not round by accident");
});
