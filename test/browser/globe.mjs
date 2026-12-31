import assert from "node:assert/strict";
import test from "node:test";
import { useBrowser } from "./harness.mjs";

const openPage = useBrowser({
  path: "/globe",
  pageOptions: { viewport: undefined, reducedMotion: "no-preference" },
});

test("G5: feature reorder restores only focus the globe owned", async (t) => {
  const page = await openPage(t);
  for (const mode of ["light", "open", "closed"]) {
    const actual = await page.evaluate(async (mode) => {
      const { mountGlobe } = await import("/dist/globe-browser.js");
      const wrapper = document.createElement("div");
      document.body.append(wrapper);
      const tree = mode === "light" ? wrapper : wrapper.attachShadow({ mode });
      const host = document.createElement("div");
      const outside = document.createElement("button");
      tree.append(host, outside);
      const scope = host.getRootNode();
      const features = ["west", "east"].map((id, longitude) => ({
        id, label: id, geometry: { type: "point", point: { longitude, latitude: 0 } },
      }));
      const selections = [];
      const chart = mountGlobe(host, { features, motion: { level: "off" }, onSelect: (id) => selections.push(`old:${id}`) });
      const east = host.querySelector('button[value="east"]');
      east.focus();
      chart.update([...features].reverse());
      const retained = scope.activeElement === east;
      chart.update([features[0]]);
      const fallback = scope.activeElement === host.querySelector("canvas");
      outside.focus();
      chart.update(features);
      const untouched = scope.activeElement === outside;
      const external = document.createElement("button");
      document.body.append(external);
      const returning = host.querySelector('button[value="east"]');
      returning.focus();
      returning.addEventListener("blur", () => external.focus(), { once: true });
      chart.update([features[0]]);
      const handedOff = document.activeElement === external;
      const unselected = selections.length === 0 && !host.querySelector('[aria-pressed="true"]');
      const stale = host.querySelector('button[value="west"]');
      chart.destroy();
      const fresh = mountGlobe(host, { features, motion: { level: "off" }, onSelect: (id) => selections.push(`new:${id}`) });
      stale.click();
      host.querySelector('button[value="east"]').click();
      const remounted = selections.join();
      fresh.destroy();
      wrapper.remove();
      external.remove();
      return { retained, fallback, untouched, handedOff, unselected, remounted };
    }, mode);
    assert.deepEqual(actual, {
      retained: true, fallback: true, untouched: true, handedOff: true, unselected: true, remounted: "new:east",
    }, mode);
  }
});

test("M6: off is resource-free and reduced and full journeys reach the same canvas state", async (t) => {
  const page = await openPage(t);
  const result = await page.evaluate(async () => {
    const { mountGlobe } = await import("/dist/globe-browser.js");
    const marker = (id, longitude) => ({ id, label: id, geometry: {
      type: "point", point: { longitude, latitude: 0 },
    } });
    const features = [marker("west", -15), marker("east", 45), marker("opposite", 165)];
    const host = document.createElement("div");
    document.querySelector("main").append(host);
    const nativeAdd = EventTarget.prototype.addEventListener;
    const delay = window.setTimeout;
    const interval = window.setInterval;
    const request = window.requestAnimationFrame;
    const cancel = window.cancelAnimationFrame;
    const frames = new Map();
    const changes = [];
    let listeners, timers, scheduled, nextFrame = 0, now = performance.now();
    Object.defineProperty(performance, "now", { configurable: true, value: () => now });
    EventTarget.prototype.addEventListener = function (...args) {
      listeners++;
      return nativeAdd.apply(this, args);
    };
    window.setTimeout = (...args) => { timers++; return delay(...args); };
    window.setInterval = (...args) => { timers++; return interval(...args); };
    window.requestAnimationFrame = (callback) => {
      scheduled++;
      frames.set(++nextFrame, callback);
      return nextFrame;
    };
    window.cancelAnimationFrame = (id) => { frames.delete(id); };
    const tick = (ms) => {
      now += ms;
      const callbacks = [...frames.values()];
      frames.clear();
      callbacks.forEach((callback) => callback(now));
    };
    const resourceCount = () => [listeners, timers, scheduled, host.querySelectorAll("*").length];
    const snapshot = (chart) => [chart.getView(), host.querySelector("canvas").toDataURL()];
    const mount = (motion, journey) => {
      listeners = timers = scheduled = 0;
      return mountGlobe(host, { features, journey, motion, onViewChange: (view) => changes.push(view) });
    };
    try {
      const measurements = [];
      const finals = [];
      for (const motion of [{ journeys: false }, { level: "off", journeys: true }]) {
        const baseline = mount(motion);
        const expected = resourceCount();
        const initial = snapshot(baseline);
        baseline.destroy();
        const chart = mount(motion, ["west", "east"]);
        const unchanged = JSON.stringify(snapshot(chart)) === JSON.stringify(initial);
        chart.playJourney();
        const actual = resourceCount();
        finals.push(snapshot(chart));
        measurements.push({ expected, actual, unchanged });
        chart.destroy();
      }

      const chart = mount({ journeys: true, level: "reduced" }, ["west", "east"]);
      const canvas = host.querySelector("canvas");
      const section = () => host.querySelector("[aria-label='Globe journey']");
      changes.length = 0;
      chart.playJourney();
      const reduced = { changes: changes.map(({ longitude }) => longitude), scheduled };
      finals.push(snapshot(chart));
      const rejected = [];
      for (const invalid of [["west"], ["west", "missing"], ["west", "opposite"]]) {
        try { chart.setJourney(invalid); } catch (error) { rejected.push(error instanceof RangeError); }
      }
      chart.setMotion({ level: "off", journeys: true });
      const hidden = section() === null;
      chart.setMotion({ journeys: true });
      const remounted = canvas !== host.querySelector("canvas");
      chart.playJourney(0);
      tick(300);
      const moving = chart.getView();
      chart.playJourney(1);
      const retained = chart.getView();
      tick(120);
      const retargeted = chart.getView();
      tick(650);
      tick(200);
      tick(1000);
      finals.push(snapshot(chart));
      const idle = frames.size === 0;
      chart.playJourney(0);
      tick(300);
      const control = (label) => [...section().querySelectorAll("button")].find((item) => item.textContent === label);
      control("Pause journey").click();
      const paused = chart.getView();
      tick(2000);
      const held = chart.getView();
      control("Resume journey").click();
      tick(100);
      const resumed = chart.getView();
      canvas.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", cancelable: true }));
      const interrupted = chart.getView();
      tick(2000);
      const stayed = chart.getView();
      chart.playJourney(0);
      section().querySelector("ol button").focus();
      chart.setMotion({ level: "off", journeys: true });
      const stopped = frames.size === 0 && !section() && chart.getView().longitude === -15;
      const restoredFocus = document.activeElement === canvas;
      chart.destroy();
      return { measurements, reduced, rejected, hidden, remounted, moving, retained, retargeted, idle,
        paused, held, resumed, interrupted, stayed, stopped, restoredFocus,
        sameFinal: finals.every((value) => JSON.stringify(value) === JSON.stringify(finals[0])) };
    } finally {
      delete performance.now;
      EventTarget.prototype.addEventListener = nativeAdd;
      Object.assign(window, { requestAnimationFrame: request, cancelAnimationFrame: cancel,
        setTimeout: delay, setInterval: interval });
    }
  });
  for (const { expected, actual, unchanged } of result.measurements) {
    assert.deepEqual(actual, expected);
    assert.ok(unchanged);
  }
  assert.deepEqual(result.reduced, { changes: [45], scheduled: 0 });
  assert.deepEqual(result.rejected, [true, true, true]);
  assert.ok(result.hidden && !result.remounted && result.idle && result.stopped && result.sameFinal);
  assert.ok(result.restoredFocus);
  assert.ok(result.moving.longitude > -15 && result.moving.longitude < 45);
  assert.deepEqual(result.retained, result.moving);
  assert.ok(result.retargeted.longitude > result.moving.longitude && result.retargeted.longitude < 45);
  assert.deepEqual(result.held, result.paused);
  assert.ok(result.resumed.longitude < result.paused.longitude && result.resumed.longitude > -15);
  assert.deepEqual(result.stayed, result.interrupted);
});

test("M6: a captured drag cancels playback started by the host after pointer-down", async (t) => {
  const page = await openPage(t);
  await page.evaluate(async () => {
    const { mountGlobe } = await import("/dist/globe-browser.js");
    const host = document.createElement("div");
    host.id = "journey-drag";
    document.querySelector("main").prepend(host);
    const features = [0, 70].map((longitude, index) => ({
      id: String(index), label: `Stop ${index}`, geometry: { type: "point", point: { longitude, latitude: 0 } },
    }));
    window.journeyDrag = mountGlobe(host, { features, journey: ["0", "1"], motion: { journeys: true } });
  });
  const canvas = page.locator("#journey-drag canvas");
  await canvas.scrollIntoViewIfNeeded();
  const { x, y, width, height } = await canvas.boundingBox();
  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.down();
  await page.evaluate(() => window.journeyDrag.playJourney(1));
  await page.mouse.move(x + width / 2 - 30, y + height / 2);
  const result = await page.evaluate(async () => {
    const dragged = window.journeyDrag.getView();
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return { dragged, current: window.journeyDrag.getView() };
  });
  await page.mouse.up();
  assert.ok(result.dragged.longitude > 0);
  assert.deepEqual(result.current, result.dragged);
});

test("M6: focus and host callbacks can safely reconfigure a journey", async (t) => {
  const page = await openPage(t);
  const result = await page.evaluate(async () => {
    const { mountGlobe } = await import("/dist/globe-browser.js");
    const wrapper = document.createElement("div");
    document.querySelector("main").prepend(wrapper);
    const shadow = wrapper.attachShadow({ mode: "open" });
    const host = document.createElement("div");
    shadow.append(host);
    const features = [0, 35, 70].map((longitude, index) => ({
      id: String(index), label: `Stop ${index}`, geometry: { type: "point", point: { longitude, latitude: 0 } },
    }));
    let onRotationStop = () => chart.setJourney(["0", "1"]);
    const chart = mountGlobe(host, { features, journey: ["0", "1", "2"], autoRotate: false,
      motion: { journeys: true },
      onAutoRotateChange(rotating) {
        if (!rotating) onRotationStop();
      },
    });
    const canvas = shadow.querySelector("canvas");
    const stop = () => [...shadow.querySelectorAll("button")].find((item) => item.textContent === "Stop journey");
    shadow.querySelector("ol button").focus();
    canvas.addEventListener("focus", () => chart.setMotion({ journeys: true }), { once: true });
    chart.setMotion({ journeys: false });
    const recovered = shadow.activeElement === canvas;
    chart.playJourney(0);
    const controlsConnected = stop().getAttribute("aria-disabled") === "false";
    chart.setAutoRotate(true);
    chart.playJourney(2);
    const replacement = [...shadow.querySelectorAll("ol button")].map((item) => item.textContent);
    const canceled = stop().getAttribute("aria-disabled") === "true";
    let rejectedRemovedMarker = false;
    shadow.querySelector("ol button").focus();
    canvas.addEventListener("focus", () => {
      try { chart.setJourney(["0", "2"]); } catch (error) { rejectedRemovedMarker = error instanceof RangeError; }
    }, { once: true });
    chart.update([features[0], { ...features[1], label: "Renamed" }]);
    const updated = [...shadow.querySelectorAll("ol button")].map((item) => item.textContent);
    onRotationStop = () => chart.flyTo({ longitude: -50, latitude: 0, zoom: 1 }, 1000);
    chart.setAutoRotate(true);
    chart.playJourney(1);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const flightWon = chart.getView().longitude < 0 && stop().getAttribute("aria-disabled") === "true";
    onRotationStop = () => chart.setAutoRotate(false);
    chart.setAutoRotate(true);
    chart.playJourney(1);
    const rotationEchoKeptPlay = stop().getAttribute("aria-disabled") === "false";
    onRotationStop = () => chart.flyTo({ longitude: -50, latitude: 0, zoom: 1 }, 0);
    chart.setAutoRotate(true);
    canvas.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", cancelable: true }));
    const keyRespectedNewerView = chart.getView().longitude === -50;
    chart.destroy();
    return { recovered, controlsConnected, replacement, canceled, rejectedRemovedMarker, updated, flightWon,
      rotationEchoKeptPlay, keyRespectedNewerView };
  });
  assert.deepEqual(result, { recovered: true, controlsConnected: true, replacement: ["Stop 0", "Stop 1"], canceled: true,
    rejectedRemovedMarker: true, updated: ["Stop 0", "Renamed"], flightWon: true,
    rotationEchoKeptPlay: true, keyRespectedNewerView: true });
});

test("M6: reduced-motion preference wins and the itinerary is keyboard operable", async (t) => {
  const page = await openPage(t, { reducedMotion: "reduce" });
  const panel = page.locator("#motion-panel");
  await panel.getByText("Chart motion settings").click();
  await panel.getByRole("checkbox", { name: "journeys" }).check();
  const itinerary = page.getByRole("list", { name: "Great-circle itinerary" });
  const stop = itinerary.getByRole("button", { name: "Tide Station" });
  await stop.focus();
  await page.keyboard.press("Enter");
  assert.equal(await stop.getAttribute("aria-current"), "step");
  assert.ok(await stop.evaluate((node) => node === document.activeElement));
  assert.equal(await page.getByRole("region", { name: "Globe journey" }).getByRole("status").textContent(),
    "Stop 3 of 4: Tide Station");
  assert.equal(await page.getByRole("button", { name: "Pause journey" }).getAttribute("aria-disabled"), "true");
});

test("M6: the full Signal routes fixture stays within the motion budget", async (t) => {
  const page = await openPage(t, { viewport: { width: 1440, height: 900 } });
  const panel = page.locator("#motion-panel");
  await panel.getByText("Chart motion settings").click();
  await panel.getByRole("checkbox", { name: "journeys" }).check();
  const result = await page.evaluate(async () => {
    const root = document.querySelector(".graphiti-globe-journey");
    const play = [...root.querySelectorAll("button")].find((button) => button.textContent === "Play journey");
    const stop = [...root.querySelectorAll("button")].find((button) => button.textContent === "Stop journey");
    const tasks = [];
    const observer = new PerformanceObserver((list) => tasks.push(...list.getEntries()));
    observer.observe({ type: "longtask" });
    const frames = [];
    let start;
    const end = await new Promise((resolve) => requestAnimationFrame((now) => {
      start = now;
      let previous = now;
      play.click();
      const tick = (time) => {
        frames.push(time - previous);
        previous = time;
        if (stop.getAttribute("aria-disabled") === "true" || time - start > 10000) {
          requestAnimationFrame((after) => { frames.push(after - time); resolve(after); });
        } else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    tasks.push(...observer.takeRecords());
    observer.disconnect();
    frames.sort((a, b) => a - b);
    return {
      frameP95: frames[Math.ceil(frames.length * .95) - 1], frames: frames.length,
      maxTask: Math.max(0, ...tasks.filter((task) => task.startTime < end && task.startTime + task.duration > start)
        .map((task) => task.duration)),
      arrived: root.querySelector('[aria-current="step"]')?.textContent,
      finished: stop.getAttribute("aria-disabled") === "true",
    };
  });
  t.diagnostic(JSON.stringify({ chromium: page.context().browser().version(), ...result }));
  assert.ok(result.finished && result.frames >= 100);
  assert.equal(result.arrived, "Night Signal");
  assert.ok(result.frameP95 < 20 && result.maxTask <= 50, JSON.stringify(result));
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
  const canvas = page.locator("#globe canvas:not(.graphiti-globe-entrance)");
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
    const probe = await page.locator("#globe-probe canvas:not(.graphiti-globe-entrance)").boundingBox();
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
  const canvas = page.locator("#globe-probe canvas:not(.graphiti-globe-entrance)");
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

test("M8: a globe glide past a pole rests on it, and update stops a running glide", async (t) => {
  const page = await openPage(t);
  const result = await page.evaluate(async () => {
    const { mountGlobe } = await import("/dist/globe-browser.js");
    const host = document.createElement("div");
    host.style.cssText = "width: 600px; height: 600px";
    document.querySelector("main").prepend(host);
    host.scrollIntoView();
    const globe = mountGlobe(host, { features: [], view: { longitude: 0, latitude: 70, zoom: 1.3 } });
    const canvas = host.querySelector("canvas");
    const box = canvas.getBoundingClientRect();
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const frame = () => new Promise(requestAnimationFrame);
    const pointer = (type, x, y) => canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1,
      isPrimary: true, button: 0, buttons: type === "pointerup" ? 0 : 1, clientX: box.left + x, clientY: box.top + y }));
    // Dragging down turns the globe north; flick hard enough to coast past the pole.
    const flick = async (dx = 0) => {
      pointer("pointerdown", 300, 200);
      for (const step of [1, 2, 3, 4]) {
        await frame();
        pointer("pointermove", 300 + dx * step, 200 + 30 * step);
      }
      pointer("pointerup", 300 + dx * 4, 320);
    };
    await flick();
    await wait(1800);
    const pole = globe.getView().latitude;
    globe.setView({ longitude: 0, latitude: 0, zoom: 1.3 });
    await flick(-30);
    await frame();
    globe.update([]);
    const stopped = globe.getView();
    await wait(800);
    const after = globe.getView();
    globe.destroy();
    return { pole, stopped, after };
  });
  assert.ok(Math.abs(result.pole - 90) < 1e-6, `the glide rests on the pole: ${result.pole}`);
  assert.deepEqual(result.after, result.stopped, "update stops the glide where it is");
});

test("M3: globe stories fly between steps, input stops the flight, and reduced motion jumps", async (t) => {
  const page = await openPage(t);
  const report = await page.evaluate(async () => {
    const { mountGlobe } = await import("/dist/globe-browser.js");
    const marker = (id, longitude) => ({ id, label: id, geometry: { type: "point", point: { longitude, latitude: 0 } } });
    const host = document.createElement("div");
    document.querySelector("main").append(host);
    const data = [marker("west", -15), marker("east", 45)];
    const chart = mountGlobe(host, { features: data, motion: { stories: false } });
    const steps = [
      { caption: "West", view: { longitude: -15, latitude: 0, zoom: 1.5 }, selection: "west" },
      { caption: "East", view: { longitude: 45, latitude: 10, zoom: 2 }, selection: "east" },
    ];
    const invalid = chart.story.set([{ caption: "Bad", view: { longitude: 0 }, selection: "nowhere" }]);
    const accepted = chart.story.set(steps).ok;
    const off = { go: chart.story.go(1), panel: host.querySelectorAll(".graphiti-globe-story").length };
    chart.setMotion({ stories: true });
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    chart.story.go(0);
    await frame();
    chart.story.go(1);
    await frame();
    await frame();
    const moving = chart.getView();
    host.querySelector("canvas").dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Shift" }));
    await frame();
    await frame();
    const stopped = chart.getView();
    chart.setMotion({ stories: true, level: "reduced" });
    chart.story.go(0);
    const jumped = chart.getView();
    const pressed = host.querySelector("button[aria-pressed=true]")?.value;
    // A rejected update leaves the story on the accepted snapshot, even after the caller mutates its input.
    const observe = () => {
      const box = host.querySelector("canvas").getBoundingClientRect();
      return {
        current: chart.story.current(),
        pressed: host.querySelector("button[aria-pressed=true]")?.value,
        caption: host.querySelector(".graphiti-globe-story-caption")?.textContent,
        centre: chart.hitTest({ x: box.width / 2, y: box.height / 2 })?.id,
      };
    };
    chart.story.go(1);
    data[0].geometry.point.latitude = 100;
    let rejected = false;
    try { chart.update(data); } catch { rejected = true; }
    const first = { go: chart.story.go(0), ...observe() };
    chart.story.go(1);
    const retry = { go: chart.story.go(0), ...observe() };
    chart.update([marker("west", 30), marker("east", 45), marker("south", 90)]);
    chart.story.go(1);
    const replaced = { go: chart.story.go(0), ...observe(), markers: host.querySelectorAll("button[aria-pressed]").length };
    chart.setMotion({ stories: false });
    return { invalid: invalid.ok ? [] : invalid.diagnostics.map(({ field }) => field), accepted, off, moving, stopped,
      jumped, pressed, rejected, first, retry, replaced,
      removed: host.querySelectorAll(".graphiti-globe-story").length };
  });
  assert.deepEqual(report.invalid, ["steps[0].view", "steps[0].selection"]);
  assert.equal(report.accepted, true);
  assert.deepEqual(report.off, { go: false, panel: 0 });
  assert.ok(report.moving.longitude > -15 && report.moving.longitude < 45, JSON.stringify(report.moving));
  assert.deepEqual(report.stopped, report.moving);
  assert.deepEqual(report.jumped, { longitude: -15, latitude: 0, zoom: 1.5 });
  assert.equal(report.pressed, "west");
  assert.equal(report.rejected, true, "an out-of-range marker update is rejected");
  const west = { go: true, current: 0, pressed: "west", caption: "West", centre: "west" };
  assert.deepEqual(report.first, west, "the first step selects the accepted west marker");
  assert.deepEqual(report.retry, west, "returning to the step selects it again");
  assert.deepEqual(report.replaced, { go: true, current: 0, pressed: "west", caption: "West", centre: undefined, markers: 3 },
    "a legitimate replacement moves the selected marker off the step view");
  assert.equal(report.removed, 0);
});

test("M3: a globe story step commits only after the chart accepts it", async (t) => {
  const page = await openPage(t);
  const report = await page.evaluate(async () => {
    const { mountGlobe } = await import("/dist/globe-browser.js");
    const marker = (id, longitude) => ({ id, label: id, geometry: { type: "point", point: { longitude, latitude: 0 } } });
    const host = document.createElement("div");
    document.querySelector("main").append(host);
    const calls = [];
    let chart;
    const caption = () => host.querySelector(".graphiti-globe-story-caption")?.textContent ?? "";
    chart = mountGlobe(host, {
      features: [marker("west", -15), marker("east", 45)],
      motion: { stories: true, level: "reduced" },
      // Read story state inside the observer: it must already describe the step being shown.
      onViewChange: (view) => calls.push({ longitude: view.longitude, current: chart?.story.current(), caption: caption() }),
    });
    const observe = () => {
      const box = host.querySelector("canvas").getBoundingClientRect();
      return {
        current: chart.story.current(),
        caption: caption(),
        active: host.querySelector("[aria-current=step]")?.textContent ?? null,
        pressed: host.querySelector("button[aria-pressed=true]")?.value ?? null,
        centre: chart.hitTest({ x: box.width / 2, y: box.height / 2 })?.id ?? null,
        longitude: chart.getView().longitude,
      };
    };
    chart.story.set([
      { caption: "West", view: { longitude: -15, latitude: 0, zoom: 1.5 }, selection: "west" },
      { caption: "East", view: { longitude: 45, latitude: 0, zoom: 1.5 }, selection: "east" },
    ]);
    calls.length = 0;
    const forward = { go: chart.story.go(1), ...observe(), calls: calls.splice(0) };
    const back = { go: chart.story.go(0), ...observe(), calls: calls.splice(0) };
    // East leaves the data, so its step can no longer be shown.
    chart.update([marker("west", -15)]);
    const stale = { go: chart.story.go(1), ...observe(), calls: calls.splice(0) };
    // Replacement data reuses the ID for a marker elsewhere; the step's camera stays as authored.
    chart.update([marker("west", -15), marker("east", 120)]);
    const reused = { go: chart.story.go(1), ...observe(), calls: calls.splice(0) };
    const retry = { go: chart.story.go(1), ...observe(), calls: calls.splice(0) };

    // A step that cannot be shown must not stop a flight that is already under way.
    chart.setMotion({ stories: true, level: "full" });
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    chart.story.go(0);
    await frame();
    await frame();
    chart.update([marker("west", -15)]);
    const midFlight = { go: chart.story.go(1), ...observe() };
    const deadline = performance.now() + 3000;
    while (chart.getView().longitude !== -15 && performance.now() < deadline) await frame();
    const landed = observe();
    chart.destroy();
    return { forward, back, stale, reused, retry, midFlight, landed };
  });
  assert.deepEqual(report.forward, { go: true, current: 1, caption: "East", active: "East", pressed: "east",
    centre: "east", longitude: 45, calls: [{ longitude: 45, current: 1, caption: "East" }] });
  assert.deepEqual(report.back, { go: true, current: 0, caption: "West", active: "West", pressed: "west",
    centre: "west", longitude: -15, calls: [{ longitude: -15, current: 0, caption: "West" }] });
  assert.deepEqual(report.stale, { go: false, current: 0, caption: "West", active: "West", pressed: "west",
    centre: "west", longitude: -15, calls: [] }, "a removed selection does not advance the story or move the camera");
  assert.deepEqual(report.reused, { go: true, current: 1, caption: "East", active: "East", pressed: "east",
    centre: null, longitude: 45, calls: [{ longitude: 45, current: 1, caption: "East" }] });
  assert.deepEqual(report.retry, { go: true, current: 1, caption: "East", active: "East", pressed: "east",
    centre: null, longitude: 45, calls: [] }, "showing the current step again is accepted without moving");
  assert.equal(report.midFlight.go, false);
  assert.equal(report.midFlight.current, 0);
  assert.equal(report.midFlight.caption, "West");
  assert.ok(report.midFlight.longitude > -15 && report.midFlight.longitude < 45, JSON.stringify(report.midFlight));
  assert.deepEqual(report.landed, { current: 0, caption: "West", active: "West", pressed: "west", centre: "west",
    longitude: -15 }, "the rejected step leaves the West flight running to its stop");
});

test("M3: a failed globe story show rolls back without overwriting a replacement story", async (t) => {
  const page = await openPage(t);
  const report = await page.evaluate(async () => {
    const { mountGlobe } = await import("/dist/globe-browser.js");
    const host = document.createElement("div");
    document.querySelector("main").append(host);
    const failure = new Error("Host rotation callback failed");
    let replace = false;
    let replacementAccepted = false;
    const chart = mountGlobe(host, {
      features: [],
      motion: { stories: true, autoRotate: true, level: "full" },
      onAutoRotateChange(rotating) {
        if (rotating) return;
        if (replace) replacementAccepted = chart.story.set([{ caption: "Replacement" }]).ok;
        throw failure;
      },
    });
    const observe = () => ({
      current: chart.story.current(),
      caption: host.querySelector(".graphiti-globe-story-caption").textContent,
      active: host.querySelector("[aria-current=step]")?.textContent ?? null,
    });
    const failShow = () => {
      chart.setAutoRotate(true);
      try { chart.story.go(1); } catch (error) { return error === failure; }
      return false;
    };
    chart.story.set([{ caption: "First" }, { caption: "Second", view: { longitude: 45, latitude: 0, zoom: 1 } }]);
    chart.story.go(0);
    const rejected = failShow();
    const rolledBack = observe();
    const retry = { go: chart.story.go(1), ...observe() };
    chart.story.go(0);
    replace = true;
    const rejectedAfterReplacement = failShow();
    const beforeReplacementStep = observe();
    const replacementStep = { go: chart.story.go(0), ...observe() };
    chart.destroy();
    return { rejected, rolledBack, retry, rejectedAfterReplacement, replacementAccepted, beforeReplacementStep, replacementStep };
  });
  assert.equal(report.rejected, true);
  assert.deepEqual(report.rolledBack, { current: 0, caption: "First", active: "First" });
  assert.deepEqual(report.retry, { go: true, current: 1, caption: "Second", active: "Second" });
  assert.equal(report.rejectedAfterReplacement, true);
  assert.equal(report.replacementAccepted, true);
  assert.deepEqual(report.beforeReplacementStep, { current: null, caption: "", active: null });
  assert.deepEqual(report.replacementStep, { go: true, current: 0, caption: "Replacement", active: "Replacement" });
});

test("M3: a rejected globe story camera keeps the current story, controls and flight", async (t) => {
  const page = await openPage(t);
  const report = await page.evaluate(async () => {
    const { mountGlobe } = await import("/dist/globe-browser.js");
    const marker = (id, longitude) => ({ id, label: id, geometry: { type: "point", point: { longitude, latitude: 0 } } });
    const host = document.createElement("div");
    document.querySelector("main").append(host);
    const chart = mountGlobe(host, { features: [marker("west", -15), marker("east", 45)], motion: { stories: true } });
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    const panel = () => {
      const story = host.querySelector(".graphiti-globe-story");
      return { steps: story?.querySelectorAll("ol button").length ?? 0,
        caption: story?.querySelector(".graphiti-globe-story-caption")?.textContent ?? null };
    };
    chart.story.set([
      { caption: "West", view: { longitude: -15, latitude: 0, zoom: 1.5 }, selection: "west" },
      { caption: "East", view: { longitude: 45, latitude: 10, zoom: 2 }, selection: "east" },
    ]);
    chart.story.go(0);
    chart.setMotion({ stories: true, level: "reduced" });
    chart.story.go(0);
    chart.setMotion({ stories: true, level: "full" });
    chart.story.go(1);
    await frame();
    await frame();
    const before = { panel: panel(), view: chart.getView() };
    const rejected = chart.story.set([
      { caption: "Pole", view: { longitude: 0, latitude: 90, zoom: 1 } },
      { caption: "Past the pole", view: { longitude: 0, latitude: 91, zoom: 1 } },
      { caption: "South", view: { longitude: 0, latitude: -91, zoom: 1 } },
    ]);
    const kept = { panel: panel(), pressed: host.querySelector("button[aria-pressed=true]")?.value };
    await frame();
    await frame();
    const moved = chart.getView();
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const landed = chart.getView();
    const replaced = chart.story.set([
      { caption: "North pole", view: { longitude: 20, latitude: 90, zoom: 1 } },
      { caption: "South pole", view: { longitude: 20, latitude: -90, zoom: 1 } },
    ]).ok;
    chart.setMotion({ stories: true, level: "reduced" });
    const went = chart.story.go(1);
    const result = { before, rejected: rejected.ok ? [] : rejected.diagnostics.map(({ field }) => field), kept, moved,
      landed, replaced, went, after: { panel: panel(), view: chart.getView() } };
    chart.destroy();
    return result;
  });
  assert.deepEqual(report.rejected, ["steps[1].view", "steps[2].view"], "latitude 90 is a valid boundary");
  assert.deepEqual(report.kept.panel, report.before.panel, "the previous story and controls stay in place");
  assert.equal(report.kept.panel.steps, 2);
  assert.equal(report.kept.pressed, "east");
  assert.notDeepEqual(report.moved, report.before.view, "the running story flight continues after the rejection");
  assert.deepEqual(report.landed, { longitude: 45, latitude: 10, zoom: 2 });
  assert.equal(report.replaced, true);
  assert.equal(report.went, true);
  assert.equal(report.after.panel.steps, 2);
  assert.deepEqual(report.after.view, { longitude: 20, latitude: -90, zoom: 1 });
});

test("M6: an update that removes a journey stop throws before stopping glide or journey motion", async (t) => {
  const page = await openPage(t);
  const result = await page.evaluate(async () => {
    const { mountGlobe } = await import("/dist/globe-browser.js");
    const marker = (id, longitude) => ({ id, label: id, geometry: { type: "point", point: { longitude, latitude: 0 } } });
    const features = [marker("west", -15), marker("east", 45), marker("north", 100)];
    const host = document.createElement("div");
    host.style.cssText = "width: 600px; height: 600px";
    document.querySelector("main").prepend(host);
    host.scrollIntoView();
    const globe = mountGlobe(host, { features, journey: ["west", "east"], motion: { journeys: true },
      view: { longitude: 0, latitude: 0, zoom: 1.3 } });
    const canvas = host.querySelector("canvas");
    const box = canvas.getBoundingClientRect();
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const frame = () => new Promise(requestAnimationFrame);
    const pointer = (type, x, y) => canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: 1,
      isPrimary: true, button: 0, buttons: type === "pointerup" ? 0 : 1, clientX: box.left + x, clientY: box.top + y }));
    const flick = async () => {
      pointer("pointerdown", 200, 300);
      for (const step of [1, 2, 3, 4]) {
        await frame();
        pointer("pointermove", 200 + 30 * step, 300);
      }
      pointer("pointerup", 320, 300);
    };
    const state = () => ({
      features: [...host.querySelectorAll("[aria-label='Globe features'] button")].map(({ value }) => value),
      stops: host.querySelector("[aria-label='Globe journey']")?.querySelectorAll("li").length ?? 0,
    });
    const reject = () => {
      try {
        globe.update([features[0], features[2]]);
        return null;
      } catch (error) {
        return error instanceof RangeError ? error.message : String(error);
      }
    };
    await flick();
    await frame();
    const glideBefore = { view: globe.getView(), state: state() };
    const glideError = reject();
    const glideKept = state();
    await wait(200);
    const glideAfter = globe.getView();
    globe.update(features);
    const stopped = globe.getView();
    await wait(400);
    const rested = globe.getView();

    globe.setView({ longitude: 0, latitude: 0, zoom: 1.3 });
    globe.playJourney(1);
    await frame();
    await frame();
    const legBefore = globe.getView();
    const legError = reject();
    await wait(1500);
    const legAfter = globe.getView();
    globe.destroy();
    return { glideBefore, glideError, glideKept, glideAfter, stopped, rested, legBefore, legError, legAfter };
  });
  assert.match(result.glideError, /Unknown globe journey marker: east/);
  assert.deepEqual(result.glideKept, result.glideBefore.state, "rejection leaves the list and itinerary as they were");
  assert.ok(result.glideKept.stops >= 2, JSON.stringify(result.glideKept));
  assert.ok(result.glideAfter.longitude !== result.glideBefore.view.longitude, "the glide keeps coasting after rejection");
  assert.deepEqual(result.rested, result.stopped, "a valid update still stops the glide where it is");
  assert.match(result.legError, /Unknown globe journey marker: east/);
  assert.ok(Math.abs(result.legAfter.longitude - 45) < 1e-6, `the journey still reaches its stop: ${JSON.stringify(result.legAfter)}`);
  assert.notDeepEqual(result.legBefore, result.legAfter);
});
