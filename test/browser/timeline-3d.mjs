import assert from "node:assert/strict";
import { test } from "node:test";
import { errors } from "playwright";
import { assertCitations } from "./citations-helpers.mjs";
import { useBrowser } from "./harness.mjs";

const pageFor = useBrowser({
  launchOptions: { args: ["--enable-unsafe-swiftshader"] },
  ready: (page) => page.locator("#station-log .gt-surface svg > g").waitFor({ state: "attached" }),
});

const frames = (page) => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));

async function waitForTimeline3DLabel(page, timeout = 6_000) {
  const host = page.locator("#station-log-3d");
  const label = host.locator(".gt3d-overlay .gt-node-label:not([hidden]):visible");
  const fallback = host.getByRole("status").filter({ hasText: "3D view unavailable:" });
  try {
    await label.or(fallback).first().waitFor({ state: "visible", timeout });
  } catch (error) {
    if (!(error instanceof errors.TimeoutError)) throw error;
    throw new Error(`Station log 3D timeline did not show a visible label or fallback within ${timeout}ms`, { cause: error });
  }
  if (await fallback.isVisible()) {
    assert.fail(`Station log 3D timeline cannot show a label: ${await fallback.textContent()}`);
  }
}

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
  await modes.getByRole("button", { name: "3D" }).click();
  await waitForTimeline3DLabel(page);
  const region = page.getByRole("region", { name: "Station log timeline in 3D" });
  assert.equal(await page.locator("#station-log").isHidden(), true);
  assert.equal(await modes.getByRole("button", { name: "3D" }).getAttribute("aria-pressed"), "true");
  assert.equal(await region.locator(".gt-inspector h3").textContent(), "Atlas Field Program");
  const help = page.locator("summary", { hasText: "Explore in 3D" });
  await help.click();
  const guide = page.getByRole("region", { name: "Explore in 3D" });
  await guide.getByText(/Shift\+drag, two fingers/).waitFor();
  await guide.getByText(/time keeps one scale while lanes recede into depth/).waitFor();
  await page.keyboard.press("Escape");
  await guide.waitFor({ state: "hidden" });
  assert.deepEqual(await page.evaluate(() => window.graphitiTimelines[0].spatial.getView()), flatView);
  assert.ok(await region.locator(".gt3d-tick:not([hidden])").count() > 0, "time ticks are drawn");

  const view = "window.graphitiTimelines[0].spatial";
  const canvas = "#station-log-3d canvas";
  await page.locator(canvas).scrollIntoViewIfNeeded();
  await frames(page);
  const shoal = await canvasOnly(page, async () => {
    for (const [id, name, dates] of [
      ["buoy", "Overnight buoy calibration", "10 Aug 1958–11 Aug 1958"],
      ["shoal", "Shoal Observatory", "2 Apr 1870–20 Jun 1969"],
    ]) {
      const at = await markAt(page, view, canvas, { kind: "node", id });
      assert.ok(at, `${id} is in view`);
      assert.equal(at.top, "CANVAS");
      await page.mouse.click(at.x, at.y);
      assert.equal(await region.locator(".gt-inspector h3").textContent(), name);
      await region.locator(".gt-inspector").getByText(dates, { exact: true }).waitFor();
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
  for (const [name, spoken, compact] of [
    ["Atlas Field Program", "1952 to present", "1952–now"],
    ["Foghorn Annex", "1977 to unknown", "1977–?"],
    ["Shoal Observatory", "1870 to 1969", "1870–1969"],
    ["Overnight buoy calibration", "1958", "1958"],
  ]) {
    const row = region.locator(".gt-catalogue").getByRole("button", { name: `${name}. ${spoken}`, exact: true });
    assert.equal(await row.textContent(), `${name}. ${compact}`);
  }
  await region.locator(".gt-catalogue").getByRole("button", { name: /^Overnight buoy calibration\. / }).click();
  await modes.getByRole("button", { name: "2D" }).click();
  assert.equal(await page.locator("#station-log-3d").isHidden(), true);
  assert.deepEqual(await page.evaluate(() => window.graphitiTimelines[0].flat.getView().selection), { kind: "node", id: "buoy" });
  await page.locator("#station-log .gt-inspector h3", { hasText: "Overnight buoy calibration" }).waitFor();

  await page.locator("#station-log .gt-labels .gt-node-label").first().click();
  await page.waitForFunction(() => window.graphitiTimelines[0].flat.getView().selection?.id === "shoal");
  await page.locator('#station-log .gt-group-label[data-gt-action*="east"]').focus();
  await page.locator("#station-log .gt-preview").getByRole("button", { name: /^Show: East Beacon Lab/ }).click();
  await page.waitForFunction(() => window.graphitiTimelines[0].flat.getView().selection?.id === "east");
  const flatTitle = await page.locator("#station-log .gt-inspector h3").textContent();
  await page.locator("#theme").click();
  await modes.getByRole("button", { name: "3D" }).click();
  assert.equal(await region.locator(".gt-inspector h3").textContent(), flatTitle);
  assert.equal(await page.evaluate(() => window.graphitiTimelines[1].spatial), undefined, "the long view mounts 3D only on request");
});

test("3D-T: the gallery label wait reports missing labels and WebGL2 fallback", async (t) => {
  const page = await pageFor(t);
  const show3D = (page) => page.getByRole("group", { name: "Station log timeline view" })
    .getByRole("button", { name: "3D" }).click();
  await page.addStyleTag({ content: "#station-log-3d .gt3d-overlay .gt-node-label { display: none !important; }" });
  await show3D(page);
  await assert.rejects(waitForTimeline3DLabel(page, 250), /did not show a visible label or fallback within 250ms/);

  const noWebGL = await pageFor(t, {}, { launch: { args: ["--disable-webgl"] } });
  await show3D(noWebGL);
  await assert.rejects(waitForTimeline3DLabel(noWebGL), /cannot show a label: .*WebGL2 is unavailable/);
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
      edges: [{ id: "ab", source: "a", target: "b", kind: "source-citation", at: at("2000-01-02"),
        citations: [{ marker: 3, name: "Field register", href: "/#field-register" }] }],
    }, options);
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    const huge = createTimeline({
      nodes: Array.from({ length: 9000 }, (_, i) => node(
        ["a", "b"][i] ?? `n${i}`, ["Alpha survey", "Beta survey"][i] ?? `Survey ${i + 1}`,
        `20${String(i % 100).padStart(2, "0")}-01-01`,
      )), edges: [],
    }, options);
    if (!huge.ok) throw new Error(JSON.stringify(huge.diagnostics));
    window.huge = huge.value;
    window.fallbacks = [];
    const labels = {
      nodeLabel: (record) => record.label, edgeLabel: () => "Field citation", edgeTypeLabel: () => "Citation",
      presentationData: { eras: [{ lane: "x", title: "Field surveys", start: { value: "2000" }, end: { value: "2000" } }] },
      edgeCitations: (record) => record.citations,
    };
    const flat = document.createElement("div");
    flat.id = "probe-flat";
    document.querySelector("main").prepend(flat);
    window.catalogueProbes = { [flat.id]: mountTimeline(flat, result.value, labels) };
    window.citationModel = result.value;
    const uncited = createTimeline({
      nodes: result.value.graph.nodes,
      edges: result.value.graph.edges.map(({ citations, ...record }) => record),
    }, options);
    if (!uncited.ok) throw new Error(JSON.stringify(uncited.diagnostics));
    window.uncitedModel = uncited.value;
    const replacement = createTimeline({ nodes: [node("delta", "Delta survey", "2000-01-01")], edges: [] }, options);
    if (!replacement.ok) throw new Error(JSON.stringify(replacement.diagnostics));
    window.disjointModel = replacement.value;
    const upload = createTimeline({ nodes: [node("echo", "Echo survey", "2000-01-01")], edges: [] }, options);
    if (!upload.ok) throw new Error(JSON.stringify(upload.diagnostics));
    window.uploadModel = upload.value;
    window.makeProbe = (id, extra = {}, model = result.value) => {
      const host = document.createElement("div");
      host.id = id;
      host.style.width = "900px";
      document.querySelector("main").prepend(host);
      return mountTimeline3D(host, model, {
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
  for (let i = 0; i < 16 && (await chip.count() !== 1 || !/Gamma survey/.test(await chip.getAttribute("aria-label"))); i++) {
    await probe.getByRole("button", { name: "Zoom out" }).click();
    await frames(page);
  }
  assert.equal(await chip.textContent(), "Field surveys", "the overlapping members use the host era");
  await chip.click();
  const details = probe.locator(".gt-inspector");
  await details.getByRole("heading", { name: "Field surveys" }).waitFor();
  for (const name of ["Alpha survey", "Beta survey", "Gamma survey"]) {
    await details.getByRole("button", { name: `${name}. 2000`, exact: true }).waitFor();
  }
  const edgeName = "Alpha survey \u2192 Beta survey (Citation: Field citation) \u00b7 2000";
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
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute("aria-label")), "Far marker. 2100",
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
      window.catalogueProbes["probe-2"] = window.makeProbe("probe-2");
      return { available: window.catalogueProbes["probe-2"].available, calls: window.fallbacks.filter(([id]) => id === "probe-2") };
    } finally {
      HTMLCanvasElement.prototype.getContext = original;
    }
  });
  assert.deepEqual(fallback, { available: false, calls: [["probe-2", "WebGL2 is unavailable"]] });
  const plain = page.locator("#probe-2");
  await plain.getByRole("status").getByText("3D view unavailable: WebGL2 is unavailable.").waitFor();
  await plain.locator(".gt-catalogue").getByRole("button", { name: "Undated note. Date not supplied", exact: true }).click();
  await plain.locator(".gt-inspector").getByText("Not plotted: no date supplied.", { exact: true }).waitFor();
  await plain.locator(".gt-catalogue").getByRole("button", { name: "Alpha survey. 2000", exact: true }).click();
  assert.equal(await plain.getByRole("button", { name: "Reveal in 3D" }).isDisabled(), true);
  const flat = page.locator("#probe-flat");
  // The 2D mount lists relationships in Key and lists; the 3D fallback keeps its catalogue.
  await flat.getByRole("button", { name: "Key and lists", exact: true }).click();
  for (const [mount, scope] of [[flat, ".gt-lists"], [plain, ".gt-catalogue"]]) {
    const edge = mount === flat ? flat.locator(".gt-lists .gt-transition button[data-gt-action]")
      : plain.locator(".gt-catalogue").getByRole("button", { name: edgeName, exact: true });
    await assertCitations(mount.locator(`${scope} .graphiti-cited-control`),
      [[3, "Field register", "/#field-register"]]);
    const link = mount.locator(scope).getByRole("link", { name: "Source 3: Field register" });
    await link.focus();
    const originalLink = await link.elementHandle();
    await mount.evaluate((host) => window.catalogueProbes[host.id].update(window.citationModel));
    assert.equal(await originalLink.evaluate((node) => node === document.activeElement), true,
      "an unchanged list citation keeps its anchor and focus");
    await originalLink.dispose();
    await edge.click();
    await mount.getByRole("heading", { name: "Relationship: Field citation", exact: true }).waitFor();
    await assertCitations(mount.locator(".gt-inspector > p").first(), [[3, "Field register", "/#field-register"]]);
    assert.equal(await edge.getAttribute("aria-pressed"), "true");
    await mount.getByRole("button", { name: "Close details" }).click();
    assert.equal(await edge.evaluate((node) => node === document.activeElement), true);
    await link.focus();
    await mount.evaluate((host) => window.catalogueProbes[host.id].update(window.uncitedModel));
    await link.waitFor({ state: "detached" });
    assert.equal(await edge.evaluate((node) => node === document.activeElement), true,
      "focus returns to the retained row when its citation is removed");
  }

  await page.evaluate(() => {
    window.oversizedSelections = [];
    window.oversized = window.makeProbe("probe-oversized", {
      onViewChange: ({ selection }) => window.oversizedSelections.push(selection?.id),
    }, window.huge);
  });
  const oversized = page.locator("#probe-oversized");
  await oversized.getByRole("status").getByText(/324255.*limit is 300000/).waitFor();
  for (const [label, year] of [["Alpha survey", 2000], ["Beta survey", 2001]]) {
    const row = oversized.locator(".gt-catalogue").getByRole("button", { name: `${label}. ${year}`, exact: true });
    await row.click();
    await oversized.getByRole("heading", { name: label, exact: true }).waitFor();
    assert.equal(await row.getAttribute("aria-pressed"), "true");
    assert.equal(await oversized.getByRole("button", { name: "Reveal in 3D" }).isDisabled(), true);
  }
  assert.equal(await page.evaluate(() => {
    document.querySelector("#theme").click();
    window.oversized.refreshTheme();
    return window.oversized.reveal({ kind: "node", id: "a" });
  }), false, "reveal changes the selection but cannot frame a missing scene");
  await oversized.getByRole("heading", { name: "Alpha survey", exact: true }).waitFor();
  await oversized.locator(".gt-inspector").getByText("1 Jan 2000", { exact: true }).waitFor();
  assert.deepEqual(await page.evaluate(() => window.oversizedSelections), ["a", "b", "a"]);
  assert.deepEqual(await page.evaluate(() => window.fallbacks.filter(([id]) => id === "probe-oversized")),
    [["probe-oversized", "This timeline needs 324255 3D vertices; the limit is 300000. Use the 2D view or filter the timeline."]]);
  await page.evaluate(() => window.oversized.update(window.citationModel));
  assert.equal(await page.evaluate(() => window.oversized.available), true);
  assert.equal(await oversized.locator(".gt3d-stage").isVisible(), true);
  assert.equal(await oversized.getByRole("status", { includeHidden: true }).isHidden(), true);
  await oversized.getByRole("heading", { name: "Alpha survey", exact: true }).waitFor();
  assert.equal(await oversized.getByRole("button", { name: "Reveal in 3D" }).isEnabled(), true);
  await page.waitForFunction(() => window.oversized.locate({ kind: "node", id: "a" }));

  const upload = page.locator("#probe-upload");
  assert.equal(await page.evaluate(() => {
    window.uploadSelections = [];
    const probe = window.makeProbe("probe-upload", {
      onViewChange: ({ selection }) => window.uploadSelections.push(selection?.id ?? null),
      onFallback: (error) => {
        if (error.message !== "Synthetic upload failure") throw error;
        probe.update(window.disjointModel);
      },
    });
    probe.reveal({ kind: "node", id: "a" });
    const canvas = document.querySelector("#probe-upload canvas");
    const gl = canvas.getContext("webgl2");
    const createBuffer = gl.createBuffer;
    gl.createBuffer = () => { throw new Error("Synthetic upload failure"); };
    try {
      probe.update(window.uploadModel);
    } finally {
      gl.createBuffer = createBuffer;
    }
    window.uploadProbe = probe;
    canvas.dispatchEvent(new Event("webglcontextrestored"));
    return probe.available;
  }), false);
  assert.deepEqual(await page.evaluate(() => window.uploadSelections), ["a", null]);
  assert.equal(await upload.locator(".gt3d-announce").textContent(), "The selected record was removed.");
  const deltaLabel = upload.locator(".gt3d-overlay .gt-node-label").filter({ hasText: "Delta survey" });
  await deltaLabel.waitFor({ state: "attached" });
  await upload.getByRole("button", { name: "Retry 3D" }).click();
  await page.waitForFunction(() => window.uploadProbe.locate({ kind: "node", id: "delta" }));
  await deltaLabel.waitFor();

  const teardown = await page.evaluate(() => {
    const destroyed = window.makeProbe("probe-destroyed", {}, window.huge);
    destroyed.destroy();
    destroyed.update(window.citationModel);

    let reentrant;
    reentrant = window.makeProbe("probe-reentrant", {
      onFallback: () => reentrant?.destroy(),
    }, window.huge);
    let replacing;
    let recoveryFailures = 0;
    replacing = window.makeProbe("probe-replacing", {
      onFallback: () => {
        if (replacing && ++recoveryFailures === 1) replacing.update(window.uncitedModel);
      },
    }, window.huge);
    const getContext = HTMLCanvasElement.prototype.getContext;
    const disconnect = ResizeObserver.prototype.disconnect;
    let disconnected = 0;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      return type === "webgl2" ? null : getContext.call(this, type, ...rest);
    };
    ResizeObserver.prototype.disconnect = function () {
      disconnected++;
      return disconnect.call(this);
    };
    try {
      reentrant.update(window.citationModel);
      replacing.update(window.citationModel);
      replacing.destroy();
    } finally {
      HTMLCanvasElement.prototype.getContext = getContext;
      ResizeObserver.prototype.disconnect = disconnect;
    }
    return {
      lateUpdateAvailable: destroyed.available,
      reentrantAvailable: reentrant.available,
      reentrantCanvas: !!document.querySelector("#probe-reentrant canvas"),
      recoveryFailures,
      disconnected,
    };
  });
  assert.deepEqual(teardown, {
    lateUpdateAvailable: false, reentrantAvailable: false, reentrantCanvas: false,
    recoveryFailures: 1, disconnected: 2,
  });
});
