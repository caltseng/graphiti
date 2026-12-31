import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import {
  createTimeline, layoutTimeline, panDomain, parseTimelineView, resetTimelineView,
  revealTimelineSelection, timeScale, updateTimelineView, zoomDomain,
} from "graphiti/timeline";

const date = (value) => Object.freeze({ value });
const point = (id, value, lane = "history") => Object.freeze({
  id, kind: "event", lane, at: Object.freeze({ kind: "point", date: date(value) }),
});
const interval = (id, start, end) => Object.freeze({
  id, kind: "entity", lane: "history", at: Object.freeze({
    kind: "interval", start: date(start),
    end: typeof end === "string" ? Object.freeze({ kind: "known", date: date(end) }) : Object.freeze(end),
  }),
});
const edge = (id, source, target, kind = "lineage", at) => Object.freeze({ id, source, target, kind, at });
const categories = { order: ["history", "other"], of: (node) => node.lane };
const baseOptions = { placementOf: (n) => n.at, edgePlacementOf: (e) => e.at, isStructural: (e) => e.kind === "lineage" };
const compose = (nodes, edges = [], lanes) => createTimeline(Object.freeze({
  nodes: Object.freeze(nodes), edges: Object.freeze(edges),
}), { ...baseOptions, lanes });
const model = (...args) => {
  const result = compose(...args);
  assert.equal(result.ok, true, JSON.stringify(result.diagnostics));
  return result.value;
};
const emptyDomain = { start: 0, end: 1 };
const orientations = ["horizontal", "vertical"];
const layout = (timeline, orientation, additional = {}, domain) => layoutTimeline(timeline, {
  ...resetTimelineView(timeline, emptyDomain, orientation), ...(domain && { domain }),
}, {
  size: { width: 1000, height: 1000 },
  measureNode: () => ({ width: 40, height: 40 }),
  measureGroup: () => ({ width: 80, height: 40 }),
  ...additional,
});
const along = (orientation, p) => orientation === "horizontal" ? p.x : p.y;
const across = (orientation, p) => orientation === "horizontal" ? p.y : p.x;
const byId = (laid, id) => laid.marks.find((m) => m.entry.kind === "node" && m.entry.node.record.id === id);
const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

function crossesLabel(a, b, { x, y, width, height }) {
  if (a.x === b.x) return x <= a.x && a.x <= x + width &&
    Math.min(a.y, b.y) <= y + height && Math.max(a.y, b.y) >= y;
  assert.equal(a.y, b.y);
  return y <= a.y && a.y <= y + height && Math.min(a.x, b.x) <= x + width && Math.max(a.x, b.x) >= x;
}

test("A / P0-01,03: split continues, merger retains every predecessor, and routes avoid labels", () => {
  const p = interval("parent", "1900-01-01", "1980-01-01");
  const nodes = [p, point("a", "1920-01-01"), point("b", "1930-01-01"), point("merge", "1960-01-01")];
  const edges = [
    edge("split-a", "parent", "a"), edge("split-b", "parent", "b"), edge("merge-a", "a", "merge"),
    edge("merge-b", "b", "merge", "lineage", { kind: "point", date: date("1961-01-01") }),
  ];
  const cross = edge("return", "merge", "parent", "influence");
  const baseline = model(nodes, edges);
  const timeline = model([...nodes].reverse(), [...edges, cross].reverse());
  assert.deepEqual(timeline.lanes, baseline.lanes);
  const laneOf = (id) => timeline.nodes.find(({ record }) => record.id === id).lane;
  assert.equal(laneOf("a"), laneOf("parent"));
  assert.notEqual(laneOf("b"), laneOf("parent"));
  assert.equal(timeline.graph.node("parent"), p);
  assert.equal(timeline.edges.find(({ record }) => record.id === "merge-b").original, edges[3].at);
  for (const orientation of orientations) {
    const laid = layout(timeline, orientation);
    assert.deepEqual(laid, layout(model(nodes, [...edges, cross]), orientation));
    const routes = new Map(laid.routes.map((route) => [route.edges[0].record.id, route]));
    assert.equal(routes.get("return").structural, false);
    assert.deepEqual(routes.get("merge-a").to, routes.get("merge-b").to);
    assert.notDeepEqual(routes.get("merge-a").from, routes.get("merge-b").from);
    for (const id of ["split-a", "split-b"]) {
      const route = routes.get(id);
      assert.equal(along(orientation, route.points[0]), along(orientation, byId(laid, route.to.id).origin));
      assert.ok(byId(laid, "parent").glyph.end > along(orientation, route.points[0]));
    }
    for (const { points } of laid.routes) {
      points.slice(1).forEach((end, i) => {
        assert.ok(laid.marks.every(({ label }) => !crossesLabel(points[i], end, label)));
      });
    }
  }
  assert.deepEqual(model(nodes, edges, categories).lanes, categories.order);
});

test("P0-04: pre-window ongoing group members keep their plotted identities and routes", () => {
  const timeline = model([interval("a", "1910-01-01", { kind: "ongoing" }),
    interval("b", "1920-01-01", { kind: "ongoing" }), point("later", "1950-01-01")],
    [edge("continues", "a", "later")], categories);
  const membership = new Map(["a", "b"].map(id => [id, JSON.stringify(["a", "b"])]));
  const day = value => Date.parse(value) / 86_400_000;
  const placed = layout(timeline, "horizontal", { density: "compact", anchorCards: true, expandGroups: true,
    detailGroups: { open: false, membership } }, { start: day("1940-01-01"), end: day("1970-01-01") });
  assert.deepEqual(placed.marks.map(m => m.entry.node.record.id).sort(), ["a", "b", "later"]);
  assert.deepEqual(placed.routes.map(r => [r.from.id, r.to.id]), [["a", "later"]]);
  assert.deepEqual(placed.omitted, []);
});

test("B / P0-02,04,07: thirty same-date nodes remain inspectable without shifting anchors", () => {
  const nodes = Array.from({ length: 30 }, (_, i) => point(`same-${i}`, "2024-02-29"));
  nodes.push(point("separate", "2024-02-29", "other"), point("external", "2024-02-29", "other"));
  const timeline = model(nodes, [
    edge("inside", "same-0", "same-1"),
    edge("outside-0", "same-0", "external", "evidence"),
    edge("outside-1", "same-1", "external", "evidence"),
    edge("outside-2", "same-2", "external", "influence"),
  ], categories);
  for (const orientation of orientations) {
    const opts = {
      partition: ({ record }) => record.id === "separate" ? "other" : "default",
      groupTitle: (members) => `Release day (${members.length})`,
    };
    const laid = layout(timeline, orientation, opts);
    assert.equal(laid.groups.length, 1);
    const { mark, internalEdges } = laid.groups[0];
    assert.equal(mark.entry.title, "Release day (30)");
    assert.equal(mark.entry.bounds.end - mark.entry.bounds.start, 1);
    assert.deepEqual(new Set(mark.entry.members.map(({ record }) => record)), new Set(nodes.slice(0, 30)));
    assert.deepEqual(internalEdges.map(({ record }) => record.id), ["inside"]);
    assert.deepEqual(laid.routes.map((r) => [r.kind, r.edges.map(({ record }) => record.id)]), [
      ["evidence", ["outside-0", "outside-1"]], ["influence", ["outside-2"]],
    ]);
    const expanded = layout(timeline, orientation, { ...opts, expandGroups: true });
    assert.equal(expanded.groups.length, 0);
    assert.equal(expanded.marks.length, 32);
    assert.equal(new Set(expanded.marks.map((m) => along(orientation, m.origin))).size, 1);
    assert.equal(new Set(expanded.marks.map((m) => across(orientation, m.origin))).size, 32);
    assert.equal(expanded.routes.flatMap(({ edges }) => edges).length, 4);
  }
});

test("C / P0-02,04,11: dense period expands with zoom; measured bounds and history change thresholds", () => {
  const timeline = model([point("old", "1600-01-01"), point("a", "2024-01-01"), point("b", "2024-01-02")],
    [], categories);
  const start = timeline.nodes[1].bounds.start;
  const ids = (group) => group.mark.entry.members.map(({ record }) => record.id);
  for (const orientation of orientations) {
    const wide = layout(timeline, orientation);
    assert.deepEqual(wide.groups.map(ids), [["a", "b"]]);
    assert.ok(byId(wide, "old"));
    const near = { start, end: start + 1000 / 43 };
    assert.equal(layout(timeline, orientation, {}, near).groups.length, 0);
    assert.equal(layout(timeline, orientation, { previousGroups: wide.groups.map(ids) }, near).groups.length, 1);
    assert.equal(layout(timeline, orientation, { previousGroups: wide.groups.map(ids) }, { start, end: start + 10 }).groups.length, 0);
    assert.equal(layout(timeline, orientation, { measureNode: () => ({ width: 60, height: 60 }) }, near).groups.length, 1);
  }
});

test("L / P0-02,07: boundary label fitting reserves its shifted track without shifting dates", () => {
  const timeline = model([point("first", "2000-01-01"), point("near", "2000-04-30")], [], categories);
  const start = timeline.extent.start;
  for (const orientation of orientations) {
    const laid = layout(timeline, orientation, {
      expandGroups: true,
      measureNode: () => ({ width: 100, height: 100 }),
    }, { start, end: start + 1000 });
    const first = byId(laid, "first"), near = byId(laid, "near");
    assert.equal(along(orientation, first.origin), 0);
    assert.equal(along(orientation, near.origin), 120);
    assert.equal(along(orientation, first.label), 0);
    assert.notEqual(across(orientation, first.label), across(orientation, near.label));
  }
});

test("D / P0-05: anchored transforms, rotate/resize, persistence, reveal and update limits", () => {
  const timeline = model([point("first", "2000-01-01"), point("last", "2001-01-01")], [edge("e", "first", "last")]);
  const original = resetTimelineView(timeline, emptyDomain);
  const anchor = 0.3;
  const zoomed = zoomDomain(original.domain, 4, anchor, timeline.extent);
  const anchoredDay = timeScale(original.domain, 500).invert(500 * anchor);
  assert.ok(Math.abs(timeScale(zoomed.domain, 300).invert(300 * anchor) - anchoredDay) < 1e-9);
  assert.equal(zoomed.clamped, false);
  const limited = zoomDomain(original.domain, 1e6, anchor, timeline.extent);
  assert.equal(limited.clamped, true);
  assert.ok(Math.abs(limited.domain.end - limited.domain.start - 1) < 1e-9);
  const selected = { ...original, domain: zoomed.domain, orientation: "vertical", selection: { kind: "edge", id: "e" } };
  const restored = parseTimelineView(JSON.parse(JSON.stringify(selected)));
  assert.deepEqual(restored, selected);
  assert.deepEqual(updateTimelineView(restored, timeline).view, restored);
  const resized = layout(timeline, restored.orientation, { size: { width: 400, height: 350 } }, restored.domain);
  assert.equal(byId(resized, "last").origin.y, timeScale(restored.domain, 350).project(timeline.nodes[1].bounds.start));
  const panned = panDomain(restored.domain, 1e4, timeline.extent);
  assert.equal(panned.domain.end, timeline.extent.end);
  assert.equal(panned.clamped, true);
  const revealed = revealTimelineSelection(timeline, restored, { kind: "node", id: "last" });
  assert.equal(revealed.revealed, true);
  assert.equal(revealed.view.domain.end, timeline.extent.end);
  const shrunk = updateTimelineView(restored, model([point("first", "2000-01-01")]));
  assert.deepEqual(shrunk.view.domain, timeline.nodes[0].bounds);
  assert.equal(shrunk.selectionInvalidated, true);
  assert.equal(shrunk.view.selection, null);
  assert.deepEqual(updateTimelineView(restored, model([])).view.domain, restored.domain);
  assert.throws(() => parseTimelineView({ ...restored, version: 2 }), /version 1/);
  assert.throws(() => parseTimelineView(JSON.parse(JSON.stringify({
    ...restored, domain: { start: 0, end: Number.MIN_VALUE },
  }))), /representable time domain/);
  assert.throws(() => timeScale({ start: 0, end: 1e-306 }, 1000).project(10957), /non-finite coordinate/);
  const separateLanes = model([point("a", "2000-01-01"), point("b", "2001-01-01", "other")],
    [edge("ab", "a", "b")], categories);
  assert.throws(() => layout(separateLanes, "horizontal", {}, { start: 0, end: 1e-301 }),
    /representable pixel clearance/);
  assert.throws(() => timeScale({ start: 2, end: 1 }, 500), /start before end/);
});

test("J / P0-09: saved lane focus is dropped when its lane disappears", () => {
  const timeline = model([point("first", "2000-01-01"), point("last", "2001-01-01", "other")], [], categories);
  const view = { ...resetTimelineView(timeline, emptyDomain), focusedLane: "other" };
  const saved = parseTimelineView(JSON.parse(JSON.stringify(view)));
  assert.deepEqual(updateTimelineView(saved, timeline).view, view);
  assert.equal(updateTimelineView(saved, model([point("first", "2000-01-01")])).view.focusedLane, undefined);
  assert.throws(() => parseTimelineView({ ...view, focusedLane: " " }), /nonblank timeline lane ID/);
});

test("F / P0-01,02,07,10: true spans and hit geometry stay separate; non-exact placements stay distinct", () => {
  const nodes = [
    interval("long", "2000-01-01", "2000-04-10"), interval("short", "2000-01-01", "2000-01-02"),
    interval("ongoing", "2000-01-01", { kind: "ongoing" }),
    interval("unknown", "2000-01-01", { kind: "unknown" }),
    interval("partial-end", "2000-01-01", "2000-03"),
    point("year", "2000"),
    { id: "around", kind: "event", lane: "history", at: { kind: "point", date: { value: "2000-02-01", approximate: true } } },
    { id: "window", kind: "event", lane: "history", at: { kind: "uncertain", earliest: date("2000-02"), latest: date("2000-03") } },
    { id: "undated", kind: "event", lane: "history" },
  ];
  const original = JSON.stringify(nodes);
  const timeline = model(nodes, [], categories);
  for (const orientation of orientations) {
    const laid = layout(timeline, orientation, { expandGroups: true });
    const { glyph: long, origin } = byId(laid, "long");
    const { glyph: short, hit, origin: shortOrigin } = byId(laid, "short");
    assert.ok(Math.abs((long.end - long.start) / (short.end - short.start) - 100) < 1e-9);
    assert.ok((orientation === "horizontal" ? hit.width : hit.height) > short.end - short.start);
    assert.notEqual(across(orientation, origin), across(orientation, shortOrigin));
    for (const ending of ["ongoing", "unknown"]) {
      assert.equal(byId(laid, ending).glyph.ending, ending);
      assert.equal(byId(laid, ending).glyph.end, null);
    }
    assert.equal(byId(laid, "window").glyph.kind, "uncertain");
    assert.equal(byId(laid, "year").glyph.end, null);
    assert.ok(byId(laid, "around").glyph.startPrecision);
    assert.equal(byId(laid, "partial-end").glyph.end, null);
    assert.ok(byId(laid, "partial-end").glyph.endPrecision);
    assert.deepEqual(laid.unplaced.map(({ record }) => record.id), ["undated"]);
  }
  const undated = revealTimelineSelection(timeline, resetTimelineView(timeline, emptyDomain), { kind: "node", id: "undated" });
  assert.equal(undated.revealed, false);
  assert.equal(undated.view.selection.id, "undated");
  assert.equal(JSON.stringify(nodes), original);
  assert.equal(model([nodes.at(-1)]).extent, null);
  assert.equal(compose([point("bad", "1900-02-29")]).diagnostics[0].collection, "nodes");
  assert.equal(compose([nodes[0]], [edge("loop", "long", "long")]).diagnostics[0].code, "structural-cycle");
});

test("I / P0-03,04: filtering omits incident paths and does not invent direct ancestry", () => {
  const nodes = [point("p", "2000-01-01"), point("hidden", "2001-01-01"), point("c", "2002-01-01")];
  const timeline = model(nodes, [
    edge("to-hidden", "p", "hidden"), edge("from-hidden", "hidden", "c"), edge("actual", "p", "c", "influence"),
  ]);
  for (const orientation of orientations) {
    const laid = layout(timeline, orientation, { visible: ({ record }) => record.id !== "hidden" });
    assert.deepEqual(laid.routes.map(({ structural, edges }) => [structural, edges[0].record.id]), [[false, "actual"]]);
    assert.deepEqual(laid.omitted.map(({ edge, reason }) => [edge.record.id, reason]), [
      ["from-hidden", "filtered"], ["to-hidden", "filtered"],
    ]);
    assert.equal(byId(laid, "c").entry.node.lane, timeline.nodes[2].lane);
    assert.equal(updateTimelineView({
      ...resetTimelineView(timeline, emptyDomain, orientation), selection: { kind: "node", id: "hidden" },
    }, timeline).selectionInvalidated, false);
  }
});

test("3D-T: world X is linear elapsed time; short, uncertain and open-ended spans are never stretched", async () => {
  const { buildTimelineScene, defaultTimelinePalette, fitTimelineFocus } = await import("graphiti/timeline-3d");
  const palette = { ...defaultTimelinePalette, duration: [0.1, 0.2, 0.3], anchor: [0.4, 0.5, 0.6], window: [0.7, 0.8, 0.9] };
  const timeline = model([
    interval("long", "1900-01-01", "1980-01-01"), interval("short", "1950-06-01", "1950-06-02"),
    interval("open", "1960-01-01", { kind: "ongoing" }), interval("lost", "1970-01-01", { kind: "unknown" }),
    { id: "maybe", kind: "event", lane: "other", at: { kind: "uncertain", earliest: date("1981-04"), latest: date("1985-10") } },
    point("same-a", "2000-01-01", "other"), point("same-b", "2000-01-01", "other"),
    { id: "undated", kind: "note", lane: "other" },
  ], [], categories);
  const scene = buildTimelineScene(timeline, { palette });
  const x = (day) => (day - scene.origin) * scene.unitsPerDay;
  const day = (value) => Date.parse(value) / 86_400_000;
  const xs = (id, color) => scene.meshes.filter((mesh) => mesh.id === JSON.stringify(["node", id])
    && mesh.color.every((v, i) => v === color[i])).flatMap(({ positions }) => positions.map(([px]) => px));
  const span = (id) => [Math.min(...xs(id, palette.duration)), Math.max(...xs(id, palette.duration))];
  assert.deepEqual(span("long").map((v) => v.toFixed(9)), [x(day("1900-01-01")), x(day("1980-01-01"))].map((v) => v.toFixed(9)));
  const [s0, s1] = span("short");
  assert.ok(Math.abs((s1 - s0) - scene.unitsPerDay) < 1e-9, "a one-day duration stays one day long");
  const [l0, l1] = span("long");
  assert.ok(Math.abs((l1 - l0) / (s1 - s0) - (day("1980-01-01") - day("1900-01-01"))) < 1e-6);
  for (const id of ["open", "lost"]) {
    const entry = scene.entries.find((e) => e.id === id);
    assert.equal(entry.end, entry.start, `${id} has no fabricated end`);
    assert.equal(xs(id, palette.duration).length, 0);
  }
  const maybe = scene.entries.find((e) => e.id === "maybe");
  assert.deepEqual([maybe.start, maybe.end], [day("1981-04-01"), day("1985-11-01")]);
  for (const px of xs("maybe", palette.window)) assert.ok(px >= x(maybe.start) - 1e-9 && px <= x(maybe.end) + 1e-9);
  const [a, b] = ["same-a", "same-b"].map((id) => scene.entries.find((e) => e.id === id));
  assert.equal(a.anchor[0], b.anchor[0], "same-date entries keep the same time coordinate");
  assert.notEqual(a.row, b.row, "overlapping footprints get separate depth rows");
  assert.ok(Math.max(...scene.entries.filter((e) => e.lane === "other").map((e) => e.anchor[2]))
    < Math.min(...scene.entries.filter((e) => e.lane === "history").map((e) => e.anchor[2])), "lanes recede in order");
  assert.deepEqual(scene.unplaced, ["undated"]);
  const full = fitTimelineFocus(scene, null, 2);
  const part = fitTimelineFocus(scene, { start: day("1940-01-01"), end: day("1960-01-01") }, 2);
  assert.ok(Math.abs(part.center[0] - (x(day("1940-01-01")) + x(day("1960-01-01"))) / 2) < 1e-9 && part.radius < full.radius);
});

test("3D-T: routes keep every typed edge identity, splits/merges and omissions; IDs and bounds are renderable", async () => {
  const { buildTimelineScene, parseTimelineMarkId } = await import("graphiti/timeline-3d");
  const { prepareMeshes } = await import("../dist/spatial-renderer.js");
  const timeline = model([
    interval("root", "1900-01-01", "1950-01-01"), interval("east", "1920-01-01", "1940-01-01"),
    interval("west", "1925-01-01", "1945-01-01"), interval("joint", "1946-01-01", { kind: "ongoing" }),
    { id: "loose", kind: "note", lane: "history" },
  ], [
    edge("split-e", "root", "east"), edge("split-w", "root", "west"),
    edge("merge-e", "east", "joint"), edge("merge-w", "west", "joint"),
    edge("cite-a", "east", "west", "cites"), edge("cite-b", "east", "west", "cites"), edge("orphan", "loose", "joint", "cites"),
  ]);
  const scene = buildTimelineScene(timeline, { selection: { kind: "edge", id: "merge-w" } });
  assert.deepEqual(scene.routes.map(({ id, kind, structural }) => [id, kind, structural]), [
    ["cite-a", "cites", false], ["cite-b", "cites", false], ["merge-e", "lineage", true],
    ["merge-w", "lineage", true], ["split-e", "lineage", true], ["split-w", "lineage", true],
  ]);
  assert.deepEqual(scene.omitted, ["orphan"]);
  assert.deepEqual(scene.routes.filter(({ target }) => target === "joint").map(({ source }) => source), ["east", "west"]);
  const [citeA, citeB] = scene.routes;
  assert.notDeepEqual(citeA.midpoint, citeB.midpoint, "parallel edges stay separately pickable");
  for (const { id } of scene.meshes) {
    if (id === null) continue;
    const mark = parseTimelineMarkId(id);
    assert.ok(mark.kind === "node" ? timeline.graph.node(mark.id) : timeline.graph.edge(mark.id), id);
  }
  assert.equal(parseTimelineMarkId("decoration"), undefined);
  assert.doesNotThrow(() => prepareMeshes(scene.meshes, scene.bounds));
  const many = model(Array.from({ length: 9000 }, (_, i) => point(`p${i}`, `20${String(i % 100).padStart(2, "0")}-01-01`)), [], categories);
  assert.throws(() => buildTimelineScene(many), /3D vertices; the limit is 300000/);
});

const dayOfYear = (year, month = 1, day = 1) => {
  const value = new Date(0);
  value.setUTCFullYear(year, month - 1, day);
  return value.getTime() / 86_400_000;
};

test("J / P0-08, P1-02: axis ticks snap to calendar units chosen by zoom, with BCE year labels", async () => {
  const { calendarTicks, formatCalendarRange, formatYear } = await import("graphiti/timeline");
  const centuries = calendarTicks({ start: dayOfYear(1054), end: dayOfYear(2010) }, 1380);
  assert.equal(centuries.unit, "century");
  assert.deepEqual(centuries.ticks.map(({ label }) => label), ["1100", "1200", "1300", "1400", "1500", "1600",
    "1700", "1800", "1900", "2000"]);
  for (const { day, label } of centuries.ticks) assert.equal(day, dayOfYear(Number(label)), "ticks sit on 1 January");
  assert.equal(formatCalendarRange({ start: dayOfYear(1054), end: dayOfYear(2010) }, centuries.unit), "1054 \u2013 2009");
  assert.equal(calendarTicks({ start: dayOfYear(1870), end: dayOfYear(2030) }, 1200).unit, "decade");
  assert.equal(calendarTicks({ start: dayOfYear(1990), end: dayOfYear(2010) }, 1200).unit, "year");
  const millennia = calendarTicks({ start: dayOfYear(-4000), end: dayOfYear(2000) }, 600);
  assert.equal(millennia.unit, "millennium");
  assert.deepEqual(millennia.ticks.map(({ label }) => label), ["4000 BCE", "3000 BCE", "2000 BCE", "1000 BCE", "1000", "2000"]);
  const era = calendarTicks({ start: dayOfYear(-450), end: dayOfYear(350) }, 1200);
  assert.equal(era.unit, "century");
  assert.ok(era.ticks.some(({ label }) => label === "100 BCE") && era.ticks.some(({ label }) => label === "100"));
  assert.ok(era.ticks.every(({ day }, i, all) => i === 0 || day > all[i - 1].day));
  assert.equal(formatYear(0), "1 BCE");
  assert.equal(formatYear(-99), "100 BCE");
  for (const scale of [centuries, millennia, era]) {
    assert.ok(scale.ticks.every(({ label }) => !/\d{4}-\d{2}-\d{2}/.test(label)), "no ISO-day labels at year scale");
  }
  const months = calendarTicks({ start: dayOfYear(2020), end: dayOfYear(2021) }, 1200);
  assert.equal(months.unit, "month");
  assert.equal(months.ticks[0].label, "Jan 2020");
  const days = calendarTicks({ start: dayOfYear(2020, 1, 1), end: dayOfYear(2020, 1, 15) }, 1200);
  assert.equal(days.unit, "day");
  assert.equal(days.ticks[0].label, "2020-01-01");
  assert.throws(() => calendarTicks({ start: 1, end: 1 }, 100), RangeError);
  const { snapCalendarDay } = await import("../dist/timeline-calendar.js");
  const outsideCalendar = { start: 1e9, end: 1e9 + 100_000 };
  assert.equal(snapCalendarDay(outsideCalendar.start, outsideCalendar, 1000), outsideCalendar.start);
});

test("P0-08: out-of-range calendar domains fail promptly and boundary months terminate", () => {
  // A synchronous loop in calendarTicks must not hang the test runner.
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import { calendarTicks } from "graphiti/timeline";
    for (const domain of [
      { start: 1704067200000, end: 1704067200365 },
      { start: -100000001, end: -99999999 },
      { start: 99999999, end: 100000001 },
    ]) {
      assert.throws(() => calendarTicks(domain, 1200), { name: "RangeError", message: /UTC day offsets/ });
    }
    const minimum = -100000000;
    const maximum = 100000000;
    const lower = calendarTicks({ start: minimum, end: minimum + 32 }, 110);
    assert.equal(lower.unit, "month");
    assert.deepEqual(lower.ticks.map(({ day }) => day), [minimum + 11]);
    const upper = calendarTicks({ start: maximum - 32, end: maximum }, 110);
    assert.equal(upper.unit, "month");
    assert.deepEqual(upper.ticks.map(({ day }) => day), [maximum - 12]);
  `], { timeout: 5000, encoding: "utf8" });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
});

test("P0-08: calendar ticks preserve inclusive boundary days, year zero, and the tick cap", async () => {
  const { calendarTicks } = await import("graphiti/timeline");
  for (const day of [-100_000_000, 100_000_000]) {
    const { ticks } = calendarTicks({ start: Math.max(-100_000_000, day - 1),
      end: Math.min(100_000_000, day + 1) }, 100);
    assert.ok(ticks.some((tick) => tick.day === day));
  }
  const era = calendarTicks({ start: dayOfYear(0), end: dayOfYear(2) }, 300);
  assert.deepEqual(era.ticks.map(({ label }) => label), ["1 BCE", "1", "2"]);
  const dense = calendarTicks({ start: 0, end: 500 }, 50_000);
  assert.equal(dense.ticks.length, 400);
  assert.equal(dense.ticks.at(-1).day, 399);
  assert.throws(() => calendarTicks({ start: 0, end: 365 }, Number.MIN_VALUE),
    { name: "RangeError", message: /finite, positive calendar step/ });
});

test("J / P0-07, P0-08: lane titles and compact density keep labels, titles and targets apart", () => {
  const nodes = [];
  for (let lane = 0; lane < 6; lane++) {
    for (let n = 0; n < 5; n++) nodes.push(point(`l${lane}-${n}`, String(1100 + lane * 40 + n * 150), `lane${lane}`));
  }
  const lanes = { order: Array.from({ length: 6 }, (_, i) => `lane${i}`), of: (node) => node.lane };
  const timeline = model(nodes, [], lanes);
  const extents = {};
  for (const orientation of orientations) {
    for (const density of ["comfortable", "compact"]) {
      for (const minTarget of density === "compact" ? [undefined, 44] : [undefined]) {
        const laid = layout(timeline, orientation, {
          density, minTarget, crossStart: 20,
          measureNode: () => ({ width: 90, height: 20 }),
          measureGroup: () => ({ width: 70, height: 20 }),
          measureLaneTitle: (id) => id === "lane5" ? undefined : { width: 80, height: 17 },
        });
        const titled = laid.laneBands.filter(({ title }) => title);
        assert.deepEqual(laid.laneBands.map(({ id }) => id), lanes.order);
        assert.equal(titled.length, 5);
        assert.equal(laid.laneBands.at(-1).title, null);
        assert.ok(laid.laneBands[0].cross[0] >= 20, "lanes start after the reserved axis band");
        const rects = [...laid.marks.map(({ label }) => label), ...titled.map(({ title }) => title)];
        for (const [i, a] of rects.entries()) {
          for (const b of rects.slice(i + 1)) assert.ok(!overlaps(a, b), `${orientation} ${density}: ${JSON.stringify([a, b])}`);
        }
        for (const { title, cross } of titled) {
          assert.equal(along(orientation, title), 0, "titles sit at the start of the time axis");
          assert.ok(across(orientation, title) >= cross[0] && across(orientation, title) <= cross[1]);
        }
        if (minTarget) {
          for (const { hit } of laid.marks) assert.ok(hit.width >= 44 && hit.height >= 44);
        } else extents[`${orientation}-${density}`] = laid.laneBands.at(-1).cross[1];
        for (const { origin, glyph } of laid.marks) assert.equal(along(orientation, origin), glyph.start);
      }
    }
  }
  assert.ok(extents["horizontal-compact"] < extents["horizontal-comfortable"] * 0.75, JSON.stringify(extents));
  assert.throws(() => layout(timeline, "horizontal", { density: "compact", minTarget: 0 }), RangeError);
  const edge = layout(model(["1900", "1950", "2000"].map((year) => point(`e${year}`, year)), [], categories), "horizontal", {
    density: "compact", size: { width: 600, height: 600 }, measureNode: () => ({ width: 150, height: 20 }),
  });
  const labels = edge.marks.map(({ label }) => label);
  for (const label of labels) assert.ok(label.x >= 0 && label.x + label.width <= 600, "compact labels stay inside the axis");
  for (const [i, a] of labels.entries()) {
    for (const b of labels.slice(i + 1)) assert.ok(!overlaps(a, b), `end-clamped compact labels overlap: ${JSON.stringify([a, b])}`);
  }
  const zoomed = layout(model(["1990", "2040", "2080"].map((year) => point(`z${year}`, year)), [], categories), "horizontal", {
    density: "compact", size: { width: 600, height: 600 }, measureNode: () => ({ width: 100, height: 20 }),
  }, { start: Date.parse("1900-01-01") / 86_400_000, end: Date.parse("1992-01-01") / 86_400_000 });
  const visible = zoomed.marks.find(({ glyph }) => glyph.start >= 0 && glyph.start <= 600);
  assert.equal(visible?.entry.kind, "node", "offscreen points never group with a visible compact label");
});

test("L/M / P0-12: measured rows expand coincident calls without moving anchors or losing edges", () => {
  const nodes = ["a", "b", "c", "d"].map((id) => point(id, "1945-06-05"));
  const timeline = model(nodes, [edge("ab", "a", "b")], categories);
  for (const orientation of orientations) {
    const options = { density: "compact", size: { width: 90, height: 90 } };
    const small = layout(timeline, orientation, { ...options, compactRows: 1 });
    assert.ok(small.groups.length);
    const large = layout(timeline, orientation, { ...options, compactRows: 2,
      previousGroups: small.groups.map(({ mark }) => mark.entry.members.map(({ record }) => record.id)) });
    assert.equal(large.groups.length, 0);
    assert.deepEqual(large.routes.flatMap(({ edges }) => edges.map(({ record }) => record.id)), ["ab"]);
    assert.equal(new Set(large.marks.map(({ origin }) => across(orientation, origin))).size, 4);
    assert.equal(new Set(large.marks.map(({ origin }) => along(orientation, origin))).size, 1);
    for (const [index, mark] of large.marks.entries()) {
      for (const other of large.marks.slice(index + 1)) assert.ok(!overlaps(mark.label, other.label));
    }
  }
});

test("UG-6: a shared compact row pool goes to the lanes whose clusters need it", () => {
  const nodes = [...["a", "b", "c", "d"].map((id) => point(id, "1945-06-05")), point("lone", "1700-01-01", "other")];
  const timeline = model(nodes, [], categories);
  for (const orientation of orientations) {
    const options = { density: "compact", size: { width: 90, height: 90 }, compactRows: 1,
      measureNode: () => ({ width: 80, height: 80 }) };
    const fixed = layout(timeline, orientation, options);
    assert.equal(fixed.groups.length, 1, "one row per lane summarizes the dense lane");
    const shared = layout(timeline, orientation, { ...options, compactRowPool: 5 });
    assert.equal(shared.groups.length, 0, "spare rows from the sparse lane expand the dense cluster");
    assert.equal(shared.marks.length, 5);
    const tight = layout(timeline, orientation, { ...options, compactRowPool: 3 });
    assert.equal(tight.groups.length, 1, "the summary returns when the pool runs out");
    assert.equal(tight.marks.reduce((sum, { entry }) => sum + (entry.kind === "group" ? entry.members.length : 1), 0), 5);
    assert.throws(() => layout(timeline, orientation, { ...options, compactRowPool: -1 }), RangeError);
  }
});

test("L / P0-02,07,12: anchored detail rows fit boundary cards and separate ongoing bodies", () => {
  const timeline = model([
    interval("ongoing", "1900-01-01", { kind: "ongoing" }),
    interval("ended", "1900-01-01", "1910-01-01"),
    interval("unknown", "1900-01-01", { kind: "unknown" }),
    interval("late", "1949-12-01", "1955-01-01"),
  ], [], categories);
  const day = (value) => Date.parse(value) / 86_400_000;
  const domain = { start: day("1940-01-01"), end: day("1950-01-01") };
  const result = layout(timeline, "horizontal", {
    density: "compact", anchorCards: true, expandGroups: true,
    size: { width: 100, height: 1 }, measureNode: () => ({ width: 40, height: 24 }),
  }, domain);
  const context = byId(result, "ongoing");
  const late = byId(result, "late");
  assert.equal(result.marks.length, 2);
  assert.ok(context.origin.x < 0);
  assert.equal(context.label.x, 0);
  assert.equal(late.origin.x, timeScale(domain, 100).project(day("1949-12-01")));
  assert.equal(late.label.x + late.label.width, 100);
  assert.notEqual(context.origin.y, late.origin.y, "ongoing lifespan occupies its rail through the right edge");
});

test("J / P0-07, P0-08, P0-10: compact density groups overlapping spans; zooming in expands them", () => {
  const nodes = [
    interval("a", "1900-01-01", "1960-01-01"),
    interval("b", "1910-01-01", { kind: "ongoing" }),
    interval("c", "1940-01-01", { kind: "unknown" }),
    Object.freeze({ id: "u", kind: "event", lane: "history",
      at: Object.freeze({ kind: "uncertain", earliest: date("1950"), latest: date("1955") }) }),
    point("p", "1700-01-01"),
  ];
  const timeline = model(nodes, [edge("a-c", "a", "c"), edge("p-b", "p", "b", "influence")], categories);
  const day = (value) => Date.parse(value) / 86_400_000;
  const wide = { start: day("1600-01-01"), end: day("2000-01-01") };
  const groupsOf = (laid) => laid.marks.filter(({ entry }) => entry.kind === "group").map(({ entry }) => entry);
  const compact = layout(timeline, "horizontal", { density: "compact" }, wide);
  const [group, ...others] = groupsOf(compact);
  assert.equal(others.length, 0);
  assert.deepEqual(group.members.map(({ record }) => record.id), ["a", "b", "c", "u"]);
  assert.deepEqual(group.members.map(({ placement }) => placement.kind === "interval" ? placement.end.kind : placement.kind),
    ["known", "ongoing", "unknown", "uncertain"], "members keep their own placement and ending");
  const a = timeline.nodes.find(({ record }) => record.id === "a");
  assert.deepEqual(group.bounds, a.bounds, "group bounds span every member");
  assert.equal(byId(compact, "p")?.entry.kind, "node");
  const routed = compact.routes.find(({ edges }) => edges.some(({ record }) => record.id === "p-b"));
  assert.deepEqual(routed.to, { kind: "group", id: group.id }, "relationships to members route to the group");
  assert.deepEqual(compact.groups[0].internalEdges.map(({ record }) => record.id), ["a-c"]);
  assert.equal(groupsOf(layout(timeline, "horizontal", { density: "comfortable" }, wide)).length, 0,
    "comfortable density still groups only points");
  const zoomed = { start: day("1895-01-01"), end: day("1965-01-01") };
  for (let run = 0; run < 2; run++) {
    const expanded = layout(timeline, "horizontal", { density: "compact" }, zoomed);
    assert.equal(groupsOf(expanded).length, 0, "zooming in expands span groups deterministically");
    for (const id of ["a", "b", "c", "u"]) assert.equal(byId(expanded, id)?.entry.kind, "node");
  }
  const overhang = layout(model([interval("x", "1950-01-01", "1975-01-01"), point("y", "1972-01-01")], [], categories),
    "horizontal", { density: "compact" }, { start: day("1960-01-01"), end: day("2060-01-01") });
  assert.equal(groupsOf(overhang).length, 0, "an offscreen-anchored span never absorbs a visible label");
  assert.equal(byId(overhang, "y")?.entry.kind, "node");
});