import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { chromium } from "playwright";
import { createDemoServer } from "../../demo/server.mjs";

test("G3-G5: the standalone globe supports canvas, keyboard and list interaction", async (t) => {
  const server = createDemoServer().listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1100, height: 900 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/globe`);
  const canvas = page.locator("#globe canvas");
  const box = await canvas.boundingBox();
  const radius = Math.min(box.width, box.height) * 0.46;
  const { x, y } = await page.evaluate(async () => {
    const { projectGlobePoint } = await import("/dist/globe.js");
    return projectGlobePoint({ longitude: 7, latitude: 45 }, { longitude: 18, latitude: 12 });
  });
  const status = page.getByRole("status");
  await canvas.click({ position: { x: box.width / 2 + x * radius, y: box.height / 2 + y * radius } });
  assert.equal(await status.textContent(), "Selected: Meridian Relay");

  const image = () => canvas.evaluate((element) => element.toDataURL());
  const initial = await image();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 70, box.y + box.height / 2, { steps: 4 });
  await page.mouse.up();
  assert.notEqual(await image(), initial);
  assert.equal(await status.textContent(), "Selected: Meridian Relay");
  const rotated = await image();
  await canvas.press("+");
  assert.notEqual(await image(), rotated);

  const night = page.getByRole("button", { name: "Night Signal" });
  await night.press("Enter");
  assert.equal(await night.getAttribute("aria-pressed"), "true");
  assert.equal(await status.textContent(), "Selected: Night Signal");
  assert.equal(await night.evaluate((element) => element === document.activeElement), true);

  await canvas.press("Home");
  const reset = await image();
  const session = await page.context().newCDPSession(page);
  const touch = (type, distances, area = box) => session.send("Input.dispatchTouchEvent", {
    type,
    touchPoints: distances.map((distance, id) => ({
      id, x: area.x + area.width / 2 + distance, y: area.y + area.height / 2,
    })),
  });
  await touch("touchStart", [-25, 25]);
  await touch("touchMove", [15, 65]);
  await touch("touchEnd", []);
  assert.equal(await image(), reset, "translating the pair at constant separation must not zoom");
  await touch("touchStart", [-25, 25]);
  await touch("touchMove", [-60, 60]);
  await touch("touchEnd", []);
  assert.notEqual(await image(), reset);
  assert.equal(await status.textContent(), "Selected: Night Signal");

  const snapshot = await page.evaluate(async () => {
    const { mountGlobe } = await import("/dist/globe-browser.js");
    const input = {
      id: "marker", label: "Original marker",
      geometry: { type: "point", point: { longitude: 10, latitude: 0 } },
    };
    const line = {
      id: "route", label: "Original route",
      geometry: { type: "line", points: [{ longitude: 10, latitude: 0 }, { longitude: 45, latitude: 10 }] },
    };
    const host = document.querySelector("#globe");
    const globe = mountGlobe(host, { features: [input, line] });
    const canvas = host.querySelector(".graphiti-globe:last-child canvas");
    try {
      const before = canvas.toDataURL();
      input.geometry.point.longitude = 85;
      line.geometry.points[0].latitude = 100;
      globe.setView(globe.getView());
      const unchanged = canvas.toDataURL() === before;
      let rejected = false;
      try { globe.update([input, line]); } catch (error) { rejected = error instanceof RangeError; }
      return { unchanged, rejected, stillUnchanged: canvas.toDataURL() === before };
    } finally {
      globe.destroy();
    }
  });
  assert.deepEqual(snapshot, { unchanged: true, rejected: true, stillUnchanged: true });

  await page.evaluate(async () => {
    const { mountGlobe } = await import("/dist/globe-browser.js");
    class Coordinate {
      #longitude;
      #latitude;
      constructor(longitude, latitude) {
        this.#longitude = longitude;
        this.#latitude = latitude;
      }
      get longitude() { return this.#longitude; }
      get latitude() { return this.#latitude; }
    }
    const a = new Coordinate(0, 0);
    const b = new Coordinate(50, 20);
    const host = document.createElement("div");
    host.id = "globe-probe";
    host.style.cssText = "position:fixed;inset:0;z-index:10;background:white";
    document.body.append(host);
    const globe = mountGlobe(host, { features: [
      { id: "marker", label: "Getter marker", geometry: { type: "point", point: a } },
      { id: "route", label: "Getter route", geometry: { type: "line", points: [a, b] } },
    ] });
    window.globeProbe = globe;
  });
  try {
    const probe = await page.locator("#globe-probe canvas").boundingBox();
    await touch("touchStart", [-25, 25], probe);
    await page.evaluate(() => window.globeProbe.setView({ longitude: 35, latitude: 15, zoom: 1 }));
    await touch("touchMove", [-60, 60], probe);
    await touch("touchEnd", [], probe);
    const view = await page.evaluate(() => window.globeProbe.getView());
    assert.equal(view.longitude, 35);
    assert.equal(view.latitude, 15);
    assert.ok(view.zoom > 2);
  } finally {
    await page.evaluate(() => {
      window.globeProbe.destroy();
      document.querySelector("#globe-probe").remove();
    });
    await session.detach();
  }
  assert.deepEqual(errors, []);
});
