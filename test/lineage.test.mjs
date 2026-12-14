import assert from "node:assert/strict";
import { test } from "node:test";
import { layoutLineage } from "../dist/lineage.js";
import { lineageOverview, lineageScope } from "../demo/lineage-fixtures.mjs";

const lanes = [{ id: "a", label: "Lane A" }, { id: "b", label: "Lane B" }];
const node = (id, ordinal, laneId = "a") =>
  ({ id, kind: "entry", label: id, laneId, ...(ordinal === undefined ? {} : { ordinal }) });
const edge = (id, source, target, extra = {}) => ({ id, kind: "ancestry", label: id, role: "split", source, target, ...extra });
function good(data, options) {
  const result = layoutLineage(data, options);
  assert.ok(result.ok, JSON.stringify(result.diagnostics));
  return result.value;
}
function codes(data, options) {
  const result = layoutLineage(data, options);
  assert.equal(result.ok, false);
  return result.diagnostics.map(({ code }) => code);
}
function overlaps(a, b) {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}
function crossesInterior(a, b, card) {
  if (a.x === b.x) {
    return a.x > card.x && a.x < card.x + card.width &&
      Math.max(a.y, b.y) > card.y && Math.min(a.y, b.y) < card.y + card.height;
  }
  assert.equal(a.y, b.y, "Every routed segment is orthogonal");
  return a.y > card.y && a.y < card.y + card.height &&
    Math.max(a.x, b.x) > card.x && Math.min(a.x, b.x) < card.x + card.width;
}

test("LIN-A: ordinal spacing ignores elapsed time, keeps ties stable and retains original records", () => {
  const nodes = [node("later", 2000, "b"), node("tie-first", 10), node("tie-second", 10, "b"),
    node("middle", 11), node("unknown")];
  const result = good({ nodes, edges: [], lanes });
  assert.deepEqual(result.nodes.map(({ node }) => node.id), ["tie-first", "tie-second", "middle", "later", "unknown"]);
  const gaps = result.nodes.slice(1).map((card, index) => card.x - result.nodes[index].x);
  assert.equal(new Set(gaps).size, 1);
  assert.equal(result.nodes[0].node, nodes[1]);
  assert.equal(result.nodes[0].y, result.nodes[2].y);
  assert.equal(result.nodes[1].y, result.nodes[3].y);
  assert.notEqual(result.nodes[0].y, result.nodes[1].y);
  assert.deepEqual(good({ nodes, edges: [], lanes }), result);
  assert.deepEqual(good({ nodes: [node("z"), node("a")], edges: [], lanes }).nodes.map(({ node }) => node.id), ["z", "a"]);
});

test("LIN-B: all routes clear every card, including backwards, parallel and multi-parent edges", () => {
  const nodes = Array.from({ length: 32 }, (_, i) => node(`n${i}`, i % 7, i % 2 ? "a" : "b"));
  const edges = nodes.slice(1).flatMap((target, i) => [
    edge(`e${i}`, "n0", target.id),
    ...(i > 0 ? [edge(`p${i}`, "n1", target.id)] : []),
  ]);
  for (const options of [{}, { cardWidth: 80, cardHeight: 65, columnGap: 5, laneGap: 1, channelGap: 2 }]) {
    const result = good({ nodes, edges, lanes }, options);
    for (const [i, a] of result.nodes.entries()) {
      for (const b of result.nodes.slice(i + 1)) assert.equal(overlaps(a, b), false);
      assert.ok(a.x >= 0 && a.x + a.width <= result.bounds.width);
      assert.ok(a.y >= 0 && a.y + a.height <= result.bounds.height);
    }
    for (const route of result.edges) {
      assert.equal(route.edge, edges.find(({ id }) => id === route.edge.id));
      assert.match(route.path, /^M.+ L/);
      for (const [i, point] of route.points.entries()) {
        assert.ok(point.x >= 0 && point.x <= result.bounds.width && point.y >= 0 && point.y <= result.bounds.height);
        if (!i) continue;
        for (const card of result.nodes) assert.equal(crossesInterior(route.points[i - 1], point, card), false,
          `${route.edge.id} crosses ${card.node.id}`);
      }
    }
  }
});

test("LIN-C: diagnostics reject cycles, missing endpoints, duplicate IDs and invalid layout input without throwing", () => {
  const nodes = [node("a", 1), node("b", 2)];
  assert.ok(codes({ nodes, edges: [edge("ab", "a", "b"), edge("ba", "b", "a")], lanes }).includes("structural-cycle"));
  assert.ok(codes({ nodes, edges: [edge("self", "a", "a")], lanes }).includes("structural-cycle"));
  assert.ok(codes({ nodes, edges: [edge("bad", "a", "missing")], lanes }).includes("dangling-endpoint"));
  assert.ok(codes({ nodes: [...nodes, nodes[0]], edges: [], lanes }).includes("duplicate-id"));
  assert.ok(codes({ nodes, edges: [edge("same", "a", "b"), edge("same", "a", "b")], lanes }).includes("duplicate-id"));
  assert.ok(codes({ nodes: [node("a", NaN, "missing")], edges: [], lanes }).includes("invalid-ordinal"));
  assert.ok(codes({ nodes, edges: [], lanes: [...lanes, lanes[0]] }).includes("invalid-lane"));
  assert.ok(codes({ nodes, edges: [], lanes }, { cardWidth: Infinity }).includes("invalid-dimensions"));
  assert.ok(codes({ nodes, edges: [], lanes }, { cardWidth: Number.MAX_VALUE }).includes("invalid-bounds"));
  assert.ok(codes({ nodes, edges: [edge("hidden", "a", "b", { role: "collapsed-ancestry", hiddenHops: 0 })], lanes }).includes("invalid-edge"));
  assert.ok(codes({ nodes: [{ ...nodes[0], aggregate: { memberIds: ["x", "x"] } }], edges: [], lanes }).includes("invalid-aggregate"));
  assert.deepEqual(good({ nodes: [], edges: [], lanes: [] }).nodes, []);
});

test("LIN-D: aggregate members/count and explicit collapsed ancestry survive scope replacements unchanged", () => {
  const overview = good(lineageOverview);
  assert.equal(overview.nodes.find(({ node }) => node.id === "coast-family").memberCount, 3);
  assert.equal(overview.edges.find(({ edge }) => edge.id === "relay-context").edge.hiddenHops, 3);
  for (const id of ["coast-family", "inland-family", "relay-family"]) {
    const snapshot = lineageScope(id);
    const scoped = good(snapshot);
    assert.equal(scoped.nodes.length, lineageOverview.nodes.find((node) => node.id === id).aggregate.memberIds.length + 1);
    assert.equal(scoped.nodes[0].node.id, "beacon");
    assert.deepEqual(scoped.edges.map(({ edge }) => edge.id).sort(), snapshot.edges.map(({ id }) => id).sort());
  }
});
