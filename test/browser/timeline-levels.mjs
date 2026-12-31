import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { focusedMark, nextFrame, pageFor, span, viewOf } from "./timeline-helpers.mjs";
import { assertCitations } from "./citations-helpers.mjs";

test("GR-BB-01: station-log group titles and summaries open their own details", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1280, height: 800 } });
  const root = page.locator("#station-log");
  const heading = root.locator(".gt-inspector:not([hidden]) h3");
  for (const [width, height, name, summary] of [
    [1280, 800, /East Beacon Lab.*West Tide Station/, /^2 members/],
    [1280, 800, /Atlas Field Program.*Foghorn Annex/, /^3 members/],
    [390, 844, /Shoal Observatory.*Foghorn Annex/, /^6 members/],
  ]) {
    await page.setViewportSize({ width, height });
    for (const line of width === 390 ? ["summary"] : ["summary", "title", "keyboard"]) {
      await page.mouse.move(0, 0);
      await page.reload();
      const card = root.locator(".gt-surface .gt-group-stack").filter({ hasText: name });
      assert.match(await card.locator(".gt-group-context").textContent(), summary);
      if (line === "keyboard") {
        await card.press("Enter");
      } else {
        const point = await card.evaluate((button, line) => {
          const range = document.createRange();
          if (line === "title") range.selectNode(button.firstChild);
          else range.selectNodeContents(button.querySelector(".gt-group-context"));
          const rect = range.getClientRects()[0];
          const bounds = button.getBoundingClientRect();
          return { x: Math.max(rect.left, bounds.left, 0) + 12, y: rect.top + rect.height / 2 };
        }, line);
        await page.mouse.click(point.x, point.y);
      }
      await heading.waitFor({ timeout: 5000 });
      assert.match(await heading.textContent(), name, `${line} opens the displayed group`);
    }
  }

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.mouse.move(0, 0);
  await page.reload();
  await root.locator(".gt-surface svg > g").waitFor({ state: "attached" });
  const point = await root.locator(".gt-surface").evaluate((surface) => {
    const box = surface.getBoundingClientRect();
    for (let y = box.top; y < box.bottom; y += 4) {
      for (let x = box.left; x < box.right; x += 8) {
        const target = document.elementFromPoint(x, y)?.closest("button");
        if (target?.matches('.gt-lifespan-name[data-gt-action=\'["node","shoal"]\']')) return { x, y };
      }
    }
    return null;
  });
  assert.ok(point, "Shoal has an uncovered lifespan target");
  await page.mouse.click(point.x, point.y);
  const selection = await page.evaluate(() => window.graphitiTimelines[0].flat.getView().selection);
  assert.deepEqual(selection, { kind: "node", id: "shoal" });
});

const ddayCitations = [
  [3, "D-Day archive <catalogue>", "#citation-destination"],
  [8, "Oral history <transcript>", "#citation-destination"],
];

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
  await page.evaluate(async (ddayCitations) => {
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
        source: "D-Day archive, catalogue 7; Oral history <transcript>",
        citations: ddayCitations.map(([marker, name, href]) => ({ marker, name, href })),
      }),
      ...(node.id === "paris" && { source: "Paris archive notes" }),
    }));
    const destination = document.createElement("h2");
    destination.id = "citation-destination";
    destination.textContent = "Citation destination";
    document.querySelector("main").append(destination);
    events.push({ id: "uncertain", label: "Approximate year",
      placement: { kind: "point", date: { value: "1945", approximate: true } },
      sourceLink: { label: "Approximate year archive", href: "#citation-destination" } });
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
      name: "Overlapping periods probe", inspector: false, nodeLabel: (node) => node.label,
      initialView: { ...resetTimelineView(result.value), domain: {
        start: day("1944-05-01"), end: day("1946-01-08") } },
      presentationData: { events: events.filter((event) => event.id === "dday"), contextPeriods: [period, period] },
    });
  }, ddayCitations);
  await nextFrame(page);
  const root = page.locator("#months-probe");
  assert.equal(await root.locator(".gt-period-label").first().textContent(), "Second World War");
  assert.equal(await root.locator(".gt-event-heading").first().textContent(), "Documented wartime events and historical records");
  assert.match(await root.locator(".gt-period-label").first().getAttribute("aria-label"), /Sep 1939 to Sep 1945/);
  const axisLabels = await root.locator(".gt-axis .gt-date").evaluateAll((nodes) =>
    nodes.map((node) => ({ left: node.getBoundingClientRect().left, right: node.getBoundingClientRect().right })));
  assert.ok(axisLabels.every((box, i) => !i || box.left >= axisLabels[i - 1].right + 8));
  assert.match(await root.locator('.gt-event-label[data-gt-action*="uncertain"]').textContent(), /About 1945/);
  assert.equal(await root.locator(`.gt-event-label[data-gt-action='["event","paris"]']`).textContent(),
    "Liberation of Paris · Aug 1944");
  assert.equal(await root.locator('.gt-event-point[data-event-id="uncertain"]').count(), 0);
  assert.equal(await root.locator('.gt-event-uncertain[data-event-id="uncertain"]').count(), 1);
  assert.equal(await root.locator(".gt-event-label:not(.gt-tiles *)").first().evaluate(
    (label) => getComputedStyle(label).backgroundColor), "rgba(0, 0, 0, 0)");
  assert.notEqual(await page.locator("#overlapping-periods-probe .gt-event-label").first().evaluate(
    (label) => getComputedStyle(label).backgroundColor), "rgba(0, 0, 0, 0)");
  for (const orientation of ["horizontal", "vertical"]) {
    if (orientation === "vertical") {
      await page.evaluate(() => window.probe.setOrientation("vertical"));
      await nextFrame(page);
      assert.match(await root.locator(".gt-key-period").textContent(), /Second World War/);
      assert.equal(await root.locator(".gt-axis").count(), 1);
      assert.ok(await root.locator(".gt-viewport").evaluate((plot) =>
        plot.getBoundingClientRect().right <= innerWidth && document.documentElement.scrollWidth <= innerWidth),
      "vertical events and records share a plot that contains any lane overflow");
    }
    const collisions = await root.evaluate((element) => {
      const buttons = [...element.querySelectorAll(".gt-event-label:not(.gt-tiles *)")];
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
  const eventIds = await root.locator(".gt-event-label:not(.gt-tiles *)").evaluateAll((buttons) =>
    [...new Set(buttons.map((button) => JSON.parse(button.dataset.gtAction)[1]))].sort());
  // A 390px host inside the wide window, then a real phone window.
  for (const phoneWindow of [false, true]) {
    if (phoneWindow) await page.setViewportSize({ width: 390, height: 844 });
    await root.evaluate((host) => { host.style.width = "min(390px, 100%)"; });
    await nextFrame(page);
    assert.ok(await root.locator(".gt-viewport").evaluate((plot) =>
      plot.getBoundingClientRect().right <= innerWidth && document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(await root.locator(".gt-event-label:not(.gt-tiles *)").evaluateAll((buttons) =>
      buttons.map((button) => JSON.parse(button.dataset.gtAction)[1]).sort()), eventIds);
    assert.ok(await root.locator(".gt-event-label:not(.gt-tiles *)").evaluateAll((buttons) =>
      buttons.every((button) => button.scrollWidth <= button.clientWidth + 1 && button.scrollHeight <= button.clientHeight + 1)));
    assert.ok(await root.locator(".gt-event-heading").evaluateAll((headings) => headings.every((heading) =>
      heading.scrollWidth <= heading.clientWidth + 1 && heading.scrollHeight <= heading.clientHeight + 1)));
    assert.deepEqual(await viewOf(page), beforeNarrow);
    const narrowEvent = root.locator('.gt-event-label[data-gt-action*="dday"]');
    await narrowEvent.focus();
    await page.keyboard.press("Enter");
    await assertCitations(root.locator(".gt-inspector > p"), ddayCitations);
    await page.keyboard.press("Escape");
    assert.equal(await focusedMark(page, "#months-probe"), '["event","dday"]');
    assert.deepEqual((await viewOf(page)).selection, { kind: "node", id: "nazi" });
  }
  await root.evaluate((host) => { host.style.removeProperty("width"); });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => window.probe.setOrientation("horizontal"));
  await nextFrame(page);
  await assertEventCitations(page, root);
  const withoutInspector = page.locator("#overlapping-periods-probe");
  const event = withoutInspector.locator('.gt-event-label[data-gt-action*="dday"]');
  await event.press("Enter");
  assert.equal(await withoutInspector.locator(".gt-inspector").count(), 0);
  await assertCitations(withoutInspector.locator(".gt-event-details > p"), ddayCitations);
  await page.keyboard.press("F2");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  const source = withoutInspector.getByRole("link", { name: "Source 3: D-Day archive <catalogue>" });
  assert.ok(await source.evaluate((link) => link === document.activeElement));
  await page.keyboard.press("Escape");
  assert.equal(await source.count(), 0);
  assert.ok(await event.evaluate((button) => button === document.activeElement));
});

async function assertEventCitations(page, root) {
  const citationDestination = new URL("#citation-destination", page.url()).href;
  const inspector = root.locator(".gt-inspector");
  await root.locator(`.gt-event-label[data-gt-action='["event","paris"]']`).press("Enter");
  assert.match(await inspector.locator("p").textContent(), /Paris archive notes$/);
  assert.doesNotMatch(await inspector.textContent(), /\bSource:/);
  assert.equal(await inspector.getByRole("link").count(), 0);
  await page.keyboard.press("Escape");
  await root.locator('.gt-event-label[data-gt-action*="uncertain"]').press("Enter");
  await assertCitations(inspector.locator("p"), [[1, "Approximate year archive", "#citation-destination"]]);
  await page.keyboard.press("Escape");
  const event = root.locator('.gt-event-label[data-gt-action*="dday"]');
  await event.press("Enter");
  assert.match(await inspector.textContent(), /6 Jun 1944/);
  assert.equal(await inspector.locator("p").count(), 1);
  assert.match(await inspector.locator("p").textContent(), /D-Day archive, catalogue 7; Oral history <transcript>/);
  await assertCitations(inspector.locator("p"), ddayCitations);
  const citation = inspector.getByRole("link", { name: "Source 3: D-Day archive <catalogue>", exact: true });
  assert.equal(await citation.getAttribute("href"), "#citation-destination");
  await page.keyboard.press("F2");
  await page.keyboard.press("Tab");
  assert.ok(await inspector.getByRole("button", { name: "Close details" }).evaluate((button) => button === document.activeElement));
  await page.keyboard.press("Tab");
  assert.ok(await citation.evaluate((link) => link === document.activeElement && link.matches(":focus-visible") &&
    getComputedStyle(link).outlineStyle === "solid"));
  await page.keyboard.press("Escape");
  assert.deepEqual((await viewOf(page)).selection, { kind: "node", id: "nazi" });
  assert.equal(await focusedMark(page, "#months-probe"), '["event","dday"]');
  await page.keyboard.press("Enter");
  await page.keyboard.press("F2");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await page.waitForURL(citationDestination);
}

test("P0-12: narrow vertical zoom anchors the date under the pointer in the shared plot", async (t) => {
  for (const touch of [false, true]) {
    const page = await pageFor(t, touch
      ? { hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } }
      : { viewport: { width: 1440, height: 900 } });
    // Both gestures start at years, then cross into months and reveal event tracks.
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
    const bands = root.locator(".gt-period-band:not(.gt-overscan *, .gt-tiles *)");
    assert.equal(await bands.count(), 1);
    const laneBand = bands.last();
    const plot = root.locator(".gt-viewport");
    // The period ends on 1945-09-02, so the bottom edge is drawn at that date.
    const edge = async () => {
      const box = await laneBand.boundingBox();
      return { x: Math.round(box.x + 20), y: box.y + box.height };
    };
    const positionBand = async () => {
      await plot.evaluate((node) => {
        node.closest(".graphiti-timeline").scrollIntoView({ block: "start" });
        const band = node.querySelector(".gt-period-band").getBoundingClientRect();
        node.scrollTop += band.bottom - node.getBoundingClientRect().top - node.clientHeight * .65;
      });
      await nextFrame(page);
    };
    // The last pinch returns to its starting separation without lifting: its final sample has
    // factor 1 after repainting into months and must still zoom about the captured date.
    const gestures = touch ? [[20, 35, 50, 65], [65, 50, 35, 20], [20, 35, 50, 65, 20]] : [[-120, 120]];
    const levels = [];
    for (const gesture of gestures) {
      await positionBand();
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
        // Each sample repaints the resized scale before the next one arrives.
        await nextFrame(page);
        assert.notEqual(span((await viewOf(page)).domain), before);
        const level = await page.evaluate(() => window.probe.getLevel());
        if (!touch) assert.equal(level, step < 0 ? "months" : "years");
        assert.equal(await bands.count(), 1);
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
    assert.deepEqual([...new Set(levels)].sort(), ["months", "years"]);
    if (touch) continue;
    // A plain mouse drag still pans along the columns, carrying its date with the pointer.
    for (const level of ["years", "months"]) {
      for (const direction of [-1, 1]) {
        await positionBand();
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
        const before = (await viewOf(page)).domain;
        for (let step = 0; step < 3; step++) {
          y += direction * 40;
          await page.mouse.move(x, y, { steps: 2 });
          await nextFrame(page);
          assert.deepEqual((await viewOf(page)).domain, before, "the domain is committed once, after release");
          const after = await edge();
          assert.ok(Math.abs(after.y - 1 - y) < 4, `drag ${level} ${direction} ${step}: ${after.y - 1 - y}px`);
        }
        await page.mouse.up();
        assert.notDeepEqual((await viewOf(page)).domain, before);
      }
    }
  }
});
test("P0-12: vertical card titles keep whole words where space permits", async (t) => {
  for (const [width, height] of [[390, 844], [1280, 800]]) {
    const page = await pageFor(t, { viewport: { width, height }, hasTouch: width === 390, isMobile: width === 390 });
    const word = "ElectroencephalographicIndex";
    await page.evaluate(async (word) => {
      const { createTimeline, resetTimelineView } = await import("/dist/timeline.js");
      const { mountTimeline } = await import("/dist/timeline-browser.js");
      const model = createTimeline({ nodes: [
        { id: "whole", kind: "station", label: `${word} ${"W".repeat(256)}`, date: "1944-05-01" },
        { id: "end", kind: "station", label: "End of fixture", date: "1945-08-01" },
      ], edges: [] }, {
        placementOf: (node) => ({ kind: "point", date: { value: node.date } }),
        isStructural: () => false,
        lanes: { order: ["stations"], of: () => "stations" },
      });
      if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
      const host = document.createElement("section");
      host.id = "wrap-probe";
      const style = document.createElement("style");
      style.textContent = "#wrap-probe .gt-dated-card { font: 600 12px/1.2 monospace; }";
      document.head.append(style);
      document.body.prepend(host);
      mountTimeline(host, model.value, {
        name: "Wrapping probe", density: "compact", nodeLabel: (node) => node.label,
        initialView: { ...resetTimelineView(model.value), orientation: "vertical" },
      });
    }, word);
    await nextFrame(page);
    const root = page.locator("#wrap-probe [data-columns]");
    const metrics = (id) => root.locator(`.gt-node-label[data-gt-action='["node","${id}"]']`).evaluate((card) => {
      const title = card.firstChild;
      const fragments = [];
      const range = document.createRange();
      for (const match of title.textContent.matchAll(/\S+/g)) {
        range.setStart(title, match.index);
        range.setEnd(title, match.index + match[0].length);
        fragments.push(range.getClientRects().length);
      }
      return { fragments, client: card.clientWidth, scroll: card.scrollWidth };
    });
    const whole = await metrics("whole");
    assert.equal(whole.fragments[0], 1, "the first word fits on one line");
    assert.ok(whole.fragments[1] > 1, "the oversized word in the same title wraps");
    assert.equal(whole.scroll, whole.client);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth === document.documentElement.clientWidth));
  }
});

test("P0-12: narrow vertical lane overflow preserves focused preview", async (t) => {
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
  assert.equal(await root.locator(".gt-axis").count(), 1);
  assert.equal(await root.locator(".gt-panel").count(), 0);
  assert.ok(await root.locator(".gt-viewport").evaluate((plot) => plot.scrollWidth > plot.clientWidth));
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
  await relationships.getByText("1009–now", { exact: true }).waitFor();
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

  const detail = root.locator(".gt-inspector");
  const heading = detail.getByRole("heading", { level: 3 }).first();
  const correspondence = incoming.getByRole("button", { name: /Exchanged letters.*Non-structural link/ });
  const choose = (id) => page.evaluate((id) => window.probe.setView({
    ...window.probe.getView(), selection: { kind: "edge", id },
  }), id);
  await choose("exchange");
  await exchange.press("F2");
  assert.ok(await heading.evaluate((node) => node === document.activeElement));
  await heading.press("Escape");
  assert.ok(await exchange.evaluate((button) => button === document.activeElement));

  await exchange.focus();
  const scroll = await page.evaluate(() => scrollY);
  await page.keyboard.press("Enter");
  assert.ok(await exchange.evaluate((button) => button === document.activeElement));
  await detail.getByText(`${records.other} → ${records.center}`, { exact: true }).waitFor();
  assert.deepEqual((await viewOf(page)).selection, { kind: "edge", id: "exchange" });
  await choose("correspondence");
  await exchange.press("F2");
  assert.ok(await exchange.evaluate((button) => button === document.activeElement));
  await correspondence.press("F2");
  assert.ok(await heading.evaluate((node) => {
    const bounds = node.getBoundingClientRect();
    return node === document.activeElement && bounds.top >= 0 && bounds.bottom <= innerHeight;
  }));
  assert.equal(await page.evaluate(() => scrollY), scroll);
  await heading.press("Escape");
  assert.ok(await correspondence.evaluate((button) => button === document.activeElement));

  const space = await page.addStyleTag({ content: `
    #relationship-probe { margin-bottom: 200vh; }
    #relationship-probe .gt-outgoing { margin-top: 120vh; }
  ` });
  const explore = relationships.getByRole("button", { name: /Explore Unrecorded Station/ });
  await explore.scrollIntoViewIfNeeded();
  await explore.focus();
  assert.ok(await relationships.getByRole("heading", { name: records.center, exact: true })
    .evaluate((node) => node.getBoundingClientRect().bottom < 0));
  await page.keyboard.press("Enter");
  const destination = relationships.getByRole("heading", { name: "Unrecorded Station" });
  assert.ok(await destination.evaluate((node) => node === document.activeElement));
  await nextFrame(page);
  const box = await destination.boundingBox();
  assert.ok(box && box.y >= -1 && box.y + box.height <= page.viewportSize().height + 1,
    `Explore destination is outside the viewport: ${JSON.stringify(box)}`);
  await space.evaluate((node) => node.remove());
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
