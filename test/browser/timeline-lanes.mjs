import assert from "node:assert/strict";
import { test } from "node:test";
import { labelOverlaps, nextFrame, pageFor, span, viewOf } from "./timeline-helpers.mjs";

test("S / m5: a selected body's story labels its lineage, quiets other bodies and lists each original relationship", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 } });
  const root = page.locator("#states");
  await page.locator("#states-period").evaluate((select) => {
    const range = "1866-01-01/1993-01-01";
    select.add(new Option(range, range)); select.value = range; select.dispatchEvent(new Event("change"));
  });
  await nextFrame(page);
  const empire = root.locator('.gt-surface button[data-gt-action=\'["node","de-empire"]\']').first();
  await empire.focus();
  const scroll = () => page.evaluate(() => scrollY);
  const before = await scroll();
  await page.keyboard.press("Enter");
  await nextFrame(page);
  assert.ok(await empire.evaluate((node) => node === document.activeElement));
  assert.equal(await scroll(), before);
  const detail = root.locator(".gt-inspector");
  assert.equal(await detail.locator(".gt-story-summary").textContent(), "16 entries across 3 lanes \u00b7 19 relationships");
  const sentences = detail.locator(".gt-story-sentence");
  const years = await sentences.locator("time").allTextContents();
  assert.deepEqual(years, [...years].sort());
  assert.match(await sentences.filter({ hasText: "occupied as" }).innerText(),
    /^1945\s*Nazi Germany occupied as French occupation zone, Soviet occupation zone, British occupation zone, and American occupation zone$/);
  assert.equal(await detail.locator(".gt-story-sentence button").count(), 19);
  assert.equal(await sentences.filter({ hasText: "First Austrian Republic" }).count(), 0, "no ancestry through a contributor");
  // Unrelated bodies keep their quiet, focusable marks, including one band for a folded era.
  const labels = root.locator(".gt-labels");
  assert.match(await labels.locator('.gt-label[data-gt-action*="weimar"][data-story="member"]').getAttribute("aria-label"), /Weimar|Republic|Group:/);
  const quiet = root.locator('.gt-surface g[data-gt-mark*= "pl-exile"][data-story="quiet"]');
  assert.equal(await quiet.count(), 1);
  assert.equal(await quiet.locator(".gt-lifespan-band").count(), 1);
  assert.equal(await quiet.locator(".gt-duration, .gt-hollow-duration").count(), 0);
  assert.equal(await labels.locator('.gt-group-label[data-gt-action*="pl-exile"][data-story="quiet"]').count(), 1);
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
  const gdr = root.locator('.gt-group-label[data-gt-action*="gdr"]');
  await gdr.focus();
  await root.locator('.gt-preview button[data-gt-action*= "gdr"]').first().click();
  await nextFrame(page);
  const gdrRoutes = await root.locator('.gt-calendar-route[data-route-ids*="nazi>zone-su"]').evaluateAll((nodes) =>
    [...new Set(nodes.map((n) => `${n.dataset.story} ${n.dataset.routeIds}`))]);
  assert.deepEqual(gdrRoutes, [`member ${JSON.stringify(["nazi>zone-su"])}`]);
  assert.equal(await root.locator(".gt-preview").isVisible(), false,
    "captions moving under the stationary pointer do not reopen a preview after selection");
  await page.keyboard.press("Escape");
  await nextFrame(page);
  assert.equal(await root.locator("[data-story]").count(), 0);
});

test("S / P0-11: a selection that keeps the plot retags its story like a full paint", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 } });
  await page.evaluate(async () => {
    const { mountProductionTimeline, observatoryDomain } = await import("/demo/production-timeline.mjs");
    const host = document.createElement("main");
    document.body.replaceChildren(host);
    const chart = window.storyChart = mountProductionTimeline(host, "horizontal", {
      motion: { level: "full", transitions: false, trace: false } });
    chart.setView({ ...chart.getView(), domain: observatoryDomain(38) });
  });
  await nextFrame(page);
  const state = () => page.evaluate(() => {
    const surface = document.querySelector(".gt-surface");
    const story = [...surface.querySelectorAll("[data-gt-action], [data-gt-mark], .gt-lane-title")].map((node) =>
      `${node.dataset.gtAction ?? node.dataset.gtMark ?? node.dataset.gtMotionLane} ${node.dataset.story ?? "-"}`).sort();
    return { story, quietKey: Boolean(document.querySelector(".gt-key-story-quiet")) };
  });
  const card = (id) => `.gt-surface button[data-gt-action='${JSON.stringify(["node", id])}']:not(.gt-hit, .gt-lifespan-name)`;
  const repaintFully = async () => {
    await page.evaluate(() => {
      const chart = window.storyChart, view = chart.getView();
      chart.setView({ ...view, domain: { start: view.domain.start + 1, end: view.domain.end + 1 } });
      window.shiftedBack = () => chart.setView({ ...chart.getView(), domain: view.domain });
    });
    await nextFrame(page);
    await page.evaluate(() => window.shiftedBack());
    await nextFrame(page);
  };
  const steps = [
    ["no story to a story", () => page.locator(card("district-0-5")).click(), true],
    ["one story to another", () => page.locator(card("district-3-5")).click(), true],
    ["a story to none", () => page.evaluate(() => window.storyChart.setView({ ...window.storyChart.getView(), selection: null })), false],
  ];
  for (const [name, select, quiet] of steps) {
    await page.locator(card("district-1-5")).evaluate((node) => { node.retainedProbe = true; });
    await select();
    await nextFrame(page);
    assert.ok(await page.locator(card("district-1-5")).evaluate((node) => node.retainedProbe === true),
      `${name}: the selection kept the painted marks`);
    const retained = await state();
    assert.equal(retained.quietKey, quiet, `${name}: key`);
    await repaintFully();
    assert.ok(await page.locator(card("district-1-5")).evaluate((node) => node.retainedProbe !== true),
      `${name}: the comparison repainted the marks`);
    assert.deepEqual(retained, await state(), `${name}: story tags`);
  }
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
  const checkLayout = async (windowWidth, hostWidth) => {
    await nextFrame(page);
    const { plotWidth, availableWidth, inspectorWidth, ...layout } = await host.evaluate((node) => {
      const bounds = node.getBoundingClientRect();
      const plot = node.querySelector(".gt-viewport").getBoundingClientRect();
      const details = node.querySelector(".gt-inspector").getBoundingClientRect();
      return { windowWidth: innerWidth, hostWidth: bounds.width, plotWidth: plot.width,
        availableWidth: node.querySelector(".gt-frame").clientWidth, inspectorWidth: details.width,
        cardOnScreen: details.left >= 0 && details.right <= innerWidth && details.top >= 0 && details.bottom <= innerHeight,
        pageOverflow: document.documentElement.scrollWidth > innerWidth };
    });
    assert.deepEqual(layout, { windowWidth, hostWidth, cardOnScreen: true, pageOverflow: false });
    assert.ok(plotWidth >= availableWidth - 2 && inspectorWidth >= 330, `plot: ${plotWidth}px; inspector: ${inspectorWidth}px`);
    const entries = plot.locator(".gt-phone-row, .gt-label[data-gt-action]");
    await entries.first().waitFor({ state: "visible" });
    assert.ok(await close.isVisible());
  };
  await page.evaluate(() => window.probe.setOrientation("horizontal"));
  await checkLayout(1440, 390);
  const view = await viewOf(page);
  assert.equal(await inspector.locator(".gt-story-sentence button").count(), 19);
  const story = await inspector.innerHTML();
  await close.focus();
  const resizeHost = (width) => host.evaluate((node, value) => { node.style.width = value; }, width);
  for (const width of [1136, 390]) {
    await resizeHost(`${width}px`);
    await checkLayout(1440, width);
    if (width >= 1100) await plot.locator('.gt-label[data-story="member"]').first().waitFor({ timeout: 2500 });
    else await plot.locator('.gt-label[data-story="member"]').first().waitFor({ state: "detached", timeout: 2500 });
    assert.deepEqual(await viewOf(page), view);
    assert.equal(await inspector.innerHTML(), story);
    assert.ok(await close.evaluate((node) => node === document.activeElement));
  }
  await page.evaluate(() => window.probe.setOrientation("vertical"));
  await resizeHost("1136px");
  await checkLayout(1440, 1136);
  await resizeHost("390px");
  await checkLayout(1440, 390);
  assert.deepEqual(await viewOf(page), { ...view, orientation: "vertical" });
  assert.equal(await inspector.innerHTML(), story);
  assert.ok(await close.evaluate((node) => node === document.activeElement));

  await resizeHost("100%");
  await page.setViewportSize({ width: 390, height: 844 });
  await checkLayout(390, await page.evaluate(() => document.documentElement.clientWidth));
  await page.setViewportSize({ width: 1440, height: 900 });
  await resizeHost("1136px");
  await host.evaluate((node) => node.style.setProperty("--gt-height", "320px"));
  await page.evaluate(() => window.probe.setOrientation("horizontal"));
  await checkLayout(1440, 1136);
  assert.equal(await plot.evaluate((node) => getComputedStyle(node).height), "320px");

  await close.click();
  await resizeHost("100%");
  await nextFrame(page);
  assert.ok(await inspector.isHidden());
  assert.ok(await plot.evaluate((node) => node.clientWidth > 1300 && getComputedStyle(node).height === "320px"));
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
  assert.ok(fit.client > 0 && fit.scroll >= fit.client);
  assert.ok(fit.bottom <= 900 && fit.width > 1000, JSON.stringify(fit));
  const compact = await labelOverlaps(root);
  assert.ok(compact.count > 18, "labels and titles render");
  assert.deepEqual(compact.overlaps, []);
  const families = ["Northern Capes", "Harbor Wardens", "Buoy Tenders"];
  for (const name of families) {
    await root.getByRole("button", { name: `Show only ${name}`, exact: true }).waitFor();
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
  assert.ok(comfortable.scroll > fit.scroll && comfortable.top > 0, JSON.stringify(comfortable));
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
  assert.equal(fit.titles, 16);
  const plot = root.locator(".gt-viewport");
  assert.ok(fit.inside > 0);
  await plot.evaluate(node => { node.scrollTop = node.scrollHeight; });
  await nextFrame(page);
  assert.ok(await plot.locator(".gt-lane-title").last().evaluate(node =>
    node.getBoundingClientRect().bottom <= node.closest(".gt-viewport").getBoundingClientRect().bottom));
  await plot.evaluate(node => { node.scrollTop = 0; });
  assert.ok(fit.groups >= 12, `span groups collapse overlapping lifespans: ${fit.groups}`);
  assert.deepEqual((await labelOverlaps(root)).overlaps, []);

  await root.locator(".gt-labels .gt-group-label").first().click();
  const members = await root.locator(".gt-inspector button").evaluateAll((buttons) =>
    buttons.map((button) => button.getAttribute("aria-label") ?? button.textContent));
  assert.ok(members.some((name) => /present/i.test(name)) && members.some((name) => /unknown/i.test(name)) &&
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
  assert.deepEqual([again.groups, again.scroll], [fit.groups, fit.scroll], "zooming back out regroups");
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
  const plot = root.locator(".gt-viewport");
  await plot.evaluate(node => { node.scrollLeft = node.scrollWidth; });
  await nextFrame(page);
  assert.ok(await plot.locator(".gt-lane-title").last().evaluate(node =>
    node.getBoundingClientRect().right <= node.closest(".gt-viewport").getBoundingClientRect().right));
  await plot.evaluate(node => { node.scrollLeft = 0; });
  assert.equal(fit.titles.length, 16, "every lane keeps a visible title");
  assert.ok(fit.inside > 0, `every lane title is inside the plot: ${JSON.stringify(fit)}`);
  assert.equal(fit.wholeTitles, 16, `lane titles are untruncated: ${JSON.stringify(fit)}`);
  assert.ok(fit.groups >= 12 && fit.wholeGroups === fit.groups, `group labels stay whole: ${JSON.stringify(fit)}`);
  assert.equal(fit.readable, fit.labels, "every label keeps at least a 20px box");
  assert.deepEqual((await labelOverlaps(root)).overlaps, []);
  // Rotated titles keep their full accessible button names.
  for (const name of ["Quill Guilds", "Lamplight Guilds", "Beacon Guilds"]) {
    await root.getByRole("button", { name: `Show only ${name}`, exact: true }).waitFor();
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

test("J / P0-08: lane focus scopes lane-owned periods and the Key and lists index", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  await page.evaluate(async () => {
    const { createTimeline, resetTimelineView } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const day = (value) => ({ kind: "point", date: { value } });
    const nodes = [["a1", "A", "1900"], ["a2", "A", "1920"], ["b1", "B", "1930"], ["b2", "B", "1950"]]
      .map(([id, lane, year]) => ({ id, kind: "body", lane, year, label: `${lane} body ${id}` }));
    const edges = [["a1", "a2", "1920"], ["a1", "b1", "1930"], ["b1", "b2", "1950"]]
      .map(([source, target, year]) => ({ id: `${source}>${target}`, source, target, year, kind: "split" }));
    const result = createTimeline({ nodes, edges }, {
      placementOf: (node) => day(node.year), edgePlacementOf: (edge) => day(edge.year), isStructural: () => true,
      lanes: { order: ["A", "B"], of: (node) => node.lane },
    });
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    const host = document.createElement("div");
    host.id = "scoped";
    document.querySelector("main").prepend(host);
    const year = (value) => ({ value });
    window.scoped = mountTimeline(host, result.value, {
      name: "Scoped lanes", nodeLabel: (node) => node.label, laneTitle: (lane) => `Lane ${lane}`,
      initialView: { ...resetTimelineView(result.value), orientation: "horizontal" },
      presentationData: { contextPeriods: [
        { label: "A era", lane: "A", start: year("1905"), end: year("1915") },
        { label: "B era", lane: "B", start: year("1935"), end: year("1945") },
        { label: "Shared era", start: year("1922"), end: year("1928") },
        { label: "Cross era", lane: "cross", start: year("1946"), end: year("1949") },
      ] },
    });
  });
  const root = page.locator("#scoped");
  await root.scrollIntoViewIfNeeded();
  const periods = () => root.locator(".gt-period-label").allTextContents();
  const bands = () => root.locator(".gt-surface .gt-period-band").count();
  await root.locator(".gt-period-label").first().waitFor();
  assert.deepEqual((await periods()).sort(), ["A era", "B era", "Cross era", "Shared era"]);
  const allBands = await bands();
  await root.getByRole("button", { name: "Show only Lane A", exact: true }).click();
  await root.locator(".gt-lane-focus-chip").waitFor();
  await nextFrame(page);
  assert.deepEqual((await periods()).sort(), ["A era", "Shared era"]);
  assert.equal(await bands(), allBands / 2, "other lanes' and unknown-lane eras are not shaded");
  await root.locator(".gt-lists-toggle").click();
  const listed = () => root.locator(".gt-lists-index li > :is(button, span) [data-gt-action], .gt-lists-index li > button[data-gt-action]")
    .evaluateAll((controls) => [...new Set(controls.map((control) => control.dataset.gtAction))].sort());
  await root.locator(".gt-lists-index li").first().waitFor();
  assert.deepEqual(await listed(), ['["edge","a1>a2"]', '["edge","a1>b1"]', '["node","a1"]', '["node","a2"]']);
  assert.match(await root.locator(".gt-lists-index p").first().textContent(), /^2 entries and 2 relationships in Lane A\./);
  const shaded = () => root.locator(".gt-surface .gt-period-band > title").evaluateAll((titles) =>
    [...new Set(titles.map((title) => title.textContent.split(" \u00b7 ")[0]))].sort());
  await page.evaluate(() => window.scoped.setView({ ...window.scoped.getView(), orientation: "vertical" }));
  await nextFrame(page);
  await nextFrame(page);
  assert.equal(await page.evaluate(() => window.scoped.getView().focusedLane), "A");
  assert.deepEqual(await shaded(), ["A era", "Shared era"], "vertical focus shades only owned and shared eras");
  assert.doesNotMatch(await root.textContent(), /B era/, "the vertical key omits the other lane's era");
  await page.evaluate(() => window.scoped.setView({ ...window.scoped.getView(), orientation: "horizontal" }));
  await nextFrame(page);
  await root.locator(".gt-lane-focus-chip").click();
  await nextFrame(page);
  assert.equal(await page.evaluate(() => window.scoped.getView().focusedLane), undefined);
  assert.equal((await listed()).length, 7, "clearing focus restores the full index");
  assert.deepEqual((await periods()).sort(), ["A era", "B era", "Cross era", "Shared era"]);
  await page.evaluate(() => window.scoped.destroy());
});