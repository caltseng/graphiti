import assert from "node:assert/strict";
import { appendFileSync, writeFileSync } from "node:fs";
import { cpus, platform, release } from "node:os";
import { after, test } from "node:test";
import { geometry, nextFrame, pageFor, span } from "./timeline-helpers.mjs";

const recordsByTier = [109, 1_000, 10_000];
const viewport = { width: 1440, height: 900 };
const hostedVerticalZoomBudgetMs = { overview: 450, decades: 850, years: 2800, months: 2550 };
const metrics = [];
const chartShape = (root) => root.evaluate(async (host) => {
  const count = (selector) => host.querySelectorAll(selector).length;
  // The merged entry and relationship list renders while Key and lists is open.
  const toggle = host.querySelector(".gt-lists-toggle");
  toggle.click();
  for (let frame = 0; frame < 2; frame++) await new Promise(requestAnimationFrame);
  const shape = {
    charts: count(".graphiti-timeline"),
    axes: count(".gt-axis"),
    plots: count(".gt-surface > svg"),
    records: count(".gt-lists button[data-gt-action^='[\"node\",']"),
    relationships: count(".gt-lists button[data-gt-action^='[\"edge\",']"),
    pageOverflow: document.documentElement.scrollWidth > window.innerWidth,
  };
  toggle.click();
  return shape;
});
async function assertChart(root, records) {
  assert.deepEqual(await chartShape(root), {
    charts: 1, axes: 1, plots: 1, records, relationships: records - 109 + 90, pageOverflow: false,
  });
}

test("P0-11: the Observatory gallery switches fixtures and zooms one chart", async (t) => {
  const page = await pageFor(t, { viewport });
  const root = page.locator("#production-timeline");
  await root.scrollIntoViewIfNeeded();
  await root.locator(".gt-axis").waitFor();
  const plot = root.locator(".gt-viewport");
  const exhibit = page.locator("#production-timeline-exhibit");
  const fixture = exhibit.getByLabel("Records");
  const level = exhibit.getByLabel("Zoom level");
  const jump = exhibit.getByRole("button", { name: "Jump to level" });
  await root.getByRole("button", { name: "Switch timeline orientation" }).click();
  for (const records of [1_000, 10_000, 109]) {
    await fixture.selectOption(String(records));
    await assertChart(root, records);
    assert.equal(await plot.getAttribute("data-orientation"), "vertical");
    assert.equal(await level.inputValue(), "overview");
    if (records !== 1_000) continue;
    const range = root.locator(".gt-range");
    const fitRange = await range.textContent();
    await jump.click();
    await nextFrame(page);
    assert.notEqual(await range.textContent(), fitRange, "Overview can jump from fit to the 1970 window");
    await level.selectOption("months");
    await jump.click();
    await nextFrame(page);
    assert.equal(await root.locator(".graphiti-timeline").getAttribute("data-level"), "months");
    await root.getByRole("button", { name: "Fit timeline" }).click();
    assert.equal(await level.inputValue(), "overview");
  }
});

const view = (page) => page.evaluate(() => window.observatory.chart.getView());
const time = (page) => page.evaluate(() => performance.now());
const markGeometry = (drawing) => drawing.evaluate((svg) => {
  const marks = svg.querySelectorAll(".gt-duration, .gt-anchor, .gt-hollow-duration");
  return { count: marks.length, bounds: [...marks].slice(0, 8).map((mark) => {
    const { x, y, width, height } = mark.getBBox();
    return [x, y, width, height];
  }) };
});

async function checkMonthsWindow(page, plot) {
  const snapshot = () => plot.evaluate((viewport) => {
    const surface = viewport.querySelector(".gt-surface");
    const { left, right, top, bottom } = viewport.getBoundingClientRect();
    const rails = [...surface.querySelectorAll("[data-gt-mark]")].map((mark) => mark.dataset.gtMark);
    const cards = [...surface.querySelectorAll(".gt-labels .gt-label[data-gt-action]")];
    const routes = [...surface.querySelectorAll(".gt-calendar-wires .gt-calendar-route")];
    const card = cards.find((button) => {
      const box = button.getBoundingClientRect();
      const x = box.left + box.width / 2, y = box.top + box.height / 2;
      return x > left && x < right && y > top && y < bottom && button.contains(document.elementFromPoint(x, y));
    });
    // Dense true-date rails cover most of the lane, so scan a small grid for bare plot.
    const point = [0.5, 0.35, 0.65, 0.2, 0.8].flatMap((across) => [0.5, 0.35, 0.65, 0.2, 0.8].map((fraction) => ({
      x: left + (right - left) * across, y: top + (bottom - top) * fraction,
    }))).find(({ x, y }) => {
      const hit = document.elementFromPoint(x, y);
      return surface.contains(hit) && !hit.closest("button");
    });
    const railIndex = new Map(rails.map((key, index) => [key, index]));
    const lanes = new Map();
    for (const button of cards) {
      const index = railIndex.get(button.dataset.gtAction);
      if (index === undefined) continue;
      const lane = lanes.get(button.parentElement) ?? [];
      lanes.set(button.parentElement, lane);
      lane.push({ key: button.dataset.gtAction, index });
    }
    const outOfOrder = [...lanes.values()].flatMap((lane) =>
      lane.slice(1).filter((card, at) => card.index < lane[at].index).map(({ key }) => key));
    return { rails, nodes: surface.querySelectorAll("*").length, cards: cards.length, outOfOrder,
      orderedCards: [...lanes.values()].flatMap((lane) => lane.length > 1 ? lane.map(({ key }) => key) : []),
      cardKeys: cards.map((button) => button.dataset.gtAction), point, dragging: surface.classList.contains("is-panning"),
      groups: cards.filter((button) => {
        if (!button.classList.contains("gt-group-label")) return false;
        const box = button.getBoundingClientRect();
        const x = box.left + box.width / 2, y = box.top + box.height / 2;
        return x > left && x < right && y > top && y < Math.min(bottom, innerHeight);
      }).map((button) => button.dataset.gtAction),
      x: viewport.scrollLeft, range: viewport.scrollWidth - viewport.clientWidth,
      visibleRouteLayers: routes.filter((wire) => wire.style.display !== "none").length, routeLayers: routes.length,
      card: card && [card.dataset.gtAction, card.getAttribute("aria-label"), card.tabIndex] };
  });
  const start = await snapshot();
  assert.ok(start.rails.length > 0 && start.rails.length < 5_000, "only nearby lifespan rails mount");
  assert.ok(start.cards < 1_000, "off-screen cards are not mounted");
  assert.ok(start.visibleRouteLayers > 0 && start.visibleRouteLayers < start.routeLayers,
    "nearby routes draw while off-screen route layers skip layout");
  assert.ok(start.range > 0, "the full lane width is retained");
  const target = start.x < start.range / 2 ? start.range : 0;
  const scrollTo = async (x) => {
    await plot.evaluate((viewport, x) => { viewport.scrollLeft = x; }, x);
    await nextFrame(page);
  };
  assert.ok(start.point, "lane drag starts on the plot background");
  await page.mouse.move(start.point.x, start.point.y);
  await page.mouse.down();
  let scrolled;
  try {
    await page.mouse.move(start.point.x + (target > start.x ? -20 : 20), start.point.y);
    await scrollTo(target);
    scrolled = await snapshot();
    assert.ok(scrolled.dragging, "the pointer is still held in a lane drag");
  } finally {
    await page.mouse.up();
  }
  const initialRails = new Set(start.rails);
  assert.ok(scrolled.rails.some((key) => !initialRails.has(key)), "lane drag reveals previously unmounted rails before release");
  assert.ok(scrolled.card?.[1] && scrolled.card[2] === 0, "newly visible cards keep names and keyboard access");
  const initialCards = new Set(start.cardKeys);
  assert.ok(scrolled.orderedCards.some((key) => !initialCards.has(key)), "the drag reveals cards that share a lane");
  assert.deepEqual(scrolled.outOfOrder, [], "newly mounted cards keep lane paint and keyboard order");
  await scrollTo(start.x);
  const returned = await snapshot();
  assert.deepEqual(returned.rails, start.rails, "scrolling back restores rail order");
  assert.deepEqual(returned.card, start.card, "scrolling back restores the visible card and its name");
  // Use a settled layout rather than the translated drawing left by the pan measurement.
  await page.evaluate(() => {
    const { chart, observatoryDomain } = window.observatory;
    chart.setView({ ...chart.getView(), domain: observatoryDomain(3) });
  });
  await nextFrame(page);
  await scrollTo(0);
  const near = await snapshot();
  await scrollTo(near.range);
  const far = await snapshot();
  const reveal = await page.evaluate(({ near, far }) => {
    const { chart, productionTimeline } = window.observatory;
    const { start, end } = chart.getView().domain;
    const edges = productionTimeline(10_000).edges.filter(({ placement }) =>
      placement.kind === "point" && placement.date.firstDay >= start && placement.date.afterLastDay <= end);
    const findInternal = (candidates, opposite, fromFar) => {
      const distant = new Set(opposite);
      for (const key of candidates) {
        const [kind, ids] = JSON.parse(key);
        if (kind !== "group" || distant.has(key)) continue;
        const members = new Set(ids);
        const internal = edges.find(({ record }) => members.has(record.source) && members.has(record.target));
        if (internal) return { key, edge: internal.record.id, fromFar };
      }
    };
    return findInternal(near.groups, far.cardKeys, true) ?? findInternal(far.groups, near.cardKeys, false);
  }, { near, far });
  assert.ok(reveal, "the fixture has an internal relationship whose group starts outside one lane window");
  await scrollTo(reveal.fromFar ? 0 : near.range);
  const group = plot.locator(`.gt-group-label[data-gt-action=${JSON.stringify(reveal.key)}]`);
  // A tall preview clamped to the window can cover its own card once open; the hover has landed by then.
  await group.hover({ timeout: 3_000, force: true });
  await group.focus();
  await page.keyboard.press("Tab");
  assert.ok(await page.evaluate(() => Boolean(document.activeElement.closest(".gt-preview"))),
    "focus enters the group preview");
  await scrollTo(reveal.fromFar ? near.range : 0);
  await page.keyboard.press("Escape");
  assert.equal(await page.evaluate(() => document.activeElement.dataset.gtAction), reveal.key,
    "closing the preview restores focus to its off-screen trigger");
  await page.evaluate(() => document.activeElement.blur());

  await page.evaluate((id) => {
    const { chart } = window.observatory;
    chart.setView({ ...chart.getView(), selection: { kind: "edge", id } });
  }, reveal.edge);
  await nextFrame(page);
  await scrollTo(reveal.fromFar ? near.range : 0);
  assert.ok(!(await snapshot()).cardKeys.includes(reveal.key), "the reveal target starts unmounted");
  await page.locator("#scale-probe").getByRole("button", { name: "Reveal on timeline", exact: true }).press("Enter");
  await nextFrame(page);
  const revealed = await plot.evaluate((viewport, key) => {
    const card = viewport.querySelector(`.gt-labels [data-gt-action="${CSS.escape(key)}"]`);
    if (!card) return false;
    const box = card.getBoundingClientRect(), clip = viewport.getBoundingClientRect();
    return card === document.activeElement && box.right > clip.left + 16 && box.left < clip.right;
  }, reveal.key);
  assert.ok(revealed, "revealing an internal relationship scrolls its group into the lane viewport");
  return { surfaceNodes: start.nodes, mountedRails: start.rails.length, mountedCards: start.cards,
    visibleRouteLayers: start.visibleRouteLayers, totalRouteLayers: start.routeLayers };
}

async function measureZoom(page, button, trace) {
  await button.evaluate((button, trace) => {
    const chart = button.closest(".graphiti-timeline");
    const axis = chart.querySelector(".gt-axis");
    const drawing = chart.querySelector(".gt-surface > svg");
    button.addEventListener("click", ({ timeStamp }) => {
      window.zoomPaint = null;
      if (trace) performance.mark("scale-zoom-click");
      let axisPainted = false, drawingPainted = false;
      const observer = new MutationObserver((records) => {
        axisPainted ||= records.some(({ target }) => target === axis);
        drawingPainted ||= records.some(({ target }) => target === drawing);
        if (!axisPainted || !drawingPainted) return;
        observer.disconnect();
        requestAnimationFrame(() => {
          window.zoomPaint = performance.now() - timeStamp;
          if (trace) performance.mark("scale-zoom-axis-and-plot");
        });
      });
      observer.observe(axis, { childList: true });
      observer.observe(drawing, { childList: true });
    }, { capture: true, once: true });
  }, trace);
  await button.click({ timeout: 120_000 });
  // A vertical step zoom paints in tasks after the click, so wait for the repaint rather than one frame.
  await page.waitForFunction(() => Number.isFinite(window.zoomPaint), null, { timeout: 30_000 }).catch(() => {});
  const elapsed = await page.evaluate(() => window.zoomPaint);
  assert.ok(Number.isFinite(elapsed), "the zoom click repainted the date axis and plot");
  return elapsed;
}

async function measurePan(page, plot, orientation, level) {
  await plot.scrollIntoViewIfNeeded();
  await nextFrame(page);
  const box = await geometry(plot);
  // Start on plot background, not a moving card or an open preview left by the previous drag. Zoom motion can
  // still sweep a card under the chosen point, and hovering it opens a preview there, so the point is confirmed
  // after the pointer rests on it.
  const background = ({ x, y }) => {
    const target = document.elementFromPoint(x, y);
    return Boolean(target?.closest(".gt-surface") && !target.closest("button, .gt-preview"));
  };
  let point = null;
  for (let attempt = 0; attempt < 10 && !point; attempt++) {
    if (attempt) {
      await page.mouse.move(0, 0);
      await page.waitForTimeout(100);
    }
    const candidate = await page.evaluate(({ x, y, width, height }) => {
      for (const along of [.4, .25, .55]) {
        for (const across of [.5, .25, .75, .1, .9]) {
          const point = { x: x + width * along, y: y + height * across };
          const target = document.elementFromPoint(point.x, point.y);
          if (target?.closest(".gt-surface") && !target.closest("button, .gt-preview")) return point;
        }
      }
      return null;
    }, box);
    if (!candidate) continue;
    await page.mouse.move(candidate.x, candidate.y);
    await nextFrame(page);
    await nextFrame(page);
    if (await page.evaluate(background, candidate)) point = candidate;
  }
  assert.ok(point, "drag starts on the plot background");
  const { x, y } = point;
  const before = await view(page);
  const drawing = plot.locator(".gt-surface > svg");
  const position = () => drawing.evaluate((svg, vertical) => {
    const { x, y } = svg.getBoundingClientRect();
    return vertical ? y : x;
  }, orientation === "vertical");
  const initialPosition = await position();
  // Timestamped pointer and pan trace, reported only when the drawing fails to move (P0-11 drag investigation).
  await plot.evaluate((viewport, point) => {
    const t0 = performance.now();
    const describe = (node) => {
      if (!(node instanceof Element)) return String(node);
      const name = node.getAttribute("class")?.trim();
      return name ? `${node.localName}.${name.split(/\s+/).join(".")}` : node.localName;
    };
    const surface = viewport.querySelector(".gt-surface");
    window.panTrace = [];
    window.panTraceStop?.abort();
    window.panTraceStop = new AbortController();
    for (const type of ["pointerover", "pointerdown", "pointermove", "pointerup", "pointercancel", "pointerleave",
      "gotpointercapture", "lostpointercapture"]) {
      document.addEventListener(type, (event) => {
        if (window.panTrace.length > 80) return;
        const svg = surface.querySelector(":scope > svg");
        window.panTrace.push({ ms: Math.round((performance.now() - t0) * 10) / 10, type, x: event.clientX, y: event.clientY,
          target: describe(event.target), connected: surface.isConnected, surface: surface.className,
          pan: getComputedStyle(surface).getPropertyValue("--gt-pan"), translate: svg && getComputedStyle(svg).translate,
          svgs: surface.querySelectorAll(":scope > svg").length });
      }, { capture: true, signal: window.panTraceStop.signal });
    }
    window.panTraceHit = describe(document.elementFromPoint(point.x, point.y));
  }, point);
  await page.mouse.down();
  await page.evaluate(() => {
    window.panFrames = [];
    let last;
    const sample = (now) => {
      if (last !== undefined) window.panFrames.push(now - last);
      last = now;
      window.panFrame = requestAnimationFrame(sample);
    };
    window.panFrame = requestAnimationFrame(sample);
  });
  for (let i = 1; i <= 12; i++) {
    await page.mouse.move(x + (orientation === "horizontal" ? i * 8 : 0), y + (orientation === "vertical" ? i * 8 : 0));
    await page.evaluate(() => new Promise(requestAnimationFrame));
  }
  const frames = await page.evaluate(() => {
    cancelAnimationFrame(window.panFrame);
    return window.panFrames;
  });
  const moved = await position() - initialPosition;
  if (!(moved > 1)) {
    const trace = await page.evaluate(() => ({ hit: window.panTraceHit, events: window.panTrace }));
    console.error(`P0-11 drag trace (${orientation} ${level}, moved ${moved}): ${JSON.stringify({ point, box, ...trace })}`);
  }
  await page.evaluate(() => window.panTraceStop?.abort());
  assert.ok(moved > 1, `${level}: plotted data move before drag release`);
  const released = await time(page);
  await page.mouse.up();
  await nextFrame(page);
  const settleMs = (await time(page)) - released;
  const after = await view(page);
  assert.notEqual(after.domain.start, before.domain.start, `${level}: dragging pans the time domain`);
  assert.deepEqual(after.selection, before.selection, "dragging does not select");
  assert.ok(frames.length > 0, "drag produced frame intervals");
  frames.sort((a, b) => a - b);
  return { panFrameP95Ms: frames[Math.ceil(frames.length * .95) - 1], panFrames: frames.length, panSettleMs: settleMs };
}

for (const records of recordsByTier) {
  for (const orientation of ["horizontal", "vertical"]) {
    test(`P0-11: ${records} records, ${orientation}, all four zoom levels`, async (t) => {
      const page = await pageFor(t, { viewport, reducedMotion: "no-preference" });
      const spans = await page.evaluate(async () => {
        const fixture = await import("/demo/production-timeline.mjs");
        const host = document.createElement("main");
        host.id = "scale-probe";
        document.body.replaceChildren(host);
        await document.fonts.ready;
        window.observatory = { ...fixture, host };
        return fixture.observatorySpans;
      });
      await nextFrame(page);
      const firstRenderMs = await page.evaluate(async ({ records, orientation }) => {
        const { host, mountProductionTimeline } = window.observatory;
        const start = performance.now();
        // The release repaint is the P0-11 pan-settle measure; glide (M8) defers it and has its own budget test.
        window.observatory.chart = mountProductionTimeline(host, orientation, { records, motion: { glide: false } });
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        return performance.now() - start;
      }, { records, orientation });
      const root = page.locator("#scale-probe");
      const timeline = root.locator(".graphiti-timeline");
      const plot = root.locator(".gt-viewport");
      const drawing = plot.locator(".gt-surface > svg");
      const zoomIn = root.getByRole("button", { name: "Zoom in", exact: true });
      await assertChart(root, records);
      assert.equal(await plot.getAttribute("data-orientation"), orientation);
      assert.equal(await timeline.getAttribute("data-level"), "overview");
      assert.ok((await markGeometry(drawing)).count > 0, "fit renders visible dated marks");

      const levels = {};
      for (const [level, years] of Object.entries(spans)) {
        // Start at twice the target span so one native zoom step lands in the named level.
        await page.evaluate((years) => {
          const { chart, observatoryDomain } = window.observatory;
          chart.setView({ ...chart.getView(), domain: observatoryDomain(2 * years) });
        }, years);
        await nextFrame(page);
        const before = span((await view(page)).domain);
        const beforeMarks = await markGeometry(drawing);
        const traceLevels = (process.env.GRAPHITI_SCALE_ZOOM_TRACE_LEVELS ?? "years,months").split(",");
        const trace = records === 10_000 && orientation === "vertical" &&
          traceLevels.includes(level) && process.env.GRAPHITI_SCALE_ZOOM_TRACE;
        const browser = page.context().browser();
        if (trace) await browser.startTracing(page, { path: `${trace}-${level}.json`, categories: [
          "devtools.timeline", "disabled-by-default-devtools.timeline", "blink.user_timing", "v8.execute",
        ] });
        const zoomPaintMs = await measureZoom(page, zoomIn, Boolean(trace)).finally(async () => {
          if (trace) await browser.stopTracing();
        });
        const afterMarks = await markGeometry(drawing);
        assert.ok(span((await view(page)).domain) < before, `${level}: zoom reduced the visible span`);
        assert.equal(await timeline.getAttribute("data-level"), level);
        assert.ok(afterMarks.count > 0, `${level}: visible dated marks remain after zoom`);
        assert.notDeepEqual(afterMarks, beforeMarks, `${level}: zoom moves or changes plotted records`);
        levels[level] = { zoomPaintMs, ...await measurePan(page, plot, orientation, level) };
        assert.equal(await timeline.getAttribute("data-level"), level, "pan preserves the zoom level");
      }
      const monthsWindow = records === 10_000 && orientation === "vertical" ? await checkMonthsWindow(page, plot) : undefined;
      const result = { records, orientation, chromium: page.context().browser().version(), firstRenderMs, levels, monthsWindow };
      metrics.push(result);
      t.diagnostic(JSON.stringify(result));
      if (records === 10_000 && orientation === "vertical" && process.env.GRAPHITI_TIMELINE_ZOOM_BUDGET === "1") {
        const misses = Object.entries(hostedVerticalZoomBudgetMs).flatMap(([level, budget]) => {
          const elapsed = levels[level]?.zoomPaintMs;
          return Number.isFinite(elapsed) && elapsed <= budget ? [] : [`${level}: ${elapsed ?? "missing"} ms > ${budget} ms`];
        });
        assert.deepEqual(misses, [], "10k vertical axis and plot must repaint within each hosted zoom budget");
      }
    });
  }
}

for (const level of ["overview", "decades"]) {
  const name = level === "overview" ? "Overview" : "Decades";
  test(`P0-11: dense vertical ${name} mounts cards and rails as lanes enter view`, (t) =>
    checkDenseVerticalLanes(t, level));
}

async function checkDenseVerticalLanes(t, level) {
  const page = await pageFor(t, { viewport, reducedMotion: "reduce" });
  await page.evaluate(async (level) => {
    const { mountProductionTimeline, observatoryDomain, observatorySpans } = await import("/demo/production-timeline.mjs");
    const host = document.createElement("main");
    document.body.replaceChildren(host);
    await document.fonts.ready;
    const chart = mountProductionTimeline(host, "vertical", { records: 10_000, motion: { trace: false } });
    chart.setView({ ...chart.getView(), domain: observatoryDomain(observatorySpans[level]) });
  }, level);
  await nextFrame(page);

  const timeline = page.locator(".graphiti-timeline");
  assert.equal(await timeline.getAttribute("data-level"), level);
  const plot = timeline.locator(".gt-viewport");
  const scrollTo = async (far) => {
    await plot.evaluate((viewport, far) => { viewport.scrollLeft = far ? viewport.scrollWidth : 0; }, far);
    await nextFrame(page);
    return plot.evaluate((viewport) => ({
      scroll: viewport.scrollLeft,
      rails: [...viewport.querySelectorAll("[data-gt-mark]")].map((rail) => rail.dataset.gtMark),
      cards: [...viewport.querySelectorAll(".gt-labels .gt-label[data-gt-action]")]
        .filter((card) => card.tabIndex === 0 && card.getAttribute("aria-label"))
        .map((card) => card.dataset.gtAction),
    }));
  };
  const near = await scrollTo(false);
  const far = await scrollTo(true);
  assert.ok(near.rails.length > 0 && far.scroll > near.scroll, "the chart keeps its full lane extent");
  const nearRails = new Set(near.rails);
  assert.ok(far.rails.some((key) => !nearRails.has(key)), "scrolling mounts previously absent rails");
  assert.ok(far.cards.some((key) => !nearRails.has(key)), "new lanes have named, keyboard-reachable cards");
  assert.deepEqual(await scrollTo(false), near, "returning restores the original rails and tab order");

  const farRails = new Set(far.rails);
  const groupKey = near.cards.find((key) => JSON.parse(key)[0] === "group" && !farRails.has(key));
  assert.ok(groupKey, "one group starts outside the far lane window");
  const group = plot.locator(`.gt-group-label[data-gt-action=${JSON.stringify(groupKey)}]`);
  const heading = timeline.getByRole("region", { name: "Timeline selection details" }).getByRole("heading").first();
  const checkFocusReturn = async (control, key) => {
    await control.press("Enter");
    await page.keyboard.press("F2");
    assert.ok(await heading.evaluate((element) => element === document.activeElement), "F2 enters the group details");
    await scrollTo(true);
    await page.keyboard.press("Escape");
    assert.equal(await plot.evaluate((viewport) => viewport.ownerDocument.activeElement.dataset.gtAction), key,
      "closing group details restores focus to the off-screen group");
    assert.equal(await plot.evaluate((viewport) => viewport.scrollLeft), far.scroll, "closing details does not scroll the plot");
  };
  await checkFocusReturn(group, groupKey);

  await scrollTo(false);
  const names = plot.locator(".gt-lifespan-name:not(.gt-lifespan-hit)");
  const nameKey = await names.evaluateAll((controls, excluded) => controls.find((control) =>
    control.tabIndex === 0 && JSON.parse(control.dataset.gtAction)[0] === "group" &&
    !excluded.includes(control.dataset.gtAction))?.dataset.gtAction, [groupKey, ...farRails]);
  assert.ok(nameKey, "a named group rail starts outside the far lane window");
  await checkFocusReturn(names.and(plot.locator(`[data-gt-action=${JSON.stringify(nameKey)}]`)), nameKey);

  await scrollTo(false);
  const nodeKey = near.cards.find((key) => JSON.parse(key)[0] === "node" && nearRails.has(key) && !farRails.has(key));
  assert.ok(nodeKey, "one node with a mounted card and rail starts outside the far lane window");
  const inPlace = await plot.evaluate(async (viewport, key) => {
    const axis = viewport.parentElement.querySelector(".gt-axis")?.firstElementChild;
    const wires = viewport.querySelector(".gt-calendar-wires");
    const card = [...viewport.querySelectorAll(".gt-dated-card")].find((card) => card.dataset.gtAction === key);
    card.click();
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    return {
      axis: Boolean(axis?.isConnected),
      routes: Boolean(wires?.isConnected),
      selected: card.getAttribute("aria-pressed") === "true",
    };
  }, nodeKey);
  assert.deepEqual(inPlace, { axis: true, routes: true, selected: true },
    "selecting a node with tracing off preserves the axis and relationship layer");
  const withSelection = await scrollTo(true);
  assert.ok(withSelection.rails.includes(nodeKey) && withSelection.cards.includes(nodeKey),
    "the newly selected node keeps its card and rail across a lane scroll");
}

test("P0-11: dense vertical Decades restores pressed state on cached cards", async (t) => {
  const page = await pageFor(t, { viewport, reducedMotion: "reduce" });
  await page.evaluate(async () => {
    const { createTimeline, resetTimelineView } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const { observatoryDomain, observatorySpans } = await import("/demo/production-timeline.mjs");
    const point = (id, lane, value) => ({
      id, lane, label: id, kind: "station", placement: { kind: "point", date: { value } },
    });
    const lanes = Array.from({ length: 18 }, (_, i) => `Lane ${i + 1}`);
    const nodes = [{
      id: "ongoing", label: "Ongoing research station", lane: "Research", kind: "station",
      placement: { kind: "interval", start: { value: "1954-01-01" }, end: { kind: "ongoing" } },
    }, ...lanes.flatMap((lane, index) => Array.from({ length: 65 }, (_, i) =>
      point(`station-${index}-${i}`, lane, `${1967 + Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, "0")}-01`))),
    point("later", "Research", "1984-01-01"), point("oldest", "Extent", "1500-01-01"),
    point("latest", "Extent", "2025-01-01")];
    const model = createTimeline({ nodes, edges: [] }, {
      placementOf: (node) => node.placement, isStructural: () => false,
      lanes: { order: ["Research", ...lanes, "Extent"], of: (node) => node.lane },
    });
    if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
    const host = document.createElement("main");
    document.body.replaceChildren(host);
    await document.fonts.ready;
    const domain = observatoryDomain(observatorySpans.decades);
    window.scaleProbe = mountTimeline(host, model.value, {
      nodeLabel: (node) => node.label, density: "compact", maxPlotHeight: 620,
      initialView: { ...resetTimelineView(model.value, domain, "vertical"), domain },
      motion: { trace: false, glide: false },
    });
  });
  await nextFrame(page);

  const timeline = page.locator(".graphiti-timeline");
  assert.equal(await timeline.getAttribute("data-level"), "decades");
  const plot = timeline.locator(".gt-viewport");
  const action = (id) => `[data-gt-action='${JSON.stringify(["node", id])}']`;
  const card = timeline.locator(`.gt-node-label${action("ongoing")}`);
  const name = timeline.locator(`.gt-lifespan-name:not(.gt-lifespan-hit)${action("ongoing")}`);
  const cachedCard = await card.elementHandle();
  const pan = async (delta) => {
    const start = await plot.evaluate((viewport, delta) => {
      const surface = viewport.querySelector(".gt-surface");
      const { left, right, top, bottom } = viewport.getBoundingClientRect();
      for (let y = top + 20; y < Math.min(bottom, innerHeight) - 20; y += 12) {
        if (y + delta <= top + 8 || y + delta >= Math.min(bottom, innerHeight) - 8) continue;
        for (const fraction of [0.5, 0.35, 0.65, 0.2, 0.8]) {
          const x = left + (right - left) * fraction;
          const hit = document.elementFromPoint(x, y);
          if (hit?.closest(".gt-surface") === surface && !hit.closest("button, .gt-preview")) return { x, y };
        }
      }
    }, delta);
    assert.ok(start, "drag starts on bare plot");
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x, start.y + delta, { steps: 12 });
    await page.mouse.up();
    await nextFrame(page);
  };

  await pan(-440);
  assert.equal(await cachedCard.evaluate((element) => element.isConnected), false, "panning culls the card");
  await name.evaluate((element) => element.focus({ preventScroll: true }));
  await page.keyboard.press("Enter");
  await nextFrame(page);
  assert.deepEqual(await page.evaluate(() => window.scaleProbe.getView().selection), { kind: "node", id: "ongoing" });
  await pan(440);
  const state = () => cachedCard.evaluate((element) => ({
    mounted: element.isConnected, tabIndex: element.tabIndex, pressed: element.getAttribute("aria-pressed"),
  }));
  assert.deepEqual(await state(), { mounted: true, tabIndex: 0, pressed: "true" });

  await pan(-440);
  assert.equal((await state()).mounted, true, "the selected card stays mounted");
  await timeline.locator(`.gt-node-label${action("later")}`).evaluate((element) => element.focus({ preventScroll: true }));
  await page.keyboard.press("Enter");
  await nextFrame(page);
  assert.deepEqual(await page.evaluate(() => window.scaleProbe.getView().selection), { kind: "node", id: "later" });
  assert.equal((await state()).mounted, false, "changing selection releases the off-screen card");
  await pan(440);
  assert.deepEqual(await state(), { mounted: true, tabIndex: 0, pressed: "false" });
});

// GR3: an edge selection, or clearing one, leaves every card in place, so its paint reuses the settled card layout.
for (const orientation of ["horizontal", "vertical"]) {
  test(`GR3: 10000 records, ${orientation}, edge selection reuses the settled card layout`, async (t) => {
    const page = await pageFor(t, { viewport, reducedMotion: "reduce" });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Profiler.enable");
    await cdp.send("Profiler.startPreciseCoverage", { callCount: true, detailed: false });
    await page.evaluate(async (orientation) => {
      const { mountProductionTimeline } = await import("/demo/production-timeline.mjs");
      const host = document.createElement("main");
      document.body.replaceChildren(host);
      await document.fonts.ready;
      window.gr3 = mountProductionTimeline(host, orientation, { records: 10_000, motion: { glide: false } });
    }, orientation);
    const settle = async () => {
      await nextFrame(page);
      await page.waitForTimeout(400);
      await nextFrame(page);
    };
    const calls = async () => {
      const { result } = await cdp.send("Profiler.takePreciseCoverage");
      const counts = { preparePaint: 0, layoutPaint: 0 };
      for (const { url, functions } of result) {
        if (!url.endsWith("/dist/timeline-browser.js")) continue;
        for (const { functionName, ranges } of functions) {
          if (functionName in counts) counts[functionName] += ranges[0].count;
        }
      }
      return counts;
    };
    // Settled control rectangles, drawn path/line/rect attributes and what a pointer hits at each control.
    const shape = () => page.evaluate(() => {
      const root = document.querySelector(".graphiti-timeline");
      const round = (value) => Math.round(value * 10) / 10;
      const controls = [...root.querySelectorAll(".gt-labels [data-gt-action]")].map((node) => {
        const { x, y, width, height } = node.getBoundingClientRect();
        return [node.dataset.gtAction, round(x), round(y), round(width), round(height)];
      }).sort((a, b) => JSON.stringify(a) < JSON.stringify(b) ? -1 : 1);
      const drawn = [...root.querySelectorAll(".gt-surface svg :is(path, line, rect)")].map((node) =>
        [node.localName, ...["d", "x", "y", "x1", "y1", "x2", "y2", "width", "height"].map((name) => node.getAttribute(name))]
          .join(" ")).sort();
      const hits = controls.slice(0, 40).map(([, x, y, width, height]) =>
        document.elementFromPoint(x + width / 2, y + height / 2)?.closest("[data-gt-action]")?.dataset.gtAction ?? null);
      return { controls: controls.length, rects: controls, drawn, hits };
    });
    const select = async (selection) => {
      await page.evaluate((selection) => window.gr3.setView({ ...window.gr3.getView(), selection }), selection);
      await settle();
    };
    const edge = { kind: "edge", id: "transfer-1-3" };
    const node = { kind: "node", id: "annex-1010" };
    await page.waitForTimeout(1_500);
    await settle();
    await calls();

    const none = await shape();
    await select(edge);
    let count = await calls();
    assert.deepEqual(await page.evaluate(() => window.gr3.getView().selection), edge, "the edge record stays selected");
    assert.ok(count.preparePaint >= 1, `selecting an edge still paints: ${JSON.stringify(count)}`);
    assert.equal(count.layoutPaint, 0, `selecting an edge reuses the settled layout: ${JSON.stringify(count)}`);
    const edged = await shape();
    assert.deepEqual(edged, none, "an edge selection keeps every rectangle, path and hit");
    const pressed = await page.locator(".graphiti-timeline [aria-pressed='true']").evaluateAll((nodes) =>
      [...new Set(nodes.map((node) => node.dataset.gtAction))]);
    assert.ok(pressed.every((key) => key === JSON.stringify(["edge", edge.id])), `only the edge is pressed: ${pressed}`);

    await select(null);
    count = await calls();
    assert.equal(count.layoutPaint, 0, `clearing an edge reuses the settled layout: ${JSON.stringify(count)}`);
    assert.deepEqual(await shape(), none, "clearing the edge restores the same geometry");

    // A node selection changes what is drawn and still lays out once.
    await select(node);
    assert.equal((await calls()).layoutPaint, 1, "a node selection lays the plot out");
    await select(edge);
    assert.equal((await calls()).layoutPaint, 1, "leaving a node selection lays the plot out");
    assert.deepEqual(await shape(), edged, "node then edge reaches the same edge geometry");

    // Resize and zoom invalidate the retained layout; the reused layout must match a fresh one.
    await page.setViewportSize({ width: viewport.width - 160, height: viewport.height });
    await settle();
    assert.ok((await calls()).layoutPaint >= 1, "a resize lays the plot out");
    await select(null);
    assert.equal((await calls()).layoutPaint, 0, "clearing an edge after a resize reuses that layout");
    const resized = await shape();
    await page.setViewportSize(viewport);
    await settle();
    assert.ok((await calls()).layoutPaint >= 1, "restoring the size lays the plot out");
    assert.deepEqual(await shape(), none, "a fresh layout matches the geometry the reused layout drew");
    await select(edge);
    assert.equal((await calls()).layoutPaint, 0);
    assert.notDeepEqual(resized, none, "the narrower plot is a different layout");

    const original = await page.evaluate(() => window.gr3.getView().domain);
    const zoomed = await page.evaluate(() => {
      const { domain } = window.gr3.getView();
      const quarter = (domain.end - domain.start) / 4;
      window.gr3.setView({ ...window.gr3.getView(), domain: { start: domain.start + quarter, end: domain.end - quarter } });
      return window.gr3.getView().domain;
    });
    await settle();
    assert.ok((await calls()).layoutPaint >= 1, "a zoom lays the plot out");
    const zoomedEdge = await shape();
    await select(null);
    assert.equal((await calls()).layoutPaint, 0, "clearing an edge after a zoom reuses that layout");
    assert.deepEqual((await page.evaluate(() => window.gr3.getView())).domain, zoomed);
    const reused = await shape();
    assert.equal(reused.controls, zoomedEdge.controls, "clearing the edge keeps every zoomed control");
    // A zoomed edge label shows only while selected; compare the reused paint with a fresh zoomed layout.
    await page.setViewportSize({ width: viewport.width - 160, height: viewport.height });
    await settle();
    await page.setViewportSize(viewport);
    await settle();
    assert.ok((await calls()).layoutPaint >= 1, "the resize round trip lays the zoomed plot out afresh");
    assert.deepEqual((await page.evaluate(() => window.gr3.getView())).domain, zoomed);
    assert.deepEqual(await shape(), reused, "the reused zoomed layout matches a fresh one");
    // An edge selection that arrives with a zoom must not reuse the layout of the old domain.
    await page.evaluate(({ edge, domain }) => window.gr3.setView({ ...window.gr3.getView(), selection: edge, domain }),
      { edge, domain: original });
    await settle();
    assert.ok((await calls()).layoutPaint >= 1, "an edge selection with a zoom lays the plot out");
    assert.deepEqual(await shape(), edged, "the zoom back with an edge selection reaches the original edge geometry");
    await cdp.send("Profiler.stopPreciseCoverage");
  });
}

after(() => {
  const report = { viewport, density: "compact",
    environment: { platform: platform(), release: release(), cpu: cpus()[0]?.model, logicalCpus: cpus().length },
    measurements: metrics };
  const json = JSON.stringify(report, null, 2);
  if (process.env.GRAPHITI_TIMELINE_BENCHMARK_OUTPUT) writeFileSync(process.env.GRAPHITI_TIMELINE_BENCHMARK_OUTPUT, `${json}\n`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Observatory timeline scale\n\n\`\`\`json\n${json}\n\`\`\`\n`);
  }
});
