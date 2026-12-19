import assert from "node:assert/strict";
import { test } from "node:test";
import { nextFrame, pageFor, viewOf } from "./timeline-helpers.mjs";

const transitionGroup = JSON.stringify(["group", ["first", "second"]]);
const transitionMember = JSON.stringify(["node", "first"]);
const transitionSelection = { kind: "edge", id: "league>un" };

async function mountMotionProbe(page, years, centered = false) {
  await page.evaluate(async ({ years, selection, centered }) => {
    const { createTimeline, resetTimelineView } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const { states, statesOptions, statesPresentation } = await import("/demo/ww2-fixtures.mjs");
    const ids = new Set(["de-empire", "nazi", "league", "un"]);
    // Synthetic pairs straddle the measured collision thresholds. Real occupation zones
    // began on the same day and can never unfold into separate cards.
    const sample = (id, lane, value) => ({ id, kind: "state", label: id, lane,
      at: { kind: "point", date: { value } } });
    const result = createTimeline({
      nodes: [...states.nodes.filter(({ id }) => ids.has(id)),
        // Keep the focused pair in view even at the widest wheel step.
        ...(centered ? [sample("later", "pair", "2000-01-01")] : []),
        sample("first", "pair", "1945-06-05"), sample("second", "pair", "1948-08-01"),
        sample("spring", "season", "1945-10-01"), sample("autumn", "season", "1946-04-28"),
        sample("east", "district", "1942-01-01"), sample("west", "district", "1950-01-01")],
      edges: states.edges.filter(({ source, target }) => ids.has(source) && ids.has(target)),
    }, { ...statesOptions, lanes: { ...statesOptions.lanes, order: ["pair", "season", "district", ...statesOptions.lanes.order] } });
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    const host = document.createElement("section");
    host.id = "motion-probe";
    host.style.width = "1360px";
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
        curatedGroups: [{ title: "Station openings", members: ["first", "second"] }],
      },
      initialView: { ...resetTimelineView(result.value), domain: window.zoomWindow(years), selection },
      onLevelChange: ({ level }) => window.zoomChanges.push(level),
    });
  }, { years, selection: transitionSelection, centered });
  return page.locator("#motion-probe .gt-surface");
}

test("T: wheel scrubs each level both ways without flicker and returns focus to the exact member", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 }, reducedMotion: "no-preference" },
    { beforeNavigate: (page) => page.clock.install({ time: new Date(0) }) });
  await page.clock.pauseAt(new Date(3_600_000));
  // Keep the focus pair on one track so this test exercises folding across time levels.
  await page.addStyleTag({ content: `#motion-probe .gt-dated-card:is([aria-label="first"],
    [data-gt-action='["node","first"]']) { min-block-size: 90px; }` });
  const plot = await mountMotionProbe(page, 18, true);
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
    // Feedback transitions on the focused card are CSSTransitions; sample the zoom morph.
    const sample = surface.getAnimations({ subtree: true }).find((animation) => !(animation instanceof CSSTransition));
    const axis = surface.querySelector(":scope > svg > g");
    const origin = axis.transform.baseVal.getItem(0).matrix.e;
    const focus = document.activeElement?.dataset.gtAction;
    // The folded group has one start dot at its first member's date.
    const tick = focus && surface.querySelector(`.gt-lifespan[data-gt-mark="${CSS.escape(focus)}"] .gt-anchor`);
    const domain = window.probe.getView().domain;
    const expected = (Date.parse("1945-06-05") / 86_400_000 - domain.start) / (domain.end - domain.start) *
      (Number(axis.ownerSVGElement.getAttribute("width")) - origin - 16);
    return {
      level: window.probe.getLevel(), selection: window.probe.getView().selection,
      focus,
      time: sample?.currentTime, duration: sample?.effect.getTiming().duration,
      copiesAreInert: !ghost || ghost.inert && !ghost.querySelector("button, [data-gt-action], [tabindex]"),
      tickAligned: tick && Math.abs(Number(tick.getAttribute("cx")) - expected) < 0.1,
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
    [20.2, "decades", transitionMember], [19.9, "years", transitionMember],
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
      const preview = page.getByRole("region", { name: /Timeline preview: Station openings/ });
      assert.match(await preview.textContent(), /first/);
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
  assert.ok(await plot.locator("svg .gt-anchor").count());
  assert.equal(await plot.locator(".gt-motion").count(), 0);
  const notch = await wheel(48);
  assert.equal(notch.level, "decades");
  if (notch.duration !== undefined) assert.equal(notch.duration, 220);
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
    const reversed = await progress();
    assert.ok(reversed === undefined || reversed < forward,
      `${years}: pinch reversal restores identical marks or scrubs back (${forward} -> ${reversed})`);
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

test("T: a lifespan crosses the leading edge without a pinned card during a same-level pinch", async (t) => {
  const page = await pageFor(t, { hasTouch: true, viewport: { width: 1440, height: 900 }, reducedMotion: "no-preference" });
  const plot = await mountMotionProbe(page, 14);
  await page.evaluate(() => {
    const center = Date.parse("1939-01-01") / 86_400_000;
    window.probe.setView({ ...window.probe.getView(), domain: { start: center - 7 * 365.2425, end: center + 7 * 365.2425 } });
  });
  await nextFrame(page);
  await plot.locator(".gt-motion").waitFor({ state: "detached" });
  const line = plot.locator("line[data-member='nazi']");
  assert.ok(await line.evaluate(node => node.x1.baseVal.value > 0));
  const cdp = await page.context().newCDPSession(page);
  const box = await page.locator("#motion-probe .gt-viewport").boundingBox();
  assert.ok(box);
  const touch = (type, radius) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] :
    [-1, 1].map((side, id) => ({ id, x: box.x + box.width / 2 + side * radius, y: box.y + 35 })) });
  await touch("touchStart", 100);
  await touch("touchMove", 145);
  await nextFrame(page);
  assert.equal(await page.evaluate(() => window.probe.getLevel()), "years");
  assert.ok(await line.evaluate(node => node.x1.baseVal.value < 0 && node.x2.baseVal.value > 0));
  assert.equal(await plot.locator(".gt-context-card").count(), 0);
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
    const group = plot.locator(".gt-group-stack").first();
    const previewDuration = await group.evaluate((node) => {
      node.focus({ preventScroll: true });
      return node.closest(".graphiti-timeline").querySelector(".gt-preview").getAnimations()[0]?.effect.getTiming().duration;
    });
    assert.equal(previewDuration, reduced ? 100 : 120);
    await page.evaluate(() => window.probe.destroy());
    assert.equal(await plot.count(), 0);
  }
});

test("M0: timeline cancels live motion without dropping the chart, view or selection", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 }, reducedMotion: "no-preference" });
  const plot = await mountMotionProbe(page, 62);
  const result = await plot.evaluate(async (surface) => {
    const chart = window.probe;
    const go = async (span) => {
      chart.setView({ ...chart.getView(), domain: window.zoomWindow(span) });
      await new Promise(requestAnimationFrame);
    };
    await go(58);
    const wasAnimating = surface.hasAttribute("data-motion");
    const invalid = chart.setMotion({ transitions: "off" });
    const survivedInvalid = surface.hasAttribute("data-motion");
    const view = chart.getView();
    chart.setMotion({ transitions: false, feedback: false });
    const sameView = JSON.stringify(view) === JSON.stringify(chart.getView());
    await go(62);
    await go(58);
    surface.querySelector(".gt-group-stack").focus({ preventScroll: true });
    const disabled = surface.getAnimations({ subtree: true }).length +
      surface.closest(".graphiti-timeline").querySelector(".gt-preview").getAnimations().length;
    chart.setMotion({ level: "off" });
    await go(62);
    return { wasAnimating, invalid, survivedInvalid, sameView, disabled,
      off: !surface.querySelector(".gt-motion"), selection: chart.getView().selection, connected: surface.isConnected };
  });
  assert.equal(result.invalid.diagnostics[0].field, "motion.transitions");
  assert.equal(result.disabled, 0);
  assert.deepEqual(result.selection, transitionSelection);
  assert.ok(result.wasAnimating && result.survivedInvalid && result.sameView && result.off && result.connected);
});
