import assert from "node:assert/strict";
import { test } from "node:test";
import { useBrowser } from "./harness.mjs";

const open = useBrowser({
  beforeNavigate: (page) => page.route("**/", (route) => route.fulfill({
    contentType: "text/html",
    body: '<!doctype html><title>Selection benchmark</title><link rel="stylesheet" href="/src/network-browser.css">',
  })),
});

test("NET-P: owner-scale person clicks stay under 100 ms without redrawing the map", async (t) => {
  const page = await open(t, { viewport: { width: 1280, height: 900 } });
  await page.evaluate(async () => {
    const { mountNetwork } = await import("/dist/network-browser.js");
    const host = document.createElement("main");
    document.body.replaceChildren(host);
    host.insertAdjacentHTML("beforebegin", `<form>
      <label>Find a record <input type="search" list="records"></label>
      <datalist id="records"></datalist><button>Select record</button>
      <output aria-label="Current record"></output>
    </form>`);
    const form = document.querySelector("form");
    const input = form.querySelector("input");
    const currentRecord = form.querySelector("output");
    const bands = Array.from({ length: 5 }, (_, i) => ({ id: `band-${i}`, label: `Period ${i + 1}` }));
    const peers = Array.from({ length: 150 }, (_, i) => ({
      id: `person-${i}`, kind: "person", role: "peer", label: `Synthetic Person ${i + 1}`,
      bandId: bands[i % bands.length].id,
    }));
    const chats = Array.from({ length: 550 }, (_, i) => ({
      id: `chat-${i}`, kind: "chat", role: "thread", label: `Synthetic Chat ${i + 1}`,
      bandId: bands[i % bands.length].id,
    }));
    const nodes = [{ id: "owner", kind: "person", role: "center", label: "Synthetic Owner" }, ...peers, ...chats];
    const edges = nodes.slice(1).map(({ id, role }) => ({
      id: `edge-${id}`, label: "Messages", kind: "messages", role: role === "peer" ? "direct" : "activity",
      source: "owner", target: id,
    }));
    const choices = new Map([
      ...nodes.map(({ label, id }) => [label, { kind: "node", id }]),
      ...edges.map(({ label, id }, i) => [`${label}: ${nodes[i + 1].label}`, { kind: "edge", id }]),
    ]);
    form.querySelector("datalist").replaceChildren(...Array.from(choices.keys(), (label) => new Option(label)));
    const events = [], views = [];
    const mounted = mountNetwork(host, { nodes, edges, bands, observation: { id: "synthetic" } }, {
      name: "Synthetic connections", layout: { nodeRadius: 9, gap: 18 },
      nodeShape: "circle", showDetails: false, showPicker: false, readableLabels: true,
      memberFan: "focus", motion: { level: "off" },
      presentRing: (ring) => ring.kind === "band" ? { label: ring.band.label } : undefined,
      presentNode: ({ role }) => role === "thread" ? {
        group: { members: peers.slice(0, 3), countText: "3 listed", showCountCaption: true },
      } : undefined,
      onSelectionChange: ({ selection }) => {
        events.push(selection?.record.id);
        currentRecord.value = !selection ? "" : selection.kind === "node" ? selection.record.label :
          `${selection.record.label}: ${nodes.find(({ id }) => id === selection.record.target).label}`;
      },
      onViewChange: ({ state }) => views.push(state.selection?.id),
    });
    if (!mounted.ok) throw new Error(JSON.stringify(mounted.diagnostics));
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const choice = choices.get(input.value);
      if (choice) mounted.value.select(choice);
    });
    const map = host.querySelector(".gn-map");
    const scene = map.querySelector("svg > g > g");
    const captionLayers = [...map.querySelectorAll(".gn-captions")];
    if (captionLayers.length !== 2 || captionLayers.some((layer) => !layer.childElementCount)) {
      throw new Error("Expected both populated caption layers");
    }
    const preview = map.querySelector(".gn-preview");
    let start, click;
    const mutations = new MutationObserver((records) => { click.mutations += records.length; });
    const tasks = [];
    const longTasks = new PerformanceObserver((list) => tasks.push(...list.getEntries()));
    longTasks.observe({ type: "longtask" });
    map.addEventListener("pointerdown", () => { start = performance.now(); }, { capture: true });
    map.addEventListener("click", () => {
      mutations.observe(scene, { attributes: true, attributeFilter: ["transform"] });
      for (const layer of captionLayers) {
        mutations.observe(layer, { attributes: true, childList: true, characterData: true, subtree: true });
      }
      click = { start, dispatch: performance.now(), mutations: 0 };
    }, { capture: true });
    map.addEventListener("click", () => {
      click.duration = performance.now() - click.dispatch;
      click.end = performance.now();
      click.mutations += mutations.takeRecords().length;
      mutations.disconnect();
    });
    window.selectionBenchmark = {
      handle: mounted.value,
      read: () => ({
        duration: click.duration,
        longestTask: Math.max(0, ...tasks.concat(longTasks.takeRecords())
          .filter(({ startTime, duration }) => startTime < click.end && startTime + duration > click.start)
          .map(({ duration }) => duration)),
        mutations: click.mutations,
        selected: events.at(-1), view: views.at(-1), focused: document.activeElement === map,
        preview: !preview.hidden && preview.querySelector("strong").textContent ===
          nodes.find(({ id }) => id === events.at(-1))?.label,
      }),
    };
  });
  const mark = (id) => page.locator(`[data-network-node="${id}"] .gn-node-shape`);
  const settle = () => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const lookup = page.getByLabel("Find a record");
  const currentRecord = page.getByRole("status", { name: "Current record" });
  await lookup.fill("Messages: Synthetic Person 1");
  await lookup.press("Enter");
  assert.equal(await currentRecord.textContent(), "Messages: Synthetic Person 1");
  await lookup.fill("Synthetic Person 1");
  await lookup.press("Enter");
  assert.equal(await currentRecord.textContent(), "Synthetic Person 1");
  await mark("person-0").click();
  const camera = await page.evaluate(() => window.selectionBenchmark.handle.getState());
  const samples = [];
  for (const id of ["person-1", "person-2", "person-3", "person-4", "person-5", "person-6"]) {
    await mark(id).hover();
    await settle();
    await page.mouse.down();
    await page.mouse.up();
    await settle();
    const sample = await page.evaluate(() => window.selectionBenchmark.read());
    assert.equal(sample.selected, id);
    assert.equal(sample.view, id);
    assert.ok(sample.focused && sample.preview);
    assert.equal(await currentRecord.textContent(), `Synthetic Person ${Number(id.slice("person-".length)) + 1}`);
    samples.push(sample);
  }
  const after = await page.evaluate(() => window.selectionBenchmark.handle.getState());
  assert.deepEqual(after.center, camera.center);
  assert.equal(after.zoom, camera.zoom);
  t.diagnostic(`701 nodes / 550 chats; click dispatch ms: ${samples.map(({ duration }) => duration.toFixed(1)).join(", ")}; `
    + `longest overlapping tasks ms: ${samples.map(({ longestTask }) => longestTask || "<50").join(", ")}; `
    + `transform/caption mutations: ${samples.map(({ mutations }) => mutations).join(", ")}`);
  assert.ok(samples.every(({ duration, longestTask }) => Math.max(duration, longestTask) <= 100), "each click task must stay under 100 ms");
  assert.deepEqual(samples.map(({ mutations }) => mutations), samples.map(() => 0), "selection must not rewrite the scene or captions");
});

test("NET-P: without a built-in picker, clearing a host selection focuses the map", async (t) => {
  const page = await open(t);
  await page.evaluate(async () => {
    const { mountNetwork } = await import("/dist/network-browser.js");
    const result = mountNetwork(document.body, {
      observation: { id: "synthetic" }, bands: [], edges: [],
      nodes: [{ id: "owner", label: "Synthetic Owner", kind: "person", role: "center" }],
    }, { name: "Synthetic connections", layout: { nodeRadius: 9, gap: 18 }, showPicker: false });
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    result.value.select({ kind: "node", id: "owner" });
  });
  assert.equal(await page.getByLabel("Find a node or relationship").count(), 0);
  await page.getByRole("button", { name: "Clear selection" }).press("Enter");
  assert.equal(await page.getByRole("status").textContent(), "Selection cleared.");
  assert.equal(await page.locator(".gn-map").evaluate((map) => map === document.activeElement), true);
});

test("NET-P: pickerless 3D does not direct users to the omitted picker", async (t) => {
  const page = await open(t);
  const { label, help, warning } = await page.evaluate(async () => {
    const { mountNetwork3D } = await import("/dist/network-3d.js");
    const result = mountNetwork3D(document.body, {
      observation: { id: "synthetic" }, bands: [], edges: [],
      nodes: [{ id: "owner", label: "Synthetic Owner", kind: "person", role: "center" }],
    }, { name: "Synthetic connections", layout: { nodeRadius: 9, gap: 18 }, showPicker: false, initialMode: "2d" });
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    const stage = document.querySelector(".gn-spatial-stage");
    const [help, warning] = document.querySelectorAll(".gn-spatial-help");
    stage.querySelector("canvas").getContext = () => null;
    result.value.setMode("3d");
    return { label: stage.getAttribute("aria-label"), help: help.textContent, warning: warning.textContent };
  });
  assert.match(label, /Home resets/);
  assert.match(help, /Ring order is unchanged/);
  assert.match(warning, /3D unavailable: .*Use the 2D map\.$/);
  assert.doesNotMatch(`${label} ${help} ${warning}`, /picker/i);
});
