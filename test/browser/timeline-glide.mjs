import assert from "node:assert/strict";
import { test } from "node:test";
import { geometry, nextFrame, pageFor } from "./timeline-helpers.mjs";

// Count glide and still-going resources: capture listeners on the chart, timers, observers.
const instrument = (page) => page.addInitScript(() => {
  const live = [];
  window.motionResources = { live, timers: [], observers: 0 };
  const add = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (type, listener, options) {
    if (typeof options === "object" && options?.capture && this instanceof Element &&
        ["pointerdown", "click", "keydown"].includes(type)) live.push({ type, signal: options.signal });
    return add.call(this, type, listener, options);
  };
  const timeout = window.setTimeout;
  window.setTimeout = function (handler, delay, ...rest) {
    window.motionResources.timers.push(delay);
    return timeout.call(this, handler, delay, ...rest);
  };
  const Observer = window.IntersectionObserver;
  window.IntersectionObserver = class extends Observer {
    constructor(...args) {
      super(...args);
      window.motionResources.observers++;
    }
  };
});
// Counts since the last `mark`, so the gallery page's own charts and observers are excluded.
const resources = (page, mark = false) => page.evaluate((mark) => {
  const { live, timers, observers } = window.motionResources;
  const now = { captureListeners: live.filter(({ signal }) => !signal?.aborted).length,
    idleTimers: timers.filter((delay) => delay === 260).length, observers };
  if (mark) window.motionMark = now;
  const base = window.motionMark;
  return Object.fromEntries(Object.entries(now).map(([key, value]) => [key, value - base[key]]));
}, mark);

async function mountGlideProbe(page, motion, span = 62) {
  await page.evaluate(async ({ motion, span }) => {
    const { createTimeline, resetTimelineView } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const { stationLog, timelineOptions } = await import("/demo/fixtures.mjs");
    const result = createTimeline(stationLog, timelineOptions);
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    document.querySelector("#glide-probe")?.remove();
    const host = document.createElement("div");
    host.id = "glide-probe";
    document.querySelector("main").prepend(host);
    window.probe?.destroy();
    const center = Date.UTC(1930, 6, 1) / 86_400_000;
    const half = span * 365.2425 / 2;
    window.probe = mountTimeline(host, result.value, {
      name: "Glide probe", nodeLabel: (record) => record.label, motion,
      initialView: { ...resetTimelineView(result.value), domain: { start: center - half, end: center + half } },
    });
  }, { motion, span });
  const plot = page.locator("#glide-probe .gt-viewport");
  await plot.scrollIntoViewIfNeeded();
  await nextFrame(page);
  return plot;
}

const surfaceOf = (page) => page.locator("#glide-probe .gt-surface");
const startOf = (page) => page.evaluate(() => window.probe.getView().domain.start);
const glidingNow = (page) => surfaceOf(page).evaluate((node) => node.classList.contains("is-gliding"));
const rest = (page) => page.waitForFunction(() => {
  const surface = document.querySelector("#glide-probe .gt-surface");
  return !surface.classList.contains("is-gliding") && !surface.classList.contains("is-panning");
}, null, { timeout: 4000 });

// A quick leftward flick: 180 px in five pointer moves with no pause before release.
async function flick(page, plot) {
  const box = await geometry(plot);
  const x = box.x + box.width * .7, y = box.y + 8;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 180, y, { steps: 5 });
  await page.mouse.up();
}

const yearStart = (day) => {
  const date = new Date(day * 86_400_000);
  return date.getUTCMonth() === 0 && date.getUTCDate() === 1 && date.getUTCHours() === 0 ? date.getUTCFullYear() : null;
};

test("M8: an explicit camera supersedes a held drag or running glide", async t => {
  const page = await pageFor(t, { reducedMotion: "no-preference" });
  const still = await mountGlideProbe(page, { glide: false });
  const { x, y, width } = await geometry(still);
  await page.mouse.move(x + width / 2, y + 8);
  await page.mouse.down();
  await page.mouse.move(x + width / 2 - 160, y + 8, { steps: 4 });
  const requested = await page.evaluate(() => {
    const view = window.probe.getView();
    const domain = { start: view.domain.start, end: view.domain.start + 3650 };
    window.probe.setView({ ...view, domain });
    return domain;
  });
  await nextFrame(page);
  await page.mouse.up();
  await nextFrame(page);
  assert.deepEqual(await page.evaluate(() => window.probe.getView().domain), requested);
  await page.mouse.move(x + width / 2, y + 8);
  await page.mouse.down();
  await page.mouse.move(x + width / 2 - 160, y + 8, { steps: 4 });
  await page.evaluate(() => window.probe.reveal({ kind: "node", id: "shoal" }));
  await nextFrame(page);
  const revealed = await startOf(page);
  assert.ok(revealed < requested.start);
  await page.mouse.up();
  await nextFrame(page);
  assert.equal(await startOf(page), revealed);
  const plot = await mountGlideProbe(page, undefined);
  const original = await page.evaluate(() => window.probe.getView());
  await flick(page, plot);
  assert.ok(await glidingNow(page));
  await page.evaluate(view => window.probe.setView(view), original);
  await rest(page);
  assert.deepEqual(await page.evaluate(() => window.probe.getView()), original);
});

test("M8: a released flick keeps gliding, then rests with its start on the axis's round unit", async (t) => {
  const page = await pageFor(t, { reducedMotion: "no-preference" });
  const still = await mountGlideProbe(page, { glide: false });
  const initial = await startOf(page);
  await flick(page, still);
  await nextFrame(page);
  const plain = await startOf(page) - initial;
  assert.ok(plain > 0, "a disabled glide still pans by the dragged distance");

  const plot = await mountGlideProbe(page, undefined);
  await flick(page, plot);
  assert.ok(await glidingNow(page), "the view keeps moving after release");
  await rest(page);
  const glided = await startOf(page) - initial;
  assert.ok(glided > plain * 1.3, `inertia carried the pan beyond the drag: ${glided} vs ${plain} days`);
  const year = yearStart(initial + glided);
  assert.ok(year !== null && year % 5 === 0, `rest start ${new Date((initial + glided) * 86_400_000).toISOString()}`);
  // A settled camera can retain a translation, but must stop moving.
  await page.waitForFunction(() => !document.querySelector("#glide-probe .gt-surface").getAnimations({ subtree: true }).length,
    null, { timeout: 1000 });
  const offset = await panNow(page);
  await nextFrame(page);
  assert.equal(await panNow(page), offset);
});

test("M8: the idle pinch settle waits for the last touch contact under CPU throttle", async (t) => {
  const page = await pageFor(t, {
    hasTouch: true, isMobile: true, viewport: { width: 390, height: 780 }, reducedMotion: "no-preference",
  });
  const plot = await mountGlideProbe(page, { glide: true });
  const { x, y, width } = await geometry(plot);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await page.clock.install();
  const point = (id, offset) => ({ id, x: Math.round(x + width / 2 + offset), y: Math.round(y + 20) });
  const touch = (type, ...touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  const first = point(1, -35), second = point(2, 35), third = point(3, 0);
  const initial = await page.evaluate(() => window.probe.getView());
  for (const mode of ["pair", "surplus", "canceled"]) {
    const extra = mode !== "pair";
    await surfaceOf(page).evaluate(node => {
      node.addEventListener("pointerdown", event => { window.firstTouch = event.pointerId; }, { once: true });
    });
    await page.evaluate(view => window.probe.setView(view), initial);
    await page.clock.runFor(80);
    const held = await startOf(page);
    assert.equal(yearStart(held), null, "begin away from the round-unit settle target");
    await touch("touchStart", first);
    await touch("touchStart", first, second);
    if (extra) await touch("touchStart", first, second, third);
    await touch("touchEnd", second);
    if (mode === "canceled") await surfaceOf(page).evaluate(node => {
      node.dispatchEvent(new PointerEvent("pointercancel", { pointerId: window.firstTouch, pointerType: "touch" }));
    });
    if (extra) await touch("touchEnd", first);
    await page.clock.runFor(600);
    assert.equal(await startOf(page), held, `a partial lift must not move the camera under ${extra ? "a third" : "the remaining"} contact`);
    await touch("touchEnd");
    await page.clock.runFor(600);
    const released = await startOf(page);
    if (mode === "canceled") assert.equal(released, held, "a surplus lift must not commit a canceled gesture");
    else assert.notEqual(released, held, "the round-unit settle still runs after the final lift");
  }
});

test("M8: a press during a glide stops it where it is and only a later still click activates", async (t) => {
  const page = await pageFor(t, { reducedMotion: "no-preference" });
  const plot = await mountGlideProbe(page, undefined, 30);
  const initial = await startOf(page);
  await flick(page, plot);
  assert.ok(await glidingNow(page));
  const findCard = () => page.evaluate(() => {
    for (const node of document.querySelectorAll("#glide-probe button.gt-node-label:not(.gt-hit)")) {
      const { x, y, width, height } = node.getBoundingClientRect();
      const point = { x: x + width / 2, y: y + height / 2 };
      if (node.contains(document.elementFromPoint(point.x, point.y))) return point;
    }
    return null;
  });
  const card = await findCard();
  assert.ok(card, "a card is visible under the pointer");
  const pan = () => page.locator("#glide-probe .gt-frame").evaluate((node) => node.style.getPropertyValue("--gt-pan"));
  await page.mouse.move(card.x, card.y);
  await page.mouse.down();
  const held = await pan();
  await nextFrame(page);
  assert.equal(await pan(), held, "the press holds the glide where it is painted");
  assert.notEqual(held, "");
  await page.mouse.up();
  await rest(page);
  const stopped = await startOf(page);
  assert.ok(stopped > initial, "lifting settles from the held value, not the release point");
  const snapped = await pan();
  await nextFrame(page);
  assert.equal(await pan(), snapped);
  assert.equal((await page.evaluate(() => window.probe.getView())).selection, null, "the stopping tap does not activate");
  // The rest repaint can move cards, so target one that is under the pointer now.
  const still = await findCard();
  assert.ok(still, "a card is visible at rest");
  await page.mouse.click(still.x, still.y);
  await nextFrame(page);
  assert.equal(await startOf(page), stopped, "nothing resumes after the stop");
  assert.notEqual((await page.evaluate(() => window.probe.getView())).selection, null, "a still click activates");
});

test("M8: the pan bounces softly at the extent and settles inside it", async (t) => {
  const page = await pageFor(t, { reducedMotion: "no-preference" });
  const plot = await mountGlideProbe(page, undefined, 40);
  const bounds = await page.evaluate(() => {
    const view = window.probe.getView();
    return { span: view.domain.end - view.domain.start };
  });
  // Drag far past the leading extent.
  for (let i = 0; i < 4; i++) {
    const box = await geometry(plot);
    await page.mouse.move(box.x + box.width * .2, box.y + 8);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * .9, box.y + 8, { steps: 4 });
    await page.mouse.up();
    await rest(page);
  }
  const atEdge = await startOf(page);
  const edgeOffset = await panNow(page);
  const box = await geometry(plot);
  await page.mouse.move(box.x + box.width * .2, box.y + 8);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * .6, box.y + 8, { steps: 4 });
  const overshoot = await panNow(page) - edgeOffset;
  await page.mouse.up();
  assert.ok(overshoot > 0 && overshoot < box.width * .4 * .6, `rubber band resists past the edge: ${overshoot}px`);
  await rest(page);
  const after = await page.evaluate(() => window.probe.getView().domain);
  assert.equal(after.start, atEdge, "the bounce returns exactly to the extent");
  assert.ok(Math.abs(after.end - after.start - bounds.span) < 1e-6);
});

test("M8/M9: off, false or reduced add no glide or cue resources, end identically, and toggle live", async (t) => {
  const ends = [];
  let listeners;
  // Entrance and feedback (M5) default on; chart-appearance.mjs proves their own off state.
  const still = { entrance: false, feedback: false };
  for (const [label, motion, reducedMotion] of [
    ["glide false", { ...still, glide: false, stillGoing: false }, "no-preference"],
    ["level off", { ...still, level: "off", stillGoing: true }, "no-preference"],
    ["level reduced", { ...still, level: "reduced", stillGoing: true }, "no-preference"],
    ["OS reduce", { ...still, stillGoing: true }, "reduce"],
  ]) {
    const page = await pageFor(t, { reducedMotion }, { beforeNavigate: instrument });
    await resources(page, true);
    const plot = await mountGlideProbe(page, motion);
    const initial = await startOf(page);
    await flick(page, plot);
    assert.equal(await glidingNow(page), false, `${label}: no movement after release`);
    await nextFrame(page);
    const box = await geometry(plot);
    await page.mouse.move(box.x + box.width / 2, box.y + 8);
    await page.mouse.wheel(0, -120);
    await nextFrame(page);
    await page.waitForTimeout(320);
    const used = await resources(page);
    listeners ??= used.captureListeners;
    assert.deepEqual(used, { captureListeners: listeners, idleTimers: 0, observers: 0 }, label);
    assert.equal(await surfaceOf(page).locator(".gt-still-going").count(), 0, label);
    ends.push({ label, view: await page.evaluate(() => window.probe.getView()), moved: await startOf(page) - initial });
    if (label === "glide false") {
      const host = await page.evaluate(() => {
        window.mountedSurface = document.querySelector("#glide-probe .gt-surface");
        window.probe.setMotion({ glide: true, stillGoing: true });
      });
      assert.equal(host, undefined);
      assert.deepEqual(await resources(page), { captureListeners: listeners + 5, idleTimers: 0, observers: 1 });
      await flick(page, plot);
      assert.ok(await glidingNow(page), "setMotion enables glide without remounting");
      await page.evaluate(() => window.probe.setMotion({ glide: false, stillGoing: false }));
      assert.equal(await glidingNow(page), false, "disabling mid-glide commits it");
      assert.deepEqual(await resources(page), { captureListeners: listeners, idleTimers: 0, observers: 1 });
      assert.ok(await page.evaluate(() => window.mountedSurface === document.querySelector("#glide-probe .gt-surface")));
    }
  }
  for (const { label, view } of ends.slice(1)) assert.deepEqual(view, ends[0].view, `${label} ends like glide false`);
});

test("M9: each ongoing body's end arrow shimmers once for 3 s when it comes into view and never again", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 }, reducedMotion: "no-preference" });
  await page.evaluate(async () => {
    const { mountProductionTimeline, observatoryDomain } = await import("/demo/production-timeline.mjs");
    const host = document.createElement("div");
    host.id = "glide-probe";
    document.body.replaceChildren(host);
    window.cued = [];
    new MutationObserver((records) => {
      for (const { addedNodes } of records) for (const node of addedNodes) {
        if (node.classList?.contains("gt-still-going")) window.cued.push(node.previousElementSibling.dataset.gtOngoing);
      }
    }).observe(host, { childList: true, subtree: true });
    window.observatoryDomain = observatoryDomain;
    window.probe = mountProductionTimeline(host, "horizontal", { motion: { stillGoing: true } });
    // Ongoing arrows live at the actual extent, not at the moving edge of a zoomed window.
  });
  const surface = surfaceOf(page);
  const glints = surface.locator(".gt-still-going");
  await glints.first().waitFor({ state: "attached" });
  const timing = await surface.evaluate((node) => node.querySelector(".gt-still-going rect").getAnimations()
    .map(({ effect }) => { const { duration, iterations } = effect.getTiming(); return { duration, iterations }; }));
  assert.deepEqual(timing, [{ duration: 1000, iterations: 3 }]);
  assert.ok(await glints.count() > 1, "every ongoing arrow in view is cued");
  await page.waitForTimeout(3200);
  assert.equal(await glints.count(), 0, "the cue stops after 3 s");
  for (const years of [12, 38, 12, 38]) {
    await page.evaluate((years) => window.probe.setView({ ...window.probe.getView(), domain: window.observatoryDomain(years) }), years);
    await page.waitForTimeout(400);
  }
  const cued = await page.evaluate(() => window.cued);
  assert.equal(new Set(cued).size, cued.length, `no body is cued twice: ${cued.join(", ")}`);
  await page.evaluate(() => window.probe.destroy());
  assert.equal(await page.locator("#glide-probe .gt-still-going").count(), 0);
});

test("M9: a retained ongoing arrow ignores pre-paint visibility and still cues on reveal", async (t) => {
  const page = await pageFor(t, { reducedMotion: "no-preference" });
  const report = await page.evaluate(async () => {
    const { bindStillGoing } = await import("/dist/timeline-still-going.js");
    const { createMotion } = await import("/dist/motion.js");
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    const tip = document.createElementNS(ns, "path");
    tip.setAttribute("d", "M 10 5 L 20 10 L 10 15");
    tip.dataset.gtOngoing = "retained";
    svg.append(tip);
    document.body.append(svg);
    let delivery;
    let observed;
    const records = [];
    class QueuedObserver {
      constructor(callback) { delivery = () => callback(this.takeRecords()); }
      observe(target) { observed = target; }
      unobserve() { observed = undefined; }
      disconnect() { observed = undefined; }
      takeRecords() { return records.splice(0); }
    }
    const motion = createMotion(window, { level: "full", stillGoing: true });
    const cue = bindStillGoing(svg, { IntersectionObserver: QueuedObserver }, motion);
    try {
      records.push({ target: observed, isIntersecting: true });
      tip.setAttribute("d", "M 10000 5 L 10010 10 L 10000 15");
      cue.painted();
      delivery();
      const hidden = svg.querySelectorAll(".gt-still-going").length;
      tip.setAttribute("d", "M 10 5 L 20 10 L 10 15");
      if (observed) records.push({ target: observed, isIntersecting: true });
      delivery();
      return { hidden, revealed: svg.querySelectorAll(".gt-still-going").length };
    } finally {
      cue.destroy();
      motion.destroy();
    }
  });
  assert.deepEqual(report, { hidden: 0, revealed: 1 });
});

// Owner report (2026-12-16): zoomed in, a pan past the top left it cut off. Every release returns to the extent.
async function mountAtExtent(page, orientation, motion) {
  await page.evaluate(async ({ orientation, motion }) => {
    const { mountProductionTimeline } = await import("/demo/production-timeline.mjs");
    const host = document.createElement("div");
    host.id = "glide-probe";
    document.body.replaceChildren(host);
    window.probe = mountProductionTimeline(host, orientation, { motion });
    const span = 3 * 365.2425;
    // setView clamps to the extent, so asking for an earlier start lands exactly on it.
    window.probe.setView({ ...window.probe.getView(), domain: { start: -1e7, end: -1e7 + span } });
    window.extentStart = window.probe.getView().domain.start;
    window.pans = [];
    const frame = host.querySelector(".gt-frame");
    const sample = () => {
      window.pans.push([performance.now(), Number.parseFloat(frame.style.getPropertyValue("--gt-pan")) || 0]);
      window.panSampler = requestAnimationFrame(sample);
    };
    window.startPans = () => {
      window.pans = [];
      cancelAnimationFrame(window.panSampler);
      window.panSampler = requestAnimationFrame(sample);
    };
  }, { orientation, motion });
  await nextFrame(page);
  await page.waitForTimeout(300);
  const box = await page.locator("#glide-probe .gt-viewport").boundingBox();
  const vertical = orientation === "vertical";
  const at = { x: box.x + box.width * (vertical ? .5 : .3), y: box.y + (vertical ? Math.min(box.height, 900 - box.y) * .3 : 40) };
  // Toward earlier time: right in horizontal, down (past the top) in vertical.
  return { at, toward: (distance) => vertical ? { x: at.x, y: at.y + distance } : { x: at.x + distance, y: at.y } };
}
const panNow = (page) => page.locator("#glide-probe .gt-frame").evaluate((node) =>
  Number.parseFloat(node.style.getPropertyValue("--gt-pan")) || 0);

for (const orientation of ["horizontal", "vertical"]) {
  test(`M8: zoomed in, a drag past the leading edge rubber-bands and springs back continuously (${orientation})`, async (t) => {
    const page = await pageFor(t, { viewport: { width: 1440, height: 900 }, reducedMotion: "no-preference" });
    const { at, toward } = await mountAtExtent(page, orientation, undefined);
    assert.equal(await page.evaluate(() => window.probe.getLevel()), "months");
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    for (let i = 1; i <= 10; i++) {
      const point = toward(30 * i);
      await page.mouse.move(point.x, point.y);
      await page.evaluate(() => new Promise(requestAnimationFrame));
    }
    const stretched = await panNow(page);
    assert.ok(stretched > 20 && stretched < 300 * .5, `the edge resists the drag: ${stretched}px for 300px`);
    await page.evaluate(() => window.startPans());
    await page.mouse.up();
    await rest(page);
    const pans = await page.evaluate(() => { cancelAnimationFrame(window.panSampler); return window.pans; });
    // Judge speed per 60 Hz frame so a dropped frame on a loaded machine is not mistaken for a jump.
    const steps = pans.slice(1).map(([time, value], i) =>
      Math.abs(value - pans[i][1]) * 16.7 / Math.max(16.7, time - pans[i][0]));
    assert.ok(Math.max(...steps) < 40, `the pull-back never jumps: fastest ${Math.max(...steps)}px per frame`);
    const moving = pans.filter(([, value]) => value !== 0);
    assert.ok(moving.length > 1 && moving.at(-1)[0] - moving[0][0] > 100, "the pull-back is animated, not snapped");
    assert.ok(Math.min(...pans.map(([, value]) => value)) >= -0.5, "the pull-back never swings past the leading edge");
    assert.equal(await panNow(page), 0, "no offset is left at rest");
    assert.equal(await startOf(page), await page.evaluate(() => window.extentStart), "it rests exactly on the extent");

    // A new press during the pull-back holds it; dragging again continues from there and springs back again.
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    const end = toward(240);
    await page.mouse.move(end.x, end.y, { steps: 8 });
    await page.mouse.up();
    await page.mouse.down();
    const mid = await panNow(page);
    assert.ok(mid > 0, "caught while still past the edge");
    await nextFrame(page);
    assert.equal(await panNow(page), mid, "the press holds the current value");
    const nudge = toward(250);
    await page.mouse.move(nudge.x, nudge.y, { steps: 2 });
    const resumed = await panNow(page);
    assert.ok(resumed >= mid && resumed - mid < 20, `the drag retargets from ${mid}px, not from the extent: ${resumed}px`);
    await page.mouse.up();
    await rest(page);
    assert.equal(await panNow(page), 0);
    assert.equal(await startOf(page), await page.evaluate(() => window.extentStart));
  });

  test(`M8: with glide off or reduced motion, a drag past the leading edge never leaves the extent (${orientation})`, async (t) => {
    for (const [motion, reducedMotion] of [[{ glide: false }, "no-preference"], [{ level: "reduced" }, "no-preference"],
      [undefined, "reduce"]]) {
      const page = await pageFor(t, { viewport: { width: 1440, height: 900 }, reducedMotion });
      const { at, toward } = await mountAtExtent(page, orientation, motion);
      await page.mouse.move(at.x, at.y);
      await page.mouse.down();
      const end = toward(300);
      await page.mouse.move(end.x, end.y, { steps: 8 });
      assert.equal(await panNow(page), 0, "clamped at the extent while dragging");
      await page.mouse.up();
      assert.equal(await panNow(page), 0);
      assert.equal(await startOf(page), await page.evaluate(() => window.extentStart), JSON.stringify(motion ?? reducedMotion));
      assert.equal(await surfaceOf(page).evaluate((node) => node.getAnimations({ subtree: true })
        .filter(({ effect }) => effect.getTiming().duration > 100).length), 0, "no movement");
      await page.context().close();
    }
  });
}

test("the time axis never scrolls, so a programmatic scroll cannot leave the leading edge clipped", async (t) => {
  for (const orientation of ["horizontal", "vertical"]) {
    const page = await pageFor(t, { viewport: { width: 1440, height: 900 } });
    await mountAtExtent(page, orientation, undefined);
    const offset = await page.locator("#glide-probe .gt-viewport").evaluate(async (viewport, vertical) => {
      const time = vertical ? "scrollTop" : "scrollLeft";
      const spacer = document.createElement("div");
      spacer.style.cssText = vertical ? `width: 1px; height: ${viewport.clientHeight + 80}px`
        : `width: ${viewport.clientWidth + 80}px; height: 1px`;
      viewport.append(spacer);
      viewport[time] = 40;
      const moved = viewport[time];
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      spacer.remove();
      return { moved, after: viewport[time] };
    }, orientation === "vertical");
    assert.equal(offset.moved, 40, `${orientation}: the probe could scroll the hidden overflow`);
    assert.equal(offset.after, 0, `${orientation}: the plot returns to its leading edge`);
    await page.context().close();
  }
});

test("M8: a wheel zoom after a glide settles from where it zoomed, not from the glide's old offset", async (t) => {
  const page = await pageFor(t, { reducedMotion: "no-preference" });
  const plot = await mountGlideProbe(page, undefined);
  await flick(page, plot);
  await rest(page);
  const box = await geometry(plot);
  await page.mouse.move(box.x + box.width / 2, box.y + 8);
  await page.mouse.wheel(0, -120);
  await nextFrame(page);
  const zoomed = await page.evaluate(() => window.probe.getView().domain);
  // Wait out the 260 ms idle snap.
  await page.waitForTimeout(400);
  await rest(page);
  const settled = await page.evaluate(() => window.probe.getView().domain);
  const width = zoomed.end - zoomed.start;
  assert.ok(Math.abs(settled.start - zoomed.start) < width * .1,
    `the snap stays near the zoomed view: moved ${settled.start - zoomed.start} of ${width} days`);
  const settledOffset = await panNow(page);
  await nextFrame(page);
  assert.equal(await panNow(page), settledOffset);
});

test("M8: destroying while a press holds a glide does not commit it to the host", async (t) => {
  const page = await pageFor(t, { reducedMotion: "no-preference" });
  const plot = await mountGlideProbe(page, undefined);
  await page.evaluate(async () => {
    const { createTimeline } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const { stationLog, timelineOptions } = await import("/demo/fixtures.mjs");
    const host = document.querySelector("#glide-probe");
    const view = window.probe.getView();
    window.probe.destroy();
    window.changes = 0;
    window.probe = mountTimeline(host, createTimeline(stationLog, timelineOptions).value, {
      name: "Glide probe", nodeLabel: (record) => record.label, initialView: view,
      onViewChange: () => { window.changes++; },
    });
  });
  await nextFrame(page);
  await flick(page, plot);
  assert.ok(await glidingNow(page));
  const box = await geometry(plot);
  await page.mouse.move(box.x + box.width / 2, box.y + 8);
  await page.mouse.down();
  const before = await page.evaluate(() => window.changes);
  await page.evaluate(() => window.probe.destroy());
  await page.mouse.up();
  assert.equal(await page.evaluate(() => window.changes), before, "teardown does not report a view change");
});

test("M8: a toolbar pan during a glide steps from where the glide is, not from where it began", async (t) => {
  const page = await pageFor(t, { reducedMotion: "no-preference" });
  const plot = await mountGlideProbe(page, undefined);
  const initial = await page.evaluate(() => window.probe.getView().domain);
  const span = initial.end - initial.start;
  const { width } = await geometry(plot);
  await flick(page, plot);
  assert.ok(await glidingNow(page));
  await page.locator("#glide-probe button", { hasText: /^Later$/ }).click();
  await rest(page);
  // Stopping the glide commits its offset; the queued toolbar paint then rebases it.
  await nextFrame(page);
  const stepped = await startOf(page) - initial.start;
  const dragged = 180 / width * span;
  assert.ok(stepped > span * .25 + dragged * .8,
    `the step keeps the glided distance: ${stepped} days vs step ${span * .25} + drag ${dragged}`);
  assert.equal(await page.locator("#glide-probe .gt-frame").evaluate((node) => node.style.getPropertyValue("--gt-pan")), "");
});
