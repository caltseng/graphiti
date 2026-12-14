import assert from "node:assert/strict";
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
