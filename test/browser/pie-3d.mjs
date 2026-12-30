import assert from "node:assert/strict";
import { test } from "node:test";
import { useBrowser } from "./harness.mjs";
import { assertCitations } from "./citations-helpers.mjs";

const openPage = useBrowser({ launchOptions: { args: ["--enable-unsafe-swiftshader"] } });
async function setup(t, viewport) {
  const page = await openPage(t, viewport && { viewport });
  await page.locator("#sample-3d").click();
  await page.locator("#sample-inventory .gp3d-stage").waitFor();
  await page.evaluate(async () => {
    const { mountPie3D, buildPieScene } = await import("/dist/pie-3d.js");
    const { createPieModel } = await import("/dist/pie.js");
    const { sampleInventory, root, record, numeric } = await import("/demo/pie-fixtures.mjs");
    const unwrap = (r) => { if (!r.ok) throw new Error(JSON.stringify(r.diagnostics)); return r.value; };
    const model = unwrap(createPieModel(sampleInventory));
    const host = document.createElement("div");
    host.id = "probe3d";
    document.querySelector("main").prepend(host);
    const details = [];
    const fallbacks = [];
    const view = unwrap(mountPie3D(host, model, {
      onDetail: (r) => details.push(r.id), onFallback: (e) => fallbacks.push(e.message),
      citations: ({ id }) => id === "shallows" ? [{ name: "Shallow shelf survey", href: "#shelf-survey" }] : undefined,
    }));
    window.pie3d = { view, model, host, details, fallbacks, unwrap, mountPie3D, buildPieScene,
      createPieModel, root, record, numeric };
  });
  return page;
}
const row = (page, id) => page.locator(`#probe3d .gp-row-action[data-gp-id="${id}"]`);
async function clickAnchor(page, id) {
  const point = await page.evaluate((id) => window.pie3d.view.locate(id), id);
  assert.ok(point);
  const canvas = page.locator("#probe3d canvas");
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  await page.mouse.click(box.x + point.x, box.y + point.y);
}

test("3D-P/04: mode changes preserve or restore chart focus without stealing outside focus", async (t) => {
  const page = await setup(t);
  for (const mode of ["light", "open", "closed"]) {
    const actual = await page.evaluate(async (mode) => {
      const { mountPie3D, model, unwrap } = window.pie3d;
      const wrapper = document.createElement("div");
      document.querySelector("main").prepend(wrapper);
      const tree = mode === "light" ? wrapper : wrapper.attachShadow({ mode });
      if (mode !== "light") {
        const stylesheet = document.createElement("link");
        stylesheet.rel = "stylesheet";
        stylesheet.href = "/src/pie-browser.css";
        const loaded = new Promise((resolve, reject) => {
          stylesheet.onload = resolve;
          stylesheet.onerror = reject;
        });
        tree.append(stylesheet);
        await loaded;
      }
      const host = document.createElement("div");
      const outside = document.createElement("button");
      tree.append(host);
      const detailButton = document.createElement("button");
      const detailHost = document.createElement("div");
      const detailRoot = detailHost.attachShadow({ mode: "closed" });
      detailRoot.append(detailButton);
      const chart = unwrap(mountPie3D(host, model, { renderDetail: () => detailHost }));
      host.append(outside);
      const scope = host.getRootNode();
      const stage = host.querySelector(".gp3d-stage");
      stage.focus();
      const mounted = chart.available && scope.activeElement === stage;
      chart.setMode("2d");
      const restored = scope.activeElement?.matches(".gp-row-action") ?? false;
      const row = host.querySelector(".gp-row-action");
      row.focus();
      chart.setMode("3d");
      const retained = scope.activeElement === row;
      for (const id of ["shallows", "shore", "lagoon"]) {
        host.querySelector(`.gp-row-action[data-gp-id="${id}"]`).click();
      }
      detailButton.focus();
      const detailFocused = detailRoot.activeElement === detailButton;
      const detail = host.querySelector(".gp-detail");
      const wide = detail.getBoundingClientRect().width;
      chart.setMode("2d");
      const detailIn2d = detailRoot.activeElement === detailButton;
      const narrow = detail.getBoundingClientRect().width;
      chart.setMode("3d");
      const detailIn3d = detailRoot.activeElement === detailButton;
      const detailLayout = narrow > 0 && narrow < wide && detail.getBoundingClientRect().width === wide;
      chart.setMode("2d");
      const callout = host.querySelector(".gp-callouts button[data-gp-id='ridge']");
      callout.focus();
      const calloutFocused = scope.activeElement === callout;
      chart.setMode("3d");
      const calloutRestored = scope.activeElement === host.querySelector(".gp-row-action[data-gp-id='ridge']");
      outside.focus();
      chart.setMode("2d");
      const untouched = scope.activeElement === outside;
      chart.destroy();
      wrapper.remove();
      return { mounted, restored, retained, detailFocused, detailIn2d, detailIn3d, detailLayout,
        calloutFocused, calloutRestored, untouched };
    }, mode);
    assert.deepEqual(actual, {
      mounted: true, restored: true, retained: true, detailFocused: true,
      detailIn2d: true, detailIn3d: true, detailLayout: true,
      calloutFocused: true, calloutRestored: true, untouched: true,
    }, mode);
  }
});

test("3D-P/01/02/03: real top/side/underside depth picks, open donut hole and non-category gap", async (t) => {
  const page = await setup(t);
  const picks = await page.evaluate(async () => {
    const { createSpatialRenderer, prepareMeshes } = await import("/dist/spatial-renderer.js");
    const { fitCamera, project } = await import("/dist/spatial-camera.js");
    const { model, buildPieScene, unwrap, root, record, numeric, createPieModel } = window.pie3d;
    const canvas = document.createElement("canvas");
    document.body.append(canvas);
    const renderer = createSpatialRenderer(canvas);
    const size = { width: 500, height: 500 };
    function inspect(scene, pose, points) {
      renderer.update(prepareMeshes(scene.meshes, scene.bounds));
      const camera = fitCamera(scene.bounds, size, pose);
      return points.map((p) => renderer.pick(camera, size, project(camera, size, p)));
    }
    const whole = unwrap(createPieModel({ id: "circle", records: [root("Whole", 12),
      record("only", "root", "Only", numeric(12))] }));
    const panel = unwrap(whole.panel(whole.initialState));
    const donut = buildPieScene(panel, { outer: 1, inner: .58 });
    const solid = buildPieScene(panel, { outer: 1, inner: 0 });
    const output = {
      top: inspect(donut, { yaw: 0, pitch: 1.4 }, [[.75, .09, 0], [0, .09, 0]]),
      side: inspect(donut, { yaw: 0, pitch: 0 }, [[0, 0, 1]]),
      underside: inspect(donut, { yaw: 0, pitch: -1.4 }, [[.75, -.09, 0]]),
      solid: inspect(solid, { yaw: 0, pitch: 1.4 }, [[0, .09, 0]]),
    };
    const partial = buildPieScene(unwrap(model.panel(model.initialState)));
    const gap = unwrap(model.panel(model.initialState)).gap;
    const angle = (gap.start + gap.end) / 2;
    output.gap = inspect(partial, { yaw: 0, pitch: 1.4 }, [[.8 * Math.sin(angle), .09, -.8 * Math.cos(angle)]]);
    // At side-on pose a rear wall is hidden by the foreground sector, regardless of its ID.
    const halves = unwrap(createPieModel({ id: "halves", records: [root("Halves", 2),
      record("a-back", "root", "Right", numeric(1)), record("z-front", "root", "Left", numeric(1))] }));
    const halvesScene = buildPieScene(unwrap(halves.panel(halves.initialState)), { outer: 1, inner: 0 });
    output.front = inspect(halvesScene, { yaw: -Math.PI / 2, pitch: 0 }, [[1, 0, 0]]);
    renderer.dispose();
    canvas.remove();
    return output;
  });
  assert.deepEqual(picks, {
    top: ["only", undefined], side: ["only"], underside: ["only"], solid: ["only"],
    gap: [undefined], front: ["z-front"],
  });
  await assertCitations(page.locator("#probe3d .gp-catalogue .graphiti-cited-control"),
    [[1, "Shallow shelf survey", "#shelf-survey"]]);
  await clickAnchor(page, "shallows");
  assert.equal(await page.locator("#probe3d .gp-title").textContent(), "Shallow shelf");
  assert.match(await page.locator("#probe3d .gp-coverage").textContent(), /421.*angles use the known total/);
  await assertCitations(page.locator("#probe3d .gp-coverage"), [[1, "Shallow shelf survey", "#shelf-survey"]]);
});

test("3D-P/02/05: drill, leaf, Up/Back/reset, mode/variant state and atomic interrupted updates", async (t) => {
  const page = await setup(t);
  const probe = page.locator("#probe3d");
  await row(page, "shallows").click();
  await row(page, "shore").click();
  assert.match(await probe.locator(".gp-catalogue").textContent(), /threshold.*Withheld.*Rock lagoon: 0/s);
  await row(page, "lagoon").click();
  const before = await page.evaluate(() => {
    const { view, model, unwrap } = window.pie3d;
    const state = view.getState();
    view.setMode("2d");
    unwrap(view.update(model, state, { outer: 1, inner: 0 }));
    view.setMode("3d");
    view.resetCamera();
    return { state, after: view.getState(), bad: view.update(model, undefined, { outer: 0, inner: 0 }).ok };
  });
  assert.deepEqual(before.state, before.after);
  assert.equal(before.bad, false);
  assert.match(await probe.locator(".gp3d-exact").textContent(), /Rock lagoon: 0/);
  assert.deepEqual(await page.evaluate(() => window.pie3d.details), ["lagoon"]);
  await probe.getByRole("button", { name: "Up one level", exact: true }).click();
  assert.equal(await probe.locator(".gp-title").textContent(), "Shallow shelf");
  await probe.getByRole("button", { name: "Up one level", exact: true }).click();
  assert.equal(await page.locator(":focus").getAttribute("data-gp-id"), "shallows");
  await row(page, "shallows").press("Enter");
  await probe.getByRole("button", { name: "Reset", exact: true }).click();
  assert.equal(await probe.locator(".gp-title").textContent(), "Samples from the coastal survey");
  const stage = probe.locator(".gp3d-stage");
  const a = await page.evaluate(() => window.pie3d.view.locate("shallows"));
  await stage.focus();
  await stage.press("ArrowRight");
  const b = await page.evaluate(() => window.pie3d.view.locate("shallows"));
  assert.notDeepEqual(a, b);
  await stage.press("Home");
  assert.deepEqual(await page.evaluate(() => window.pie3d.view.locate("shallows")), a);
  const canvas = probe.locator("canvas");
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2, { steps: 4 });
  await page.evaluate(() => window.pie3d.unwrap(window.pie3d.view.reset()));
  await page.mouse.up();
  assert.deepEqual(await page.evaluate(() => window.pie3d.view.getState().path), ["root"]);
});

test("3D-P/02/04: list-to-canvas focus keeps the first click/drag; fallback moves focus off a hidden Up", async (t) => {
  const page = await setup(t);
  const probe = page.locator("#probe3d");
  await row(page, "site-2").focus();
  await clickAnchor(page, "site-1");
  assert.deepEqual(await page.evaluate(() => window.pie3d.details), ["site-1"],
    "blurring a non-selected row must not cancel the canvas click that moved focus");
  await row(page, "site-2").focus();
  const before = await page.evaluate(() => window.pie3d.view.locate("shallows"));
  const canvas = probe.locator("canvas");
  const box = await canvas.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height * .8);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 80, box.y + box.height * .8, { steps: 5 });
  await page.mouse.up();
  assert.notDeepEqual(await page.evaluate(() => window.pie3d.view.locate("shallows")), before,
    "the first drag after leaving the list orbits the camera");

  await row(page, "shallows").click();
  const up = probe.locator(".gp-back");
  await up.focus();
  await page.evaluate(() => {
    window.pie3d.host.querySelector("canvas").getContext("webgl2").getExtension("WEBGL_lose_context").loseContext();
  });
  await probe.locator(".gp3d-status").waitFor();
  assert.equal(await up.isVisible(), false);
  assert.ok(await page.locator(":focus").getAttribute("data-gp-id"), "focus moves to the equivalent list");
  assert.equal(await page.evaluate(() => window.pie3d.view.getState().path.join("/")), "root/shallows");
});

test("3D-P/04/05/06: mobile exact long labels, independent mounts, context loss and cleanup", async (t) => {
  const page = await setup(t, { width: 320, height: 740 });
  const probe = page.locator("#probe3d");
  await row(page, "site-15").focus();
  await page.keyboard.press("Enter");
  assert.match(await probe.locator(".gp3d-exact").textContent(), /Easternmost inlet beneath the old navigation beacon: 1/);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await page.locator("#theme").click();
  assert.equal(await page.evaluate(() => {
    const buttons = [...document.querySelectorAll("#probe3d button")].filter((b) => b.getClientRects().length);
    return buttons.every((b) => b.scrollWidth <= b.clientWidth + 1);
  }), true);
  await probe.locator(".gp3d-stage").focus();
  await page.evaluate(() => {
    const canvas = window.pie3d.host.querySelector("canvas");
    const ext = canvas.getContext("webgl2").getExtension("WEBGL_lose_context");
    if (!ext) throw new Error("Context-loss extension unavailable");
    window.restorePieContext = () => ext.restoreContext();
    ext.loseContext();
  });
  await probe.locator(".gp3d-status").waitFor();
  assert.equal(await page.evaluate(() => window.pie3d.view.available), false);
  assert.equal(await probe.locator(".gp-plot").isVisible(), true);
  assert.equal(await page.locator(":focus").getAttribute("data-gp-id"), "site-15");
  assert.equal(await page.locator("#sample-inventory .gp3d-stage").isVisible(), true);
  await page.evaluate(() => window.restorePieContext());
  await probe.getByRole("button", { name: "Retry 3D" }).click();
  assert.equal(await page.evaluate(() => window.pie3d.view.available), true);
  await page.evaluate(() => window.pie3d.view.destroy());
  assert.equal(await probe.locator(".graphiti-pie").count(), 0);
  assert.equal(await page.evaluate(() => window.pie3d.view.setMode("3d")), false);
});

test("3D-P/04: unavailable GPU returns an operable 2D/list with original drill semantics", async (t) => {
  const page = await setup(t);
  const output = await page.evaluate(() => {
    const { mountPie3D, model, unwrap } = window.pie3d;
    const getContext = HTMLCanvasElement.prototype.getContext;
    const host = document.createElement("div");
    document.querySelector("main").prepend(host);
    const failures = [];
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      return kind === "webgl2" ? null : getContext.call(this, kind, ...args);
    };
    let view;
    try { view = unwrap(mountPie3D(host, model, { onFallback: (e) => failures.push(e.message) })); }
    finally { HTMLCanvasElement.prototype.getContext = getContext; }
    host.querySelector('.gp-row-action[data-gp-id="shallows"]').click();
    const output = { available: view.available, mode: view.getMode(), failures,
      path: view.getState().path, plot: host.querySelector(".gp-chart").getClientRects().length > 0 };
    view.destroy();
    return output;
  });
  assert.deepEqual(output, { available: false, mode: "2d", failures: ["WebGL2 is unavailable"],
    path: ["root", "shallows"], plot: true });
});
