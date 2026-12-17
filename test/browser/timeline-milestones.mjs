import assert from "node:assert/strict";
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

const mountLanes = (page, { orientation, presentationData, edges = [] }) => page.evaluate(async ({ lanes, orientation, presentationData, edges }) => {
  const { createTimeline, resetTimelineView } = await import("/dist/timeline.js");
  const { mountTimeline } = await import("/dist/timeline-browser.js");
  const date = (year) => ({ value: String(year) });
  const nodes = lanes.flatMap(([lane, items]) => items.map(([id, label, start, end]) => ({ id, lane, kind: "body", label,
    placement: { kind: "interval", start: date(start), end: end ? { kind: "known", date: date(end) } : { kind: "ongoing" } } })));
  const model = createTimeline({ nodes, edges: edges.map(([id, source, target, year]) => ({ id, source, target, kind: "split",
    placement: { kind: "point", date: date(year) } })) }, {
    placementOf: (record) => record.placement, edgePlacementOf: (record) => record.placement, isStructural: () => false,
    lanes: { order: lanes.map(([lane]) => lane), of: (record) => record.lane },
  });
  if (!model.ok) throw new Error(JSON.stringify(model.diagnostics));
  const host = document.createElement("main");
  host.id = "milestone-probe";
  document.body.replaceChildren(host);
  window.probe = mountTimeline(host, model.value, { nodeLabel: (record) => record.label, laneTitle: (lane) => lane,
    ...(presentationData ? { presentationData: { ...presentationData, ...(presentationData.eras ? { eras:
      presentationData.eras.map((era) => ({ ...era, start: date(era.start), end: date(era.end) })) } : {}) } } : {}),
    initialView: { ...resetTimelineView(model.value), orientation } });
}, { lanes, orientation, presentationData, edges });

/** Card geometry along time beside the anchor geometry of the dated members, independent of printed dates. */
const cards = (page) => page.evaluate(() => {
  const vertical = window.probe.getView().orientation === "vertical";
  const along = (rect) => vertical ? rect.top : rect.left;
  const anchors = {};
  for (const mark of document.querySelectorAll("#milestone-probe g[data-gt-mark]")) {
    const id = JSON.parse(mark.dataset.gtMark)[1];
    for (const line of mark.querySelectorAll("line")) {
      const point = new DOMPoint(Number(line.getAttribute("x1")), Number(line.getAttribute("y1"))).matrixTransform(line.getScreenCTM());
      const along = vertical ? point.y : point.x;
      anchors[id] = Math.min(anchors[id] ?? Infinity, along);
    }
  }
  const list = [...document.querySelectorAll("#milestone-probe .gt-labels :is(.gt-node-label, .gt-group-label)")]
    .filter((card) => card.dataset.gtAction).map((card) => {
      const [kind, payload] = JSON.parse(card.dataset.gtAction);
      const rect = card.getBoundingClientRect();
      return { kind, ids: kind === "group" ? payload : [payload], start: along(rect), visible: card.checkVisibility() && rect.width > 0,
        text: card.firstChild.textContent };
    });
  return { anchors, cards: list };
});

const memberCard = ({ cards }, id) => cards.find((card) => card.ids.includes(id));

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
      const { b1814, b1907, m1968 } = drawn.anchors;
      assert.ok(Math.abs(milestone.start - b1907) <= 2, `${orientation}: card ${milestone.start} vs anchor ${b1907}`);
      const days = (year) => Date.UTC(year, 0, 1) / 86_400_000;
      const expected = b1814 + (m1968 - b1814) * (days(1907) - days(1814)) / (days(1968) - days(1814));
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
  const card = page.locator(`#milestone-probe .gt-labels [data-gt-action='${JSON.stringify(["node", "b1907"])}']`);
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
