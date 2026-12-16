import assert from "node:assert/strict";
import test from "node:test";
import { useBrowser } from "./harness.mjs";

const openPage = useBrowser({
  path: "/globe",
  pageOptions: { viewport: undefined, reducedMotion: "no-preference" },
});

test("M0: the globe toggle removes live auto-rotation and off snaps to the flight target", async (t) => {
  const page = await openPage(t);
  const panel = page.locator("#motion-panel");
  await panel.getByText("Chart motion settings").click();
  await panel.getByRole("checkbox", { name: "autoRotate" }).uncheck();
  assert.equal(await page.getByRole("button", { name: "Auto-rotate", exact: true }).count(), 0);
  await panel.getByRole("checkbox", { name: "autoRotate" }).check();
  assert.equal(await page.getByRole("button", { name: "Auto-rotate", exact: true }).count(), 1);

  const state = await page.evaluate(async () => {
    const { mountGlobe } = await import("/dist/globe-browser.js");
    const host = document.createElement("div");
    document.querySelector("main").append(host);
    const chart = mountGlobe(host, { features: [], autoRotate: true, motion: { autoRotate: false } });
    const tick = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const rotation = () => [...host.querySelectorAll("button")].find((node) => node.textContent === "Auto-rotate");
    const blockedAtMount = !rotation();
    const initial = chart.getView();
    chart.setAutoRotate(true);
    await tick();
    const neverRotated = chart.getView().longitude === initial.longitude;
    chart.setMotion({ autoRotate: true });
    rotation().click();
    await tick();
    const rotated = chart.getView().longitude !== initial.longitude;
    chart.setMotion({ autoRotate: false });
    const last = chart.getView();
    await tick();
    const stopped = !rotation() && chart.getView().longitude === last.longitude;
    chart.setMotion({ level: "off" });
    chart.flyTo({ longitude: -30, latitude: 15, zoom: 2 });
    return { blockedAtMount, neverRotated, rotated, stopped, view: chart.getView() };
  });
  assert.deepEqual(state, { blockedAtMount: true, neverRotated: true, rotated: true, stopped: true,
    view: { longitude: -30, latitude: 15, zoom: 2 } });
});

test("G3-G5: the standalone globe supports canvas, keyboard and list interaction", async (t) => {
  const page = await openPage(t, { viewport: { width: 1100, height: 900 } });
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
});

async function mountAreaProbe() {
  const { mountGlobe } = await import("/dist/globe-browser.js");
  const { projectGlobePoint } = await import("/dist/globe.js");
  const host = document.querySelector("#globe");
  const probe = document.createElement("div");
  probe.id = "globe-probe";
  probe.style.cssText = "position:fixed;inset:0;z-index:10;background:inherit";
  host.hidden = true;
  document.body.append(probe);
  const point = (longitude, latitude) => ({ longitude, latitude });
  const ring = (extent) => [
    point(-extent, -extent), point(extent, -extent), point(extent, extent), point(-extent, extent),
  ];
  const features = [
    {
      id: "area", label: "Area with opening", fill: "covered",
      geometry: { type: "polygon", exterior: ring(32), holes: [ring(8)] },
    },
    { id: "marker", label: "Near marker", geometry: { type: "point", point: point(18, 0) } },
    { id: "neighbor", label: "Neighbor", geometry: { type: "point", point: point(19, 0) } },
  ];
  const ids = [];
  const picks = [];
  const rotation = [];
  const globe = mountGlobe(probe, {
    features, autoRotate: false, onSelect: (id) => ids.push(id),
    onPick: (target) => picks.push(target), onAutoRotateChange: (enabled) => rotation.push(enabled),
  });
  const canvas = probe.querySelector("canvas");
  const context = canvas.getContext("2d");
  const screen = (longitude, latitude) => {
    const view = globe.getView();
    const { width, height } = canvas.getBoundingClientRect();
    const radius = Math.min(width, height) * 0.46 * view.zoom;
    const { x, y } = projectGlobePoint(point(longitude, latitude), view);
    return { x: width / 2 + x * radius, y: height / 2 + y * radius };
  };
  const pixel = (longitude, latitude) => {
    const { x, y } = screen(longitude, latitude);
    return [...context.getImageData(Math.round(x * 2), Math.round(y * 2), 1, 1).data];
  };
  const labels = [];
  const fillText = context.fillText.bind(context);
  context.fillText = (label, ...args) => {
    labels.push(label);
    fillText(label, ...args);
  };
  window.globeProbe = { globe, features, screen, pixel, labels, picks, ids, rotation };
}

test("G3-G8: area paint and typed picks, collision-aware labels, wheel and camera motion", async (t) => {
  const page = await openPage(t, { colorScheme: "light", deviceScaleFactor: 3 }, {
    beforeNavigate: (page) => page.clock.install(),
  });
  await page.evaluate(mountAreaProbe);
  const canvas = page.locator("#globe-probe canvas");
  const click = async (longitude, latitude) => {
    const position = await page.evaluate(([x, y]) => window.globeProbe.screen(x, y), [longitude, latitude]);
    await canvas.click({ position });
  };
  const painted = await page.evaluate(() => {
    const { pixel, screen, globe, features } = window.globeProbe;
    const marker = screen(19, 0);
    const near = { x: marker.x + 7, y: marker.y };
    const canvas = document.querySelector("#globe-probe canvas");
    const result = {
      area: pixel(-20, 0), opening: pixel(0, 0), water: pixel(0, -42),
      backingWidth: canvas.width, cssWidth: canvas.getBoundingClientRect().width,
      near: globe.hitTest(near), exactOnly: globe.hitTest(near, 0),
    };
    globe.update(features, "area");
    const selectedArea = pixel(-20, 0);
    globe.update(features, null);
    return { ...result, selectedArea };
  });
  assert.notDeepEqual(painted.area, painted.water);
  assert.notDeepEqual(painted.selectedArea, painted.area);
  assert.deepEqual(painted.opening, painted.water);
  assert.equal(painted.backingWidth, Math.round(2 * painted.cssWidth));
  assert.deepEqual(painted.near, { id: "neighbor", kind: "marker" });
  assert.deepEqual(painted.exactOnly, { id: "area", kind: "area" });

  await click(-20, 0);
  await click(0, 0);
  await click(19, 0);
  await page.getByRole("button", { name: "Area with opening" }).press("Enter");
  assert.deepEqual(await page.evaluate(() => window.globeProbe.picks), [
    { id: "area", kind: "area" }, { id: "neighbor", kind: "marker" }, { id: "area", kind: "area" },
  ]);
  assert.deepEqual(await page.evaluate(() => window.globeProbe.ids), ["area", "neighbor", "area"]);

  const labels = await page.evaluate(() => {
    const { globe, features, labels } = window.globeProbe;
    globe.setView(globe.getView());
    const before = labels.splice(0);
    globe.update(features, "marker");
    const selected = labels.splice(0);
    globe.setView({ ...globe.getView(), zoom: 2 });
    const zoomed = labels.splice(0);
    globe.update(features, null);
    return { before, selected, zoomed, unselected: labels.splice(0) };
  });
  assert.deepEqual(labels, { before: [], selected: ["Near marker"], zoomed: ["Near marker"], unselected: ["Neighbor"] });

  await canvas.hover();
  const view = () => page.evaluate(() => window.globeProbe.globe.getView());
  const zoomBefore = (await view()).zoom;
  await page.mouse.wheel(0, -120);
  await page.waitForFunction((zoom) => window.globeProbe.globe.getView().zoom > zoom, zoomBefore);

  await page.evaluate(() => {
    const { globe } = window.globeProbe;
    globe.setView({ longitude: 170, latitude: 0, zoom: 1 });
    globe.flyTo({ longitude: -170, latitude: 20, zoom: 3 }, 600);
  });
  await page.clock.runFor(250);
  const midway = await view();
  assert.ok(midway.longitude > 170 || midway.longitude <= -170);
  assert.ok(midway.zoom > 1 && midway.zoom < 3);
  await page.clock.runFor(400);
  assert.deepEqual(await view(), { longitude: -170, latitude: 20, zoom: 3 });

  const auto = page.locator("#globe-probe").getByRole("button", { name: "Auto-rotate" });
  await auto.click();
  await page.clock.runFor(250);
  assert.ok((await view()).longitude > -170);
  await canvas.press("ArrowUp");
  assert.equal(await auto.getAttribute("aria-pressed"), "false");
  const paused = await view();
  await page.clock.runFor(250);
  assert.deepEqual(await view(), paused);
  assert.deepEqual(await page.evaluate(() => window.globeProbe.rotation), [true, false]);

  const box = await canvas.boundingBox();
  const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const touchSession = await page.context().newCDPSession(page);
  const touch = (type, offsets) => touchSession.send("Input.dispatchTouchEvent", {
    type,
    touchPoints: offsets.map((offset, id) => ({ id, x: center.x + offset, y: center.y })),
  });
  await page.evaluate(() => window.globeProbe.globe.setView({ longitude: 0, latitude: 0, zoom: 1 }));
  await touch("touchStart", [-25, 25]);
  await page.evaluate(() => window.globeProbe.globe.flyTo({ longitude: 70, latitude: 0, zoom: 4 }, 1000));
  await page.clock.runFor(300);
  const beforePinch = await view();
  assert.ok(beforePinch.zoom > 1.5 && beforePinch.zoom < 2);
  await touch("touchMove", [-50, 50]);
  await touch("touchEnd", []);
  await touchSession.detach();
  const afterPinch = await view();
  assert.ok(afterPinch.zoom > 1.85 * beforePinch.zoom && afterPinch.zoom < 2.3 * beforePinch.zoom);
  await page.clock.runFor(1000);
  const settled = await view();
  assert.deepEqual({ ...settled, zoom: afterPinch.zoom }, afterPinch, "pinch cancels a flight started after touch-down");
  assert.ok([1, 1.5, 2, 3, 4].includes(settled.zoom), `M8: pinch zoom settles to a round scale, not ${settled.zoom}`);

  await page.mouse.move(center.x, center.y);
  await page.mouse.down();
  await page.evaluate(() => window.globeProbe.globe.setAutoRotate(true));
  await page.clock.runFor(200);
  const beforeDrag = await view();
  await page.mouse.move(center.x + 70, center.y);
  await page.mouse.up();
  const afterDrag = await view();
  assert.ok(afterDrag.longitude < beforeDrag.longitude);
  assert.equal(await auto.getAttribute("aria-pressed"), "false");
  await page.clock.runFor(300);
  assert.deepEqual(await view(), afterDrag, "drag pauses rotation started after pointer-down");

  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
  await page.waitForFunction(() => document.querySelector("#globe-probe button[aria-pressed][disabled]"));
  assert.deepEqual(await page.evaluate(() => {
    const { globe, pixel } = window.globeProbe;
    globe.flyTo({ longitude: 0, latitude: 0, zoom: 1 }, 600);
    return { view: globe.getView(), water: pixel(0, 0) };
  }), { view: { longitude: 0, latitude: 0, zoom: 1 }, water: [18, 50, 74, 255] });
});

test("M8: the globe coasts after a flick, wheel zoom settles round, and setMotion turns glide off live", async (t) => {
  const page = await openPage(t);
  const result = await page.evaluate(async () => {
    const { mountGlobe } = await import("/dist/globe-browser.js");
    const host = document.createElement("div");
    host.style.cssText = "width: 600px; height: 600px";
    document.querySelector("main").prepend(host);
    host.scrollIntoView();
    const globe = mountGlobe(host, { features: [], view: { longitude: 0, latitude: 0, zoom: 1.3 } });
    const canvas = host.querySelector("canvas");
    const box = canvas.getBoundingClientRect();
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const frame = () => new Promise(requestAnimationFrame);
    const pointer = (type, x) => canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1, isPrimary: true,
      button: 0, buttons: type === "pointerup" ? 0 : 1, clientX: box.left + x, clientY: box.top + 300 }));
    const flick = async () => {
      pointer("pointerdown", 400);
      for (const x of [380, 350, 320, 290]) {
        await frame();
        pointer("pointermove", x);
      }
      pointer("pointerup", 290);
      const released = globe.getView();
      await wait(1600);
      return { released, rested: globe.getView() };
    };
    const wheel = async () => {
      canvas.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -40,
        clientX: box.left + 300, clientY: box.top + 300 }));
      await wait(700);
      return globe.getView().zoom;
    };
    const on = { ...(await flick()), zoom: await wheel() };
    globe.setMotion({ glide: false });
    const off = { ...(await flick()), zoom: await wheel() };
    globe.destroy();
    return { on, off };
  });
  assert.ok(result.on.rested.longitude > result.on.released.longitude, "the globe keeps turning after release");
  assert.ok([1, 1.5, 2, 3, 4].includes(result.on.zoom), `zoom settles round: ${result.on.zoom}`);
  assert.deepEqual(result.off.rested, result.off.released, "glide off: no movement after release");
  assert.ok(![1, 1.5, 2, 3, 4].includes(result.off.zoom), `glide off: zoom stays where the wheel left it: ${result.off.zoom}`);
});
