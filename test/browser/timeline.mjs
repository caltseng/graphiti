import assert from "node:assert/strict";
import { once } from "node:events";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { chromium } from "playwright";
import { createDemoServer } from "../../demo/server.mjs";
import { states, statesOptions, statesPresentation, war, warOptions } from "../../demo/ww2-fixtures.mjs";

let browser;
let server;
let url;
before(async () => {
  server = createDemoServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  url = `http://127.0.0.1:${server.address().port}`;
  // The CDP WebTouchEvent injector supports explicit partial releases.
  browser = await chromium.launch({ args: ["--disable-features=SyntheticPointerActions"] });
});
after(async () => {
  await browser?.close();
  if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

async function pageFor(t, options = {}, { showScrollbars = false, manualClock = false } = {}) {
  const instance = showScrollbars ? await chromium.launch({
    args: ["--disable-features=SyntheticPointerActions"],
    ignoreDefaultArgs: ["--hide-scrollbars"],
  }) : browser;
  if (showScrollbars) t.after(() => instance.close());
  const page = await instance.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce", ...options });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  t.after(async () => {
    if (!showScrollbars) await page.context().close();
    assert.deepEqual(errors, []);
  });
  if (manualClock) await page.clock.install({ time: new Date(0) });
  await page.goto(url);
  await page.locator("#station-log .gt-surface svg > g").waitFor({ state: "attached" });
  if (manualClock) await page.clock.pauseAt(new Date(3_600_000));
  return page;
}

async function mountProbe(page) {
  await page.evaluate(async () => {
    const { createTimeline } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const { stationLog, timelineOptions } = await import("/demo/fixtures.mjs");
    const result = createTimeline(stationLog, timelineOptions);
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    const host = document.createElement("div");
    host.id = "probe";
    document.querySelector("main").prepend(host);
    window.probe = mountTimeline(host, result.value, { name: "Camera probe", nodeLabel: (record) => record.label });
  });
  const plot = page.locator("#probe .gt-viewport");
  await plot.scrollIntoViewIfNeeded();
  return plot;
}

const viewOf = (page) => page.evaluate(() => window.probe.getView());
const geometry = (plot) => plot.evaluate((e) => {
  const r = e.getBoundingClientRect();
  return { x: r.x + e.clientLeft + 16, y: r.y + e.clientTop, width: e.clientWidth - 32, height: e.clientHeight };
});
const nextFrame = (page) => page.evaluate(() => new Promise((resolve) =>
  requestAnimationFrame(() => requestAnimationFrame(resolve))));
// Labels are replaced on every paint, so read focus in one evaluation rather than through a
// locator handle that a queued repaint can detach between resolution and evaluation.
const focusedMark = (page, scope) => page.evaluate((selector) => {
  const node = document.activeElement;
  return node instanceof HTMLElement && node.closest(`${selector} .gt-labels`) ? node.dataset.gtAction : null;
}, scope);
const span = ({ start, end }) => end - start;
const dayAt = ({ start, end }, fraction) => start + (end - start) * fraction;
const longLabel = "Index of remote coastal stations and historical beacon locations";
const longNodeName = `${longLabel}. 2020-01-09`;

const transitionGroup = JSON.stringify(["group", ["zone-uk", "zone-us"]]);
const transitionMember = JSON.stringify(["node", "zone-uk"]);
const transitionSelection = { kind: "edge", id: "league>un" };

async function mountMotionProbe(page, years) {
  await page.evaluate(async ({ years, selection }) => {
    const { createTimeline, resetTimelineView } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const { states, statesOptions, statesPresentation } = await import("/demo/ww2-fixtures.mjs");
    const ids = new Set(["de-empire", "nazi", "zone-uk", "zone-us", "frg", "gdr", "at-federal", "league", "un"]);
    const result = createTimeline({
      nodes: states.nodes.filter(({ id }) => ids.has(id)),
      edges: states.edges.filter(({ source, target }) => ids.has(source) && ids.has(target)),
    }, statesOptions);
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    const host = document.createElement("section");
    host.id = "motion-probe";
    document.querySelector("main").prepend(host);
    window.zoomChanges = [];
    window.zoomWindow = (span) => {
      const center = Date.parse("1946-01-01") / 86_400_000;
      return { start: center - span * 365.2425 / 2, end: center + span * 365.2425 / 2 };
    };
    window.probe = mountTimeline(host, result.value, {
      density: "compact", maxPlotHeight: 1400,
      nodeLabel: (node) => node.id === "nazi" ? `${node.label} (gt-group-stack)` : node.label,
      presentationData: {
        ...statesPresentation, contextPeriods: [], events: [],
        curatedGroups: [{ title: "Occupation zones in this sample", members: ["zone-uk", "zone-us"] }],
      },
      initialView: { ...resetTimelineView(result.value), domain: window.zoomWindow(years), selection },
      onLevelChange: ({ level }) => window.zoomChanges.push(level),
    });
  }, { years, selection: transitionSelection });
  return page.locator("#motion-probe .gt-surface");
}

test("T: wheel scrubs each level both ways without flicker and returns focus to the exact member", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 }, reducedMotion: "no-preference" },
    { manualClock: true });
  const plot = await mountMotionProbe(page, 18);
  await page.clock.runFor(32);
  await plot.locator(`button.gt-dated-card[data-gt-action='${transitionMember}']`).focus();
  const dispatchWheel = (years) => plot.evaluate((surface, spanYears) => {
    const viewport = surface.parentElement;
    const rect = viewport.getBoundingClientRect();
    const { start, end } = window.probe.getView().domain;
    surface.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, ctrlKey: true,
      clientX: rect.left + viewport.clientLeft + viewport.clientWidth / 2, clientY: rect.top + 40,
      deltaY: 240 * Math.log(spanYears * 365.2425 / (end - start)) }));
  }, years);
  const sampleMotion = () => plot.evaluate((surface) => {
    const ghost = surface.querySelector(".gt-motion");
    const [sample] = surface.getAnimations({ subtree: true });
    const axis = surface.querySelector(":scope > svg > g");
    const origin = axis.transform.baseVal.getItem(0).matrix.e;
    const tick = surface.querySelector(".gt-overview-tick");
    const domain = window.probe.getView().domain;
    const expected = (Date.parse("1945-06-05") / 86_400_000 - domain.start) / (domain.end - domain.start) *
      (Number(axis.ownerSVGElement.getAttribute("width")) - origin - 16);
    return {
      level: window.probe.getLevel(), selection: window.probe.getView().selection,
      focus: document.activeElement?.dataset.gtAction,
      time: sample?.currentTime, duration: sample?.effect.getTiming().duration,
      copiesAreInert: !ghost || ghost.inert && !ghost.querySelector("button, [data-gt-action], [tabindex]"),
      tickAligned: !tick || Math.abs(Number(tick.getAttribute("x1")) - expected) < 0.1,
    };
  });
  const wheel = async (years) => {
    await dispatchWheel(years);
    // Keep samples inside the same wheel burst regardless of CI or driver latency.
    await page.clock.runFor(16);
    return sampleMotion();
  };
  const scrub = [];
  for (const [years, level, focus] of [
    [20.4, "years", transitionMember], [23.2, "decades", transitionGroup],
    [23.9, "decades", transitionGroup], [23.4, "decades", transitionGroup],
    [60.2, "decades", transitionGroup], [69.4, "overview", transitionGroup],
    [60.3, "overview", transitionGroup], [59.4, "decades", transitionGroup], [36, "decades", transitionGroup],
    [20.2, "decades", transitionGroup], [19.9, "years", transitionMember],
    [8, "years", transitionMember], [4.1, "years", transitionMember], [3.95, "months", transitionMember],
    [4.1, "months", transitionMember], [4.55, "months", transitionMember], [4.65, "years", transitionMember],
  ]) {
    const result = await wheel(years);
    assert.equal(result.level, level, `${years} years`);
    assert.equal(result.focus, focus, `${years} years`);
    assert.deepEqual(result.selection, transitionSelection);
    assert.ok(result.copiesAreInert && result.tickAligned);
    if (years >= 23.2 && years <= 23.9) {
      assert.equal(result.duration, 220);
      assert.ok(result.time > 0 && result.time < 220);
      scrub.push(result.time);
    }
    if (years === 23.2) {
      const preview = page.getByRole("region", { name: /Timeline preview: Occupation zones in this sample/ });
      assert.match(await preview.textContent(), /British occupation zone/);
    }
  }
  assert.ok(scrub[0] < scrub[2] && scrub[2] < scrub[1],
    `reversing wheel input should roll the morph back without changing levels: ${scrub.join(" -> ")} ms`);
  assert.deepEqual(await page.evaluate(() => window.zoomChanges),
    ["decades", "overview", "decades", "years", "months", "years"]);
  await page.clock.runFor(350);
  assert.equal(await plot.locator(".gt-motion").count(), 0);

  await page.evaluate(() => window.probe.setView({ ...window.probe.getView(), domain: window.zoomWindow(72) }));
  await page.clock.runFor(256);
  assert.ok(await plot.locator("svg .gt-overview-tick").count());
  assert.equal(await plot.locator(".gt-motion").count(), 0);
  const notch = await wheel(48);
  assert.equal(notch.level, "decades");
  assert.equal(notch.duration, 220, "a wheel notch spanning the scrub range must still animate");
  assert.equal(notch.focus, transitionGroup);
  assert.deepEqual(notch.selection, transitionSelection);
});

test("T: a live pinch reverses at all three thresholds without dropping focus or selection", async (t) => {
  const page = await pageFor(t, { hasTouch: true, viewport: { width: 1440, height: 900 }, reducedMotion: "no-preference" });
  const plot = await mountMotionProbe(page, 62);
  const cdp = await page.context().newCDPSession(page);
  for (const [years, wider, closer] of [[62, "overview", "decades"], [21, "decades", "years"], [4.2, "years", "months"]]) {
    await page.evaluate((years) => {
      window.probe.setView({ ...window.probe.getView(), domain: window.zoomWindow(years) });
      window.zoomChanges = [];
    }, years);
    await nextFrame(page);
    const viewport = page.locator("#motion-probe .gt-viewport");
    await viewport.focus();
    const box = await viewport.boundingBox();
    assert.ok(box);
    const touch = (type, radius) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] :
      [-1, 1].map((side, id) => ({ id, x: box.x + box.width / 2 + side * radius, y: box.y + 35 })) });
    await touch("touchStart", 100);
    await touch("touchMove", 110);
    await nextFrame(page);
    assert.equal(await page.evaluate(() => window.probe.getLevel()), closer);
    const progress = () => plot.evaluate((node) => node.getAnimations({ subtree: true })[0]?.currentTime);
    const forward = await progress();
    assert.ok(forward > 0 && forward < 220);
    await touch("touchMove", 100);
    await nextFrame(page);
    assert.equal(await page.evaluate(() => window.probe.getLevel()), closer);
    assert.ok(await progress() < forward, "pinch reversal scrubs back inside the hysteresis band");
    await touch("touchMove", 85);
    await nextFrame(page);
    assert.equal(await page.evaluate(() => window.probe.getLevel()), wider);
    assert.deepEqual(await page.evaluate(() => window.zoomChanges), [closer, wider]);
    assert.deepEqual((await viewOf(page)).selection, transitionSelection);
    assert.ok(await viewport.evaluate((node) => document.activeElement === node));
    await touch("touchEnd");
    await plot.locator(".gt-motion").waitFor({ state: "detached" });
  }
});

test("T: a context line starts revealing before a same-level pinch ends", async (t) => {
  const page = await pageFor(t, { hasTouch: true, viewport: { width: 1440, height: 900 }, reducedMotion: "no-preference" });
  const plot = await mountMotionProbe(page, 14);
  await page.evaluate(() => {
    const center = Date.parse("1939-01-01") / 86_400_000;
    window.probe.setView({ ...window.probe.getView(), domain: { start: center - 7 * 365.2425, end: center + 7 * 365.2425 } });
  });
  await nextFrame(page);
  await plot.locator(".gt-motion").waitFor({ state: "detached" });
  const line = plot.locator("line[data-gt-context='nazi']");
  assert.equal(await line.count(), 0);
  const cdp = await page.context().newCDPSession(page);
  const box = await page.locator("#motion-probe .gt-viewport").boundingBox();
  assert.ok(box);
  const touch = (type, radius) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] :
    [-1, 1].map((side, id) => ({ id, x: box.x + box.width / 2 + side * radius, y: box.y + 35 })) });
  await touch("touchStart", 100);
  await touch("touchMove", 145);
  await nextFrame(page);
  assert.equal(await page.evaluate(() => window.probe.getLevel()), "years");
  assert.ok(await line.evaluate((node) => Number.parseFloat(getComputedStyle(node).strokeDashoffset) < node.getTotalLength()));
  await touch("touchEnd");
});

test("T: zoom steps and previews use their specified timings, with opacity only in reduced motion", async (t) => {
  for (const reducedMotion of ["no-preference", "reduce"]) {
    const page = await pageFor(t, { viewport: { width: 1440, height: 900 }, reducedMotion });
    const plot = await mountMotionProbe(page, 62);
    await nextFrame(page);
    const effects = await plot.evaluate(async (surface) => {
      window.probe.setView({ ...window.probe.getView(), domain: window.zoomWindow(58) });
      await new Promise(requestAnimationFrame);
      return surface.getAnimations({ subtree: true }).map(({ effect }) =>
        ({ ...effect.getTiming(), frames: effect.getKeyframes() }));
    });
    assert.ok(effects.length > 0);
    const reduced = reducedMotion === "reduce";
    assert.ok(effects.every(({ duration, easing }) => duration === (reduced ? 100 : 220) &&
      easing === (reduced ? "linear" : "ease-out")));
    assert.equal(effects.some(({ frames }) => frames.some(({ transform }) => transform)), !reduced);
    await plot.locator(".gt-motion").waitFor({ state: "detached" });
    const group = plot.locator(".gt-group-stack");
    const previewDuration = await group.evaluate((node) => {
      node.focus({ preventScroll: true });
      return node.closest(".graphiti-timeline").querySelector(".gt-preview").getAnimations()[0]?.effect.getTiming().duration;
    });
    assert.equal(previewDuration, reduced ? 100 : 160);
    await page.evaluate(() => window.probe.destroy());
    assert.equal(await plot.count(), 0);
  }
});

test("P0-12 Scenario M: months annotations keep precision, separation and keyboard details", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 } });
  await page.locator("#states .gt-period-label").first().waitFor({ state: "attached" });
  await nextFrame(page);
  assert.equal(await page.locator("#states .gt-period-label").count(), 2);
  const overviewOverlaps = await page.locator("#states").evaluate((root) => {
    const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    return [...root.querySelectorAll(".gt-period-label")].flatMap((period) =>
      [...root.querySelectorAll(".gt-overview-label, .gt-lane-title")]
        .filter((mark) => overlaps(period.getBoundingClientRect(), mark.getBoundingClientRect()))
        .map((mark) => [period.textContent, mark.textContent]));
  });
  assert.deepEqual(overviewOverlaps, []);
  await page.evaluate(async () => {
    const { createTimeline, resetTimelineView } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const { states, statesOptions, war } = await import("/demo/ww2-fixtures.mjs");
    const result = createTimeline(states, statesOptions);
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    const day = (value) => Date.parse(value) / 86_400_000;
    const host = document.createElement("div");
    host.id = "months-probe";
    document.querySelector("main").prepend(host);
    const events = war.nodes.map((node) => ({
      id: node.id, label: node.label, placement: node.at,
      ...(node.id === "dday" && {
        source: "Legacy D-Day citation",
        sourceLink: { label: "D-Day archive <catalogue>", href: "#citation-destination" },
      }),
      ...(node.id === "paris" && { source: "Paris archive notes" }),
    }));
    const destination = document.createElement("h2");
    destination.id = "citation-destination";
    destination.textContent = "Citation destination";
    document.querySelector("main").append(destination);
    events.push({ id: "uncertain", label: "Approximate year",
      placement: { kind: "point", date: { value: "1945", approximate: true } } });
    window.probe = mountTimeline(host, result.value, {
      name: "Months probe", density: "compact", maxPlotHeight: 6000, nodeLabel: (node) => node.label,
      initialView: { ...resetTimelineView(result.value), domain: {
        start: day("1944-05-01"), end: day("1946-01-08") }, selection: { kind: "node", id: "nazi" } },
      presentationData: { events, eventHeading: "Documented wartime events and historical records", contextPeriods: [{
        label: "Second World War", start: { value: "1939-09-01" }, end: { value: "1945-09-02" },
      }] },
    });
    const overlapping = document.createElement("div");
    overlapping.id = "overlapping-periods-probe";
    document.querySelector("main").prepend(overlapping);
    const period = { label: "Period", start: { value: "1944" }, end: { value: "1945" } };
    mountTimeline(overlapping, result.value, {
      name: "Overlapping periods probe", nodeLabel: (node) => node.label,
      initialView: { ...resetTimelineView(result.value), domain: {
        start: day("1944-05-01"), end: day("1946-01-08") } },
      presentationData: { events: events.filter((event) => event.id === "dday"), contextPeriods: [period, period] },
    });
  });
  await nextFrame(page);
  const root = page.locator("#months-probe");
  assert.equal(await root.locator(".gt-period-label").first().textContent(), "Second World War");
  assert.equal(await root.locator(".gt-event-heading").first().textContent(), "Documented wartime events and historical records");
  assert.match(await root.locator(".gt-period-label").first().getAttribute("aria-label"), /1939-09-01/);
  const axisLabels = await root.locator(".gt-axis .gt-date").evaluateAll((nodes) =>
    nodes.map((node) => ({ left: node.getBoundingClientRect().left, right: node.getBoundingClientRect().right })));
  assert.ok(axisLabels.every((box, i) => !i || box.left >= axisLabels[i - 1].right + 8));
  assert.match(await root.locator('.gt-event-label[data-gt-action*="uncertain"]').textContent(), /About 1945/);
  assert.equal(await root.locator('.gt-event-label[data-gt-action*="paris"]').textContent(),
    "Liberation of Paris · Aug 1944");
  assert.equal(await root.locator('.gt-event-point[data-event-id="uncertain"]').count(), 0);
  assert.equal(await root.locator('.gt-event-uncertain[data-event-id="uncertain"]').count(), 1);
  assert.equal(await root.locator(".gt-event-label").first().evaluate(
    (label) => getComputedStyle(label).backgroundColor), "rgba(0, 0, 0, 0)");
  assert.notEqual(await page.locator("#overlapping-periods-probe .gt-event-label").first().evaluate(
    (label) => getComputedStyle(label).backgroundColor), "rgba(0, 0, 0, 0)");
  for (const orientation of ["horizontal", "vertical"]) {
    if (orientation === "vertical") {
      await page.evaluate(() => window.probe.setOrientation("vertical"));
      await nextFrame(page);
      assert.match(await root.locator(".gt-key-period").textContent(), /Second World War/);
      assert.ok(await root.locator(".gt-viewport").evaluate((plot) => plot.scrollWidth <= plot.clientWidth + 1),
        "vertical event columns and body lanes fit the viewport");
    }
    const collisions = await root.evaluate((element) => {
      const buttons = [...element.querySelectorAll(".gt-event-label")];
      const overlap = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      return buttons.flatMap((button, index) => {
        const labelCollisions = buttons.slice(index + 1)
          .filter((other) => overlap(button.getBoundingClientRect(), other.getBoundingClientRect()))
          .map((other) => [button.textContent, other.textContent]);
        const id = JSON.parse(button.dataset.gtAction)[1];
        const point = element.querySelector(`.gt-event-point[data-event-id="${id}"]`);
        if (point && overlap(button.getBoundingClientRect(), point.getBoundingClientRect())) {
          labelCollisions.push([id, "own point"]);
        }
        const shape = element.querySelector(`.gt-event-span[data-event-id="${id}"]`);
        if (!shape) return labelCollisions;
        const line = shape.getBoundingClientRect();
        const box = { left: line.left - 2, right: line.right + 2, top: line.top - 2, bottom: line.bottom + 2 };
        return overlap(button.getBoundingClientRect(), box) ? [...labelCollisions, id] : labelCollisions;
      });
    });
    assert.deepEqual(collisions, [], orientation);
  }
  const beforeNarrow = await viewOf(page);
  const eventIds = await root.locator(".gt-event-label").evaluateAll((buttons) =>
    [...new Set(buttons.map((button) => JSON.parse(button.dataset.gtAction)[1]))].sort());
  // A 390px host inside the wide window, then a real phone window.
  for (const phoneWindow of [false, true]) {
    if (phoneWindow) await page.setViewportSize({ width: 390, height: 844 });
    await root.evaluate((host) => { host.style.width = "390px"; });
    await nextFrame(page);
    assert.ok(await root.locator(".gt-viewport").evaluate((plot) =>
      plot.scrollWidth <= plot.clientWidth + 1 && plot.scrollHeight <= plot.clientHeight + 1));
    assert.deepEqual(await root.locator(".gt-event-label").evaluateAll((buttons) =>
      buttons.map((button) => JSON.parse(button.dataset.gtAction)[1]).sort()), eventIds);
    assert.ok(await root.locator(".gt-event-label").evaluateAll((buttons) =>
      buttons.every((button) => button.scrollWidth <= button.clientWidth + 1 && button.scrollHeight <= button.clientHeight + 1)));
    assert.ok(await root.locator(".gt-event-heading").evaluateAll((headings) => headings.every((heading) =>
      heading.scrollWidth <= heading.clientWidth + 1 && heading.scrollHeight <= heading.clientHeight + 1)));
    assert.deepEqual(await viewOf(page), beforeNarrow);
    const narrowEvent = root.locator('.gt-event-label[data-gt-action*="dday"]');
    await narrowEvent.focus();
    await page.keyboard.press("Enter");
    assert.match(await root.locator(".gt-inspector").textContent(), /1944-06-06/);
    await page.keyboard.press("Escape");
    assert.equal(await focusedMark(page, "#months-probe"), '["event","dday"]');
    assert.deepEqual((await viewOf(page)).selection, { kind: "node", id: "nazi" });
  }
  await root.evaluate((host) => { host.style.removeProperty("width"); });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => window.probe.setOrientation("horizontal"));
  await nextFrame(page);
  const inspector = root.locator(".gt-inspector");
  await root.locator('.gt-event-label[data-gt-action*="paris"]').press("Enter");
  assert.equal(await inspector.getByText("Source: Paris archive notes", { exact: true }).count(), 1);
  assert.equal(await inspector.getByRole("link").count(), 0);
  await page.keyboard.press("Escape");
  const event = root.locator('.gt-event-label[data-gt-action*="dday"]');
  await event.press("Enter");
  assert.match(await inspector.textContent(), /1944-06-06/);
  assert.doesNotMatch(await inspector.textContent(), /Legacy D-Day citation/);
  const citation = inspector.getByRole("link", { name: "D-Day archive <catalogue>", exact: true });
  assert.equal(await citation.getAttribute("href"), "#citation-destination");
  await page.keyboard.press("Tab");
  assert.ok(await citation.evaluate((link) => link === document.activeElement && link.matches("a:focus-visible")));
  await page.keyboard.press("Escape");
  assert.deepEqual((await viewOf(page)).selection, { kind: "node", id: "nazi" });
  assert.equal(await focusedMark(page, "#months-probe"), '["event","dday"]');
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await page.waitForURL(new URL("#citation-destination", url).href);
});

test("P0-12: narrow vertical zoom anchors the date under the pointer in the lane block below events", async (t) => {
  for (const touch of [false, true]) {
    const page = await pageFor(t, touch
      ? { hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } }
      : { viewport: { width: 1440, height: 900 } });
    // Both gestures start at years, where events share the single lane block, then cross into months.
    await page.evaluate(async (from) => {
      const { createTimeline, resetTimelineView } = await import("/dist/timeline.js");
      const { mountTimeline } = await import("/dist/timeline-browser.js");
      const { states, statesOptions, war } = await import("/demo/ww2-fixtures.mjs");
      const result = createTimeline(states, statesOptions);
      const day = (value) => Date.parse(value) / 86_400_000;
      const host = document.createElement("div");
      host.id = "gesture-probe";
      host.style.width = "390px";
      document.querySelector("main").prepend(host);
      window.probe = mountTimeline(host, result.value, {
        name: "Gesture probe", density: "compact", maxPlotHeight: 6000, nodeLabel: (node) => node.label,
        initialView: { ...resetTimelineView(result.value), orientation: "vertical",
          domain: { start: day(from), end: day("1947-12-31") } },
        presentationData: { events: war.nodes.map((node) => ({ id: node.id, label: node.label, placement: node.at })),
          contextPeriods: [{ label: "Second World War", start: { value: "1939-09-01" }, end: { value: "1945-09-02" } }] },
      });
    }, "1942-01-01");
    await nextFrame(page);
    const root = page.locator("#gesture-probe");
    assert.ok(await root.locator(".graphiti-timeline").evaluate((plot) => plot.hasAttribute("data-columns")));
    const bands = root.locator(".gt-period-band");
    assert.equal(await bands.count(), 1);
    // At months the events take their own block above the lane column; each block shades the period.
    const laneBand = bands.last();
    // The period ends on 1945-09-02, so the bottom edge of its band in the lane block is drawn at that date.
    const edge = async () => {
      const box = await laneBand.boundingBox();
      return { x: Math.round(box.x + 20), y: box.y + box.height };
    };
    // The last pinch returns to its starting separation without lifting: its final sample has
    // factor 1 after repainting into months and must still zoom about the captured date.
    const gestures = touch ? [[20, 35, 50, 65], [65, 50, 35, 20], [20, 35, 50, 65, 20]] : [[-120, 120]];
    const levels = [];
    for (const gesture of gestures) {
      await laneBand.evaluate((band) => {
        band.scrollIntoView({ block: "end" });
        window.scrollBy(0, 200);
      });
      await nextFrame(page);
      const { x, y: bottom } = await edge();
      const y = Math.round(bottom - 1);
      const cdp = touch ? await page.context().newCDPSession(page) : undefined;
      const send = (type, ...touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
      const fingers = (gap) => [{ id: 1, x, y: y - gap }, { id: 2, x, y: y + gap }];
      if (touch) {
        await send("touchStart", ...fingers(gesture[0]).slice(0, 1));
        await send("touchStart", ...fingers(gesture[0]));
      }
      for (const step of touch ? gesture.slice(1) : gesture) {
        const before = span((await viewOf(page)).domain);
        if (touch) await send("touchMove", ...fingers(step));
        else {
          await root.locator(".gt-surface").dispatchEvent("wheel", {
            bubbles: true, cancelable: true, ctrlKey: true, deltaY: step, clientX: x, clientY: y,
          });
        }
        // Each sample repaints the resized column blocks before the next one arrives.
        await nextFrame(page);
        assert.notEqual(span((await viewOf(page)).domain), before);
        const level = await page.evaluate(() => window.probe.getLevel());
        if (!touch) assert.equal(level, step < 0 ? "months" : "years");
        assert.equal(await bands.count(), level === "months" ? 2 : 1);
        levels.push(level);
        const after = await edge();
        // A pixel at the years scale spans more days than a pixel at months.
        assert.ok(Math.abs(after.y - 1 - y) < 4, `${touch ? "pinch" : "wheel"} ${gesture} → ${step}: ${after.y - 1 - y}px`);
      }
      if (touch) {
        await send("touchEnd");
        assert.equal(levels.at(-1), gesture[0] < gesture.at(-1) ? "months" : "years");
        if (gesture[0] === gesture.at(-1)) assert.equal(levels.at(-2), "months");
      }
    }
    // Each gesture crossed between one shared block and the separate events block.
    assert.deepEqual([...new Set(levels)].sort(), ["months", "years"]);
    if (touch) continue;
    // A plain mouse drag still pans along the columns, carrying its date with the pointer.
    for (const level of ["years", "months"]) {
      for (const direction of [-1, 1]) {
        await laneBand.evaluate((band) => {
          band.scrollIntoView({ block: "end" });
          window.scrollBy(0, 200);
        });
        await nextFrame(page);
        let { x, y } = await edge();
        y = Math.round(y - 1);
        if (level === "months" && direction < 0) {
          await root.locator(".gt-surface").dispatchEvent("wheel", {
            bubbles: true, cancelable: true, ctrlKey: true, deltaY: -120, clientX: x, clientY: y,
          });
          await nextFrame(page);
          ({ x, y } = await edge());
          y = Math.round(y - 1);
        }
        assert.equal(await page.evaluate(() => window.probe.getLevel()), level);
        await page.mouse.move(x, y);
        await page.mouse.down();
        for (let step = 0; step < 3; step++) {
          const before = (await viewOf(page)).domain;
          y += direction * 40;
          await page.mouse.move(x, y, { steps: 2 });
          await nextFrame(page);
          assert.notDeepEqual((await viewOf(page)).domain, before);
          const after = await edge();
          assert.ok(Math.abs(after.y - 1 - y) < 4, `drag ${level} ${direction} ${step}: ${after.y - 1 - y}px`);
        }
        await page.mouse.up();
      }
    }
  }
});
test("P0-12: vertical height-cap retry preserves focused preview", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 } });
  await page.evaluate(async () => {
    const { createTimeline, resetTimelineView } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const nodes = Array.from({ length: 10 }, (_, i) =>
      ({ kind: "station", id: `n${i}`, label: `Station ${i}`, lane: `lane${i}`, date: "2000-12-31" }));
    nodes.push({ kind: "station", id: "early", label: "Earlier station", lane: "lane9", date: "1850-01-01" });
    const model = createTimeline({ nodes, edges: [
      { id: "connection", kind: "signal", source: "n1", target: "n2" },
    ] }, {
      placementOf: (node) => ({ kind: "point", date: { value: node.date } }),
      edgePlacementOf: () => ({ kind: "point", date: { value: "1952" } }),
      isStructural: () => false, lanes: { order: nodes.slice(0, 10).map((node) => node.lane), of: (node) => node.lane },
    });
    if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
    const host = document.createElement("div");
    host.id = "retry-probe";
    host.style.width = "350px";
    document.querySelector("main").prepend(host);
    window.retryModel = model.value;
    window.retryProbe = mountTimeline(host, model.value, {
      name: "Retry probe", density: "compact", maxPlotHeight: 3000, nodeLabel: (node) => node.label,
      initialView: { ...resetTimelineView(model.value), orientation: "vertical" },
    });
  });
  await nextFrame(page);
  const root = page.locator("#retry-probe");
  assert.ok(await root.locator(".gt-panel").count() > 0);
  assert.ok(Number(await root.locator(".gt-surface > svg").getAttribute("height")) < 770,
    "the panel height was reduced from its initial 770px");
  const node = root.locator('.gt-node-label[data-gt-action=\'["node","n1"]\']');
  await node.scrollIntoViewIfNeeded();
  await node.hover();
  await node.focus();
  const preview = root.locator(".gt-preview");
  const member = preview.getByRole("button", { name: /Select: Station 1.*Station 2/ });
  await member.focus();
  const before = await page.evaluate(() => window.retryProbe.getView());
  await page.evaluate(() => window.retryProbe.update(window.retryModel));
  await nextFrame(page);
  assert.ok(await preview.isVisible());
  assert.ok(await member.evaluate((button) => button === document.activeElement));
  assert.deepEqual(await page.evaluate(() => window.retryProbe.getView()), before);
});

test("P0-12 framework: levels, real labels, visible key, and mock-matched light and dark captures", async (t) => {
  const screenshots = process.env.GRAPHITI_TIMELINE_SCREENSHOTS;
  for (const [mock, theme, width, height, start, end, orientation, expected] of [
    ["m1", "light", 1440, 900, "1860-01-01", "1993-01-01", "horizontal", "overview"],
    ["m2", "light", 1440, 900, "1905-01-01", "1962-01-01", "horizontal", "decades"],
    ["m3", "light", 1440, 900, "1936-07-01", "1950-08-08", "horizontal", "years"],
    ["m4", "light", 1440, 900, "1944-05-01", "1946-01-08", "horizontal", "months"],
    ["m6", "light", 390, 844, "1910-01-01", "1992-01-01", "horizontal", "overview"],
    ["m12", "dark", 1440, 900, "1860-01-01", "1993-01-01", "horizontal", "overview"],
    ["m14", "dark", 390, 844, "1930-01-01", "1960-01-01", "vertical", "decades"],
  ]) {
    const page = await pageFor(t, { viewport: { width, height }, hasTouch: mock === "m14" });
    await page.addStyleTag({ content: `
      body { margin: 0; padding: 8px; }
      body > :not(#framework-probe) { display: none; }
    ` });
    const domain = await page.evaluate(async ({ mock, theme, start, end, orientation, singleLane }) => {
      const { createTimeline, resetTimelineView } = await import("/dist/timeline.js");
      const { mountTimeline } = await import("/dist/timeline-browser.js");
      const { states, statesOptions, statesLanes, statesPresentation, war } = await import("/demo/ww2-fixtures.mjs");
      const day = (date) => Date.parse(date) / 86_400_000;
      const nodes = singleLane ? states.nodes.filter((node) => node.lane === "germany") : states.nodes;
      const ids = new Set(nodes.map(({ id }) => id));
      const model = createTimeline({ nodes, edges: states.edges.filter(({ source, target }) =>
        ids.has(source) && ids.has(target)) }, singleLane ? { ...statesOptions,
        lanes: { order: ["germany"], of: statesOptions.lanes.of } } : statesOptions);
      if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
      const domain = { start: day(start), end: day(end) };
      // The overview mock includes empty years outside the record extent. Add
      // camera padding for capture, not synthetic nodes or dates.
      const extent = model.value.extent;
      const timeline = { ...model.value, extent: { start: Math.min(extent.start, domain.start),
        end: Math.max(extent.end, domain.end) } };
      const host = document.createElement("div");
      host.id = "framework-probe";
      document.body.prepend(host);
      window.levelChanges = [];
      const viewChanges = [];
      let redirect;
      window.probe = mountTimeline(host, timeline, {
        name: "WWII calendar framework", theme, density: "compact",
        nodeLabel: (node) => node.label,
        laneTitle: (id) => statesLanes.find((lane) => lane.id === id)?.title,
        initialView: { ...resetTimelineView(timeline), domain, orientation },
        presentationData: {
          ...statesPresentation,
          relationshipPhrase: (edge) => edge.phrase,
          ...(mock === "m4" || mock === "m6" ? {
            ...(mock === "m4" ? { events: war.nodes.map((node) =>
              ({ id: node.id, label: node.label, placement: node.at })) } : {}),
            contextPeriods: [{ label: "Second World War",
              start: { value: "1939-09-01" }, end: { value: "1945-09-02" } }],
          } : {}),
        },
        onLevelChange: (change) => {
          window.levelChanges.push(change);
          if (redirect) {
            const domain = redirect;
            redirect = undefined;
            window.probe.setView({ ...window.probe.getView(), domain });
          }
        },
        onViewChange: (view) => viewChanges.push(view),
      });
      window.redirectOnNextLevelChange = (domain) => {
        viewChanges.length = 0;
        redirect = domain;
        return viewChanges;
      };
      return window.probe.getView().domain;
    }, { mock, theme, start, end, orientation, singleLane: mock === "m14" });
    const day = (date) => Date.parse(date) / 86_400_000;
    assert.deepEqual(domain, { start: day(start), end: day(end) });
    const root = page.getByRole("region", { name: "WWII calendar framework" });
    const key = root.locator(".gt-calendar-help");
    assert.equal(await root.getAttribute("data-theme"), theme);
    assert.equal(await key.getAttribute("data-level"), expected);
    assert.deepEqual(await page.evaluate(() => window.levelChanges), []);
    const fontSizes = await root.evaluate((element) => Array.from(
      element.querySelectorAll(".gt-date, .gt-label, .gt-edge-label, .gt-event-label, .gt-period-label, .gt-calendar-help span"),
      (label) => Number.parseFloat(getComputedStyle(label).fontSize)));
    assert.ok(fontSizes.length && Math.min(...fontSizes) >= 12, `${mock}: ${Math.min(...fontSizes)}px`);
    if (mock === "m4") {
      assert.equal(await root.locator(".gt-event-label").count(), 11);
      assert.match(await key.locator(".gt-key-period").textContent(), /Shaded period/);
      assert.equal(await root.locator(".gt-event-heading").textContent(), "Events");
      const headings = await root.locator(".gt-viewport").evaluate((plot) => {
        const origin = plot.querySelector(".gt-surface svg > g").getScreenCTM().e;
        return [...plot.querySelectorAll(".gt-event-heading, .gt-lane-title")].map((node) => {
          const box = node.getBoundingClientRect();
          return { left: box.left, right: box.right, origin,
            clipped: node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1 };
        });
      });
      assert.ok(headings.length > 1 && headings.every((heading) => !heading.clipped &&
        heading.right <= heading.origin && Math.abs(heading.left - headings[0].left) < 1));
      const occupation = root.locator('.gt-edge-label[data-gt-action*="nazi>zone-us"][data-gt-action*="nazi>zone-su"], .gt-route-overflow button[data-gt-action*="nazi>zone-us"][data-gt-action*="nazi>zone-su"]');
      assert.match(await occupation.textContent(), /Jun 1945/);
      assert.match(await occupation.getAttribute("aria-label"), /1945-06-05/);
    }
    if (mock === "m6") {
      assert.ok(await root.locator(".gt-phone-strip .gt-period-band").count() > 0);
      assert.match(await key.locator(".gt-key-period").textContent(), /Second World War/);
    }
    for (const [entry, selector] of [
      ["group", ".gt-labels .gt-group-label:not(.gt-overview-label)"], ["uncertain", ".gt-surface .gt-window.gt-dashed"],
      ["structural", ".gt-surface .gt-structural"], ["reference", ".gt-surface .gt-reference"],
    ]) {
      assert.equal(Boolean(await key.locator(`.gt-key-${entry}`).count()), Boolean(await root.locator(selector).count()));
    }
    if (mock === "m14") {
      const card = root.locator('.gt-node-label[data-gt-action*="gdr"]');
      assert.match(await card.textContent(), /^East Germany/);
      assert.match(await card.getAttribute("aria-label"), /^East Germany \(German Democratic Republic\)\. 1949-10-07/);
      await root.locator(".gt-transition").filter({ hasText: "occupied as" }).first().waitFor();
      // V: one shared card column, thin tracks, upright text and leaders from true start dates at one scale.
      assert.equal(await root.getAttribute("data-columns"), "");
      assert.deepEqual((await labelOverlaps(root)).overlaps, []);
      const geometry = await root.evaluate((node) => {
        const starts = Object.fromEntries([...node.querySelectorAll(".gt-anchor[data-node]")]
          .map((dot) => [dot.dataset.node, Number(dot.getAttribute("cy"))]));
        const leaders = Object.fromEntries([...node.querySelectorAll(".gt-column-leader[data-node]")]
          .map((path) => [path.dataset.node, Number(path.getAttribute("d").split(/[ MH]/).filter(Boolean)[1])]));
        const cards = [...node.querySelectorAll(".gt-labels :is(.gt-dated-card, .gt-group-stack)")].map((card) => {
          const box = card.getBoundingClientRect();
          return { left: Math.round(box.left), mode: getComputedStyle(card).writingMode };
        });
        return { starts, leaders, cards };
      });
      const day = (date) => Date.parse(date) / 86_400_000;
      const { starts, leaders, cards } = geometry;
      const scale = (starts.gdr - starts.nazi) / (day("1949-10-07") - day("1933-01-30"));
      assert.ok(scale > 0);
      assert.ok(Math.abs(starts.frg - starts.nazi - scale * (day("1949-05-23") - day("1933-01-30"))) < .5);
      for (const id of ["nazi", "frg", "gdr"]) assert.ok(Math.abs(leaders[id] - starts[id]) < .5, id);
      assert.equal(new Set(cards.map(({ left }) => left)).size, 1);
      assert.ok(cards.every(({ mode }) => mode === "horizontal-tb"));
    }
    if (expected === "overview" && mock !== "m6") {
      const era = root.locator('.gt-overview-label.gt-group-label').filter({ hasText: "Allied occupation of Germany" });
      assert.match(await era.innerText(), /6 entries.*1945.*1949/s);
      assert.equal(await root.locator(".gt-overview-tick").count(),
        statesPresentation.curatedGroups.reduce((sum, group) => sum + group.members.length, 0));
      const arrows = root.locator(".gt-overview-arrow");
      assert.equal(await arrows.count(), 3);
      const stubs = root.locator(".gt-overview-event").filter({ hasText: "Munich Agreement" });
      assert.match(await stubs.innerText(), /1938.*Nazi Germany/);
      assert.deepEqual(JSON.parse(await stubs.getAttribute("data-gt-action")), ["edge", "cs-first>nazi"]);
      assert.match(await stubs.getAttribute("aria-label"), /1938-10-01/);
      assert.deepEqual((await labelOverlaps(root)).overlaps, []);
      assert.ok(await root.locator(".gt-overview-secondary").count());
    }
    if (mock === "m6") {
      const plot = root.locator(".gt-viewport");
      const strips = plot.locator(".gt-phone-strip");
      assert.equal(await strips.count(), 10);
      const first = strips.first();
      const era = statesPresentation.curatedGroups[0];
      const members = era.members.map((id) => states.nodes.find((node) => node.id === id));
      const mark = first.locator(".gt-overview-era");
      const band = await mark.evaluate((node) => ({
        start: Number(node.getAttribute("x")) / node.ownerSVGElement.clientWidth,
        end: (Number(node.getAttribute("x")) + Number(node.getAttribute("width"))) / node.ownerSVGElement.clientWidth,
      }));
      const days = domain.end - domain.start;
      const a = Math.min(...members.map((node) => day(node.at.start.value)));
      const b = Math.max(...members.map((node) => day(node.at.end.date.value)));
      assert.ok(Math.abs(band.start - (a - domain.start) / days) < 1e-8);
      assert.ok(Math.abs(band.end - (b - domain.start) / days) < 1e-8);
      const ticks = await first.locator(".gt-overview-tick").evaluateAll(nodes =>
        nodes.map(node => Number(node.getAttribute("x1")) / node.ownerSVGElement.clientWidth));
      assert.equal(ticks.length, members.length);
      for (const { at } of members) {
        assert.ok(ticks.some(x => Math.abs(x - (day(at.start.value) - domain.start) / days) < 1e-8));
      }
      const row = (id) => plot.locator(`[data-gt-action='${JSON.stringify(["node", id])}']`);
      const empire = row("de-empire");
      const weimar = row("weimar");
      const roles = {
        gdr: "Parallel body", "zone-us": "occupation administration", "zone-uk": "occupation administration",
        "zone-fr": "occupation administration", "zone-su": "occupation administration",
        usamgik: "southern occupation government", sca: "northern occupation administration",
        "free-france": "in exile",
      };
      for (const [id, role] of Object.entries(roles)) {
        const accessible = await row(id).getAttribute("aria-label");
        assert.match(accessible, /\d{4}-\d{2}-\d{2}/);
        assert.ok(accessible.endsWith(`. ${role}`), accessible);
        assert.equal(await row(id).evaluate((node) => node.hasAttribute("data-parallel")), true);
        assert.equal((await row(id).locator(".gt-phone-context").innerText()).trim(), `· ${role}`);
      }
      assert.match(await row("gdr").getAttribute("aria-label"), /1949-10-07 to 1990-10-03/);
      assert.equal(await row("rtrp").evaluate((node) => node.hasAttribute("data-parallel")), false);
      assert.equal(await row("rtrp").locator(".gt-phone-context").count(), 0);
      await empire.focus();
      await page.keyboard.press("Tab");
      assert.equal(await weimar.evaluate((node) => node === document.activeElement), true);
      const member = row("zone-us");
      const eraRow = plot.getByRole("button", { name: /^Named era: Allied occupation of Germany/ });
      await eraRow.focus();
      await page.keyboard.press("Tab");
      assert.equal(await member.evaluate((node) => node === document.activeElement), true);
      await eraRow.focus();
      await page.keyboard.press("ArrowDown");
      const preview = root.getByRole("region", { name: /^Timeline preview: Allied occupation of Germany$/ });
      const firstPreviewMember = preview.getByRole("button", { name: /^Show: American occupation zone/ });
      assert.equal(await firstPreviewMember.evaluate((node) => node === document.activeElement), true);
      await page.keyboard.press("Shift+Tab");
      assert.equal(await eraRow.evaluate((node) => node === document.activeElement), true);
      await page.keyboard.press("ArrowDown");
      assert.equal(await firstPreviewMember.evaluate((node) => node === document.activeElement), true);
      await page.keyboard.press("Escape");
      assert.equal(await eraRow.evaluate((node) => node === document.activeElement), true);
      assert.equal(await preview.isVisible(), false);
      await member.focus();
      await page.keyboard.press("Enter");
      const selected = await viewOf(page);
      assert.deepEqual(selected.domain, domain);
      assert.deepEqual(selected.selection, { kind: "node", id: "zone-us" });
      await root.getByRole("button", { name: "Reveal on timeline" }).click();
      await nextFrame(page);
      assert.equal(await member.evaluate((node) => node === document.activeElement), true);
      await plot.getByRole("button", { name: /^Named era: Free French/ }).hover();
      assert.equal(await root.locator(".gt-preview").isVisible(), false);
      await root.getByRole("button", { name: "Close details" }).click();
      await nextFrame(page);
      assert.equal(await member.evaluate((node) => node === document.activeElement), true);
      await page.evaluate(() => {
        document.activeElement.blur();
        window.scrollTo(0, 0);
      });
    }
    if (mock === "m2" || mock === "m3") {
      const expectedIds = states.nodes.filter(({ at }) =>
        Date.parse(at.start.value) / 86_400_000 < domain.end &&
        (at.end.kind === "ongoing" || Date.parse((at.end.date ?? at.start).value) / 86_400_000 + 1 > domain.start))
        .map(({ id }) => id).sort();
      const cards = root.locator(".gt-labels .gt-dated-card");
      const actual = await cards.evaluateAll((elements) => elements.map((card) => ({
        id: JSON.parse(card.dataset.gtAction)[1], label: card.innerText,
        clipped: card.scrollWidth > card.clientWidth + 1 || card.scrollHeight > card.clientHeight + 1,
      })));
      const stacks = root.locator(".gt-labels .gt-group-stack");
      const folded = await stacks.evaluateAll((buttons) =>
        buttons.flatMap(button => JSON.parse(button.dataset.gtAction)[1]));
      assert.deepEqual(actual.map(({ id }) => id).concat(folded).sort(), expectedIds);
      if (mock === "m2") {
        const occupation = stacks.filter({ hasText: "Allied occupation of Germany" });
        assert.match(await occupation.innerText(), /American occupation zone/);
        assert.match(await occupation.innerText(), /6 members.*1945.*1949/s);
      } else {
        const heading = root.locator(".gt-labels .gt-group-heading").filter({ hasText: "Allied occupation of Germany" });
        assert.match(await heading.innerText(), /6 members/);
        const contained = await root.locator("rect.gt-group-region").evaluateAll(regions => regions.map(region => {
          const box = region.getBoundingClientRect();
          return [...region.closest(".gt-surface").querySelectorAll(".gt-dated-card")].filter(card => {
            const r = card.getBoundingClientRect();
            return r.x >= box.x - 1 && r.right <= box.right + 1 && r.y >= box.y && r.bottom <= box.bottom;
          }).map(card => JSON.parse(card.dataset.gtAction)[1]).sort();
        }));
        assert.ok(contained.some(ids => JSON.stringify(ids) === JSON.stringify(
          ["bizone", "trizone", "zone-fr", "zone-su", "zone-uk", "zone-us"])));
      }
      assert.ok(actual.every(({ label, clipped }) => !clipped && /\d{4}-\d{2}-\d{2}/.test(label)));
      assert.deepEqual((await labelOverlaps(root)).overlaps, []);
      assert.match(await root.locator(".gt-context-card").first().innerText(), /Since \d{4}/);
      const exile = root.locator('.gt-parallel-card[data-gt-action*="pl-exile"]');
      assert.match(await exile.innerText(), /in exile/);
      assert.ok(await root.locator(".gt-hollow-duration").count() > 0);
      assert.ok(await key.locator(".gt-key-parallel").count());
      const start = Date.UTC(1945, 5, 5) / 86_400_000;
      const span = domain.end - domain.start;
      const starts = await root.locator(".gt-surface .gt-anchor").evaluateAll((dots) =>
        dots.map((dot) => Number(dot.getAttribute("cx")) / (Number(dot.ownerSVGElement.getAttribute("width")) - 32)));
      if (mock === "m3") {
        assert.ok(starts.filter((x) => Math.abs(x - (start - domain.start) / span) < 1e-8).length >= 4);
        await exile.focus();
        await page.keyboard.press("Enter");
        assert.deepEqual((await viewOf(page)).selection, { kind: "node", id: "pl-exile" });
        await exile.focus();
        await page.evaluate(() => {
          const view = window.probe.getView();
          window.probe.setView({ ...view, domain: { start: view.domain.start + 1, end: view.domain.end + 1 } });
        });
        await nextFrame(page);
        assert.equal(await exile.getAttribute("aria-pressed"), "true");
        assert.equal(await focusedMark(page, "#framework-probe"), '["node","pl-exile"]');
        await page.evaluate(({ start, end }) => {
          const view = window.probe.getView();
          window.probe.setView({ ...view, domain: { start, end }, selection: null });
          document.activeElement?.blur();
          window.scrollTo(0, 0);
        }, domain);
      }
    }
    if (screenshots) await page.screenshot({ path: join(screenshots, `framework-${mock}.png`),
      fullPage: mock === "m2" || mock === "m3" || mock === "m4" || mock === "m6" });

    if (mock === "m4") {
      await page.evaluate(() => {
        const view = window.probe.getView();
        window.probe.setView({ ...view, domain: {
          start: Date.parse("1941-01-01") / 86_400_000, end: Date.parse("1944-12-01") / 86_400_000,
        } });
      });
      await nextFrame(page);
      const position = await root.locator(".gt-viewport").evaluate((plot) => {
        const svg = plot.querySelector(".gt-surface svg");
        const origin = svg.querySelector("g").getScreenCTM().e;
        return { x: origin + (svg.getBoundingClientRect().right - 16 - origin) * .4,
          y: plot.getBoundingClientRect().top + 50 };
      });
      const atPointer = () => root.locator(".gt-viewport").evaluate((plot, x) => {
        const svg = plot.querySelector(".gt-surface svg");
        const origin = svg.querySelector("g").getScreenCTM().e;
        const { start, end } = window.probe.getView().domain;
        return start + (x - origin) / (svg.getBoundingClientRect().right - 16 - origin) * (end - start);
      }, position.x);
      let anchor = await atPointer();
      for (const [deltaY, expectedLevel] of [[100, "years"], [-140, "months"]]) {
        await root.locator(".gt-surface").dispatchEvent("wheel", {
          bubbles: true, cancelable: true, ctrlKey: true, deltaY, clientX: position.x, clientY: position.y,
        });
        await nextFrame(page);
        assert.equal(await page.evaluate(() => window.probe.getLevel()), expectedLevel);
        const nextAnchor = await atPointer();
        assert.ok(Math.abs(nextAnchor - anchor) < 1, `${expectedLevel}: ${nextAnchor - anchor} days`);
        anchor = nextAnchor;
      }
    }

    if (mock === "m2") {
      const badge = root.locator('.gt-edge-label[data-gt-action*="nazi>zone-us"]');
      const copy = root.locator('.gt-preview [data-gt-preview-key="copy"]');
      const changeFanout = async (mode) => {
        const { createTimeline } = await import("/dist/timeline.js");
        const { states, statesOptions } = await import("/demo/ww2-fixtures.mjs");
        const edges = mode === "split" ? states.edges.map(edge => edge.id === "nazi>zone-fr"
          ? { ...edge, phrase: "came under French occupation as" } : edge) : mode === "remove"
          ? states.edges.filter(edge => edge.id !== "nazi>zone-fr") : states.edges;
        const model = createTimeline({ ...states, edges }, statesOptions);
        if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
        window.probe.update(model.value);
      };
      await badge.focus();
      await copy.focus();
      await page.evaluate(changeFanout, "split");
      await nextFrame(page);
      assert.equal(await root.locator(`button[data-gt-action='["edge","nazi>zone-fr"]']`)
        .and(root.locator(".gt-labels button, .gt-route-overflow button")).count(), 1);
      assert.ok(await root.locator(".gt-preview").isHidden());
      await page.evaluate(changeFanout, "restore");
      await nextFrame(page);
      await badge.focus();
      await copy.focus();
      await page.evaluate(changeFanout, "remove");
      await nextFrame(page);
      assert.equal(await root.locator(".gt-preview li").count(), 3);
      assert.ok(await copy.evaluate(button => button === document.activeElement));
    }

    if (mock === "m3") {
      await page.evaluate(() => window.probe.setView({ ...window.probe.getView(), domain: {
        start: Date.UTC(1945, 6, 1) / 86_400_000, end: Date.UTC(1945, 7, 1) / 86_400_000,
      } }));
      await nextFrame(page);
      assert.equal(await key.getAttribute("data-level"), "months");
      for (const id of ["at-second", "at-occupied"]) {
        assert.equal(await root.locator(`.gt-node-label[data-gt-action='["node","${id}"]']`).count(), 1);
      }
      const curve = root.locator('.gt-calendar-route[data-route-ids*="at-second>at-occupied"] path.gt-route[d*=" C "]');
      assert.ok(await curve.evaluate(path => path.getTotalLength() > 0));
    }

    if (mock === "m1") {
      const ordinary = root.locator('.gt-transition button[data-gt-action*="weimar>nazi"]');
      await ordinary.focus();
      await page.keyboard.press("Enter");
      await root.getByRole("button", { name: "Reveal on timeline" }).focus();
      await page.keyboard.press("Enter");
      await nextFrame(page);
      assert.deepEqual(await page.evaluate(() => JSON.parse(document.activeElement.dataset.gtAction)),
        ["edge", "weimar>nazi"]);
    }
    if (mock === "m12") {
      await page.evaluate(() => {
        const day = (year) => Date.UTC(year, 0, 1) / 86_400_000;
        const set = (start, end) => window.probe.setView({ ...window.probe.getView(),
          domain: { start: day(start), end: day(end) } });
        set(1905, 1962); // 57-year span crosses into decades.
        set(1901, 1964); // 63 years is still decades.
        set(1890, 1964); // 74 years crosses back out.
      });
      await nextFrame(page);
      assert.equal(await key.getAttribute("data-level"), "overview");
      assert.deepEqual(await page.evaluate(() => window.levelChanges.map(({ previousLevel, level }) =>
        [previousLevel, level])), [["overview", "decades"], ["decades", "overview"]]);
      const redirected = await page.evaluate(() => {
        const day = (year) => Date.UTC(year, 0, 1) / 86_400_000;
        const viewChanges = window.redirectOnNextLevelChange({ start: day(1910), end: day(1965) });
        window.probe.setView({ ...window.probe.getView(), domain: { start: day(1905), end: day(1962) } });
        return { reported: viewChanges.map(({ domain }) => domain), actual: window.probe.getView().domain };
      });
      assert.deepEqual(redirected.reported, [redirected.actual]);
    }
  }
});

test("K: the presentation switch exposes its action and reports panel changes", async (t) => {
  const page = await pageFor(t, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await page.evaluate(async () => {
    const { createTimeline, resetTimelineView } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const { states, statesOptions } = await import("/demo/ww2-fixtures.mjs");
    const model = createTimeline(states, statesOptions);
    if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
    const host = document.createElement("div");
    document.querySelector("main").prepend(host);
    window.presentationChanges = [];
    window.probe = mountTimeline(host, model.value, {
      name: "Presentation probe", initialPresentation: "relationships", nodeLabel: (node) => node.label,
      initialView: { ...resetTimelineView(model.value), selection: { kind: "node", id: "de-empire" } },
      onPresentationChange: (presentation) => {
        window.presentationChanges.push([presentation, window.probe.presentation()]);
        if (window.resetOnPresentationChange) window.probe.reset();
      },
    });
  });
  const root = page.getByRole("region", { name: "Presentation probe" });
  const control = root.locator(".gt-presentation-switch");
  const state = () => page.evaluate(() => [window.probe.presentation(), window.presentationChanges]);
  const icon = () => control.locator('svg[aria-hidden="true"] path').getAttribute("d");
  const assertAction = async (label) => {
    assert.equal(await control.getAttribute("title"), label);
    assert.ok(await root.getByRole("button", { name: label, exact: true }).isVisible());
  };
  await assertAction("Show calendar timeline");
  const calendarIcon = await icon();
  assert.ok(calendarIcon);
  const { width, height } = await control.boundingBox();
  assert.ok(width >= 44 && height >= 44, `switch target: ${width} x ${height}`);
  assert.deepEqual(await state(), ["relationships", []]);

  await control.press("Enter");
  await assertAction("Explore relationships");
  assert.notEqual(await icon(), calendarIcon);
  assert.ok(await root.locator(".gt-calendar").isVisible());
  await control.tap();
  await assertAction("Show calendar timeline");
  assert.ok(await root.locator(".gt-relationships").isVisible());
  await page.evaluate(() => { window.resetOnPresentationChange = true; });
  await root.getByRole("button", { name: "Reveal on timeline", exact: true }).click();
  assert.deepEqual(await state(), ["calendar", [
    ["calendar", "calendar"], ["relationships", "relationships"], ["calendar", "calendar"],
  ]]);
  assert.equal((await viewOf(page)).selection, null);
});

test("K: dense relationship-first cards retain endpoints, types and dates across calendar zoom", async (t) => {
  const page = await pageFor(t);
  const records = await page.evaluate(async () => {
    const { createTimeline } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const { lifespanRegistry, lifespanOptions } = await import("/demo/dense-fixtures.mjs");
    const nodes = [...lifespanRegistry.nodes,
      { id: "undated", kind: "house", label: "Unrecorded Station", lane: "quill" }];
    const edges = [...lifespanRegistry.edges,
      { id: "exchange", source: "lamp-1", target: "quill-0", kind: "influence", label: "Shared training" },
      { id: "correspondence", source: "lamp-1", target: "quill-0", kind: "influence", label: "Exchanged letters" },
      { id: "handover", source: "quill-0", target: "undated", kind: "split", label: "Handed over operations" }];
    const model = createTimeline({ nodes, edges }, lifespanOptions);
    if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
    const host = document.createElement("div");
    host.id = "relationship-probe";
    host.style.maxWidth = "1000px";
    host.style.setProperty("--gt-height", "600px");
    document.querySelector("main").prepend(host);
    window.probe = mountTimeline(host, model.value, {
      name: "Guild relationships", initialPresentation: "relationships", density: "compact",
      nodeLabel: (record) => record.label, edgeLabel: (edge) => edge.label ?? edge.kind,
    });
    const label = (id) => nodes.find((record) => record.id === id).label;
    return { center: label("quill-0"), other: label("lamp-1"), count: nodes.length };
  });
  const root = page.getByRole("region", { name: "Guild relationships" });
  const relationships = root.locator(".gt-relationships");
  const screenshots = process.env.GRAPHITI_TIMELINE_SCREENSHOTS;
  assert.equal(await root.locator(".gt-viewport").isVisible(), false);
  assert.equal(await relationships.getByRole("combobox").locator("option").count(), records.count);
  await relationships.getByRole("heading", { name: records.center, exact: true }).waitFor();
  await relationships.getByText("1009 to ongoing", { exact: true }).waitFor();
  const incoming = relationships.locator("section").filter({ hasText: "Incoming relationships" });
  assert.equal(await incoming.getByRole("button", { name: new RegExp(`^Explore ${records.other}`) }).count(), 2);
  const exchange = incoming.getByRole("button", { name: /Shared training.*Non-structural link/ });
  assert.equal(await exchange.textContent(), "Shared training");
  await relationships.getByText("Date not supplied", { exact: true }).waitFor();
  const wires = relationships.locator(".gt-relationship-wires");
  await wires.locator("path").first().waitFor();
  assert.equal(await wires.locator("path").count(), 10);
  assert.ok(await wires.evaluate((svg) => {
    const path = svg.querySelector("path");
    const graph = svg.parentElement;
    const startCard = graph.querySelector(".gt-incoming li > button").getBoundingClientRect();
    const focusCard = graph.querySelector(".gt-relationship-focus").getBoundingClientRect();
    const start = path.getPointAtLength(0);
    const end = path.getPointAtLength(path.getTotalLength());
    const { left } = svg.getBoundingClientRect();
    return path.getAttribute("d").includes(" C ") &&
      Math.abs(left + start.x - startCard.right) < 1 && Math.abs(left + end.x - focusCard.left) < 1;
  }));
  if (screenshots) await root.screenshot({ path: join(screenshots, "relationship-dense.png") });

  await exchange.click();
  const detail = root.locator(".gt-inspector");
  await detail.getByText(`${records.other} → ${records.center}`, { exact: true }).waitFor();
  assert.deepEqual((await viewOf(page)).selection, { kind: "edge", id: "exchange" });
  await detail.getByRole("button", { name: "Close details" }).click();
  assert.equal(await exchange.evaluate((button) => document.activeElement === button), true);

  await relationships.getByRole("button", { name: /Explore Unrecorded Station/ }).click();
  await relationships.getByRole("heading", { name: "Unrecorded Station" }).waitFor();
  await relationships.getByRole("button", { name: new RegExp(`Explore ${records.center}`) }).click();
  const before = await viewOf(page);
  await root.getByRole("button", { name: "Show calendar timeline" }).click();
  await root.locator(".gt-edge-label-text").first().waitFor();
  assert.match(await root.locator(".gt-edge-label").first().textContent(), /split|merge|influence|Shared training/i);
  await root.getByRole("button", { name: "Zoom in" }).click();
  await nextFrame(page);
  const zoomed = await viewOf(page);
  assert.ok(span(zoomed.domain) < span(before.domain));
  assert.deepEqual(zoomed.selection, before.selection);
  if (screenshots) await root.screenshot({ path: join(screenshots, "relationship-calendar-zoom.png") });
  await root.getByRole("button", { name: "Explore relationships" }).click();
  await relationships.getByRole("heading", { name: records.center, exact: true }).waitFor();
  assert.deepEqual(await viewOf(page), zoomed);
  await page.setViewportSize({ width: 360, height: 760 });
  await nextFrame(page);
  assert.equal(await wires.isVisible(), false);
  await relationships.getByRole("button", { name: /Shared training/ }).waitFor();
  assert.equal(await relationships.evaluate((element) => element.scrollWidth > element.clientWidth), false);
  if (screenshots) await root.screenshot({ path: join(screenshots, "relationship-narrow.png") });
});

test("D/E/H: anchored wheel, label drag without selection, resize/orientation, and isolated teardown", async (t) => {
  const page = await pageFor(t);
  const plot = await mountProbe(page);
  const untouched = await page.locator("#long-view output").textContent();
  const start = await viewOf(page);
  const box = await geometry(plot);
  const cursor = Math.round(box.x + .35 * box.width);
  const fraction = (cursor - box.x) / box.width;
  await page.mouse.move(cursor, box.y + 8);
  await page.mouse.wheel(0, -240);
  await page.waitForFunction((original) => window.probe.getView().domain.start > original, start.domain.start);
  const zoomed = await viewOf(page);
  assert.ok(span(zoomed.domain) < span(start.domain));
  assert.ok(Math.abs(dayAt(zoomed.domain, fraction) - dayAt(start.domain, fraction)) < 1e-8);

  const root = page.locator("#probe");
  const background = await geometry(plot);
  const dragX = background.x + background.width * .65;
  await page.mouse.move(dragX, background.y + 8);
  await page.mouse.down();
  await page.mouse.move(dragX - 34, background.y + 8, { steps: 4 });
  await page.mouse.up();
  assert.ok((await viewOf(page)).domain.start > zoomed.domain.start);
  const label = root.locator(".gt-node-label").first();
  await label.scrollIntoViewIfNeeded();
  const mark = await label.boundingBox();
  assert.ok(mark);
  await page.mouse.move(mark.x + mark.width / 2, mark.y + mark.height / 2);
  await page.mouse.down();
  await page.mouse.move(mark.x + mark.width / 2 - 24, mark.y + mark.height / 2, { steps: 3 });
  await page.mouse.up();
  const moved = await viewOf(page);
  assert.equal(moved.selection, null);
  assert.ok(moved.domain.start > zoomed.domain.start);
  assert.equal(await root.locator(".gt-inspector").isVisible(), false);

  await page.evaluate(() => {
    const view = window.probe.getView();
    window.probe.setView({ ...view, selection: { kind: "node", id: "notebook" } });
  });
  await root.getByRole("button", { name: "Switch timeline orientation" }).click();
  await page.setViewportSize({ width: 720, height: 410 });
  await nextFrame(page);
  const reoriented = await viewOf(page);
  assert.equal(reoriented.orientation, "vertical");
  assert.deepEqual(reoriented.domain, moved.domain);
  assert.deepEqual(reoriented.selection, { kind: "node", id: "notebook" });
  assert.equal(await page.locator("#long-view output").textContent(), untouched);
  await page.evaluate(async () => {
    const { createTimeline } = await import("/dist/timeline.js");
    const result = createTimeline({ nodes: [], edges: [] }, { placementOf: () => undefined, isStructural: () => false });
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    window.probe.update(result.value);
  });
  assert.equal((await viewOf(page)).selection, null);
  assert.deepEqual((await viewOf(page)).domain, moved.domain);
  await root.getByText("No dated entries").waitFor();
  await page.evaluate(() => window.probe.destroy());
  assert.equal(await root.locator(".graphiti-timeline").count(), 0);
  await page.locator("#long-view").getByRole("button", { name: "Zoom in" }).click();
  await page.waitForFunction((before) => document.querySelector("#long-view output").textContent !== before, untouched);
});

test("B/C/F/G: measured grouping, keyboard details and focus return, internal edge and full unplaced labels", async (t) => {
  const page = await pageFor(t);
  const root = page.locator("#station-log");
  const group = root.locator(".gt-group-label").last();
  const details = root.locator(".gt-inspector");
  const groupName = await group.getAttribute("aria-label");
  assert.match(groupName, /Group: (?!\d+ entries).+ \+ \d+ more/);
  const groupMark = await group.getAttribute("data-gt-action");
  await group.focus();
  await page.keyboard.press("Enter");
  assert.equal(await details.locator("h3").evaluate((h) => h === document.activeElement), true);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.keyboard.press("Escape");
  assert.equal(await focusedMark(page, "#station-log"), groupMark);
  // Whole-pixel scrolling can leave a fractionally positioned label up to 1px past an edge.
  const focusBox = await page.evaluate(() => {
    const b = document.activeElement;
    const box = b.getBoundingClientRect();
    const plot = b.closest(".gt-viewport").getBoundingClientRect();
    return { top: box.top, bottom: box.bottom, plotTop: plot.top, plotBottom: plot.bottom, height: window.innerHeight };
  });
  assert.ok(focusBox.top >= Math.max(0, focusBox.plotTop) - 1
    && focusBox.bottom <= Math.min(focusBox.height, focusBox.plotBottom) + 1, JSON.stringify(focusBox));
  await page.keyboard.press("Enter");
  await details.getByRole("button", { name: longNodeName, exact: true }).waitFor();
  await details.getByRole("button", { name: /Tide log opened.*Index of remote.*references/ }).click();
  await details.getByText("logs-index", { exact: true }).waitFor();
  await details.getByRole("button", { name: "Reveal on timeline" }).click();
  await nextFrame(page);
  assert.equal(await focusedMark(page, "#station-log"), groupMark);
  await details.getByRole("button", { name: "Close details" }).click();
  assert.equal(await focusedMark(page, "#station-log"), groupMark);
  // Clearing the selection repaints every label; focus must stay on the original mark.
  await nextFrame(page);
  assert.equal(await focusedMark(page, "#station-log"), groupMark);

  const oldRange = await root.locator("output").textContent();
  await group.focus();
  await page.keyboard.press("Shift+Equal");
  await page.waitForFunction((range) => document.querySelector("#station-log output").textContent !== range, oldRange);
  await root.getByRole("button", { name: "Fit timeline" }).click();
  await root.locator(".gt-catalogue summary").click();
  await root.getByRole("button", { name: /Undated field notebook\. Date not supplied/ }).click();
  await details.getByText("Date not supplied", { exact: true }).waitFor();
  await details.getByRole("button", { name: /Undated field notebook.*Atlas Field Program.*references/ }).click();
  await details.getByText("No plotted route: an endpoint is undated.", { exact: true }).waitFor();
  assert.equal(await details.getByRole("button", { name: "Reveal on timeline" }).count(), 0);
  const catalogueEntry = root.locator(".gt-catalogue").getByRole("button", { name: /^Shoal Observatory\./ });
  await catalogueEntry.focus();
  await page.keyboard.press("Enter");
  await details.getByRole("button", { name: "Reveal on timeline" }).focus();
  await page.keyboard.press("Enter");
  await nextFrame(page);
  await page.keyboard.press("Escape");
  assert.equal(await catalogueEntry.evaluate((button) => button === document.activeElement), true);

  const plot = await mountProbe(page);
  const base = (await viewOf(page)).domain;
  const mapNode = plot.getByRole("button", { name: "First coastwide signal map. 2010-08-11", exact: true });
  assert.equal(await mapNode.count(), 0);
  await page.evaluate(() => {
    const state = window.probe.getView();
    window.probe.setView({ ...state, domain: { start: 10000, end: state.domain.end } });
  });
  await nextFrame(page);
  await plot.getByRole("button", { name: /^Relay commissioned\./ }).waitFor();
  await mapNode.waitFor();
  await plot.getByRole("button", { name: /^Group:/ }).waitFor();
  const dates = await plot.locator(".gt-duration").evaluateAll((lines) => lines.map((line) =>
    Math.abs(Number(line.getAttribute("x2")) - Number(line.getAttribute("x1")))));
  assert.ok(base.start < 10000);
  assert.equal(dates.length, 0, "no known duration extends into the late window");
  await page.evaluate(() => window.probe.fit());
  await nextFrame(page);
  assert.equal(await mapNode.count(), 0);
  const lengths = await plot.locator(".gt-duration").evaluateAll((lines) => lines.map((line) =>
    Math.abs(Number(line.getAttribute("x2")) - Number(line.getAttribute("x1")))));
  assert.ok(lengths.some((n) => n > 200) && lengths.some((n) => n > 0 && n < 1));
  const windowLine = plot.locator(".gt-window.gt-dashed");
  const timeBounds = (line) => [line.getAttribute("x1"), line.getAttribute("x2")];
  const originalWindow = await windowLine.evaluate(timeBounds);
  await page.evaluate(async () => {
    const { createTimeline } = await import("/dist/timeline.js");
    const { stationLog, timelineOptions } = await import("/demo/fixtures.mjs");
    const nodes = stationLog.nodes.map((node) => node.id !== "survey" ? node : {
      ...node, at: { ...node.at, earliest: { ...node.at.earliest, approximate: true } },
    });
    const result = createTimeline({ nodes, edges: stationLog.edges }, timelineOptions);
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    window.probe.update(result.value);
  });
  await plot.getByText("Uncertain window; Earliest: Approximate · month precision; Latest: month precision",
    { exact: true }).waitFor();
  assert.deepEqual(await windowLine.evaluate(timeBounds), originalWindow);
});

test("E: Chromium touch pinch, one-finger continuation, cancellation and fresh tap", async (t) => {
  const page = await pageFor(t, { hasTouch: true, isMobile: true, viewport: { width: 390, height: 780 } });
  const plot = await mountProbe(page);
  const box = await geometry(plot);
  const cdp = await page.context().newCDPSession(page);
  const cx = Math.round(box.x + box.width / 2);
  const y = Math.round(box.y + 9);
  const finger = (id, x) => ({ id, x, y });
  const send = (type, ...touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  const initial = (await viewOf(page)).domain;
  await send("touchStart", finger(1, cx - 25));
  await send("touchStart", finger(2, cx + 25));
  await send("touchMove", finger(1, cx - 60), finger(2, cx + 60));
  await page.waitForFunction((width) => {
    const { start, end } = window.probe.getView().domain;
    return end - start < width * .85;
  }, span(initial));
  const pinched = (await viewOf(page)).domain;
  await send("touchEnd", finger(2, cx + 60));
  assert.deepEqual((await viewOf(page)).domain, pinched);
  await send("touchMove", finger(1, cx - 78));
  await page.waitForFunction((start) => window.probe.getView().domain.start > start, pinched.start);
  await send("touchCancel");
  const canceled = await viewOf(page);
  assert.equal(canceled.selection, null);
  assert.equal(await plot.locator(".is-panning").count(), 0);

  await page.evaluate(() => window.probe.fit());
  await nextFrame(page);
  await send("touchStart", finger(1, cx - 50));
  await send("touchStart", finger(2, cx + 50));
  await send("touchMove", finger(1, cx - 30), finger(2, cx + 50));
  await send("touchMove", finger(1, cx - 30), finger(2, cx + 70));
  await nextFrame(page);
  assert.equal(await plot.locator(".is-panning").count(), 1);
  assert.deepEqual((await viewOf(page)).domain, initial);
  await send("touchCancel");

  // With the right contact moving left, clamping the intermediate zoom would move the anchored day.
  await page.evaluate(({ start, end }) => {
    const view = window.probe.getView();
    const width = end - start;
    window.probe.setView({ ...view, domain: { start: start + .24 * width, end: start + .64 * width } });
  }, initial);
  await nextFrame(page);
  const x1 = Math.round(box.x + .55 * box.width);
  const x2 = Math.round(box.x + .95 * box.width);
  const x3 = Math.round(box.x + .75 * box.width);
  const previousFraction = ((x1 + x2) / 2 - box.x) / box.width;
  const nextFraction = ((x1 + x3) / 2 - box.x) / box.width;
  const beforeBoundaryZoom = (await viewOf(page)).domain;
  await send("touchStart", finger(1, x1));
  await send("touchStart", finger(2, x2));
  await send("touchMove", finger(1, x1), finger(2, x3));
  await page.waitForFunction((width) => {
    const { start, end } = window.probe.getView().domain;
    return end - start > width * 1.8;
  }, span(beforeBoundaryZoom));
  const boundaryZoom = (await viewOf(page)).domain;
  assert.ok(boundaryZoom.start > initial.start);
  assert.ok(Math.abs(dayAt(boundaryZoom, nextFraction) - dayAt(beforeBoundaryZoom, previousFraction)) < 1e-8);
  await send("touchCancel");
  await page.locator("#probe").getByRole("button", { name: "Fit timeline" }).tap();
  await nextFrame(page);
  await plot.locator(".gt-node-label").first().tap();
  assert.equal((await viewOf(page)).selection?.kind, "node");
});

test("G: desktop, short landscape and 320px portrait, dark mode and untruncated labels", async (t) => {
  const page = await pageFor(t, { colorScheme: "light" });
  await page.locator("#station-log .gt-labels").getByText(
    "Uncertain window; Earliest: month precision; Latest: month precision", { exact: true },
  ).waitFor();
  await page.locator("#long-view .gt-labels").getByText("year precision", { exact: true }).waitFor();
  await page.locator("#long-view .gt-labels").getByText("Approximate · year precision", { exact: true }).waitFor();
  for (const [width, height] of [[1280, 900], [667, 320], [320, 680]]) {
    await page.setViewportSize({ width, height });
    await nextFrame(page);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      `page overflows at ${width}x${height}`);
    assert.ok(await page.locator("#station-log .gt-viewport").evaluate((node) => node.clientHeight >= 130));
    assert.ok(await page.locator("#station-log .gt-label").evaluateAll((labels) =>
      labels.length > 0 && labels.every((button) => button.scrollWidth <= button.clientWidth + 1 &&
        button.scrollHeight <= button.clientHeight + 1)));
  }
  await page.getByRole("button", { name: "Dark theme" }).click();
  assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
  const station = page.locator("#station-log");
  const catalogue = station.locator(".gt-catalogue");
  await catalogue.locator("summary").click();
  await catalogue.getByRole("button", {
    name: longNodeName, exact: true,
  }).click();
  assert.equal(await station.locator(".gt-inspector h3").textContent(), longLabel);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth === window.innerWidth));
});

const labelOverlaps = (root) => root.evaluate((node) => {
  const rects = [...node.querySelectorAll(".gt-labels :is(.gt-label, .gt-lane-title, .gt-edge-label)")].map((e) => {
    const b = e.getBoundingClientRect();
    return { text: e.textContent, x: b.x, y: b.y, w: b.width, h: b.height };
  });

  const overlaps = [];
  for (const [i, a] of rects.entries()) {
    for (const b of rects.slice(i + 1)) {
      if (a.x < b.x + b.w - .5 && b.x < a.x + a.w - .5 && a.y < b.y + b.h - .5 && b.y < a.y + a.h - .5) {
        overlaps.push([a.text, b.text]);
      }
    }
  }
  return { count: rects.length, overlaps };
});

test("L: coarse-pointer landscape overview retains compact touch targets", async (t) => {
  const page = await pageFor(t, { hasTouch: true, isMobile: true, viewport: { width: 1024, height: 768 } });
  const root = page.locator("#states");
  await root.locator(".gt-lane-title").first().waitFor();
  assert.equal(await root.locator(".graphiti-timeline").getAttribute("data-level"), "overview");
  const boxes = await root.locator(".gt-labels .gt-label").evaluateAll(nodes =>
    nodes.map(n => [n.offsetWidth, n.offsetHeight]));
  assert.ok(boxes.length && boxes.every(([w, h]) => w >= 44 && h >= 44));
});

for (const [width, height] of [[1440, 900], [390, 844]]) {
  test(`L/M: WWII calendar names, dates and plotted relationships at ${width}x${height}`, async (t) => {
    const page = await pageFor(t, { viewport: { width, height }, hasTouch: width === 390 });
    for (const [id, data] of [["states", states], ["war", war]]) {
      const root = page.locator(`#${id}`);
      const plot = root.locator(".gt-viewport");
      const periods = id === "states" ? ["", "1936-01-01/1950-01-01", "1943-01-01/1946-01-01",
        "1945-04-01/1945-11-01", "1945-06-05/1945-06-06"] : ["", "1944-04-01/1945-10-01"];
      const switcher = root.getByRole("button", { name: "Switch timeline orientation" });
      for (const orientation of ["horizontal", "vertical"]) {
        // Narrow detail levels default to vertical; choosing an orientation explicitly keeps it.
        if (await plot.getAttribute("data-orientation") !== orientation) await switcher.click();
        else if (width < 600) {
          await switcher.click();
          await switcher.click();
        }
        for (const period of periods) {
          await page.locator(`#${id}-period`).selectOption(period);
          await nextFrame(page);
          const label = `${id} ${orientation} ${period || "fit"}`;
          const [start, end] = period.split("/");
          const [columns, level] = await root.locator(".graphiti-timeline").evaluate((node) =>
            [node.hasAttribute("data-columns"), node.dataset.level]);
          const shown = await root.locator(".gt-lane-picker button[aria-pressed=true]")
            .evaluateAll((buttons) => buttons.map((button) => button.dataset.lane));
          assert.equal(columns, orientation === "vertical" && level !== "overview", label);
          const laneOf = (id === "states" ? statesOptions : warOptions).lanes.of;
          const expected = data.nodes.filter((node) => {
            const { at } = node;
            const first = (at.date ?? at.start).value;
            const last = at.end?.date?.value ?? first;
            return (!columns || shown.includes(laneOf(node))) && (!period || first < end && (last >= start ||
              (columns || id === "states" && orientation === "horizontal") && at.end?.kind === "ongoing"));
          });
          const result = await plot.evaluate((node) => {
            const all = (selector) => [...node.querySelectorAll(selector)];
            const phone = node.closest("[data-phone-overview]") !== null;
            const timeScroll = node.hasAttribute("data-time-scroll");
            const cards = phone ? all(".gt-phone-row") : all(".gt-label, .gt-edge-label, .gt-lane-title");
            const frame = node.getBoundingClientRect();
            const surface = timeScroll ? node.querySelector(".gt-surface").getBoundingClientRect() : frame;
            return {
              orientation: node.dataset.orientation,
              phone,
              timeScroll,
              lanes: all(".gt-lane-title, .gt-phone-title").length,
              overflow: document.documentElement.scrollWidth > innerWidth ||
                (node.scrollWidth > node.clientWidth + 1) !== timeScroll || node.scrollHeight > node.clientHeight + 1,
              clipped: cards.filter((e) => {
                const rect = e.getBoundingClientRect();
                return !rect.width || !rect.height || rect.left < surface.left || rect.right > surface.right ||
                  rect.top < frame.top || rect.bottom > frame.bottom || e.scrollWidth > e.clientWidth + 1 ||
                  e.scrollHeight > e.clientHeight + 1 || getComputedStyle(e).writingMode !== "horizontal-tb";
              }).map((e) => e.innerText),
              entries: all(phone ? ".gt-phone-row:not([data-kind='edge'])" : ".gt-label")
                .map((e) => [...JSON.parse(e.dataset.gtAction), e.innerText]),
              badges: all(phone ? ".gt-phone-row[data-kind='edge']" : ".gt-edge-label").map((e) => e.innerText),
            };
          });
          assert.equal(result.orientation, orientation);
          assert.equal(result.timeScroll, width < 600 && orientation === "horizontal" && level !== "overview", label);
          assert.equal(result.overflow, false, label);
          assert.deepEqual(result.clipped, [], label);
          assert.deepEqual((await labelOverlaps(root)).overlaps, [], label);
          assert.equal(result.lanes, columns ? shown.length : id === "states" ? 10 : 5);
          const names = new Map(expected.map((node) => [node.id, node.label]));
          const individual = new Set();
          const represented = [];
          for (const [kind, key, text] of result.entries) {
            const members = kind === "node" ? [key] : key;
            if (!result.phone || kind === "node") represented.push(...members);
            if (kind === "node") individual.add(key);
            const named = (member) => names.has(member) && (text.includes(names.get(member)) ||
              (id === "states" && text.includes(statesPresentation.shortLabel({ id: member }) ?? "\0")));
            const curated = id === "states" && kind === "group" && statesPresentation.curatedGroups.find(g =>
              g.members.length === members.length && g.members.every(m => members.includes(m)) && text.includes(g.title));
            assert.ok(curated || members.some(named), `${label}: ${text}`);
            if (period && !curated) for (const member of members) assert.ok(named(member), `${label}: ${member}`);
            assert.match(text, /\d{4}/);
            assert.doesNotMatch(text, /^\s*\d+ entries\b/i);
          }
          assert.deepEqual(represented.sort(), [...names.keys()].sort(), label);
          const minimum = !period && !columns ? (id === "states" ? 25 : 20) :
            period.startsWith("1936") || !period ? Math.ceil(.8 * expected.length) : expected.length;
          assert.ok(individual.size >= minimum, `${label}: ${individual.size}/${expected.length}`);
          if (id === "states" && orientation === "vertical" && period === "1943-01-01/1946-01-01" && !result.phone &&
              names.has("at-second")) {
            const card = plot.locator(`.gt-node-label[data-gt-action='["node","at-second"]']`);
            assert.match(await card.innerText(), /Apr 1945 to ongoing/, label);
            assert.doesNotMatch(await card.innerText(), /1945-04-27/, label);
            assert.match(await card.getAttribute("aria-label"), /1945-04-27/, label);
          }
          for (const badge of result.badges) assert.doesNotMatch(badge, /^(?:Link|\d+(?: links?| × .+)?)$|↗/i);
          if (result.phone) {
            assert.equal(await plot.locator(".gt-phone-row").evaluateAll(rows => rows.every(row => {
              const box = row.getBoundingClientRect();
              return box.width >= 44 && box.height >= 44 && Number.parseFloat(getComputedStyle(row).fontSize) >= 12;
            })), true);
            const era = statesPresentation.curatedGroups[0];
            assert.deepEqual(result.entries.filter(([kind]) => kind === "group").map(([, members]) => JSON.stringify(members)).sort(),
              statesPresentation.curatedGroups.map(({ members }) => JSON.stringify([...members].sort())).sort());
            assert.equal(result.badges.length, statesPresentation.headlineRelationships.length);
            assert.ok(result.badges.some(text => /1938-03-13.*Anschluss.*Nazi Germany/s.test(text)));
            await plot.getByRole("button", { name: new RegExp(`^Named era: ${era.title}`) }).tap();
            const preview = await root.locator(".gt-preview").innerText();
            for (const id of era.members) {
              const member = names.get(id);
              assert.ok(preview.includes(member), member);
              assert.ok(preview.includes(data.nodes.find(node => node.id === id).at.start.value));
            }
            await root.getByRole("button", { name: "Close preview" }).click();
          } else if (id === "states" && !period) {
            const strip = await root.locator(".gt-stubs").innerText();
            for (const edge of states.edges.filter(({ source, target }) => target === "cfln" ||
              source === "gdr" || (source === "pl-exile" && target === "trjn") || target.startsWith("zone-"))) {
              for (const text of [names.get(edge.source), edge.phrase, names.get(edge.target), edge.date]) {
                assert.ok(strip.includes(text), `${label}: ${text}`);
              }
            }
          }
          if (period.startsWith("1945")) {
            for (const zone of ["us", "uk", "fr", "su"]) assert.ok(individual.has(`zone-${zone}`));
            const card = plot.locator('.gt-node-label[data-gt-action*="zone-us"]');
            await plot.focus();
            await card.focus();
            const preview = await root.locator(".gt-preview").innerText();
            for (const text of ["Nazi Germany", "American occupation zone", "occupied as", "1945-06-05"]) {
              assert.ok(preview.includes(text), `${label}: ${text}`);
            }
            await page.keyboard.press("Escape");
          }
        }
      }
    }
  });
}

test("V: explicit phone detail scrolls a proportional calendar at 390 and 320px", async (t) => {
  const page = await pageFor(t, { hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } },
    { showScrollbars: true });
  await page.addStyleTag({ content: ".gt-viewport[data-time-scroll]::-webkit-scrollbar { width: 14px; height: 14px; }" });
  const root = page.locator("#states");
  const plot = root.locator(".gt-viewport");
  const switcher = root.getByRole("button", { name: "Switch timeline orientation" });
  for (const [expected, period, minimum] of [
    ["months", "1944-05-01/1946-01-08", 1200],
    ["years", "1936-07-01/1950-08-08", 120],
    ["decades", "1905-01-01/1962-01-01", 40],
  ]) {
    await page.locator("#states-period").evaluate((select, value) => {
      const option = new Option("Phone comparison", value);
      select.add(option);
      select.value = value;
      select.dispatchEvent(new Event("change"));
      option.remove();
    }, period);
    await nextFrame(page);
    if (expected === "months") {
      assert.equal(await plot.getAttribute("data-orientation"), "vertical");
      await switcher.click();
    }
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await nextFrame(page);
      const [start, end] = period.split("/").map(Date.parse);
      const result = await plot.evaluate((node) => {
        const surface = node.querySelector(".gt-surface");
        const axis = node.parentElement.querySelector(".gt-axis");
        const box = surface.getBoundingClientRect();
        const dates = [...axis.querySelectorAll(".gt-date")];
        const labels = [...surface.querySelectorAll(".gt-labels :is(.gt-label, .gt-group-heading, .gt-lane-title, .gt-edge-label)")];
        return {
          level: node.closest(".graphiti-timeline").dataset.level,
          length: Number(surface.querySelector("svg").getAttribute("width")) - 32,
          client: node.clientWidth,
          scrollbar: node.offsetHeight - node.clientHeight - 2 * node.clientTop,
          laneOverflow: node.scrollHeight - node.clientHeight,
          page: document.documentElement.scrollWidth,
          dates: dates.map(e => [e.textContent, parseFloat(e.style.left) - 16]),
          small: [...labels, ...dates].filter(e => parseFloat(getComputedStyle(e).fontSize) < 12).length,
          clipped: labels.filter(e => {
            const rect = e.getBoundingClientRect();
            return rect.left < box.left - 1 || rect.right > box.right + 1 || rect.top < box.top - 1 ||
              rect.bottom > box.bottom + 1 || e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1;
          }).map(e => e.textContent),
        };
      });
      assert.equal(result.level, expected);
      assert.equal(result.page, width);
      assert.ok(result.scrollbar >= 14, "exercise a classic scrollbar that consumes plot space");
      assert.ok(result.laneOverflow <= 1, "bottom lanes stay visible above the scrollbar");
      assert.ok(result.length > result.client && result.length / ((end - start) / 31_556_952_000) >= minimum);
      assert.equal(result.small, 0);
      assert.deepEqual(result.clipped, []);
      assert.deepEqual((await labelOverlaps(root)).overlaps, []);
      assert.ok(result.dates.length >= 4);
      for (const [label, x] of result.dates) {
        const date = Date.parse(expected === "months" ? `1 ${label} UTC` : `${label}-01-01`);
        assert.ok(Math.abs(x - (date - start) / (end - start) * result.length) < .1, label);
      }
      await plot.evaluate((node) => { node.scrollLeft = node.scrollWidth; });
      await nextFrame(page);
      const [scroll, axisScroll, pageScroll] = await plot.evaluate((node) =>
        [node.scrollLeft, node.parentElement.querySelector(".gt-axis").scrollLeft, scrollX]);
      assert.ok(scroll > 150);
      assert.equal(axisScroll, scroll);
      assert.equal(pageScroll, 0);
      await plot.evaluate((node) => { node.scrollLeft = 0; });
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await plot.evaluate((node) => node.scrollIntoView({ block: "start" }));
  const box = await plot.boundingBox();
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, x) => cdp.send("Input.dispatchTouchEvent", { type,
    touchPoints: x === undefined ? [] : [{ x, y: box.y + 90 }] });
  await touch("touchStart", box.x + 250);
  for (const dx of [210, 160, 100]) await touch("touchMove", box.x + dx);
  await touch("touchEnd");
  await page.waitForFunction(() => document.querySelector("#states .gt-viewport").scrollLeft > 40);
  await plot.focus();
  await plot.evaluate((node) => { node.scrollLeft = 300; });
  await plot.press("ArrowRight");
  assert.ok((await plot.evaluate(node => node.scrollLeft)) > 340);
  await plot.press("Home");
  await nextFrame(page);
  assert.equal(await plot.getAttribute("data-time-scroll"), null);
  assert.equal(await root.locator(".graphiti-timeline").getAttribute("data-phone-overview"), "");
});

test("V: phone horizontal zoom and drag use the scrolled plot; resize and orientation retain state", async (t) => {
  const page = await pageFor(t, { hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  await page.evaluate(async () => {
    const { createTimeline } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const { states, statesOptions, statesPresentation } = await import("/demo/ww2-fixtures.mjs");
    const model = createTimeline(states, statesOptions);
    if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
    const host = document.createElement("div");
    host.id = "probe";
    document.querySelector("main").prepend(host);
    const probe = window.probe = mountTimeline(host, model.value, {
      density: "compact", nodeLabel: n => n.label, presentationData: statesPresentation, initialLanes: ["germany"],
    });
    const day = date => Date.parse(date) / 86_400_000;
    probe.setView({ ...probe.getView(), selection: { kind: "node", id: "zone-us" },
      domain: { start: day("1939-01-01"), end: day("1951-01-01") } });
  });
  const plot = page.locator("#probe .gt-viewport");
  await nextFrame(page);
  await page.evaluate(() => window.probe.setOrientation("horizontal"));
  await nextFrame(page);
  await plot.evaluate((node) => node.scrollIntoView({ block: "start" }));
  await plot.evaluate((node) => { node.scrollLeft = 510; });
  await nextFrame(page);
  const pointer = await plot.evaluate((node) => {
    const rect = node.getBoundingClientRect();
    return { x: Math.round(rect.left + 125), y: Math.round(rect.top + 100) };
  });
  const under = () => plot.evaluate((node, x) => {
    const { start, end } = window.probe.getView().domain;
    const surface = node.querySelector(".gt-surface");
    const length = (node.closest(".graphiti-timeline").hasAttribute("data-phone-overview") ? node.clientWidth :
      Number(surface.querySelector("svg").getAttribute("width"))) - 32;
    const daysPerPixel = (end - start) / length;
    return { day: start + daysPerPixel * (x - surface.getBoundingClientRect().left - 16), daysPerPixel };
  }, pointer.x);
  const assertAnchored = async (before) => {
    const { day, daysPerPixel } = await under();
    assert.ok(Math.abs(day - before.day) <= daysPerPixel, "the date under the pointer stays within one rendered pixel");
  };
  const before = await viewOf(page);
  const anchor = await under();
  await plot.evaluate((node, { x, y }) => node.querySelector(".gt-surface").dispatchEvent(new WheelEvent("wheel", {
    clientX: x, clientY: y, deltaY: -150, ctrlKey: true, bubbles: true, cancelable: true,
  })), pointer);
  await nextFrame(page);
  const zoomed = await viewOf(page);
  assert.ok(span(zoomed.domain) < span(before.domain));
  await assertAnchored(anchor);
  const priorScroll = await plot.evaluate(e => e.scrollLeft);
  await page.mouse.move(pointer.x, pointer.y);
  await page.mouse.down();
  await page.mouse.move(pointer.x - 45, pointer.y, { steps: 3 });
  await page.mouse.up();
  assert.ok((await plot.evaluate(e => e.scrollLeft)) >= priorScroll + 40);
  assert.deepEqual(await viewOf(page), zoomed);
  // Use a real dated member, rather than the plot container, to exercise identity-based focus restoration.
  await plot.locator('.gt-node-label[data-gt-action=\'["node","zone-us"]\']').focus();
  const focus = () => focusedMark(page, "#probe");
  assert.equal(await focus(), '["node","zone-us"]');
  await page.setViewportSize({ width: 760, height: 844 });
  await nextFrame(page);
  assert.equal(await plot.getAttribute("data-time-scroll"), null);
  assert.equal(await focus(), '["node","zone-us"]');
  await page.setViewportSize({ width: 320, height: 844 });
  await nextFrame(page);
  assert.equal(await plot.getAttribute("data-time-scroll"), "");
  assert.equal(await focus(), '["node","zone-us"]');
  await page.evaluate(() => window.probe.setOrientation("vertical"));
  await nextFrame(page);
  assert.equal(await plot.getAttribute("data-time-scroll"), null);
  assert.deepEqual(await viewOf(page), { ...zoomed, orientation: "vertical" });
  assert.equal(await focus(), '["node","zone-us"]');
  await page.evaluate(() => window.probe.setOrientation("horizontal"));
  await nextFrame(page);
  assert.deepEqual(await viewOf(page), zoomed);
  assert.equal(await focus(), '["node","zone-us"]');
  await plot.focus();
  await plot.evaluate((node) => { node.scrollLeft = 400; });
  const transitionAnchor = await under();
  await plot.evaluate((node, x) => node.querySelector(".gt-surface").dispatchEvent(new WheelEvent("wheel", {
    clientX: x, clientY: node.getBoundingClientRect().top + 100, deltaY: -180, ctrlKey: true, bubbles: true, cancelable: true,
  })), pointer.x);
  await nextFrame(page);
  assert.equal(await page.evaluate(() => window.probe.getLevel()), "months");
  await assertAnchored(transitionAnchor);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => {
    const day = date => Date.parse(date) / 86_400_000;
    window.probe.setView({ ...window.probe.getView(), domain: { start: day("1905-01-01"), end: day("1962-01-01") } });
  });
  await nextFrame(page);
  await plot.evaluate((node) => {
    node.scrollIntoView({ block: "start" });
    node.scrollLeft = (node.scrollWidth - node.clientWidth) / 2;
  });
  const pinchBox = await plot.boundingBox();
  pointer.x = Math.round(pinchBox.x + pinchBox.width / 2);
  const pinchAnchor = await under();
  const pinch = await page.context().newCDPSession(page);
  const pinchTouch = (type, radius) => pinch.send("Input.dispatchTouchEvent", { type,
    touchPoints: radius === undefined ? [] : [-1, 1].map((side, id) => ({
      id, x: pointer.x + side * radius, y: pinchBox.y + 100,
    })),
  });
  assert.equal(await page.evaluate(() => window.probe.getLevel()), "decades");
  await pinchTouch("touchStart", 100);
  await pinchTouch("touchMove", 80);
  await nextFrame(page);
  assert.equal(await page.evaluate(() => window.probe.getLevel()), "overview");
  await assertAnchored(pinchAnchor);
  const firstOverview = (await viewOf(page)).domain;
  await pinchTouch("touchMove", 73);
  await nextFrame(page);
  await pinchTouch("touchEnd");
  assert.ok(span((await viewOf(page)).domain) > span(firstOverview));
  await assertAnchored(pinchAnchor);

  pointer.x = await plot.evaluate((node) => node.getBoundingClientRect().left + node.clientLeft + node.clientWidth / 2);
  const overviewCenter = await under();
  await plot.focus();
  await plot.press("+");
  await nextFrame(page);
  assert.equal(await page.evaluate(() => window.probe.getLevel()), "decades");
  assert.ok((await plot.evaluate(node => node.scrollLeft)) > 0);
  await assertAnchored(overviewCenter);
});

test("L: detail wires retain dated fan-outs and name both tips of a distant connection", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 } });
  const root = page.locator("#states");
  await page.locator("#states-period").selectOption("1936-01-01/1950-01-01");
  await nextFrame(page);
  const badge = root.locator('.gt-edge-label[data-gt-action*="nazi>zone-us"][data-gt-action*="nazi>zone-su"]');
  assert.match(await badge.innerText(), /Nazi Germany.*four Allied occupation zones.*1945-06-05/);
  const [, members] = JSON.parse(await badge.getAttribute("data-gt-action"));
  assert.deepEqual(members, ["nazi>zone-fr", "nazi>zone-su", "nazi>zone-uk", "nazi>zone-us"]);
  const actual = await root.locator('.gt-calendar-route[data-route-ids*="nazi>zone-us"] circle').first()
    .evaluate((dot) => Number(dot.getAttribute("cx")) /
      (Number(dot.ownerSVGElement.getAttribute("width")) - 32));
  const day = Date.parse;
  assert.ok(Math.abs(actual - (day("1945-06-05") - day("1936-01-01")) /
    (day("1950-01-01") - day("1936-01-01"))) < .00001);
  await badge.focus();
  await root.locator(".gt-preview:not([hidden])").waitFor();
  for (const zone of ["American", "British", "French", "Soviet"]) {
    assert.match(await root.locator(".gt-preview").innerText(), new RegExp(`${zone} occupation zone`));
  }
  await page.keyboard.press("Escape");
  const tips = root.locator('.gt-labels .gt-wire-stub[data-gt-action*="cs-first>nazi"]');
  assert.deepEqual((await tips.allTextContents()).sort(), ["From First Czechoslovak Republic", "To Nazi Germany"]);
  await tips.filter({ hasText: "To Nazi Germany" }).focus();
  await page.keyboard.press("Enter");
  await nextFrame(page);
  assert.equal(await page.evaluate(() => document.activeElement?.dataset.gtAction), '["node","nazi"]');
});

async function mountHiddenWireProbe(compact = false) {
  const { createTimeline, resetTimelineView } = await import("/dist/timeline.js");
  const { mountTimeline } = await import("/dist/timeline-browser.js");
  const { statesOptions } = await import("/demo/ww2-fixtures.mjs");
  const nodes = [["earlier", "a", "1998-06-01"], ["inside", "a", "2000-02-01"],
    ["member", "b", "2000-05-01"], ["neighbor", "b", "2000-05-02"],
    ["solo", "b", "2000-09-01"], ["later", "b", compact ? "2012-01-01" : "2002-01-01"]]
    .map(([id, lane, value]) => ({ id, kind: "event", lane, at: { kind: "point", date: { value } } }));
  const edges = [["earlier", "solo", "2000-09-01"], ["inside", "member", "2000-05-01"]].map(([source, target, date]) => ({
    id: `${source}-${target}`, source, target, kind: "reference", date,
  }));
  if (compact) {
    nodes.push({ id: "ongoing", kind: "state", lane: "a", at: {
      kind: "interval", start: { value: "1998-06-01" }, end: { kind: "ongoing" },
    } });
    edges.push({ id: "ongoing-solo", source: "ongoing", target: "solo", kind: "reference", date: "2000-09-01" });
  }
  const model = createTimeline({ nodes, edges }, { ...statesOptions, lanes: { order: ["a", "b"], of: n => n.lane } });
  if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
  const host = document.createElement("div");
  document.body.prepend(host);
  host.id = "hidden-wire-probe";
  window.probe = mountTimeline(host, model.value, { name: "Hidden wire probe", nodeLabel: n => n.id,
    ...(compact ? { density: "compact", maxPlotHeight: 1800 } : {}),
    initialView: { ...resetTimelineView(model.value), domain: {
      start: Date.parse("2000-01-01") / 86400000, end: Date.parse(compact ? "2010-01-01" : "2001-01-01") / 86400000,
    } } });
}

test("L: wire tips reveal an individual grouped target and an absent source at their real dates", async (t) => {
  const page = await pageFor(t);
  await page.evaluate(mountHiddenWireProbe);
  await nextFrame(page);
  const root = page.locator("#hidden-wire-probe");
  const initial = await viewOf(page);
  assert.equal(await root.locator('.gt-labels [data-gt-action=\'["node","member"]\']').count(), 0);
  assert.equal(await root.locator('.gt-labels .gt-label[data-gt-action=\'["node","solo"]\']').count(), 1);
  const tip = (edge, name) => root.locator(`.gt-wire-stub[data-gt-action*="${edge}"]`).filter({ hasText: name });
  await tip("inside-member", "To member").focus();
  await page.keyboard.press("Enter");
  await nextFrame(page);
  assert.equal(await focusedMark(page, "#hidden-wire-probe"), '["node","member"]');
  await page.evaluate((view) => window.probe.setView(view), initial);
  await nextFrame(page);
  await tip("earlier-solo", "From earlier").focus();
  await page.keyboard.press("Enter");
  await nextFrame(page);
  assert.equal(await focusedMark(page, "#hidden-wire-probe"), '["node","earlier"]');
});

test("L: an ongoing detail lifespan remains a visible wire source after its start date leaves the plot", async (t) => {
  const page = await pageFor(t);
  await page.evaluate(mountHiddenWireProbe, true);
  await nextFrame(page);
  const root = page.locator("#hidden-wire-probe");
  await root.locator(".gt-viewport").scrollIntoViewIfNeeded();
  await nextFrame(page);
  assert.ok(await root.locator('.gt-calendar-route[data-route-ids*="ongoing-solo"] path.gt-route[d*=" C "]')
    .evaluate(p => p.getBoundingClientRect().height > 0));
  assert.equal(await root.locator('.gt-wire-stub[data-gt-action*="ongoing-solo"]').count(), 0);
  assert.equal(await root.locator('.gt-wire-stub[data-gt-action*="earlier-solo"]').filter({ hasText: "From earlier" }).count(), 1);
});

function inspectWirePaint(path) {
  const box = path.getBoundingClientRect();
  if (!box.height || box.bottom <= 0 || box.top >= innerHeight) return { sourceOnTop: false, crossingOnTop: null };
  const matrix = path.getScreenCTM(), total = path.getTotalLength();
  const hit = (length) => {
    const p = path.getPointAtLength(length).matrixTransform(matrix);
    return document.elementsFromPoint(p.x, p.y);
  };
  const origin = hit(0).filter(el => el instanceof SVGGraphicsElement);
  const gap = path.previousElementSibling;
  for (let i = 12; i < total - 12; i++) {
    const stack = hit(i);
    const life = stack.findIndex(el => el.matches(".gt-duration,.gt-hollow-duration"));
    if (life === -1 || !stack.includes(path)) continue;
    return { sourceOnTop: origin[0]?.matches(".gt-route-source"), crossingOnTop: stack.indexOf(gap) >= 0 && stack.indexOf(gap) < life };
  }
  return { sourceOnTop: origin[0]?.matches(".gt-route-source"), crossingOnTop: null };
}

test("L: page scrolling swaps an adjacent-lane curve for named tips and restores it", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 } });
  // Force one conditional tip into the disclosure regardless of platform font metrics.
  await page.addStyleTag({ content: '#states .gt-measure [aria-label="To Second Austrian Republic"] { min-width: 2000px; }' });
  await page.locator("#states-period").selectOption("1936-01-01/1950-01-01");
  await nextFrame(page);
  const root = page.locator("#states");
  const curve = root.locator('.gt-calendar-route[data-route-ids*="nazi>at-second"] path.gt-route[d*=" C "]');
  const tips = root.locator('.gt-wire-stub[data-gt-action*="nazi>at-second"]');
  await page.addStyleTag({ content: "#states svg :is(path,line,circle) { pointer-events: visiblePainted; }" });
  const positions = await curve.evaluate((p) => {
    const top = p.ownerSVGElement.getBoundingClientRect().top + scrollY;
    const source = top + p.getPointAtLength(0).y, target = top + p.getPointAtLength(p.getTotalLength()).y;
    return { both: (source + target - innerHeight) / 2, onlySource: target - innerHeight - 24, onlyTarget: source + 24 };
  });
  for (const [position, clipped] of [["both", false], ["onlySource", true], ["onlyTarget", true], ["both", false]]) {
    await page.evaluate((y) => window.scrollTo(0, y), positions[position]);
    await nextFrame(page);
    // A painted vertical SVG stroke can have zero bounding-box width.
    assert.equal(await curve.evaluate(p => p.getBoundingClientRect().height > 0), !clipped, position);
    if (!clipped) {
      assert.equal((await curve.evaluate(inspectWirePaint)).sourceOnTop, true);
      const crossings = [];
      for (const p of await root.locator('.gt-calendar-route path.gt-route[d*=" C "]').all()) {
        const crossing = (await p.evaluate(inspectWirePaint)).crossingOnTop;
        if (crossing !== null) crossings.push(crossing);
      }
      assert.ok(crossings.includes(true), "at least one visible curve crosses a lifespan");
      assert.ok(!crossings.includes(false), "a lifespan must not cover the crossing gap");
    }
    assert.deepEqual((await tips.allTextContents()).sort(), clipped ? ["From Nazi Germany", "To Second Austrian Republic"] : [], position);
    const count = await root.locator(".gt-route-overflow button").count();
    assert.match(await root.locator(".gt-route-overflow summary").textContent(), new RegExp(`\\(${count}\\)$`));
  }
  await page.evaluate((y) => window.scrollTo(0, y), positions.onlyTarget);
  await nextFrame(page);
  const from = tips.filter({ hasText: "From Nazi Germany" });
  const listTip = root.locator('.gt-route-overflow .gt-wire-stub[data-gt-action*="nazi>at-second"]').filter({ hasText: "To Second Austrian Republic" });
  assert.equal(await listTip.count(), 1);
  const disclosure = root.locator(".gt-route-overflow summary");
  await disclosure.scrollIntoViewIfNeeded();
  await nextFrame(page);
  await disclosure.focus();
  await page.keyboard.press("Enter");
  await listTip.focus();
  await page.keyboard.press("Enter");
  await nextFrame(page);
  assert.equal(await focusedMark(page, "#states"), '["node","at-second"]');
  // The selected story re-lays the plot; the remaining checks use the unselected geometry measured above.
  await page.keyboard.press("Escape");
  await page.locator("#states-period").selectOption("1936-01-01/1950-01-01");
  await nextFrame(page);
  await page.evaluate((y) => window.scrollTo(0, y), positions.onlyTarget);
  await nextFrame(page);
  await from.evaluate((b) => b.focus({ preventScroll: true }));
  await page.keyboard.press("Enter");
  await nextFrame(page);
  assert.equal(await focusedMark(page, "#states"), '["node","nazi"]');
});

test("L: a simple succession preserves its dated action when its decades caption is omitted", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 } });
  const scope = page.locator("#states");
  const edge = '[data-gt-action=\'["edge","dfy>fpry"]\']';
  for (const [range, plotted] of [["1905-01-01/1962-01-01", false], ["1944-05-01/1946-01-08", true]]) {
    await page.locator("#states-period").evaluate((select, range) => {
      select.add(new Option(range, range)); select.value = range; select.dispatchEvent(new Event("change"));
    }, range);
    await nextFrame(page);
    assert.equal(await scope.locator(`.gt-labels ${edge}`).count(), Number(plotted));
    const sentence = scope.locator(`${plotted ? ".gt-labels" : ".gt-route-overflow"} ${edge}`);
    assert.match(await sentence.textContent(), plotted
      ? /Democratic Federal Yugoslavia became Federal People's Republic of Yugoslavia.*Nov 1945/
      : /Democratic Federal Yugoslavia became Federal People's Republic of Yugoslavia.*1945-11-29/);
    if (plotted) assert.match(await sentence.getAttribute("aria-label"), /1945-11-29/);
    if (!plotted) {
      const tip = scope.locator('.gt-wire-stub[data-gt-action*="nazi>zone-us"]').filter({ hasText: "To American occupation zone" });
      if (await tip.evaluate(b => Boolean(b.closest(".gt-route-overflow")))) await scope.locator(".gt-route-overflow summary").click();
      await tip.focus();
      await page.keyboard.press("Enter");
      await page.waitForFunction(() => document.activeElement?.dataset.gtAction === '["node","zone-us"]');
      await page.keyboard.press("Escape");
    }
  }
});

test("S / m5: a selected body's story labels its lineage, quiets other bodies and lists each original relationship", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 } });
  const root = page.locator("#states");
  await page.locator("#states-period").evaluate((select) => {
    const range = "1866-01-01/1993-01-01";
    select.add(new Option(range, range)); select.value = range; select.dispatchEvent(new Event("change"));
  });
  await nextFrame(page);
  await root.locator('[data-gt-action=\'["node","de-empire"]\']').first().evaluate((node) => node.click());
  await nextFrame(page);
  const detail = root.locator(".gt-inspector");
  assert.equal(await detail.locator(".gt-story-summary").textContent(), "16 entries across 3 lanes \u00b7 19 relationships");
  const sentences = detail.locator(".gt-story-sentence");
  const years = await sentences.locator("time").allTextContents();
  assert.deepEqual(years, [...years].sort());
  assert.match(await sentences.filter({ hasText: "occupied as" }).innerText(),
    /^1945\s*Nazi Germany occupied as French occupation zone, Soviet occupation zone, British occupation zone, and American occupation zone$/);
  assert.equal(await detail.locator(".gt-story-sentence button").count(), 19);
  assert.equal(await sentences.filter({ hasText: "First Austrian Republic" }).count(), 0, "no ancestry through a contributor");
  // Story members keep full cards; unrelated bodies stay present and focusable as quiet lines.
  const labels = root.locator(".gt-labels");
  assert.match(await labels.locator('.gt-label[data-gt-action=\'["node","weimar"]\'][data-story="member"]').innerText(), /Weimar Republic/);
  const quiet = labels.locator('.gt-label[data-gt-action=\'["node","pl-exile"]\'][data-story="quiet"]');
  assert.equal(await quiet.count(), 1);
  assert.match(await quiet.getAttribute("aria-label"), /Polish government-in-exile/);
  assert.ok(await root.locator('.gt-lane-title[data-story="quiet"]').count() >= 5);
  assert.equal(await root.locator(".gt-calendar-help .gt-key-story-quiet").count(), 1);
  assert.ok(await root.locator('.gt-calendar-route[data-story="member"][data-route-ids*="cs-first>nazi"]').count());
  // A bundled relationship stays individually selectable without leaving the story.
  const zone = detail.locator(".gt-story-sentence button").filter({ hasText: "Soviet occupation zone" });
  await zone.click();
  await nextFrame(page);
  assert.equal(await detail.locator('.gt-story-sentence button[aria-pressed="true"]').getAttribute("data-gt-action"),
    JSON.stringify(["edge", "nazi>zone-su"]));
  assert.equal(await detail.locator(".gt-story-summary").textContent(), "16 entries across 3 lanes \u00b7 19 relationships");
  assert.equal(await detail.locator('.gt-story-sentence button[aria-pressed="true"]').textContent(), "Soviet occupation zone");
  // A story edge bundled with non-story siblings still draws as a labelled member route.
  const gdr = root.locator('.gt-label[data-gt-action=\'["node","gdr"]\']');
  await gdr.focus();
  await page.keyboard.press("Enter");
  await nextFrame(page);
  const gdrRoutes = await root.locator('.gt-calendar-route[data-route-ids*="nazi>zone-su"]').evaluateAll((nodes) =>
    [...new Set(nodes.map((n) => `${n.dataset.story} ${n.dataset.routeIds}`))]);
  assert.deepEqual(gdrRoutes, [`member ${JSON.stringify(["nazi>zone-su"])}`]);
  await page.keyboard.press("Escape");
  await nextFrame(page);
  assert.equal(await root.locator("[data-story]").count(), 0);
});

test("S / m5: the selected story follows host width without resetting view or inspector focus", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 } });
  await page.addStyleTag({ content: `
    body { margin: 0; padding: 0; }
    body > :not(#embedded-story) { display: none; }
  ` });
  await page.evaluate(async () => {
    const { createTimeline, resetTimelineView } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const { states, statesOptions, statesPresentation } = await import("/demo/ww2-fixtures.mjs");
    const model = createTimeline(states, statesOptions);
    if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
    const host = document.createElement("div");
    host.id = "embedded-story";
    host.style.width = "390px";
    document.body.prepend(host);
    window.probe = mountTimeline(host, model.value, {
      theme: "light", density: "compact", nodeLabel: (node) => node.label,
      presentationData: { ...statesPresentation, relationshipPhrase: (edge) => edge.phrase },
      initialView: { ...resetTimelineView(model.value), orientation: "horizontal",
        selection: { kind: "node", id: "de-empire" } },
    });
  });
  const host = page.locator("#embedded-story");
  const plot = host.locator(".gt-viewport");
  const inspector = host.locator(".gt-inspector");
  const close = inspector.getByRole("button", { name: "Close details" });
  const checkLayout = async (windowWidth, hostWidth, sidebar) => {
    await nextFrame(page);
    const { plotWidth, inspectorWidth, ...layout } = await host.evaluate((node) => {
      const bounds = node.getBoundingClientRect();
      const plot = node.querySelector(".gt-viewport").getBoundingClientRect();
      const details = node.querySelector(".gt-inspector").getBoundingClientRect();
      return { windowWidth: innerWidth, hostWidth: bounds.width, plotWidth: plot.width, inspectorWidth: details.width,
        sidebar: details.left >= plot.right, withinHost: Math.max(plot.right, details.right) <= bounds.right,
        pageOverflow: document.documentElement.scrollWidth > innerWidth };
    });
    assert.deepEqual(layout, { windowWidth, hostWidth, sidebar, withinHost: true, pageOverflow: false });
    assert.ok(plotWidth >= 330 && inspectorWidth >= 330, `plot: ${plotWidth}px; inspector: ${inspectorWidth}px`);
    const entries = plot.locator(".gt-phone-row, .gt-label[data-gt-action]");
    await entries.first().waitFor({ state: "visible" });
    assert.ok(await close.isVisible());
  };
  await checkLayout(1440, 390, false);
  const view = await viewOf(page);
  assert.equal(await inspector.locator(".gt-story-sentence button").count(), 19);
  const story = await inspector.innerHTML();
  await close.focus();
  const resizeHost = (width) => host.evaluate((node, value) => { node.style.width = value; }, width);
  for (const [width, sidebar] of [[1136, true], [390, false]]) {
    await resizeHost(`${width}px`);
    await checkLayout(1440, width, sidebar);
    assert.equal(await plot.locator('.gt-label[data-story="member"]').count() > 0, sidebar);
    assert.deepEqual(await viewOf(page), view);
    assert.equal(await inspector.innerHTML(), story);
    assert.ok(await close.evaluate((node) => node === document.activeElement));
  }
  await page.evaluate(() => window.probe.setOrientation("vertical"));
  await resizeHost("1136px");
  await checkLayout(1440, 1136, true);
  await resizeHost("390px");
  await checkLayout(1440, 390, false);
  assert.deepEqual(await viewOf(page), { ...view, orientation: "vertical" });
  assert.equal(await inspector.innerHTML(), story);
  assert.ok(await close.evaluate((node) => node === document.activeElement));

  await resizeHost("100%");
  await page.setViewportSize({ width: 390, height: 844 });
  await checkLayout(390, await page.evaluate(() => document.documentElement.clientWidth), false);
  await page.setViewportSize({ width: 1440, height: 900 });
  await resizeHost("1136px");
  await host.evaluate((node) => node.style.setProperty("--gt-height", "320px"));
  await page.evaluate(() => window.probe.setOrientation("horizontal"));
  await checkLayout(1440, 1136, true);
  assert.equal(await plot.evaluate((node) => getComputedStyle(node).height), "320px");

  await close.click();
  await resizeHost("100%");
  await nextFrame(page);
  assert.ok(await inspector.isHidden());
  assert.ok(await plot.evaluate((node) => node.clientWidth > 1300 && getComputedStyle(node).height === "320px"));
});

test("L: repeated vertical panels preserve wheel anchors, drag distance and unfocused reveal", async (t) => {
  const page = await pageFor(t);
  await page.evaluate(async () => {
    const { createTimeline } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const { states, statesOptions } = await import("/demo/ww2-fixtures.mjs");
    const model = createTimeline(states, statesOptions);
    if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
    const host = document.createElement("div");
    host.id = "probe";
    host.style.width = "340px";
    document.querySelector("main").prepend(host);
    window.probe = mountTimeline(host, model.value, {
      density: "compact", maxPlotHeight: 640, nodeLabel: (node) => node.label,
    });
    window.probe.setOrientation("vertical");
  });
  const plot = page.locator("#probe .gt-viewport");
  await nextFrame(page);
  await plot.evaluate((node) => {
    node.scrollIntoView({ block: "start" });
    node.scrollTop = 320;
  });
  const before = await viewOf(page);
  const { x, y } = await geometry(plot);
  await plot.locator(".gt-surface").dispatchEvent("wheel", {
    clientX: x + 35, clientY: y + 80, deltaY: -160, ctrlKey: true, cancelable: true,
  });
  await nextFrame(page);
  const zoom = await viewOf(page);
  assert.ok(span(zoom.domain) < span(before.domain));
  const anchor = (320 + 80 - 16) / (640 - 32);
  assert.ok(Math.abs(dayAt(before.domain, anchor) - dayAt(zoom.domain, anchor)) < span(before.domain) / 608);
  await page.mouse.move(x + 35, y + 310);
  await page.mouse.down();
  await page.mouse.move(x + 35, y + 330);
  await page.mouse.up();
  await nextFrame(page);
  const drag = await viewOf(page);
  assert.ok(Math.abs((zoom.domain.start - drag.domain.start) / span(zoom.domain) - 20 / 608) < .002);
  await page.evaluate(() => window.probe.fit());
  await nextFrame(page);
  const last = plot.locator(".gt-panel .gt-node-label").last();
  await last.evaluate((button) => window.probe.reveal({ kind: "node", id: JSON.parse(button.dataset.gtAction)[1] }));
  await nextFrame(page);
  assert.ok(await plot.evaluate((node) => {
    const box = node.getBoundingClientRect();
    const selected = node.querySelector('.gt-node-label[aria-pressed="true"]');
    const rect = selected.getBoundingClientRect();
    return node.scrollTop > 320 && rect.top >= box.top && rect.bottom <= box.bottom && selected !== document.activeElement;
  }));
});

test("L: calendar names groups, fits route badges and preserves exact relationships across clipped dates", async (t) => {
  const page = await pageFor(t, { viewport: { width: 390, height: 844 }, hasTouch: true,
    permissions: ["clipboard-read", "clipboard-write"] });
  await page.evaluate(async () => {
    const { createTimeline } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const nodes = [
      { id: "origin", label: "Original Maritime Signal and Communications Station", lane: "coast", date: "1850-01-01" },
      { id: "fern", label: "Fern Watch", lane: "inland", date: "2000-12-31" },
      { id: "heath", label: "Heath Watch", lane: "inland", date: "2001-01-02" },
    ].map((node) => ({ kind: "station", ...node }));
    const edges = [
      { id: "fern-split", source: "origin", target: "fern", kind: "split", title: "Reorganization of the Fern district" },
      { id: "heath-split", source: "origin", target: "heath", kind: "split", title: "Transfer of the Heath service" },
      ...Array.from({ length: 28 }, (_, i) => ({
        id: `relay-${i}`, source: "fern", target: "origin", kind: `relay-${i}`, title: `Relay record ${i}`,
      })),
    ];
    const model = createTimeline({ nodes, edges }, {
      placementOf: ({ date }) => ({ kind: "point", date: { value: date } }),
      edgePlacementOf: () => ({ kind: "point", date: { value: "1952" } }),
      isStructural: (edge) => edge.kind === "split",
      lanes: { order: ["coast", "inland"], of: ({ lane }) => lane },
    });
    if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
    const host = document.createElement("div");
    host.style.setProperty("--gt-height", "360px");
    document.querySelector("main").prepend(host);
    window.probe = mountTimeline(host, model.value, {
      name: "Named history", density: "compact",
      nodeLabel: ({ label }) => label,
      laneTitle: (lane) => lane,
      groupTitle: () => "Inland signal service and watch station foundations",
      edgeLabel: ({ title }) => title,
      edgeTypeLabel: ({ kind }) => kind === "split" ? "Split" : "Signal relay",
    });
    window.refreshNamedHistory = () => window.probe.update(model.value);
  });
  const root = page.getByRole("region", { name: "Named history" });
  const plot = root.locator(".gt-viewport");
  const detail = root.locator(".gt-inspector");
  for (const [width, height, orientation] of [[390, 844, "vertical"], [1440, 900, "horizontal"]]) {
    await page.setViewportSize({ width, height });
    const before = await viewOf(page);
    await page.evaluate((orientation) => window.probe.setOrientation(orientation), orientation);
    await nextFrame(page);
    assert.deepEqual((await viewOf(page)).domain, before.domain);
    assert.deepEqual((await labelOverlaps(root)).overlaps, []);
    assert.ok(await root.locator(".gt-labels :is(.gt-label, .gt-lane-title, .gt-edge-label)").evaluateAll((labels) =>
      labels.every((e) => e.scrollWidth <= e.clientWidth + 1 && e.scrollHeight <= e.clientHeight + 1)));
    assert.ok(await plot.locator(".gt-calendar-route path[d*=' Q ']").count(), "sweeping bends remain on the plot");
    const group = plot.getByRole("button", { name: /Inland signal service.*2 entries.*2000.*2001/ });
    const preview = root.locator(".gt-preview");
    const unchanged = await viewOf(page);
    await group.hover();
    assert.equal(await preview.locator("li").count(), 2);
    await page.keyboard.press("Escape");
    await preview.waitFor({ state: "hidden" });
    await group.tap();
    await preview.waitFor();
    assert.deepEqual(await viewOf(page), unchanged);
    assert.ok(await preview.getByRole("button", { name: "Show: Heath Watch. 2001-01-02" }).isVisible());
    if (width < 600) {
      assert.deepEqual(await preview.evaluate((element) => {
        const bounds = element.getBoundingClientRect();
        return [getComputedStyle(element).position, bounds.left,
          bounds.right === document.documentElement.clientWidth, bounds.bottom];
      }), ["fixed", 0, true, height]);
    }
    await page.keyboard.press("Escape");
    await plot.focus();
    await group.focus();
    await page.keyboard.press("Tab");
    const member = preview.getByRole("button", { name: /Fern Watch/ });
    assert.ok(await member.evaluate((button) => button === document.activeElement));
    await page.keyboard.press("ArrowDown");
    assert.ok(await preview.getByRole("button", { name: /Heath Watch/ }).evaluate((button) =>
      button === document.activeElement));
    await page.keyboard.press("ArrowUp");
    await page.setViewportSize({ width: width + 12, height });
    await nextFrame(page);
    const restored = await preview.evaluate((element) => ({
      visible: !element.hidden, focused: document.activeElement?.getAttribute("aria-label"),
      rows: [...element.querySelectorAll("li button")].map((button) => button.getAttribute("aria-label")),
    }));
    assert.deepEqual(restored, { visible: true, focused: "Show: Fern Watch. 2000-12-31",
      rows: ["Show: Fern Watch. 2000-12-31", "Show: Heath Watch. 2001-01-02"] });
    await page.evaluate(() => window.refreshNamedHistory());
    await nextFrame(page);
    assert.ok(await member.evaluate((button) => button === document.activeElement));
    await page.keyboard.press("Escape");
    assert.ok(await group.evaluate((button) => button === document.activeElement));
    await preview.waitFor({ state: "hidden" });
    await plot.focus();
    await group.focus();
    await preview.getByRole("button", { name: "Open group in place" }).focus();
    await page.keyboard.press("Enter");
    await detail.getByRole("button", { name: "Fern Watch. 2000-12-31" }).waitFor();
    await page.keyboard.press("Escape");
    await nextFrame(page);
    assert.match(await focusedMark(page, '[aria-label="Named history"]') ?? "", /^\["group",/);
    await plot.focus();
    await group.focus();
    await preview.getByRole("button", { name: /^Zoom to / }).click();
    const zoomed = await viewOf(page);
    assert.ok(span(zoomed.domain) < span(unchanged.domain));
    assert.deepEqual({ ...zoomed, domain: unchanged.domain }, unchanged);
    await page.evaluate((view) => window.probe.setView(view), unchanged);
    await nextFrame(page);
    await plot.focus();

    const more = root.locator(".gt-route-overflow");
    const name = /2 Split relationships: Original Maritime.*\u2192 Inland signal service/;
    if (await more.getByRole("button", { name, includeHidden: true }).count() && !await more.evaluate((e) => e.open)) {
      await more.locator("summary").click();
    }
    const badge = root.getByRole("button", { name });
    assert.match(await badge.textContent(), /Original Maritime.*Fern Watch.*Split.*1952/);
    await badge.hover();
    await preview.getByRole("button", { name: /Select: Original Maritime.*Heath Watch.*Transfer of the Heath service.*1952/ }).waitFor();
    await page.keyboard.press("Escape");
    await badge.tap();
    assert.equal(await preview.locator("li").count(), 2);
    assert.match(await preview.innerText(), /Transfer of the Heath service.*1952/);
    assert.deepEqual(await viewOf(page), unchanged);
    await preview.getByRole("button", { name: "Show all endpoints" }).click();
    assert.deepEqual((await preview.locator(".gt-preview-endpoints button").allTextContents()).sort(),
      ["Fern Watch", "Heath Watch", "Original Maritime Signal and Communications Station"]);
    await preview.getByRole("button", { name: "Copy as text" }).click();
    await preview.getByRole("status").getByText("Relationships copied.").waitFor();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    assert.match(copied, /Original Maritime.*Fern Watch.*Reorganization.*1952/);
    assert.match(copied, /Original Maritime.*Heath Watch.*Transfer.*1952/);
    assert.deepEqual((await viewOf(page)).selection, unchanged.selection);
    await page.keyboard.press("Escape");
    await plot.focus();
    await badge.focus();
    assert.equal(await preview.locator("li").count(), 2);
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    assert.deepEqual((await viewOf(page)).selection, { kind: "edge", id: "fern-split" });
    await detail.getByText("1952", { exact: true }).waitFor();
    await page.keyboard.press("Escape");
  }
  await page.evaluate(() => {
    const day = (year) => Date.UTC(year, 0, 1) / 86_400_000;
    window.probe.setView({ ...window.probe.getView(), domain: { start: day(1900), end: day(1980) } });
  });
  await nextFrame(page);
  assert.ok(await plot.locator(".gt-route-continuation:not(.gt-lane-continuation)").count() >= 2);
  const more = root.locator(".gt-route-overflow");
  if (await more.isVisible() && !await more.evaluate((e) => e.open)) await more.locator("summary").click();
  await root.getByRole("button", { name: /Split relationships.*Source before this date range.*Target after/ }).waitFor();
  assert.deepEqual((await labelOverlaps(root)).overlaps, []);
  await root.evaluate((e) => e.style.setProperty("--gt-height", "100px"));
  await page.evaluate(() => window.probe.fit());
  await nextFrame(page);
  await plot.evaluate((e) => { e.scrollTop = (e.scrollHeight - e.clientHeight) / 2; });
  await plot.locator(".gt-lane-continuation").first().waitFor({ state: "attached" });
  const markerPositions = () => plot.locator(".gt-lane-continuation").evaluateAll((markers) =>
    markers.map((e) => e.getAttribute("transform")));
  const before = await markerPositions();
  await plot.evaluate((e) => { e.scrollTop = e.scrollHeight; });
  await nextFrame(page);
  assert.notDeepEqual(await markerPositions(), before);
});

test("L: preview controls work in shadow roots and survive group and route membership updates", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 } });
  await page.bringToFront();
  for (const mode of ["open", "closed"]) {
    await page.evaluate(async (mode) => {
      document.querySelector("#shadow-preview-host")?.remove();
      const { createTimeline } = await import("/dist/timeline.js");
      const { mountTimeline } = await import("/dist/timeline-browser.js");
      const nodes = [
        { id: "origin", label: "Origin", lane: "coast", date: "1850-01-01" },
        { id: "fern", label: "Fern Watch", lane: "inland", date: "2000-12-31" },
        { id: "heath", label: "Heath Watch", lane: "inland", date: "2001-01-02" },
        { id: "ivy", label: "Ivy Watch", lane: "inland", date: "2001-01-03" },
      ].map((node) => ({ kind: "station", ...node }));
      const edges = [
        { id: "one", source: "origin", target: "fern", kind: "split" },
        { id: "two", source: "origin", target: "heath", kind: "split" },
        { id: "three", source: "origin", target: "ivy", kind: "split" },
      ];
      const model = (edges, members = nodes) => {
        const result = createTimeline({ nodes: members, edges }, {
          placementOf: ({ date }) => ({ kind: "point", date: { value: date } }),
          edgePlacementOf: () => ({ kind: "point", date: { value: "1952" } }),
          isStructural: () => true,
          lanes: { order: ["coast", "inland"], of: ({ lane }) => lane },
        });
        if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
        return result.value;
      };
      const host = document.createElement("div");
      host.id = "shadow-preview-host";
      document.querySelector("main").prepend(host);
      const shadow = host.attachShadow({ mode });
      const style = document.createElement("link");
      style.rel = "stylesheet";
      style.href = "/src/timeline-browser.css";
      const loaded = new Promise((resolve, reject) => {
        style.onload = resolve;
        style.onerror = reject;
      });
      const mount = document.createElement("div");
      mount.style.setProperty("--gt-height", "360px");
      shadow.append(style, mount);
      await loaded;
      window.shadowPreview = shadow;
      window.probe = mountTimeline(mount, model(edges), {
        name: "Shadow preview", nodeLabel: ({ label }) => label,
        groupTitle: () => "Watch stations", edgeGroupTitle: () => "Transfer",
      });
      window.reducePreviewRoute = () => window.probe.update(model(edges.slice(0, 2)));
      window.reducePreviewGroup = () => window.probe.update(model(edges.slice(0, 2), nodes.filter(({ id }) => id !== "ivy")));
    }, mode);
    await nextFrame(page);
    const info = await page.evaluate(() => {
      const root = window.shadowPreview;
      const badge = [...root.querySelectorAll(".gt-labels .gt-edge-label[data-gt-action]")].find((button) =>
        JSON.parse(button.dataset.gtAction)[0] === "route");
      root.querySelector(".gt-viewport").focus();
      badge?.focus();
      return { found: !!badge, rows: root.querySelectorAll(".gt-preview li").length };
    });
    assert.deepEqual(info, { found: true, rows: 3 });
    const endpointPoint = await page.evaluate(() => {
      const control = window.shadowPreview.querySelector('[data-gt-preview-key="endpoints"]');
      control.scrollIntoView({ block: "nearest" });
      const box = control.getBoundingClientRect();
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    });
    await page.mouse.click(endpointPoint.x, endpointPoint.y);
    assert.deepEqual(await page.evaluate(() => {
      const root = window.shadowPreview;
      return [root.querySelector(".gt-preview").hidden,
        root.querySelector('[data-gt-preview-key="endpoints"]').getAttribute("aria-expanded")];
    }), [false, "true"], `${mode} shadow pointer must activate the control`);
    await page.evaluate(() => {
      window.shadowPreview.querySelector('[data-gt-preview-key="copy"]').focus();
      window.reducePreviewRoute();
    });
    await nextFrame(page);
    assert.deepEqual(await page.evaluate(() => {
      const root = window.shadowPreview;
      return [root.querySelector(".gt-preview").hidden, root.querySelectorAll(".gt-preview li").length,
        root.activeElement?.dataset.gtPreviewKey,
        root.querySelector('[data-gt-preview-key="endpoints"]')?.getAttribute("aria-expanded")];
    }), [false, 2, "copy", "true"]);
    assert.equal(await page.evaluate(() => {
      const root = window.shadowPreview;
      root.querySelector(".gt-viewport").focus();
      root.querySelector(".gt-group-label").focus();
      const count = root.querySelectorAll(".gt-preview li").length;
      root.querySelector('[data-gt-preview-key="zoom"]').focus();
      window.reducePreviewGroup();
      return count;
    }), 3);
    await nextFrame(page);
    assert.deepEqual(await page.evaluate(() => {
      const root = window.shadowPreview;
      return [root.querySelector(".gt-preview").hidden, root.querySelectorAll(".gt-preview li").length,
        root.activeElement?.dataset.gtPreviewKey];
    }), [false, 2, "zoom"]);
    await page.mouse.click(2, 2);
    assert.equal(await page.evaluate(() => window.shadowPreview.querySelector(".gt-preview").hidden), true);
    await page.evaluate(() => window.probe.destroy());
  }
});

test("L: an out-of-range detour marks both clipped ends without changing visible dated ports", async (t) => {
  const page = await pageFor(t);
  const results = await page.evaluate(async () => {
    const { renderTimelinePlot } = await import("/dist/timeline-plot.js");
    const { layoutTimeAnnotations, timeAnnotations } = await import("/dist/timeline-months.js");
    return ["horizontal", "vertical"].map((orientation) => {
      const vertical = orientation === "vertical";
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      const labels = document.createElement("div"), axis = document.createElement("div");
      const points = [[50, 50], [150, 50], [150, 150], [75, 150]].map(([along, cross]) =>
        vertical ? { x: cross, y: along } : { x: along, y: cross });
      renderTimelinePlot(svg, labels, axis, vertical ? { width: 200, height: 100 } : { width: 100, height: 200 },
        { orientation, domain: { start: 0, end: 100 } }, {
          crossExtent: 200, laneBands: [], marks: [], containers: [],
          routes: [{ points, from: { kind: "node", id: "a" }, to: { kind: "node", id: "b" },
            structural: true, edges: [{ record: { id: "route" } }] }],
        }, () => "", (_kind, _id, name, text) => {
          const button = document.createElement("button");
          button.setAttribute("aria-label", name);
          button.textContent = text;
          return button;
        }, null, () => undefined, {
          axisCross: 0, showGroupContext: false, routeName: () => "Port A to Port B",
          routeType: () => "Transfer", measureRoute: () => ({ width: 45, height: 20 }),
          annotations: layoutTimeAnnotations(timeAnnotations(), { start: 0, end: 100 }, 100, 0,
            "months", vertical, () => ({ width: 0, height: 0 })),
        });
      return {
        continuations: [...svg.querySelectorAll(".gt-route-continuation")].map((e) => e.getAttribute("transform")),
        source: [svg.querySelector(".gt-route-source").getAttribute("cx"), svg.querySelector(".gt-route-source").getAttribute("cy")],
        target: svg.querySelector(".gt-route-arrow").getAttribute("transform"),
        name: labels.querySelector(".gt-edge-label").getAttribute("aria-label"),
      };
    });
  });
  assert.deepEqual(results.map(({ continuations }) => continuations), [
    ["translate(100 50) rotate(0)", "translate(100 150) rotate(0)"],
    ["translate(50 100) rotate(90)", "translate(150 100) rotate(90)"],
  ]);
  assert.deepEqual(results.map(({ source }) => source), [["50", "50"], ["50", "50"]]);
  assert.match(results[0].target, /^translate\(75 150\)/);
  assert.match(results[1].target, /^translate\(150 75\)/);
  for (const { name } of results) assert.match(name, /Port A to Port B.*continues outside the visible date range/);
});

test("J: calendar axis stays visible over scrolled lanes; titled compact lanes fit 1440px", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 } });
  const root = page.locator("#dense-registry");
  await root.locator(".gt-lane-title").first().waitFor();
  await root.evaluate((host) => host.style.setProperty("--gt-height", "780px"));
  await nextFrame(page);
  await root.evaluate((host) => host.scrollIntoView({ block: "start" }));
  const plot = root.locator(".gt-viewport");
  const fit = await plot.evaluate((node) => ({
    scroll: node.scrollHeight, client: node.clientHeight, bottom: node.getBoundingClientRect().bottom,
    width: node.getBoundingClientRect().width,
  }));
  assert.ok(fit.scroll <= fit.client + 1, `compact lanes scroll: ${JSON.stringify(fit)}`);
  assert.ok(fit.bottom <= 900 && fit.width > 1000, JSON.stringify(fit));
  const compact = await labelOverlaps(root);
  assert.ok(compact.count > 18, "labels and titles render");
  assert.deepEqual(compact.overlaps, []);
  const families = ["Northern Capes", "Harbor Wardens", "Buoy Tenders"];
  for (const name of families) {
    await root.getByRole("heading", { level: 3, name: new RegExp(`^${name}$`, "i") }).waitFor();
  }
  assert.equal(await root.locator(".gt-lane-title").count(), 18);
  const ticks = await root.locator(".gt-axis .gt-date").allTextContents();
  assert.ok(ticks.length >= 5 && ticks.every((label) => /^\d{1,4}( BCE)?$/.test(label)), ticks.join());
  assert.equal(await root.locator("output").textContent(), "1054 \u2013 2009");
  assert.ok(await root.locator(".gt-node-label").evaluateAll((labels) =>
    labels.every((label) => label.getBoundingClientRect().height >= 20)));

  await page.locator("#dense-density").click();
  await root.locator(".graphiti-timeline[data-density='comfortable']").waitFor();
  await nextFrame(page);
  const comfortable = await plot.evaluate((node) => {
    node.scrollTop = node.scrollHeight;
    return { scroll: node.scrollHeight, client: node.clientHeight, top: node.scrollTop };
  });
  assert.ok(comfortable.scroll > fit.scroll * 2 && comfortable.top > 0, JSON.stringify(comfortable));
  assert.deepEqual((await labelOverlaps(root)).overlaps, []);
  const pinned = await root.evaluate((node) => {
    const plotBox = node.querySelector(".gt-viewport").getBoundingClientRect();
    const tick = node.querySelector(".gt-axis .gt-date").getBoundingClientRect();
    return { tickTop: tick.top - plotBox.top, tickBottom: tick.bottom - plotBox.top };
  });
  assert.ok(pinned.tickTop >= 0 && pinned.tickBottom <= 22, `axis labels scroll away: ${JSON.stringify(pinned)}`);
  // The overlay passes background drags through to the plot.
  const box = await plot.boundingBox();
  const before = await page.evaluate(() => window.graphitiDense.timeline.getView().domain);
  await page.mouse.move(box.x + box.width / 2, box.y + 10);
  await page.mouse.wheel(0, -240);
  await page.waitForFunction((start) => window.graphitiDense.timeline.getView().domain.start > start, before.start);

  await root.getByRole("button", { name: "Switch timeline orientation" }).click();
  await nextFrame(page);
  const vertical = await root.evaluate((node) => {
    const plotNode = node.querySelector(".gt-viewport");
    plotNode.scrollLeft = plotNode.scrollWidth;
    const tick = node.querySelector(".gt-axis .gt-date").getBoundingClientRect();
    return { scrolled: plotNode.scrollLeft, tickLeft: tick.left - plotNode.getBoundingClientRect().left };
  });
  assert.ok(vertical.scrolled > 0 && vertical.tickLeft >= 0 && vertical.tickLeft < 12, JSON.stringify(vertical));
  assert.deepEqual((await labelOverlaps(root)).overlaps, []);
});

test("J: compact span groups fit sixteen lifespan lanes in a 960x700 plot at 1440x900", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 } });
  const root = page.locator("#lifespan-registry");
  await root.locator(".gt-lane-title").first().waitFor();
  await root.evaluate((host) => host.scrollIntoView({ block: "start" }));
  await nextFrame(page);
  const measure = () => root.evaluate((node) => {
    const plot = node.querySelector(".gt-viewport");
    const box = plot.getBoundingClientRect();
    const titles = [...node.querySelectorAll(".gt-labels .gt-lane-title")].map((title) => title.getBoundingClientRect());
    return {
      width: box.width, client: plot.clientHeight, scroll: plot.scrollHeight, titles: titles.length,
      inside: titles.filter((r) => r.top >= box.top && r.bottom <= box.bottom && r.left >= box.left && r.right <= box.right).length,
      groups: node.querySelectorAll(".gt-labels .gt-group-label").length,
      nodes: [...node.querySelectorAll(".gt-labels .gt-node-label")].map((label) => label.textContent),
    };
  });
  const fit = await measure();
  assert.ok(Math.abs(fit.width - 960) <= 1 && fit.client >= 696 && fit.client <= 700, JSON.stringify(fit));
  assert.ok(fit.scroll <= fit.client + 1, `lifespan lanes scroll: ${JSON.stringify(fit)}`);
  assert.deepEqual([fit.titles, fit.inside], [16, 16], "every lane title is visible without scrolling");
  assert.ok(fit.groups >= 12, `span groups collapse overlapping lifespans: ${fit.groups}`);
  assert.deepEqual((await labelOverlaps(root)).overlaps, []);

  await root.locator(".gt-labels .gt-group-label").first().click();
  const members = await root.locator(".gt-inspector button").evaluateAll((buttons) =>
    buttons.map((button) => button.getAttribute("aria-label") ?? button.textContent));
  assert.ok(members.some((name) => /ongoing/i.test(name)) && members.some((name) => /unknown end/i.test(name)) &&
    members.length >= 3, `members keep their own ending in the inspector: ${members.join(" | ")}`);
  await page.keyboard.press("Escape");

  const full = await page.evaluate(() => window.graphitiLifespan.getView());
  const day = (year) => Date.UTC(year, 0, 1) / 86_400_000;
  await page.evaluate((domain) => window.graphitiLifespan.setView({ ...window.graphitiLifespan.getView(), domain }),
    { start: day(1800), end: day(1900) });
  await nextFrame(page);
  const zoomed = await measure();
  assert.ok(zoomed.groups < fit.groups, `zooming in expands span groups: ${JSON.stringify([fit.groups, zoomed.groups])}`);
  assert.ok(zoomed.nodes.some((text) => text.includes("Sound Quill Hall")), "a grouped house appears on its own");
  assert.deepEqual((await labelOverlaps(root)).overlaps, []);
  await page.evaluate((view) => window.graphitiLifespan.setView(view), full);
  await nextFrame(page);
  const again = await measure();
  assert.deepEqual([again.groups, again.scroll <= again.client + 1], [fit.groups, true], "zooming back out regroups");
});

test("J: vertical compact lanes fit sixteen titled lifespan lanes in a 960x700 plot at 1440x900", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 } });
  const root = page.locator("#lifespan-registry");
  await root.locator(".gt-lane-title").first().waitFor();
  await root.evaluate((host) => host.scrollIntoView({ block: "start" }));
  const horizontalGroups = await root.locator(".gt-labels .gt-group-label").count();
  await root.getByRole("button", { name: "Switch timeline orientation" }).click();
  await nextFrame(page);
  const fit = await root.evaluate((node) => {
    const plot = node.querySelector(".gt-viewport");
    const box = plot.getBoundingClientRect();
    const titles = [...node.querySelectorAll(".gt-labels .gt-lane-title")];
    const labels = [...node.querySelectorAll(".gt-labels .gt-label")];
    const whole = (e) => e.scrollWidth <= e.clientWidth + 1 && e.scrollHeight <= e.clientHeight + 1;
    return {
      orientation: plot.dataset.orientation, width: box.width, height: box.height,
      scrollWidth: plot.scrollWidth, clientWidth: plot.clientWidth,
      titles: titles.map((title) => title.textContent),
      inside: titles.filter((title) => {
        const r = title.getBoundingClientRect();
        return r.top >= box.top && r.bottom <= box.bottom && r.left >= box.left && r.right <= box.right;
      }).length,
      wholeTitles: titles.filter(whole).length,
      groups: labels.filter((label) => label.classList.contains("gt-group-label")).length,
      wholeGroups: labels.filter((label) => label.classList.contains("gt-group-label") && whole(label)).length,
      readable: labels.filter((label) => label.getBoundingClientRect().width >= 20 && label.getBoundingClientRect().height >= 20).length,
      labels: labels.length,
    };
  });
  assert.equal(fit.orientation, "vertical");
  assert.ok(Math.abs(fit.width - 960) <= 1 && fit.height >= 696 && fit.height <= 702, JSON.stringify(fit));
  assert.ok(fit.scrollWidth <= fit.clientWidth + 1, `vertical lifespan lanes scroll horizontally: ${JSON.stringify(fit)}`);
  assert.equal(fit.titles.length, 16, "every lane keeps a visible title");
  assert.equal(fit.inside, 16, `every lane title is inside the plot: ${JSON.stringify(fit)}`);
  assert.equal(fit.wholeTitles, 16, `lane titles are untruncated: ${JSON.stringify(fit)}`);
  assert.ok(fit.groups >= 12 && fit.wholeGroups === fit.groups, `group labels stay whole: ${JSON.stringify(fit)}`);
  assert.equal(fit.readable, fit.labels, "every label keeps at least a 20px box");
  assert.deepEqual((await labelOverlaps(root)).overlaps, []);
  // Rotated titles keep their full text as heading names.
  for (const name of ["Quill Guilds", "Lamplight Guilds", "Beacon Guilds"]) {
    await root.getByRole("heading", { level: 3, name: new RegExp(`^${name}$`, "i") }).waitFor();
  }
  assert.ok(fit.titles.includes("Lamplight Guilds"), fit.titles.join());

  // Phone sizes and the shortest gallery plot keep rotated titles whole and inside the plot's time axis.
  for (const [width, height, plotHeight] of [[375, 812, ""], [320, 568, "18rem"]]) {
    await page.setViewportSize({ width, height });
    await root.evaluate((host, value) => host.style.setProperty("--gt-height", value), plotHeight);
    await nextFrame(page);
    const phone = await root.evaluate((node) => {
      const box = node.querySelector(".gt-viewport").getBoundingClientRect();
      const titles = [...node.querySelectorAll(".gt-labels .gt-lane-title")];
      return {
        height: box.height,
        titles: titles.length,
        whole: titles.filter((e) => e.scrollWidth <= e.clientWidth + 1 && e.scrollHeight <= e.clientHeight + 1).length,
        along: titles.filter((e) => {
          const r = e.getBoundingClientRect();
          return r.top >= box.top && r.bottom <= box.bottom;
        }).length,
        page: document.documentElement.scrollWidth <= window.innerWidth,
      };
    });
    assert.deepEqual([phone.titles, phone.whole, phone.along, phone.page], [16, 16, 16, true],
      `rotated titles at ${width}x${height}: ${JSON.stringify(phone)}`);
    assert.deepEqual((await labelOverlaps(root)).overlaps, [], `${width}x${height}`);
  }
  await root.evaluate((host) => host.style.removeProperty("--gt-height"));
  await page.setViewportSize({ width: 1440, height: 900 });
  await nextFrame(page);

  await root.getByRole("button", { name: "Switch timeline orientation" }).click();
  await nextFrame(page);
  const horizontal = await root.evaluate((node) => ({
    writing: getComputedStyle(node.querySelector(".gt-labels .gt-label")).writingMode,
    groups: node.querySelectorAll(".gt-labels .gt-group-label").length,
  }));
  assert.deepEqual(horizontal, { writing: "horizontal-tb", groups: horizontalGroups }, "horizontal layout is unchanged");
});

test("J: compact density keeps 44px touch targets on a coarse-pointer phone", async (t) => {
  const page = await pageFor(t, { hasTouch: true, isMobile: true, viewport: { width: 390, height: 780 } });
  const root = page.locator("#dense-registry");
  await root.locator(".gt-lane-title").first().waitFor();
  const sizes = await root.locator(".gt-labels .gt-label, .gt-labels .gt-hit").evaluateAll((targets) =>
    targets.map((target) => {
      const { width, height } = target.getBoundingClientRect();
      return Math.min(width, height);
    }));
  assert.ok(sizes.length > 0 && Math.min(...sizes) >= 44, `smallest target ${Math.min(...sizes)}px`);
  assert.deepEqual((await labelOverlaps(root)).overlaps, []);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
});
