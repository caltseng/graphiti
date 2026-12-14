import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { after, before, test } from "node:test";
import { chromium } from "playwright";

const origin = "http://spatial.test";
const files = new Set(["spatial-view.js", "spatial-camera.js", "spatial-renderer.js"]);
const html = `<!doctype html>
<html lang="en"><meta charset="utf-8"><title>Spatial test scene</title>
<style>canvas{display:block;width:360px;height:240px;touch-action:none}canvas[hidden]{display:none}</style>
<main></main>
<script type="module">
import { mountSpatialView } from "/spatial-view.js";
const triangle = (id, z, color) => ({
  id, color, positions: [[-1.6,-1.2,z],[1.6,-1.2,z],[0,1.5,z]], indices:[0,1,2]
});
const scene = { bounds:{center:[0,0,0],radius:2.2}, meshes:[
  triangle("rear",-.35,[0,0,1]), triangle("near",.35,[1,0,0]),
  triangle("tie",.35,[0,1,0]), triangle(null,.35,[1,1,1]),
  triangle("zero area",.7,[1,1,1]),
] };
scene.meshes.at(-1).positions.fill([0,0,.7]);
const instances = [];
for (let i=0; i<2; i++) {
  const section = document.createElement("section");
  section.innerHTML = '<canvas aria-label="Synthetic spatial scene"></canvas><button>Orbit right</button><button>Reset camera</button><button disabled>Retry 3D</button><ul aria-label="Records"></ul><output aria-label="Selection"></output><p role="status"></p>';
  document.querySelector("main").append(section);
  const canvas = section.querySelector("canvas");
  canvas.addEventListener("contextmenu", (event) => event.preventDefault());
  const [orbit,reset,retry] = section.querySelectorAll("button");
  const output = section.querySelector("output");
  const status = section.querySelector("p");
  const records = new Map();
  const select = (id) => { output.textContent = id; };
  for (const mesh of scene.meshes) {
    if (!mesh.id) continue;
    const row = document.createElement("li");
    const button = document.createElement("button");
    button.textContent = mesh.id;
    button.onclick = () => select(mesh.id);
    records.set(mesh.id, button);
    row.append(button);
    section.querySelector("ul").append(row);
  }
  const view = mountSpatialView(canvas,scene,{
    onSelect:select,
    onFallback(error){
      const hadFocus = section.contains(document.activeElement);
      status.textContent=error.message;
      canvas.hidden=true;
      orbit.disabled=reset.disabled=true;
      if (hadFocus) (records.get(output.textContent) ?? records.values().next().value)?.focus();
    },
    onRetryAvailable(){retry.disabled=false},
  });
  orbit.onclick = () => view.orbit(.24,0);
  reset.onclick = () => view.reset();
  retry.onclick = () => { canvas.hidden=false; status.textContent=""; retry.disabled=true; orbit.disabled=reset.disabled=false; view.retry() };
  instances.push({canvas,view,scene});
}
window.instances = instances;
</script>`;

let browser;
before(async () => { browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] }); });
after(async () => browser?.close());

async function open(t) {
  const page = await browser.newPage({ deviceScaleFactor: 2, hasTouch: true, reducedMotion: "reduce" });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  t.after(async () => { await page.context().close(); assert.deepEqual(errors, []); });
  await page.route(`${origin}/**`, async (route) => {
    const name = new URL(route.request().url()).pathname.slice(1);
    if (!name) return route.fulfill({ contentType: "text/html", body: html });
    if (!files.has(name)) return route.abort();
    return route.fulfill({ path: fileURLToPath(new URL(`../../dist/${name}`, import.meta.url)), contentType: "text/javascript" });
  });
  await page.goto(origin);
  await page.waitForFunction(() => window.instances?.every(({ canvas }) => canvas.width === 720));
  return page;
}

const point = (page, world = [0, 0, .35], i = 0) => page.evaluate(({ p, index }) => {
  const { canvas, view } = instances[index];
  const { left, top } = canvas.getBoundingClientRect();
  const [x,y] = view.project(p);
  return { x: left + x, y: top + y };
}, { p: world, index: i });
const output = (page, i = 0) => page.locator("output").nth(i).textContent();
const box = (page, i = 0) => page.locator("canvas").nth(i);

test("3D-01/03/05: DPR-aware depth and ties, bounded surface zoom, atomic update and isolated resize/destroy", async (t) => {
  const page = await open(t);
  const p = await point(page);
  const pixel = await page.evaluate(() => new Promise((resolve) => {
    const { canvas, view } = instances[0];
    view.reset();
    requestAnimationFrame(() => {
      const read = document.createElement("canvas");
      read.width = read.height = 1;
      const context = read.getContext("2d");
      const [x,y] = view.project([0,0,.35]).map((v) => Math.floor(v * 2));
      context.drawImage(canvas, x, y, 1, 1, 0, 0, 1, 1);
      resolve([...context.getImageData(0,0,1,1).data]);
    });
  }));
  assert.deepEqual(pixel, [255, 0, 0, 255]);
  const times = [];
  for (let i = 0; i < 20; i++) {
    const start = performance.now();
    await page.mouse.click(p.x, p.y);
    assert.equal(await output(page), "near");
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  t.diagnostic(`Synthetic DPR 2, 5 triangles, ${browser.version()}: click plus selection read (driver wall clock), n=20, median=${((times[9]+times[10])/2).toFixed(1)} ms, p95=${times[18].toFixed(1)} ms`);

  const anchor = await point(page, [.25, .1, .35]);
  const beforeZoom = await page.evaluate(() => instances[0].view.project([-.8, 0, .35])[0]);
  await page.mouse.move(anchor.x, anchor.y);
  await page.mouse.wheel(0, -100);
  await page.waitForFunction((x) => instances[0].view.project([-.8, 0, .35])[0] < x - 1, beforeZoom);
  const anchored = await point(page, [.25, .1, .35]);
  assert.ok(Math.hypot(anchor.x - anchored.x, anchor.y - anchored.y) < 1);
  await page.evaluate(() => {
    const { view, scene } = instances[0];
    try { view.update({ ...scene, meshes: [{ ...scene.meshes[0], indices: [123, 123, 123] }] }); }
    catch (error) { if (error instanceof RangeError) return; throw error; }
    throw new Error("Invalid update was accepted");
  });
  await page.mouse.click(anchored.x, anchored.y);
  assert.equal(await output(page), "near");
  await page.evaluate(() => {
    const { canvas, view, scene } = instances[0];
    view.update({ ...scene, meshes: [scene.meshes[0]] });
    canvas.style.width = "280px";
  });
  await page.waitForFunction(() => instances[0].canvas.width === 560);
  const rear = await point(page, [0, 0, -.35]);
  await page.mouse.click(rear.x, rear.y);
  assert.equal(await output(page), "rear");
  assert.equal(await box(page, 1).getAttribute("width"), "720");
  await page.evaluate(() => {
    const { view, scene } = instances[0];
    const rear = scene.meshes[0];
    const blocker = { ...rear, id: null, positions: rear.positions.map(([x, y]) => [x, y, .7]) };
    view.update({ ...scene, meshes: [rear, blocker] });
  });
  await page.locator("section").first().getByRole("button", { name: "tie", exact: true }).click();
  await page.mouse.click(rear.x, rear.y);
  assert.equal(await output(page), "tie");
  await page.evaluate(() => instances[0].view.destroy());
  await box(page, 1).scrollIntoViewIfNeeded();
  const second = await point(page, [0, 0, .35], 1);
  await page.mouse.click(second.x, second.y);
  assert.equal(await output(page, 1), "near");
  await box(page).scrollIntoViewIfNeeded();
  const inactive = await point(page, [0, 0, -.35]);
  await page.mouse.click(inactive.x, inactive.y);
  assert.equal(await output(page), "tie");
});

test("3D-02/04: keyboard focus, mouse drag, multipointer cancel and explicit context retry", async (t) => {
  const page = await open(t);
  const p = await point(page);
  const orbit = page.getByRole("button", { name: "Orbit right" }).first();
  await orbit.focus();
  await page.keyboard.press("Enter");
  assert.equal(await orbit.evaluate((el) => el === document.activeElement), true);
  assert.notDeepEqual(await point(page), p);
  await page.getByRole("button", { name: "Reset camera" }).first().press("Space");
  assert.deepEqual(await point(page), p);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x + 24, p.y + 10, { steps: 4 });
  await page.mouse.up();
  assert.equal(await output(page), "");
  const afterDrag = await point(page);
  assert.notDeepEqual(afterDrag, p);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.keyboard.press("Escape");
  await page.mouse.move(p.x + 25, p.y + 15);
  await page.mouse.up();
  assert.deepEqual(await point(page), afterDrag);
  assert.equal(await output(page), "");
  const beforeChord = await point(page);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down({ button: "left" });
  await page.mouse.down({ button: "right" });
  await page.mouse.up({ button: "left" });
  await page.mouse.up({ button: "right" });
  assert.equal(await output(page), "");
  await page.mouse.down({ button: "left" });
  await page.mouse.down({ button: "right" });
  await page.mouse.up({ button: "left" });
  await page.mouse.move(p.x + 25, p.y + 15);
  await page.mouse.up({ button: "right" });
  assert.deepEqual(await point(page), beforeChord);
  assert.equal(await output(page), "");
  const beforePinch = await point(page);
  const cdp = await page.context().newCDPSession(page);
  const finger = (id, offset) => ({ id, x: Math.round(p.x + offset), y: Math.round(p.y) });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [finger(1,-15), finger(2,15)] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [finger(1,-25), finger(2,35)] });
  assert.notDeepEqual(await point(page), beforePinch);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
  assert.equal(await output(page), "");
  await page.getByRole("button", { name: "Reset camera" }).first().press("Enter");
  await page.touchscreen.tap(p.x, p.y);
  assert.equal(await output(page), "near");
  await orbit.focus();
  await page.evaluate(() => {
    window.loss = instances[0].canvas.getContext("webgl2").getExtension("WEBGL_lose_context");
    window.loss.loseContext();
  });
  await page.getByText(/context lost/).waitFor();
  assert.equal(await box(page).isHidden(), true);
  assert.equal(await box(page, 1).isVisible(), true);
  assert.equal(await output(page), "near");
  assert.equal(await page.evaluate(() => document.activeElement.textContent), "near");
  await page.evaluate(() => window.loss.restoreContext());
  const retry = page.getByRole("button", { name: "Retry 3D" }).first();
  await page.waitForFunction(() => !document.querySelector("section button:nth-of-type(3)").disabled);
  assert.equal(await box(page).isHidden(), true);
  await retry.click();
  await box(page).waitFor();
  await page.locator("section").first().getByRole("button", { name: "rear", exact: true }).click();
  await page.mouse.click(p.x, p.y);
  assert.equal(await output(page), "near");
  const secondOrbit = page.getByRole("button", { name: "Orbit right" }).last();
  await secondOrbit.focus();
  await page.evaluate(() => instances[0].canvas.getContext("webgl2").getExtension("WEBGL_lose_context").loseContext());
  await page.getByText(/context lost/).waitFor();
  assert.equal(await secondOrbit.evaluate((el) => el === document.activeElement), true);
});

test("3D-05: smaller replacement bounds refit around the new scene without changing orbit", async (t) => {
  const page = await open(t);
  const projection = await page.evaluate(() => {
    const { view } = instances[0];
    view.orbit(.8, .3);
    const before = view.project([.2, 0, 0]);
    view.pan(60, -35);
    view.zoom(.1);
    view.update({ bounds: { center: [0, 0, 0], radius: .05 }, meshes: [{
      id: "tiny", color: [1, 0, 0], positions: [[-.01,-.01,0],[.01,-.01,0],[0,.01,0]], indices: [0,1,2],
    }] });
    return { center: view.project([0, 0, 0]), scaled: view.project([.2 * .05 / 2.2, 0, 0]), before };
  });
  assert.ok(Math.hypot(projection.center[0] - 180, projection.center[1] - 120) < 1e-8);
  assert.ok(Math.hypot(projection.scaled[0] - projection.before[0], projection.scaled[1] - projection.before[1]) < 1e-8);
  const center = await point(page, [0, 0, 0]);
  await page.mouse.click(center.x, center.y);
  assert.equal(await output(page), "tiny");
});
