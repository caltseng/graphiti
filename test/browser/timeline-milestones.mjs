import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { labelOverlaps, nextFrame, pageFor } from "./timeline-helpers.mjs";

// A synthetic denominational lane shaped like a crowded overview: an 1814 founding, close entries before 1900 and a
// body founded in 1907 whose card would otherwise join the cluster anchored at 1814 (P0-02, P0-04, P0-12).
const lanes = [
  ["Baptist", [["b1814", "Triennial Convention", 1814, 1845], ["b1845", "Southern Convention", 1845],
    ["b1880", "National Convention", 1880], ["b1895", "Foreign Mission Convention", 1895, 1915],
    ["b1897", "Lott Carey Convention", 1897], ["b1907", "Northern Baptist Convention", 1907],
    ["b1988", "Cooperative Fellowship", 1988]]],
  ["Methodist", [["m1784", "Episcopal Church", 1784, 1939], ["m1830", "Protestant Church", 1830, 1939],
    ["m1939", "The Methodist Church", 1939, 1968], ["m1968", "United Methodist", 1968]]],
];
const baptist = lanes[0][1].map(([id]) => id);

const mountLanes = (page, { orientation, presentationData, edges = [], data = lanes, domain, fullHeight = false,
  milestoneTitle, fixedPlot, hideLaneTitles }) =>
  page.evaluate(async ({ lanes, orientation, presentationData, edges, domain, fullHeight, milestoneTitle, fixedPlot, hideLaneTitles }) => {
  const { createTimeline, resetTimelineView } = await import("/dist/timeline.js");
  const { mountTimeline } = await import("/dist/timeline-browser.js");
  const date = (year) => ({ value: String(year) });
  const nodes = lanes.flatMap(([lane, items]) => items.map(([id, label, start, end]) => ({ id, lane, kind: "body", label,
    placement: fixedPlot ? { kind: "point", date: date(start) } :
      { kind: "interval", start: date(start), end: end ? { kind: "known", date: date(end) } : { kind: "ongoing" } } })));
  const model = createTimeline({ nodes, edges: edges.map(([id, source, target, year]) => ({ id, source, target, kind: "split",
    placement: { kind: "point", date: date(year) } })) }, {
    placementOf: (record) => record.placement, edgePlacementOf: (record) => record.placement, isStructural: () => false,
    lanes: { order: lanes.map(([lane]) => lane), of: (record) => record.lane },
  });
  if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
  const host = document.createElement("main");
  host.id = "milestone-probe";
  if (fullHeight) {
    // The production-shaped desktop embed shares width with a reader sidebar.
    host.style.cssText = `width:${innerWidth >= 1000 ? "69%" : "100%"};height:100vh;max-width:none;margin:0;padding:0`;
    document.body.style.margin = "0";
  } else if (fixedPlot) {
    host.style.cssText = `width:${fixedPlot.width};--gt-height:480px;max-width:none;margin:0;padding:0`;
    document.body.style.margin = "0";
  }
  window.probe?.destroy();
  document.body.replaceChildren(host);
  window.probeStarts = Object.fromEntries(nodes.map(({ id, placement }) =>
    [id, Number((placement.start ?? placement.date).value)]));
  window.probe = mountTimeline(host, model.value, { nodeLabel: (record) => record.label,
    ...(!fixedPlot && !hideLaneTitles && { laneTitle: (lane) => lane }),
    ...(fullHeight || fixedPlot ? { motion: { entrance: false } } : {}),
    ...(fullHeight ? { density: "compact" } : {}),
    ...(milestoneTitle && { groupTitle: (members) => members[0].record.id === "milestone" ? milestoneTitle : undefined }),
    ...(presentationData ? { presentationData: { ...presentationData, ...(presentationData.eras ? { eras:
      presentationData.eras.map((era) => ({ ...era, start: date(era.start), end: date(era.end) })) } : {}) } } : {}),
    initialView: { ...resetTimelineView(model.value), orientation, ...(domain && { domain }) } });
}, { lanes: data, orientation, presentationData, edges, domain, fullHeight, milestoneTitle, fixedPlot, hideLaneTitles });

/** Card geometry along time beside the anchor geometry of the dated members, independent of printed dates. */
const cards = (page) => page.evaluate(() => {
  const { orientation, domain } = window.probe.getView();
  const vertical = orientation === "vertical";
  const along = (rect) => vertical ? rect.top : rect.left;
  const viewport = document.querySelector("#milestone-probe .gt-viewport");
  const box = viewport.getBoundingClientRect();
  const axis = viewport.parentElement.querySelector(".gt-axis").getBoundingClientRect();
  const right = box.left + viewport.clientLeft + viewport.clientWidth;
  const bottom = box.top + viewport.clientTop + viewport.clientHeight;
  const world = viewport.querySelector(".gt-surface svg > g[transform]");
  const origin = new DOMPoint().matrixTransform(world.getScreenCTM());
  const inset = world.transform.baseVal.getItem(0).matrix[vertical ? "f" : "e"];
  const projection = { start: domain.start, span: domain.end - domain.start,
    origin: vertical ? origin.y : origin.x, length: (vertical ? viewport.clientHeight : viewport.clientWidth) - inset - 16 };
  const anchors = {};
  for (const mark of document.querySelectorAll("#milestone-probe g[data-gt-mark]")) {
    const [kind, payload] = JSON.parse(mark.dataset.gtMark);
    const id = kind === "group" ? [...payload].sort((a, b) => window.probeStarts[a] - window.probeStarts[b] || a.localeCompare(b))[0] : payload;
    for (const stroke of mark.querySelectorAll("line:not(.gt-lifespan-cap), circle.gt-anchor")) {
      const circle = stroke.tagName === "circle";
      const point = new DOMPoint(Number(stroke.getAttribute(circle ? "cx" : "x1")),
        Number(stroke.getAttribute(circle ? "cy" : "y1"))).matrixTransform(stroke.getScreenCTM());
      const along = vertical ? point.y : point.x;
      anchors[id] = Math.min(anchors[id] ?? Infinity, along);
    }
  }
  const list = [...document.querySelectorAll("#milestone-probe .gt-labels :is(.gt-node-label, .gt-group-label)")]
    .filter((card) => card.dataset.gtAction).map((card) => {
      const [kind, payload] = JSON.parse(card.dataset.gtAction);
      const rect = card.getBoundingClientRect();
      return { kind, ids: kind === "group"
        ? [...payload].sort((a, b) => window.probeStarts[a] - window.probeStarts[b] || a.localeCompare(b))
        : [payload], start: along(rect), visible: card.checkVisibility() && rect.width > 0,
        left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width,
        fullyInPlot: rect.left >= axis.right - 1 &&
          rect.right <= right + 1 && rect.top >= box.top && rect.bottom <= bottom + 1,
        text: card.firstChild.textContent };
    });
  return { anchors, projection, cards: list, scroll: viewport.scrollLeft, right, bottom, axisRight: axis.right,
    overflow: viewport.scrollWidth - viewport.clientWidth };
});

const memberCard = ({ cards }, id) => cards.find((card) => card.ids.includes(id));
const projectedYear = ({ projection }, year) =>
  projection.origin + (days(year) - projection.start) * projection.length / projection.span;

test("P0-04 / P0-06: cross-axis zoom opens co-dated cards and anchors all zoom inputs", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 }, hasTouch: true, reducedMotion: "reduce" },
    { launch: { ignoreDefaultArgs: ["--hide-scrollbars"] } });
  const data = [
    ["West", [["start", "Roman Catholic Church", 1054, 2016]]],
    ["English", [["english", "English Reformation", 1534, 1600], ["england", "Church of England", 1534, 2016]]],
    ...Array.from({ length: 10 }, (_, i) => [`Region ${i}`, [[`r-${i}`, "Regional assembly", 1650 + i, 2016]]]),
    ["East", [["end", "Eastern churches", 2016, 2017]]],
  ];
  const viewport = page.locator("#milestone-probe .gt-viewport");
  const sample = () => viewport.evaluate(plot => {
    const vertical = window.probe.getView().orientation === "vertical";
    const cross = (rect) => vertical ? rect.left : rect.top;
    const along = (rect) => vertical ? rect.top : rect.left;
    const rect = plot.getBoundingClientRect();
    const scrollKey = vertical ? "scrollLeft" : "scrollTop";
    const length = vertical ? plot.clientWidth : plot.clientHeight;
    const crossCenter = cross(rect) + (vertical ? plot.clientLeft : plot.clientTop) + length / 2;
    const titles = [...plot.querySelectorAll(".gt-lane-title[data-gt-lane-focus]")].map(node => cross(node.getBoundingClientRect()));
    const { domain } = window.probe.getView();
    const world = plot.querySelector(".gt-surface svg");
    const edge = world.getBoundingClientRect();
    const inset = Number(world.querySelector("g[transform]").getAttribute("transform").match(/\d+/g)[vertical ? 1 : 0]);
    const timeLength = (vertical ? edge.height : edge.width) - inset - 16;
    return { titles, crossCenter, domain, timeLength, leading: along(edge) + inset, scroll: plot[scrollKey] };
  });
  const atPixel = (sample, date) => sample.leading + (date - sample.domain.start) * sample.timeLength /
    (sample.domain.end - sample.domain.start);
  const dateAt = (sample, pixel) => sample.domain.start + (pixel - sample.leading) *
    (sample.domain.end - sample.domain.start) / sample.timeLength;
  for (const orientation of ["vertical", "horizontal"]) {
    await mountLanes(page, { orientation, data, fullHeight: true });
    await nextFrame(page);
    const fit = await sample();
    assert.equal(memberCard(await cards(page), "english").ids.length, 2);
    await viewport.evaluate((plot, vertical) => {
      if (vertical) plot.scrollLeft = 100;
      else plot.scrollTop = 100;
    }, orientation === "vertical");
    for (const input of ["button", "wheel", "pinch", "keyboard"]) {
      const before = await sample();
      const { crossCenter } = before;
      const alongCenter = before.leading + before.timeLength / 2;
      const lane = before.titles.findIndex((start, i) => start <= crossCenter && crossCenter < before.titles[i + 1]);
      assert.ok(lane >= 0);
      const fraction = (crossCenter - before.titles[lane]) / (before.titles[lane + 1] - before.titles[lane]);
      const date = dateAt(before, alongCenter);
      const [x, y] = orientation === "vertical" ? [crossCenter, alongCenter] : [alongCenter, crossCenter];
      if (input === "button") await page.getByRole("button", { name: "Zoom in", exact: true }).click();
      if (input === "keyboard") await viewport.press("=");
      if (input === "wheel") {
        await page.mouse.move(x, y);
        await page.keyboard.down("Control");
        await page.mouse.wheel(0, -350);
        await page.keyboard.up("Control");
      }
      if (input === "pinch") {
        const cdp = await page.context().newCDPSession(page);
        const touch = (type, radius) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: radius
          ? [{ id: 1, x: x - radius, y }, { id: 2, x: x + radius, y }] : [] });
        await touch("touchStart", 40);
        await touch("touchMove", 80);
        await touch("touchEnd");
        await cdp.detach();
      }
      await page.waitForFunction(span => {
        const { start, end } = window.probe.getView().domain;
        return end - start < span;
      }, before.domain.end - before.domain.start);
      await nextFrame(page);
      const after = await sample();
      const laneWidth = after.titles[lane + 1] - after.titles[lane];
      assert.ok(laneWidth > before.titles[lane + 1] - before.titles[lane], `${orientation} ${input}: grows lane`);
      assert.ok(Math.abs(after.titles[lane] + laneWidth * fraction - crossCenter) <= 2, `${orientation} ${input}: lane anchor`);
      assert.ok(Math.abs(atPixel(after, date) - alongCenter) <= 2, `${orientation} ${input}: date anchor`);
    }
    const detail = await cards(page);
    const english = memberCard(detail, "english"), england = memberCard(detail, "england");
    assert.equal(english.text, "English Reformation", orientation);
    assert.equal(england.text, "Church of England", orientation);
    assert.ok(Math.abs(english.start - england.start) <= 2);
    const gap = await viewport.evaluate((plot, vertical) => {
      const coordinate = vertical ? "x1" : "y1";
      const tracks = ["english", "england"].map(id => plot.querySelector(`line[data-member="${id}"]`));
      const distance = Math.abs(Number(tracks[0].getAttribute(coordinate)) -
        Number(tracks[1].getAttribute(coordinate)));
      return distance - tracks.reduce((width, track) => width + parseFloat(getComputedStyle(track).strokeWidth) / 2, 0);
    }, orientation === "vertical");
    assert.ok(gap >= 16, `${orientation}: ${gap}px clear between tracks`);
    assert.deepEqual((await labelOverlaps(page.locator("#milestone-probe"))).overlaps, []);
    await page.getByRole("button", { name: "Fit timeline", exact: true }).click();
    await nextFrame(page);
    const fitted = await sample();
    assert.ok(Math.abs((fitted.titles[1] - fitted.titles[0]) - (fit.titles[1] - fit.titles[0])) <= 1);
    assert.equal(memberCard(await cards(page), "english").ids.length, 2);
  }

  await mountLanes(page, { orientation: "vertical", data, fullHeight: true, hideLaneTitles: true });
  await nextFrame(page);
  assert.equal(memberCard(await cards(page), "english").ids.length, 2);
  for (let step = 0; step < 4; step++) {
    await page.getByRole("button", { name: "Zoom in", exact: true }).click();
    await nextFrame(page);
  }
  const untitled = await cards(page);
  const english = memberCard(untitled, "english"), england = memberCard(untitled, "england");
  assert.equal(english.text, "English Reformation", "untitled vertical lane");
  assert.equal(england.text, "Church of England", "untitled vertical lane");
  assert.ok(Math.abs(english.start - england.start) <= 2);
  assert.ok(english.right <= england.left || england.right <= english.left);
});

test("P0-04: a taller, later card in the lane does not regroup co-dated cards that fit", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" },
    { launch: { ignoreDefaultArgs: ["--hide-scrollbars"] } });
  const data = [
    ["West", [["start", "Roman Catholic Church", 1054, 2016]]],
    ["English", [["english", "English Reformation", 1534, 1600], ["england", "Church of England", 1534, 2016],
      ["settlement", "Elizabethan Religious Settlement of the Churches of England, Wales and Ireland", 1560, 1600]]],
    ...Array.from({ length: 10 }, (_, i) => [`Region ${i}`, [[`r-${i}`, "Regional assembly", 1650 + i, 2016]]]),
    ["East", [["end", "Eastern churches", 2016, 2017]]],
  ];
  await mountLanes(page, { orientation: "horizontal", data, fullHeight: true });
  await nextFrame(page);
  for (let step = 0; step < 4; step++) {
    await page.getByRole("button", { name: "Zoom in", exact: true }).click();
    await nextFrame(page);
  }
  const detail = await cards(page);
  const english = memberCard(detail, "english"), england = memberCard(detail, "england");
  assert.deepEqual(english.ids, ["english"]);
  assert.deepEqual(england.ids, ["england"]);
  assert.ok(english.bottom <= england.top || england.bottom <= english.top);
  const settlement = memberCard(detail, "settlement");
  if (settlement) assert.deepEqual(settlement.ids, ["settlement"]);
});

test("P0-04: phone zoom separates co-dated cards in a crowded narrow vertical plot", async (t) => {
  const page = await pageFor(t, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    reducedMotion: "reduce" }, { launch: { ignoreDefaultArgs: ["--hide-scrollbars"] } });
  // Sixteen lanes keep each phone lane near its narrow fit; the single-word title cannot wrap narrower.
  const data = [
    ["Catholic", [["start", "Roman Catholic Church", 1054, 2016]]],
    ["Anglican", [["english", "English Reformation", 1534, 1600], ["england", "Church of England", 1534, 2016],
      ["acna", "Anglican Church in North America", 2009]]],
    ...Array.from({ length: 13 }, (_, i) => [`Region ${i + 1}`, [[`r-${i}`, "Regional assembly", 1650 + i * 20, 2016]]]),
    ["East", [["end", "Eastern churches", 2016, 2017]]],
  ];
  await mountLanes(page, { orientation: "vertical", data, fullHeight: true });
  await nextFrame(page);
  assert.equal(memberCard(await cards(page), "english").ids.length, 2, "co-dated members share a card at fit");
  for (let step = 0; step < 6; step++) {
    await page.getByRole("button", { name: "Zoom in", exact: true }).click();
    await nextFrame(page);
  }
  const { start, end } = await page.evaluate(() => window.probe.getView().domain);
  const at1534 = Date.UTC(1534, 0, 1) / 86_400_000;
  assert.ok(start < at1534 && at1534 < end, "the zoomed window still contains 1534");
  const viewport = page.locator("#milestone-probe .gt-viewport");
  // Bring the lane's cards to the left edge of the visible plot, beside the pinned axis.
  await viewport.evaluate((plot) => {
    const card = [...plot.querySelectorAll(".gt-labels :is(.gt-node-label, .gt-group-label)")]
      .find((label) => /Church of England/.test(label.textContent));
    const axis = plot.parentElement.querySelector(".gt-axis").getBoundingClientRect();
    plot.scrollLeft += card.getBoundingClientRect().left - axis.right - 4;
  });
  await nextFrame(page);
  const detail = await cards(page);
  const english = memberCard(detail, "english"), england = memberCard(detail, "england");
  assert.deepEqual(english.ids, ["english"]);
  assert.deepEqual(england.ids, ["england"]);
  assert.equal(english.text, "English Reformation");
  assert.equal(england.text, "Church of England");
  assert.ok(Math.abs(english.start - england.start) <= 2, "both cards start at 1534");
  assert.ok(english.right <= england.left || england.right <= english.left, "the cards sit on separate tracks");
  assert.ok(english.fullyInPlot && england.fullyInPlot, "both cards fit the visible phone plot together");
  const clipped = await page.locator("#milestone-probe .gt-labels .gt-node-label")
    .filter({ hasText: /English Reformation|Church of England/ })
    .evaluateAll((labels) => labels.filter((label) => label.scrollWidth > label.clientWidth + 1 ||
      label.scrollHeight > label.clientHeight + 1).map((label) => label.textContent));
  assert.deepEqual(clipped, []);
  assert.deepEqual((await labelOverlaps(page.locator("#milestone-probe"))).overlaps, []);
});

const days = (year) => Date.UTC(year, 0, 1) / 86_400_000;
const crowded = [
  [1054, 1410, 1560, 1790, 1825, 1880], [1721, 1802, 1829, 1853, 1864], [1510, 1690, 1775, 1850, 1886, 1898],
  [1603, 1608, 1608, 1814, 1844, 1896, 1907, 1916, 1925, 1936, 1948, 1962, 1989, 1995],
  [1675, 1820, 1856, 1882, 1944], [1775, 1845, 1870, 1901, 1918, 1960],
  [1522, 1720, 1815, 1879, 1922, 1932, 1954, 1973, 1991],
  [1680, 1780, 1820, 1839, 1938, 1966, 2002],
  [1470, 1620, 1779, 1862, 1928, 1963], [1530, 1812, 1859, 1930, 1974],
  [1801, 1890, 1912, 1920, 1927, 1944, 1957, 1982, 1998], [1640, 1815, 1881, 1911, 1937, 1954, 1987],
  [1570, 1806, 1971], [1774, 1841, 1969], [1776, 1810, 1880], [1702, 1875, 2016],
].map((years, i) => [`${["Northern", "Southern", "Western", "Central"][i % 4]} District ${i + 1}`, years.map((year, j) =>
  [i === 3 && year === 1907 ? "milestone" : `${i}-${j}`, `Regional Assembly ${i + 1} Record ${j + 1}`, year])]);

for (const [width, height, dpr] of [[1440, 900, 1], [1227, 870, 1.5], [390, 844, 1]]) {
  test(`P0-04 / P0-12: the crowded default fit shows the 1907 milestone at ${width}px`, async (t) => {
    const phone = width === 390;
    const page = await pageFor(t, { viewport: { width, height }, deviceScaleFactor: dpr, isMobile: phone, hasTouch: phone },
      { launch: { ignoreDefaultArgs: ["--hide-scrollbars"] } });
    const milestoneTitle = width === 1227 ? "Regional councils and new fellowships" : undefined;
    await mountLanes(page, { orientation: "vertical", data: crowded, fullHeight: true,
      presentationData: { milestones: ["milestone"] }, milestoneTitle });
    await nextFrame(page);
    const drawn = await cards(page);
    const milestone = memberCard(drawn, "milestone");
    const screenshots = process.env.GRAPHITI_TIMELINE_POOL_SCREENSHOTS;
    if (screenshots) await page.screenshot({ path: join(screenshots, `crowded-milestone-${width}.png`) });
    t.diagnostic(`milestone x=${milestone.left.toFixed(1)}..${milestone.right.toFixed(1)}, ` +
      `y=${milestone.top.toFixed(1)}..${milestone.bottom.toFixed(1)}, ` +
      `plot right=${drawn.right}, bottom=${drawn.bottom}, axis right=${drawn.axisRight}, ` +
      `scroll=${drawn.scroll}, overflow=${drawn.overflow}`);
    assert.ok(Math.abs(milestone.start - drawn.anchors.milestone) <= 2, "the card is anchored to its own date");
    const expected = projectedYear(drawn, 1907);
    assert.ok(Math.abs(milestone.start - expected) <= 2, "the date is proportional to the full extent");
    assert.ok(milestone.fullyInPlot, "the entire 1907 card fits inside the plot, clear of the pinned axis");
    const control = page.locator("#milestone-probe .gt-group-label").filter({ hasText: /\b1907–now\b/ });
    assert.equal(await control.count(), 1);
    assert.ok(await control.evaluate((card) => {
      const context = card.querySelector(".gt-group-context").getBoundingClientRect();
      const box = card.getBoundingClientRect();
      return context.bottom <= box.bottom && context.right <= box.right;
    }), "the date is not clipped within the card");
    if (milestoneTitle) {
      assert.equal(milestone.text, milestoneTitle);
      assert.match(await control.getAttribute("aria-label"), /Regional councils and new fellowships/);
    }
    const previous = memberCard(drawn, "3-5");
    assert.ok(previous.width < 132 && milestone.width < 132, "both tracks narrow instead of growing the lane at preferred widths");
    assert.ok(previous.right < milestone.left, "the milestone uses a separate cross-axis track");
    assert.deepEqual((await labelOverlaps(page.locator("#milestone-probe"))).overlaps, []);
  });

  test(`N / P0-11: a crowded overview draws cards through the 600px pan at ${width}px`, async (t) => {
    const phone = width === 390;
    const page = await pageFor(t, { viewport: { width, height }, deviceScaleFactor: dpr, isMobile: phone, hasTouch: phone,
      reducedMotion: "no-preference" }, { launch: { ignoreDefaultArgs: ["--hide-scrollbars"] } });
    await mountLanes(page, { orientation: "vertical", data: crowded, fullHeight: true,
      domain: { start: days(1925), end: days(2015) }, presentationData: { milestones: ["milestone"] } });
    await nextFrame(page);
    assert.equal(await page.evaluate(() => window.probe.getLevel()), "overview");
    const plot = page.locator("#milestone-probe .gt-viewport");
    const origin = await plot.evaluate((node) => {
      const rect = node.getBoundingClientRect();
      return { x: rect.left + node.clientLeft + node.clientWidth / 2, y: rect.top + node.clientTop + 60 };
    });
    const positions = () => plot.locator(".gt-lane .gt-label").evaluateAll((nodes) =>
      nodes.map(({ dataset, style }) => [dataset.gtAction, style.left, style.top, style.width]));
    const before = await positions();
    await plot.evaluate((node) => {
      const channel = new MessageChannel();
      const frames = [];
      let sampler;
      channel.port1.onmessage = () => {
        const view = window.probe.getView();
        const rect = node.getBoundingClientRect();
        const axis = node.parentElement.querySelector(".gt-axis").getBoundingClientRect();
        const right = rect.left + node.clientLeft + node.clientWidth;
        const bottom = rect.top + node.clientTop + node.clientHeight;
        const count = [...node.querySelectorAll(".gt-lane .gt-label")].filter((label) => {
          const box = label.getBoundingClientRect();
          return label.checkVisibility() && box.width > 0 && box.height > 0 &&
            box.right > axis.right && box.left < right && box.bottom > rect.top && box.top < bottom;
        }).length;
        frames.push({ start: view.domain.start, count, scroll: node.scrollLeft });
      };
      const sample = () => {
        channel.port2.postMessage(null);
        sampler = requestAnimationFrame(sample);
      };
      sampler = requestAnimationFrame(sample);
      window.finishSampling = () => {
        cancelAnimationFrame(sampler);
        channel.port1.close();
        channel.port2.close();
        return frames;
      };
    });
    await nextFrame(page);
    const cdp = phone ? await page.context().newCDPSession(page) : null;
    const touch = (type, y) => cdp.send("Input.dispatchTouchEvent", {
      type, touchPoints: y === undefined ? [] : [{ ...origin, y }],
    });
    if (cdp) await touch("touchStart", origin.y);
    else {
      await page.mouse.move(origin.x, origin.y);
      await page.mouse.down();
    }
    for (let step = 1; step <= 30; step++) {
      const y = origin.y + step * 20;
      if (cdp) await touch("touchMove", y);
      else await page.mouse.move(origin.x, y);
      await page.evaluate(() => new Promise(requestAnimationFrame));
    }
    if (cdp) await touch("touchEnd");
    else await page.mouse.up();
    await page.waitForFunction(() => !document.querySelector("#milestone-probe :is(.is-panning, .is-gliding)"));
    await nextFrame(page);
    const frames = await page.evaluate(() => window.finishSampling());
    const settled = await page.evaluate(() => window.probe.getView().domain.start);
    const blank = frames.filter(({ count }) => count === 0);
    t.diagnostic(`${blank.length}/${frames.length} blank frames; minimum drawn=${Math.min(...frames.map(({ count }) => count))}; ` +
      `first blank year=${blank.length ? new Date(blank[0].start * 86_400_000).getUTCFullYear() : "none"}; ` +
      `settled year=${new Date(settled * 86_400_000).getUTCFullYear()}; scroll=${frames[0]?.scroll}`);
    assert.ok(frames.length >= 30 && settled < days(1909), "the samples include the reported window and the entire gesture");
    assert.ok(frames.every(({ scroll }) => scroll === frames[0].scroll), "pan and settle do not cross-scroll");
    assert.deepEqual(await positions(), before, "settling reuses card identities, positions and widths");
    assert.equal(blank.length, 0, "every sampled frame has a drawn card");
  });
}

for (const [orientation, annotation] of [
  ["vertical", { events: [{ id: "opening", label: "Regional council opens", placement: { kind: "point", date: { value: "1517-04" } } }] }],
  ["horizontal", { contextPeriods: [{ label: "Regional council", start: { value: "1517-01" }, end: { value: "1517-09" } }] }],
]) {
  test(`P0-05: explicit ${orientation} mount keeps the in-window annotation at scroll origin`, async (t) => {
    const page = await pageFor(t, { viewport: { width: 320, height: 640 } },
      { launch: { ignoreDefaultArgs: ["--hide-scrollbars"] } });
    const data = crowded.map(([lane], i) => [lane, [[`entry-${i}`, `Station ${i + 1}`, i === 12 ? 1517 : i === 15 ? 1600 : 1400]]]);
    await mountLanes(page, { orientation, data, domain: { start: days(1516), end: days(1519) },
      presentationData: annotation });
    await nextFrame(page);
    const { scroll, visible, overflow } = await page.locator("#milestone-probe .gt-viewport").evaluate((plot, orientation) => {
      const vertical = orientation === "vertical";
      const rect = plot.getBoundingClientRect();
      const axis = plot.parentElement.querySelector(".gt-axis").getBoundingClientRect();
      const label = plot.querySelector(vertical ? ".gt-event-label" : ".gt-period-label");
      const box = label.getBoundingClientRect();
      return { scroll: vertical ? plot.scrollLeft : plot.scrollTop,
        overflow: vertical ? plot.scrollWidth - plot.clientWidth : plot.scrollHeight - plot.clientHeight,
        visible: label.checkVisibility() && box.right > (vertical ? axis.right : rect.left) &&
          box.left < rect.left + plot.clientLeft + plot.clientWidth && box.bottom > (vertical ? rect.top : axis.bottom) &&
          box.top < rect.top + plot.clientTop + plot.clientHeight };
    }, orientation);
    const screenshots = process.env.GRAPHITI_TIMELINE_POOL_SCREENSHOTS;
    if (screenshots) await page.screenshot({ path: join(screenshots, `explicit-annotation-${orientation}.png`) });
    t.diagnostic(`annotation visible=${visible}, cross scroll=${scroll}/${overflow}`);
    assert.ok(overflow > 0, "the distant card would otherwise cause a cross-axis scroll");
    assert.equal(scroll, 0);
    assert.ok(visible);
  });
}

const nearbyYears = { 5: 1959, 7: 1969, 8: 1981, 11: 2016 };
const assertNarrowYearsPan = async (t, hideLaneTitles) => {
  const page = await pageFor(t, { viewport: { width: 390, height: 844 }, hasTouch: true,
    ...(hideLaneTitles && { reducedMotion: "reduce" }) },
    { launch: { ignoreDefaultArgs: ["--hide-scrollbars"] } });
  const data = hideLaneTitles ? Array.from({ length: 12 }, (_, i) => [`Lane ${i}`,
    [1800, ...(i in nearbyYears ? [nearbyYears[i]] : [])].map((year) => [`${i}:${year}`, `Record ${i} ${year}`, year])])
    : crowded.map(([lane, entries], i) => [lane, [
    ...entries.filter(([, , year]) => year < 1940 || year > 1977),
    ...([[], [], [], [1947, 1961], [1950], [1968, 1974], [1960, 1962], [1946, 1968],
      [1959, 1968], [1970], [1974], [1958, 1973], [1957]][i] ?? [])
      .map((year) => [`district-${i}-${year}`, `Regional Assembly ${i + 1}`, year]),
  ]]);
  await mountLanes(page, { orientation: "vertical", data, fullHeight: true, hideLaneTitles,
    domain: { start: days(1964), end: days(1976) } });
  await nextFrame(page);
  assert.equal(await page.evaluate(() => window.probe.getLevel()), "years");
  const plot = page.locator("#milestone-probe .gt-viewport");
  const origin = await plot.evaluate((node) => {
    const box = node.getBoundingClientRect();
    return { x: box.left + 20, y: box.top + 60 };
  });
  const initial = await cards(page);
  const positions = () => plot.locator(".gt-lane .gt-label").evaluateAll((nodes) =>
    nodes.map(({ dataset, style }) => [dataset.gtAction, style.left, style.top, style.width]));
  const before = await positions();
  const screenshots = process.env.GRAPHITI_TIMELINE_POOL_SCREENSHOTS;
  if (screenshots && !hideLaneTitles) await page.screenshot({ path: join(screenshots, "explicit-years-phone.png") });
  await plot.evaluate((node) => {
    const frames = [];
    const sample = () => {
      const box = node.getBoundingClientRect();
      const axis = node.parentElement.querySelector(".gt-axis").getBoundingClientRect();
      const drawn = [...node.querySelectorAll(".gt-labels :is(.gt-node-label, .gt-group-label):not(.gt-hit)")].some((card) => {
        const rect = card.getBoundingClientRect();
        return rect.right > axis.right && rect.left < box.left + node.clientWidth &&
          rect.bottom > box.top && rect.top < box.top + node.clientHeight &&
          card.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true });
      });
      frames.push({ start: Number(document.querySelector(".gt-range").dataset.gtStart), drawn, scroll: node.scrollLeft,
        moving: Boolean(document.querySelector(".gt-surface:is(.is-panning, .is-gliding)")) });
      handle = requestAnimationFrame(sample);
    };
    let handle = requestAnimationFrame(sample);
    window.finishSampling = () => {
      cancelAnimationFrame(handle);
      return frames;
    };
  });
  await nextFrame(page);
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, y) => cdp.send("Input.dispatchTouchEvent", {
    type, touchPoints: y === undefined ? [] : [{ x: origin.x, y }],
  });
  await touch("touchStart", origin.y);
  for (let step = 1; step <= 30; step++) {
    await touch("touchMove", origin.y + step * 20);
    await page.evaluate(() => new Promise(requestAnimationFrame));
  }
  await nextFrame(page);
  await touch("touchEnd");
  await nextFrame(page);
  await page.waitForFunction(() => !document.querySelector(".gt-surface:is(.is-panning, .is-gliding)"));
  await nextFrame(page);
  const frames = await page.evaluate(() => window.finishSampling());
  const blank = frames.filter(({ drawn }) => !drawn);
  t.diagnostic(`${blank.length}/${frames.length} blank frames at scroll=${initial.scroll}; ` +
    `settled at ${new Date(frames.at(-1).start * 86_400_000).toISOString().slice(0, 10)}; ` +
    `blank domain starts=${blank.map(({ start }) => start).join(",")}`);
  assert.ok(frames.filter(({ moving }) => moving).length >= 30 && frames.at(-1).start < days(1954));
  assert.ok(frames.every(({ scroll }) => scroll === initial.scroll), "time pans never change cross-scroll");
  assert.deepEqual(await positions(), before, "the pan and settle reuse the same card layout");
  assert.equal(blank.length, 0, "every sampled frame has a drawn card inside the plot");
  assert.ok(initial.cards.some(({ fullyInPlot, visible }) => fullyInPlot && visible),
    "the initial reveal fully fits a drawn card");
};
test("P0-05 / N: a narrow explicit years window draws cards through a 600px pan with titled lanes",
  (t) => assertNarrowYearsPan(t, false));
test("P0-05 / N: a narrow explicit years window keeps partially visible neighbors during a 600px pan",
  (t) => assertNarrowYearsPan(t, true));

test("P0-04 / P0-12: initial reveal uses the milestone track after classic scrollbar layout settles", async (t) => {
  const page = await pageFor(t, { viewport: { width: 390, height: 844 }, reducedMotion: "reduce" },
    { launch: { ignoreDefaultArgs: ["--hide-scrollbars"] } });
  const data = Array.from({ length: 10 }, (_, i) => [`Lane ${i}`, []]);
  data[0][1].push(["early", "Station", 1054]);
  data[6][1].push(["prior", "Assembly and Association", 1747], ["milestone", "Assembly and Association", 1907]);
  data[9][1].push(["late", "Station", 2100]);
  await mountLanes(page, { orientation: "vertical", data, fixedPlot: { width: "auto" },
    presentationData: { milestones: ["milestone"] } });
  await nextFrame(page);
  const drawn = await cards(page);
  const milestone = memberCard(drawn, "milestone");
  t.diagnostic(`milestone x=${milestone.left.toFixed(1)}–${milestone.right.toFixed(1)}, plot right=${drawn.right}, scroll=${drawn.scroll}`);
  assert.ok(milestone.fullyInPlot, "the later layout must not move the milestone offscreen");
});

test("P0-12: classic scrollbars and milestone tracks reach a stable layout at rest", async (t) => {
  const page = await pageFor(t, { viewport: { width: 390, height: 844 }, reducedMotion: "reduce" },
    { launch: { ignoreDefaultArgs: ["--hide-scrollbars"] } });
  const data = [
    ["A", [["early", "Station", 1054], ["near", "Station", 1165], ["first", "Station", 1267]]],
    ["B", [["before", "Station", 1800], ["second", "Station", 1801], ["extent", "Station", 2016]]],
  ];
  await mountLanes(page, { orientation: "vertical", data, fixedPlot: { width: "auto" },
    presentationData: { milestones: ["first", "second"] } });
  const sample = () => page.locator("#milestone-probe .gt-viewport").evaluate(async (plot) => {
    const frames = [];
    for (let i = 0; i < 16; i++) {
      await new Promise(requestAnimationFrame);
      frames.push({ height: plot.clientHeight, overflow: plot.scrollWidth - plot.clientWidth,
        cards: [...plot.querySelectorAll(".gt-lane [data-gt-action].gt-label")].map((card) =>
          [card.dataset.gtAction, card.style.left, card.style.top]) });
    }
    return frames;
  });
  const idle = (await sample()).slice(4);
  t.diagnostic(`idle plot height/overflow: ${[...new Set(idle.map(({ height, overflow }) => `${height}/${overflow}`))].join(", ")}`);
  assert.ok(idle[0].cards.length > 0);
  assert.ok(idle.every((frame) => JSON.stringify(frame) === JSON.stringify(idle[0])), "idle cards keep membership and position");
  assert.ok(memberCard(await cards(page), "first").fullyInPlot);
  const group = page.locator('#milestone-probe .gt-group-label[data-gt-action*="early"][data-gt-action*="near"]');
  const details = page.locator("#milestone-probe .gt-inspector");
  await group.press("Enter");
  await details.waitFor({ state: "visible" });
  const groupId = await group.getAttribute("data-gt-action");
  await page.evaluate(() => window.probe.resize());
  await sample();
  assert.ok(await details.isVisible(), "remeasuring a surviving group preserves its details");
  await page.setViewportSize({ width: 391, height: 844 });
  const nearby = (await sample()).at(-1);
  assert.equal(nearby.height, idle[0].height);
  assert.equal(await group.getAttribute("data-gt-action"), groupId);
  assert.ok(await details.isVisible(), "resizing without changing the group preserves its details");
  await page.setViewportSize({ width: 900, height: 844 });
  const wider = (await sample()).at(-1);
  assert.ok(wider.height > idle[0].height, "a wider plot releases the classic scrollbar gutter");
  assert.equal(wider.overflow, 0);
});

test("P0-12: the extra milestone track shares available width before horizontal overflow", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" },
    { launch: { ignoreDefaultArgs: ["--hide-scrollbars"] } });
  const data = [
    ["A", [["early", "Station", 1054]]],
    ["B", [["middle", "Station", 1700]]],
    ["C", [["before", "Station", 1900], ["milestone", "Station", 1907], ["extent", "Station", 2016]]],
  ];
  await mountLanes(page, { orientation: "vertical", data, fixedPlot: { width: "490px" },
    presentationData: { milestones: ["milestone"] } });
  await nextFrame(page);
  const drawn = await cards(page);
  t.diagnostic(`cross-axis overflow=${drawn.overflow}, card widths=${drawn.cards.map(card => card.width).join(", ")}`);
  assert.equal(drawn.overflow, 0, "narrowing single-track lanes can accommodate the second track");
  assert.ok(memberCard(drawn, "milestone").right <= drawn.right, "the second track fits across the plot");
  assert.deepEqual((await labelOverlaps(page.locator("#milestone-probe"))).overlaps, []);
});

for (const [name, viewport, extra] of [
  ["desktop 1440x900", { width: 1440, height: 900 }, {}],
  ["1227x870 at 1.5x", { width: 1227, height: 870 }, { deviceScaleFactor: 1.5 }],
  ["phone 390x844", { width: 390, height: 844 }, { deviceScaleFactor: 3, isMobile: true, hasTouch: true }],
]) {
  test(`P0-02 / P0-04: a host milestone keeps a readable card at its true 1907 start (${name})`, async (t) => {
    const page = await pageFor(t, { viewport, ...extra });
    for (const orientation of ["vertical", "horizontal"]) {
      await mountLanes(page, { orientation, presentationData: { milestones: ["b1907"] } });
      await nextFrame(page);
      assert.equal(await page.evaluate(() => window.probe.getLevel()), "overview");
      const drawn = await cards(page);
      const milestone = memberCard(drawn, "b1907");
      assert.equal(milestone.ids[0], "b1907", `${orientation}: the milestone starts its own card`);
      assert.ok(milestone.visible, `${orientation}: the milestone card is visible`);
      // Geometry: the card starts at the 1907 anchor, and that anchor is proportional to the lane's own dates.
      const { b1907 } = drawn.anchors;
      assert.ok(Math.abs(milestone.start - b1907) <= 2, `${orientation}: card ${milestone.start} vs anchor ${b1907}`);
      const expected = projectedYear(drawn, 1907);
      assert.ok(Math.abs(b1907 - expected) <= 1, `${orientation}: anchor ${b1907} is proportional (${expected})`);
      // Earlier members stay truthfully represented: each exactly once, each card at its own earliest member.
      const shown = drawn.cards.flatMap((card) => card.ids).filter((id) => baptist.includes(id)).sort();
      assert.deepEqual(shown, [...baptist].sort());
      for (const card of drawn.cards) {
        const anchor = drawn.anchors[card.ids[0]];
        if (anchor !== undefined) assert.ok(Math.abs(card.start - anchor) <= 2, `${orientation}: ${card.ids} starts at its first member`);
      }
      assert.ok(memberCard(drawn, "b1897").ids[0] !== "b1907", "an older member never joins the later milestone card");
      assert.deepEqual((await labelOverlaps(page.locator("#milestone-probe"))).overlaps, []);
    }
  });
}

test("P0-04: without milestones the colliding 1907 member clusters as before; an era milestone anchors its era", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 } });
  await mountLanes(page, { orientation: "horizontal" });
  await nextFrame(page);
  const plain = await cards(page);
  assert.ok(memberCard(plain, "b1907").ids[0] !== "b1907", "the default layout is unchanged for hosts not opting in");
  await mountLanes(page, { orientation: "horizontal", presentationData: { eras: [
    { lane: "Baptist", title: "Northern convention era", start: 1900, end: 1950, milestone: true }] } });
  await nextFrame(page);
  const era = await cards(page);
  const card = memberCard(era, "b1907");
  assert.equal(card.ids[0], "b1907");
  assert.ok(Math.abs(card.start - era.anchors.b1907) <= 2, `${card.start} vs ${era.anchors.b1907} ${JSON.stringify(era.cards)}`);
  const older = memberCard(era, "b1814");
  assert.notEqual(older.text, "Northern convention era", "an older cluster is never named as the later era");
});

test("P0-02 / N: a milestone keeps its membership and date through a 600px pan, reveal, routes and keyboard", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 } });
  await mountLanes(page, { orientation: "vertical", presentationData: { milestones: ["b1907"] },
    edges: [["split-1", "b1895", "b1907", 1907], ["split-2", "b1907", "m1939", 1939]] });
  await nextFrame(page);
  const keys = async () => (await cards(page)).cards.map((card) => card.ids.join()).sort();
  const before = await keys();
  const plot = await page.locator("#milestone-probe .gt-viewport").evaluate((node) => {
    const rect = node.getBoundingClientRect();
    return { x: rect.left + node.clientLeft + node.clientWidth / 2 + 3, y: rect.top + node.clientTop + 60 };
  });
  await page.mouse.move(plot.x, plot.y);
  await page.mouse.down();
  for (let step = 1; step <= 30; step++) {
    await page.mouse.move(plot.x, plot.y + step * 20);
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
    const drawn = await cards(page);
    const milestone = memberCard(drawn, "b1907");
    assert.equal(milestone.ids[0], "b1907");
    assert.ok(Math.abs(milestone.start - drawn.anchors.b1907) <= 2, `frame ${step} keeps the card on its date`);
  }
  await page.mouse.up();
  await page.waitForFunction(() => !document.querySelector("#milestone-probe .gt-surface.is-panning, #milestone-probe .gt-surface.is-gliding"));
  await nextFrame(page);
  assert.deepEqual(await keys(), before, "settling keeps the same visible membership");
  // Routes keep their individually targeted endpoints, and the milestone card is keyboard operable.
  const edges = await page.evaluate(() => [...document.querySelectorAll("#milestone-probe [data-gt-action]")]
    .map((node) => node.dataset.gtAction).join(" "));
  assert.match(edges, /split-1/, "the relationship into the milestone remains actionable");
  assert.match(edges, /split-2/, "the relationship out of the milestone remains actionable");
  const card = page.locator(`#milestone-probe .gt-labels .gt-node-label[data-gt-action='${JSON.stringify(["node", "b1907"])}']`);
  await card.focus();
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => window.probe.getView().selection?.id === "b1907");
  // Zoom to a member of the older cluster; the milestone stays its own card wherever both are drawn.
  await page.evaluate(() => window.probe.reveal({ kind: "node", id: "b1895" }));
  await page.waitForFunction(() => window.probe.getView().selection?.id === "b1895");
  await nextFrame(page);
  const revealed = await cards(page);
  assert.ok(memberCard(revealed, "b1895"), "the revealed member is drawn");
  const milestone = memberCard(revealed, "b1907");
  if (milestone) assert.equal(milestone.ids[0], "b1907");
});

test("P0-05 / N: an explicit initial window opens on lanes with in-window starts and keeps them through a pan", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 } });
  const mount = (selection) => page.evaluate(async (selection) => {
    const { createTimeline, resetTimelineView } = await import("/dist/timeline.js");
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const date = (year) => ({ value: String(year) });
    const nodes = [];
    // Leading lanes started long before the window and are still ongoing; later lanes have starts in and just
    // before it, so the window and a pan to earlier years both contain real starts.
    for (let i = 0; i < 12; i++) nodes.push({ id: `lead-${i}`, lane: `Leading ${i + 1}`, kind: "body",
      label: `Leading body ${i + 1}`, placement: { kind: "interval", start: date(1820 + i * 7), end: { kind: "ongoing" } } });
    for (let i = 0; i < 4; i++) for (const year of [1950, 1953, 1956, 1959, 1962, 1965 + i, 1970 + i]) {
      nodes.push({ id: `late-${i}-${year}`, lane: `Later ${i + 1}`, kind: "body", label: `Later body ${i + 1} from ${year}`,
        placement: { kind: "interval", start: date(year), end: { kind: "ongoing" } } });
    }
    const model = createTimeline({ nodes, edges: [] }, { placementOf: (record) => record.placement, isStructural: () => false,
      lanes: { order: [...new Set(nodes.map((node) => node.lane))], of: (record) => record.lane } });
    const host = document.createElement("main");
    host.id = "milestone-probe";
    document.body.replaceChildren(host);
    const domain = { start: Date.UTC(1964, 0, 1) / 86_400_000, end: Date.UTC(1976, 0, 1) / 86_400_000 };
    window.probe = mountTimeline(host, model.value, { nodeLabel: (record) => record.label, laneTitle: (lane) => lane,
      initialView: { ...resetTimelineView(model.value), orientation: "vertical", domain,
        ...(selection ? { selection: { kind: "node", id: selection } } : {}) } });
  }, selection);
  const visibleCards = () => page.evaluate(() => {
    const viewport = document.querySelector("#milestone-probe .gt-viewport");
    const box = viewport.getBoundingClientRect();
    const left = box.left + viewport.clientLeft, top = box.top + viewport.clientTop;
    return [...document.querySelectorAll("#milestone-probe .gt-labels :is(.gt-node-label, .gt-group-label)")].filter((card) => {
      const rect = card.getBoundingClientRect();
      return card.checkVisibility() && rect.width > 0 && rect.right > left && rect.left < left + viewport.clientWidth &&
        rect.bottom > top && rect.top < top + viewport.clientHeight;
    }).map((card) => card.dataset.gtAction);
  });
  await mount();
  await nextFrame(page);
  assert.equal(await page.evaluate(() => window.probe.getLevel()), "years");
  assert.ok((await visibleCards()).length > 0, "a card with an in-window start is visible at rest");
  const scrolled = await page.evaluate(() => document.querySelector("#milestone-probe .gt-viewport").scrollLeft);
  assert.ok(scrolled > 0, "the cross axis moved to the later lanes; lane order is unchanged");
  const plot = await page.locator("#milestone-probe .gt-viewport").evaluate((node) => {
    const rect = node.getBoundingClientRect();
    return { x: rect.left + node.clientLeft + node.clientWidth / 2 + 3, y: rect.top + node.clientTop + 60 };
  });
  await page.mouse.move(plot.x, plot.y);
  await page.mouse.down();
  for (let step = 1; step <= 30; step++) {
    await page.mouse.move(plot.x, plot.y + step * 20);
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
    assert.ok((await visibleCards()).length > 0, `drag frame ${step} shows a card`);
  }
  await page.mouse.up();
  await page.waitForFunction(() => !document.querySelector("#milestone-probe .gt-surface.is-panning, #milestone-probe .gt-surface.is-gliding"));
  assert.ok((await visibleCards()).length > 0, "the settled view shows a card");
  assert.equal(await page.evaluate(() => document.querySelector("#milestone-probe .gt-viewport").scrollLeft), scrolled,
    "panning and settling never move between lanes");
  // An explicit selection keeps the host's own camera choice.
  await mount("lead-0");
  await nextFrame(page);
  assert.equal(await page.evaluate(() => document.querySelector("#milestone-probe .gt-viewport").scrollLeft), 0);
});

test("P0-12 / 8: vertical lanes wrap titles and narrow cards to fit before overflowing", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 } });
  for (const titles of [
    ["Catholic", "Protestant", "Language / texts", "Education / aid", "Orthodox / LDS", "State / exile"],
    ["Catholic", "Protestant", "Adventist", "Orthodox", "Language", "Society"],
  ]) {
    const result = await page.evaluate(async (titles) => {
      const { createTimeline, resetTimelineView } = await import("/dist/timeline.js");
      const { mountTimeline } = await import("/dist/timeline-browser.js");
      const date = (year) => ({ value: String(year) });
      const nodes = titles.flatMap((lane, i) => [0, 1, 2].map((j) => ({ id: `${i}-${j}`, lane, kind: "entry",
        label: `${lane} record ${j}`, placement: { kind: "interval", start: date(1555 + i * 13 + j * 140), end: { kind: "ongoing" } } })));
      const model = createTimeline({ nodes, edges: [] }, { placementOf: (record) => record.placement, isStructural: () => false,
        lanes: { order: titles, of: (record) => record.lane } });
      const host = document.createElement("main");
      host.id = "milestone-probe";
      host.style.cssText = "width:1394px;max-width:none;margin:0;padding:0";
      document.body.style.margin = "0";
      document.body.replaceChildren(host);
      window.probe = mountTimeline(host, model.value, { nodeLabel: (record) => record.label, laneTitle: (lane) => lane,
        initialView: { ...resetTimelineView(model.value), orientation: "vertical" } });
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const viewport = host.querySelector(".gt-viewport");
      const right = viewport.getBoundingClientRect().left + viewport.clientLeft + viewport.clientWidth;
      return { overflow: viewport.scrollWidth - viewport.clientWidth,
        titles: [...host.querySelectorAll(".gt-lane-title")].map((title) => ({ text: title.textContent,
          over: title.getBoundingClientRect().right - right, clipped: title.scrollWidth > title.clientWidth })) };
    }, titles);
    assert.equal(result.overflow, 0, `${titles.at(-1)} lanes fit the plot`);
    for (const title of result.titles) {
      assert.ok(title.over <= 0 && !title.clipped, `${title.text} fits (${title.over})`);
    }
    assert.deepEqual((await labelOverlaps(page.locator("#milestone-probe"))).overlaps, []);
  }
});
