import assert from "node:assert/strict";
import test from "node:test";
import { layoutNetwork } from "graphiti/network";
import { renderNetworkSvg } from "graphiti/static";
import { mountNetwork3D } from "../dist/network-3d.js";
import { buildNetworkScene } from "../dist/network-scene.js";
import { prepareNetworkTime } from "../dist/network-time.js";
import { accessibleBandOpacity, networkBandAnnuli } from "../dist/network-band-shading.js";
import { prepareMeshes } from "../dist/spatial-renderer.js";

const bands = ["frequent", "regular", "occasional", "group-only", "unknown", "inactive"]
  .map((id) => ({ id, label: id }));
const observation = {
  id: "frequency", period: ["2026-01-01", "2026-01-11"], zone: "UTC",
  asOf: "2026-01-12", sources: ["synthetic"], revision: "fixture",
};
const center = { id: "center", role: "center", kind: "person", label: "Center" };
const thread = { id: "thread", role: "thread", kind: "channel", label: "Thread" };
const peer = (id, bandId, metadata) => ({ id, bandId, role: "peer", kind: "person", label: "Same name", metadata });
const edge = (id, role, source, target) => ({
  id, role, source, target, kind: `synthetic-${role}`, label: role,
  observationId: observation.id, evidenceKeys: [`evidence:${id}`],
});
const options = { nodeRadius: 10, gap: 4 };

function layout(data, settings = options) {
  const result = layoutNetwork(data, settings);
  assert.equal(result.ok, true, JSON.stringify(result.diagnostics));
  return result.value;
}

const packedOptions = { nodeRadius: 28, gap: 40, mode: "packed-rings" };
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} != ${expected}`);
const memberIds = ({ members }) => members.map(({ node }) => node.id);
const syntheticCohorts = (counts) => counts.flatMap((count, band) =>
  Array.from({ length: count }, (_, i) => peer(`${band}-${String(i).padStart(3, "0")}`, bands[band].id)));

test("NET-S: annuli enclose entire lanes without covering the center or overlapping", () => {
  const data = { observation, bands, nodes: [center, thread, ...syntheticCohorts([20, 0, 40])], edges: [] };
  for (const settings of [options, packedOptions]) {
    const model = layout(data, settings);
    const rings = [...model.bands, model.threads];
    const annuli = networkBandAnnuli(rings, model.nodeRadius, model.bounds.maxX);
    assert.ok(annuli[0].inner > model.nodeRadius);
    if (settings.mode) assert.ok(rings[0].lanes.length > 1);
    for (const [i, { inner, outer }] of annuli.entries()) {
      const ring = rings[i];
      const firstLane = ring.lanes?.[0].radius ?? ring.radius;
      assert.ok(inner <= firstLane - model.nodeRadius);
      assert.ok(outer >= ring.radius + model.nodeRadius);
      if (i) assert.equal(inner, annuli[i - 1].outer);
    }
    assert.ok(annuli.at(-1).outer <= model.bounds.maxX);
  }
});

test("NET-S: unsafe opacity is reduced or suppressed, with light and dark polarity retained", () => {
  const white = [255, 255, 255], black = [0, 0, 0];
  assert.equal(accessibleBandOpacity(white, white, 0.6, [{ rgb: black, minimum: 4.5 }]), 0.6);
  assert.equal(accessibleBandOpacity(white, black, 1, [{ rgb: black, minimum: 4.5 }]), 0.5);
  assert.equal(accessibleBandOpacity(black, white, 1, [{ rgb: white, minimum: 4.5 }]), 0.25);
  assert.equal(accessibleBandOpacity(white, black, 1, [{ rgb: [150, 150, 150], minimum: 3 }]), 0);
});

test("NET-PR-A: radar opt-in is byte-identical to omission; invalid and unsupported modes are rejected", () => {
  const data = { observation, bands, nodes: [thread, center, peer("a", "frequent")],
    edges: [edge("z", "direct", "center", "a"), edge("a", "direct", "a", "center")],
    periods: [{ date: "2026-01-01", observedEdgeIds: ["a"], peerBands: { a: "regular" } }] };
  const radar = layout(data);
  const explicit = { ...options, mode: "radar" };
  assert.equal(JSON.stringify(layout(data, explicit)), JSON.stringify(radar));
  assert.equal(renderNetworkSvg(layout(data, explicit), "Radar"), renderNetworkSvg(radar, "Radar"));
  assert.equal(JSON.stringify([...prepareNetworkTime(data, explicit).value.layouts]),
    JSON.stringify([...prepareNetworkTime(data, options).value.layouts]));
  assert.ok(!Object.hasOwn(radar, "mode") && radar.bands.every((band) => !Object.hasOwn(band, "lanes")));
  for (const [settings, code, field] of [
    [{ ...options, mode: null }, "invalid-layout-mode", "mode"],
    [{ ...options, mode: "typo" }, "invalid-layout-mode", "mode"],
    [{ ...packedOptions, nodeRadius: NaN }, "invalid-radius", "nodeRadius"],
    [{ ...packedOptions, gap: 0 }, "invalid-gap", "gap"],
  ]) {
    const result = layoutNetwork(data, settings);
    assert.equal(result.ok, false);
    assert.deepEqual(result.diagnostics.map(({ code, field }) => [code, field]), [[code, field]]);
  }
  const packed = layout(data, packedOptions);
  assert.throws(() => renderNetworkSvg(packed, "Packed"), /only radar/);
  for (const result of [buildNetworkScene(packed), mountNetwork3D(null, data, { layout: packedOptions })]) {
    assert.equal(result.ok, false);
    assert.equal(result.diagnostics[0].code, "invalid-layout-mode");
  }
});

test("NET-PR-B: chord capacity, clockwise order, half phase and dated reservations", () => {
  const inner = { ...bands[0], rotationOffset: -(2 * Math.PI + 0.25) };
  const outer = { ...bands[1], rotationOffset: 0.5 };
  const cohort = ["a", "B", "c", "d", "e", "f"].map((id) => peer(id, inner.id));
  cohort.push({ ...thread, id: "z", bandId: inner.id });
  const edges = [edge("z", "activity", "f", "z"), edge("a", "direct", "center", "B")];
  const data = { observation, bands: [inner, outer], nodes: [center, ...cohort], edges };
  const exact = layout({ ...data, nodes: data.nodes.slice(0, -1), edges: edges.slice(1) }, packedOptions);
  assert.deepEqual(exact.bands[0].lanes.map(({ slotCount }) => slotCount), [6]);

  const first = layout(data, packedOptions);
  const shuffled = layout({ ...data, nodes: [...data.nodes].reverse(), edges: [...edges].reverse() }, packedOptions);
  assert.equal(JSON.stringify(first), JSON.stringify(shuffled));
  const [inside, outside] = first.bands[0].lanes;
  assert.deepEqual([inside.slotCount, outside.slotCount], [6, 1]);
  assert.deepEqual(memberIds(inside), ["B", "a", "c", "d", "e", "f"]);
  assert.deepEqual(memberIds(outside), ["z"]);
  assert.deepEqual(first.nodes.map(({ node }) => node.id), ["center", "B", "a", "c", "d", "e", "f", "z"]);
  const pitch = 96 * (1 + 1e-9);
  near(inside.radius, pitch);
  near(outside.radius, pitch + (pitch - 10));
  for (const [i, mark] of inside.members.entries()) {
    near(mark.x, pitch * Math.sin(-0.25 + 2 * Math.PI * i / 6));
    near(mark.y, -pitch * Math.cos(-0.25 + 2 * Math.PI * i / 6));
    const neighbor = inside.members[(i + 1) % 6];
    assert.ok(Math.hypot(mark.x - neighbor.x, mark.y - neighbor.y) >= 96);
  }
  near(outside.members[0].x, outside.radius * Math.sin(-0.25 + Math.PI));
  near(outside.members[0].y, -outside.radius * Math.cos(-0.25 + Math.PI));

  const periods = [{ date: "2026-01-01", observedEdgeIds: ["a"] },
    { date: "2026-01-02", observedEdgeIds: ["z"], peerBands: { a: outer.id, f: outer.id } }];
  const dated = prepareNetworkTime({ ...data, periods }, packedOptions);
  assert.equal(dated.ok, true, JSON.stringify(dated.diagnostics));
  const [before, after] = [...dated.value.layouts.values()];
  assert.deepEqual(before.bands[1].lanes[0].members, []);
  assert.equal(before.bands[1].lanes[0].slotCount, 2);
  assert.deepEqual(after.bands[0].lanes.map(memberIds), [["B", "c", "d", "e"], ["z"]]);
  assert.deepEqual(after.bands[0].lanes.map(({ slotCount }) => slotCount), [6, 1]);
  assert.deepEqual(after.bands.flatMap(({ lanes }) => lanes.map(({ radius }) => radius)),
    before.bands.flatMap(({ lanes }) => lanes.map(({ radius }) => radius)));
  assert.deepEqual(after.bounds, before.bounds);
  assert.deepEqual(after.nodes.filter(({ node }) => !["a", "f"].includes(node.id)),
    before.nodes.filter(({ node }) => !["a", "f"].includes(node.id)));
  assert.deepEqual(memberIds(after.bands[1]), ["a", "f"]);
  const [moved] = after.bands[1].members;
  near(moved.x, after.bands[1].radius * Math.sin(0.5));
  near(moved.y, -after.bands[1].radius * Math.cos(0.5));
  const [route] = after.incidentEdges("z");
  assert.equal(route.edge, edges[0]);
  assert.equal(route.source, after.bands[1].members[1]);
  assert.equal(route.target, after.bands[0].lanes[1].members[0]);
  near(route.control.x, (route.source.x + route.target.x) / 2);
  near(route.control.y, (route.source.y + route.target.y) / 2);
});

test("NET-PR-C: separated bands, wrapping threads, centered bounds and compact synthetic footprint", () => {
  const people = syntheticCohorts([14, 97, 80, 110, 470, 41]);
  const data = { observation, bands, nodes: [center, ...people], edges: [] };
  const packed = layout(data, packedOptions);
  assert.equal(packed.mode, "packed-rings");
  assert.equal(packed.threads, null);
  assert.deepEqual(packed.bands.map(({ lanes }) => lanes.length), [2, 4, 2, 2, 6, 1]);
  assert.equal(packed.nodes.length, 813);
  assert.equal(new Set(packed.nodes.map(({ node }) => node.id)).size, 813);
  const { minX, maxX, minY, maxY } = packed.bounds;
  assert.equal(maxX - minX, maxY - minY);
  assert.ok(maxX - minX <= 3300);
  near(maxX, packed.bands.at(-1).radius + 38);
  const pitch = 96 * (1 + 1e-9);
  let previous = 0;
  for (const band of packed.bands) {
    assert.equal(band.radius, band.lanes.at(-1).radius);
    assert.deepEqual(band.members, band.lanes.flatMap(({ members }) => members));
    for (const [index, lane] of band.lanes.entries()) {
      near(lane.radius - previous, previous === 0 ? pitch : index === 0 ? pitch + 10 : pitch - 10);
      previous = lane.radius;
    }
  }
  for (const [i, a] of packed.nodes.entries()) {
    assert.ok(a.x - 28 >= minX && a.x + 28 <= maxX && a.y - 28 >= minY && a.y + 28 <= maxY);
    for (let j = i + 1; j < packed.nodes.length; j++) {
      const b = packed.nodes[j];
      const aBand = a.node.bandId;
      const bBand = b.node.bandId;
      const differentLanes = Math.abs(Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y)) > 1e-6;
      const clearance = aBand === bBand && differentLanes ? 86 : 96;
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= clearance - 1e-6);
    }
  }
  const wrapped = layout({ observation, bands: bands.slice(0, 2),
    nodes: [center, { ...thread, id: "assigned", bandId: bands[0].id },
      ...Array.from({ length: 25 }, (_, i) => ({ ...thread, id: `thread-${i}` }))], edges: [] }, packedOptions);
  assert.deepEqual(memberIds(wrapped.bands[0]), ["assigned"]);
  const emptyBand = wrapped.bands[1];
  assert.deepEqual(emptyBand.lanes, [{ radius: emptyBand.radius, slotCount: 0, members: [] }]);
  assert.equal(wrapped.threads.lanes.length, 2);
  near(wrapped.threads.lanes[0].radius - emptyBand.radius, pitch + 10);
  near(wrapped.bounds.maxX, wrapped.threads.radius + 38);
  for (const nodes of [[], [center]]) {
    assert.deepEqual(layout({ ...data, bands: [], nodes }, packedOptions).bounds,
      { minX: -38, minY: -38, maxX: 38, maxY: 38 });
  }
  for (const settings of [
    { ...packedOptions, nodeRadius: Number.MAX_VALUE },
    { ...packedOptions, nodeRadius: 1e18, gap: 1 },
    { ...packedOptions, nodeRadius: Number.MIN_VALUE, gap: Number.MIN_VALUE },
  ]) {
    const result = layoutNetwork(data, settings);
    assert.equal(result.ok, false);
    assert.equal(result.diagnostics[0].code, "invalid-bounds");
  }
});

test("NET-PR-G model: retain all 1,000 nodes, 1,500 routes and incident evidence", () => {
  const people = syntheticCohorts([50, 99, 100, 110, 150, 140]);
  const groups = Array.from({ length: 350 }, (_, i) => ({ ...thread, id: `group-${i}`,
    ...(i < 300 ? { bandId: bands[i % bands.length].id } : {}) }));
  const edges = Array.from({ length: 1500 }, (_, i) =>
    edge(`edge-${i}`, "membership", people[i % people.length].id, groups[i % groups.length].id));
  const result = layout({ observation, bands, nodes: [center, ...people, ...groups], edges }, packedOptions);
  assert.equal(result.nodes.length, 1000);
  assert.equal(result.edges.length, 1500);
  assert.equal(result.nodes.reduce((count, { node }) => count + result.incidentEdges(node.id).length, 0), 3000);
  for (const route of result.edges) {
    assert.ok(result.incidentEdges(route.edge.source).includes(route));
    assert.ok(result.incidentEdges(route.edge.target).includes(route));
    assert.ok(Number.isFinite(route.control.x) && Number.isFinite(route.control.y));
  }
});

test("NET-A/B/C: identity, explicit directed edge roles, and host-assigned frequency bands", () => {
  const people = [
    peer("a", "frequent", { count: 5, certainty: "exact" }),
    peer("b", "regular", { count: 2, certainty: "exact" }),
    peer("c", "occasional", { count: 1, certainty: "lower-bound" }),
    peer("d", "group-only", { coverage: "observed-group-only" }),
    peer("e", "unknown", { coverage: "unknown" }),
    peer("f", "inactive", { count: 0, coverage: "covered" }),
  ];
  const edges = [
    edge("direct-out", "direct", "center", "a"),
    edge("direct-in", "direct", "a", "center"),
    edge("thread-activity", "activity", "a", "thread"),
    edge("thread-membership", "membership", "thread", "d"),
  ];
  const result = layout({ observation, bands, nodes: [center, ...people, thread], edges });
  assert.equal(result.observation, observation);
  assert.deepEqual(result.bands.map(({ id, members }) => [id, members[0].node]), people.map((node) => [node.bandId, node]));
  assert.notDeepEqual(result.bands[0].members[0], result.bands[1].members[0]);
  for (const { edge: original, source, target } of result.edges) {
    assert.equal(original, edges.find(({ id }) => id === original.id));
    assert.equal(source.node.id, original.source);
    assert.equal(target.node.id, original.target);
  }
  assert.equal(result.edges.length, edges.length);
  assert.deepEqual(result.incidentEdges("d").map(({ edge }) => edge.id), ["thread-membership"]);
  assert.deepEqual(result.incidentEdges("thread").map(({ edge }) => edge.id), ["thread-activity", "thread-membership"]);
  assert.deepEqual(result.incidentEdges("e"), []);
  const [incoming, outgoing] = result.edges;
  assert.equal(incoming.source, outgoing.target);
  assert.notDeepEqual(incoming.control, outgoing.control);
});

test("NET-D: dense bands grow without overlap or omissions and input order does not move nodes", () => {
  const people = Array.from({ length: 80 }, (_, i) => Object.freeze(peer(`peer-${i}`, "frequent")));
  const edges = Object.freeze(people.map(({ id }) => Object.freeze(edge(id, "membership", id, "thread"))));
  const nodes = Object.freeze([center, thread, peer("inner-ring", "regular"), ...people]);
  const data = Object.freeze({ observation, bands: Object.freeze([...bands].reverse()), nodes, edges });
  const first = layout(data);
  const second = layout({ ...data, nodes: [...nodes].reverse(), edges: [...edges].reverse() });
  assert.deepEqual(first.nodes, second.nodes);
  assert.deepEqual(first.edges, second.edges);
  assert.equal(first.bands.at(-1).members.length, people.length);
  assert.equal(first.nodes.length, nodes.length);
  assert.equal(first.incidentEdges("thread").length, edges.length);
  assert.deepEqual(first.bands.map(({ id }) => id), data.bands.map(({ id }) => id));
  for (const [index, a] of first.nodes.entries()) {
    const { minX, minY, maxX, maxY } = first.bounds;
    assert.ok(a.x - options.nodeRadius >= minX && a.x + options.nodeRadius <= maxX);
    assert.ok(a.y - options.nodeRadius >= minY && a.y + options.nodeRadius <= maxY);
    for (const b of first.nodes.slice(index + 1)) {
      assert.ok(Math.hypot(b.x - a.x, b.y - a.y) >= 2 * options.nodeRadius + options.gap);
    }
  }
  assert.equal(nodes[0], center);
  assert.equal(edges[0].id, people[0].id);
});

test("NET-K: threads opt into host bands without inheriting peer roles or evidence", () => {
  const recency = [
    { id: "a", label: "Today" }, { id: "b", label: "Older" }, { id: "c", label: "Groups only" },
    { id: "d", label: "Unknown date" },
  ];
  const person = peer("person", "a");
  const today = { ...thread, id: "today-thread", bandId: "a", metadata: { lastObserved: "unrelated", count: 0 } };
  const older = { ...thread, id: "older-thread", bandId: "b", metadata: { lastObserved: observation.asOf, count: 99 } };
  const a = { ...thread, id: "a-group", bandId: "c" };
  const b = { ...thread, id: "b-group", bandId: "c" };
  const unknown = { ...thread, id: "unknown", bandId: "d" };
  const activity = edge("shared-chat", "activity", center.id, today.id);
  const membership = edge("group-member", "membership", today.id, person.id);
  const data = { observation, bands: recency, nodes: [unknown, thread, b, center, older, today, person, a],
    edges: [activity, membership] };
  const result = layout(data);
  assert.deepEqual(result.bands.map(({ members }) => members.map(({ node }) => node)), [[person, today], [older], [a, b], [unknown]]);
  assert.deepEqual(result.threads.members.map(({ node }) => node), [thread]);
  for (const [index, ring] of [...result.bands, result.threads].entries()) {
    assert.ok(ring.radius > (result.bands[index - 1]?.radius ?? 0));
    for (const { x, y } of ring.members) assert.ok(Math.abs(Math.hypot(x, y) - ring.radius) < 1e-8);
  }
  assert.equal(result.nodes.length, data.nodes.length);
  for (const [index, a] of result.nodes.entries()) {
    for (const b of result.nodes.slice(index + 1)) {
      assert.ok(Math.hypot(b.x - a.x, b.y - a.y) >= 2 * options.nodeRadius + options.gap);
    }
  }
  assert.deepEqual(result.nodes, layout({ ...data, nodes: [...data.nodes].reverse() }).nodes);
  assert.equal(result.incidentEdges(person.id)[0].edge, membership);
  assert.deepEqual(result.edges.map(({ edge }) => edge), [membership, activity]);
  assert.ok(result.edges.every(({ edge }) => edge.role !== "direct"));

  const bandedOnly = layout({ ...data, nodes: data.nodes.filter((record) => record !== thread) });
  const svg = renderNetworkSvg(bandedOnly, "Recency");
  assert.equal(bandedOnly.threads, null);
  assert.ok(svg.includes(`<circle r="${bandedOnly.bands[0].radius}"><title>Today</title></circle>`));
  assert.doesNotMatch(svg, /<title>Threads<\/title>/);
  const unbanded = layout({ ...data, nodes: [center, person, thread], edges: [] });
  assert.equal(unbanded.nodes[2].node, thread);
  assert.equal(unbanded.threads.radius, unbanded.bands.at(-1).radius + (2 * options.nodeRadius + options.gap) * (1 + 1e-9));
  assert.match(renderNetworkSvg(unbanded, "Default"), /<title>Threads<\/title>/);

  for (const bandId of ["missing", "", null, 12, 12n]) {
    const invalid = layoutNetwork({ ...data, nodes: [center, { ...thread, bandId }], edges: [] }, options);
    assert.equal(invalid.ok, false);
    assert.deepEqual(invalid.diagnostics.map(({ code, id, field }) => [code, id, field]),
      [["invalid-band", thread.id, "bandId"]]);
  }
  const direct = layoutNetwork({ ...data, edges: [edge("bad", "direct", center.id, today.id)] }, options);
  assert.equal(direct.ok, false);
  assert.equal(direct.diagnostics[0].code, "invalid-endpoints");
});

test("NET-I/K: period overrides reserve fixed slots for explicitly banded threads", () => {
  const a = { ...thread, id: "a", bandId: "frequent" };
  const c = { ...thread, id: "c", bandId: "frequent" };
  const data = { observation, bands, nodes: [center, a, peer("b", "frequent"), c], edges: [], periods: [
    { date: "2026-01-01", observedEdgeIds: [] },
    { date: "2026-01-02", observedEdgeIds: [], peerBands: { b: "regular" } },
  ] };
  const result = prepareNetworkTime(data, options);
  assert.equal(result.ok, true, JSON.stringify(result.diagnostics));
  const [first, second] = [...result.value.layouts.values()];
  const original = layout(data);
  assert.deepEqual(first.bands[0], original.bands[0]);
  assert.deepEqual(second.bands[0].members, [first.bands[0].members[0], first.bands[0].members[2]]);
  assert.equal(second.bands[1].members[0].node.id, "b");
  assert.equal(second.threads, null);
});

test("NET-D: a half-step rotation staggers equal-count bands and clears inner nodes from outer spokes", () => {
  const people = Array.from({ length: 4 }, (_, i) => [
    peer(`inner-${i}`, "frequent"), peer(`outer-${i}`, "regular"),
  ]).flat();
  const edges = people.filter(({ bandId }) => bandId === "regular")
    .map(({ id }) => edge(id, "direct", "center", id));
  const data = { observation, bands: bands.slice(0, 2), nodes: [center, ...people], edges };
  const aligned = layout(data);
  assert.equal(aligned.bands[0].members[0].x, 0);
  assert.equal(aligned.bands[1].members[0].x, 0);
  const staggered = { ...data, bands: [data.bands[0], { ...data.bands[1], rotationOffset: Math.PI / 4 }] };
  const result = layout(staggered);
  assert.deepEqual(result.nodes, layout({ ...staggered, nodes: [...data.nodes].reverse() }).nodes);
  assert.deepEqual(result.bounds, aligned.bounds);
  for (const { target: { x, y } } of result.edges) {
    for (const inner of result.bands[0].members) {
      assert.ok(Math.abs(x * inner.y - y * inner.x) / Math.hypot(x, y) > options.nodeRadius);
    }
  }
  const invalid = layoutNetwork({ ...data, bands: [{ ...data.bands[0], rotationOffset: Infinity }, data.bands[1]] }, options);
  assert.equal(invalid.ok, false);
  assert.deepEqual(invalid.diagnostics.map(({ code, id, field }) => [code, id, field]),
    [["invalid-band", "frequent", "bands[0].rotationOffset"]]);
});

test("NET-A/G: static network options preserve plain markup defaults and validate host hooks", () => {
  const result = layout({ observation, bands: [{ id: "frequent", label: "A long band caption ".repeat(6) }],
    nodes: [center, peer("p", "frequent"), thread], edges: [edge("connection", "direct", "center", "p")] });
  const plain = renderNetworkSvg(result, "Plain");
  assert.doesNotMatch(plain, /<(?:text|image|clipPath)\b/);
  assert.match(plain, /<path d="[^"]+" transform="translate\(/);
  const captioned = renderNetworkSvg(result, "Captioned", { ringCaptions: true });
  const viewBox = (svg) => svg.match(/viewBox="([^"]+)"/)[1].split(" ").map(Number);
  assert.ok(viewBox(captioned)[2] > viewBox(plain)[2]);

  for (const name of ["href", "data-graphiti-mark", "data-two words"]) {
    assert.throws(() => renderNetworkSvg(result, "Invalid", {
      edge: () => ({ dataAttributes: { [name]: "host" } }),
    }), /Invalid static edge "connection" attribute/);
  }
  assert.throws(() => renderNetworkSvg(result, "Remote image", {
    node: () => ({ image: "https://example.invalid/relay.png" }),
  }), /base64 raster data URI for static node "center"/);
  const node = () => ({ image: "data:image/png;base64,AAAA" });
  assert.throws(() => renderNetworkSvg(result, "Missing prefix", { node }), /document-unique SVG ID prefix/);
  const [first, second] = ["first", "second"].map((idPrefix) => renderNetworkSvg(result, "Clipped", { node, idPrefix }));
  for (const [svg, prefix] of [[first, "first"], [second, "second"]]) {
    for (const index of result.nodes.keys()) {
      assert.ok(svg.includes(`<clipPath id="${prefix}-network-node-${index}">`));
      assert.ok(svg.includes(`clip-path="url(#${prefix}-network-node-${index})"`));
    }
  }
});

test("NET-A/E: empty replacement, domain-specific diagnostics, and separate recency observations", () => {
  const data = { observation, bands, nodes: [center, peer("p", "regular")], edges: [] };
  const first = layout(data);
  const recency = { id: "recency", asOf: "2026-02-04", sourceSnapshot: "separate" };
  const next = { ...data, observation: recency, bands: [{ id: "recent", label: "Recently observed" }],
    nodes: [center, peer("p", "recent", { lastObserved: "2026-02-03" })] };
  const replacement = layout(next);
  assert.equal(replacement.observation, recency);
  assert.equal(replacement.bands[0].members[0].node, next.nodes[1]);
  assert.equal(replacement.bands[0].members[0].node.metadata.lastObserved, "2026-02-03");
  const stale = layoutNetwork({ ...next, edges: [edge("stale", "direct", "center", "p")] }, options);
  assert.equal(stale.ok, false);
  assert.deepEqual(stale.diagnostics.map(({ code, id }) => [code, id]), [["stale-observation", "stale"]]);
  assert.equal(first.bands[1].members[0].node.bandId, "regular");
  assert.equal(layout({ ...data, nodes: [] }).center, null);
  const tagged = { bands, nodes: [{ ...center, observationId: observation.id }], edges: [] };
  for (const input of [tagged, { ...tagged, observation: null }]) {
    const invalid = layoutNetwork(input, options);
    assert.equal(invalid.ok, false);
    assert.deepEqual(invalid.diagnostics.map(({ code, field }) => [code, field]),
      [["invalid-observation", "observation.id"]]);
  }
  for (const [input, settings, code, id] of [
    [{ ...data, bands: [] }, options, "invalid-band", "p"],
    [{ ...data, bands: [...bands, bands[0]] }, options, "invalid-band", "frequent"],
    [{ ...data, nodes: [{ ...center, bandId: "regular" }] }, options, "invalid-band", "center"],
    [{ ...data, nodes: data.nodes.slice(1) }, options, "invalid-center", null],
    [{ ...data, nodes: [...data.nodes, { ...center, id: "second" }] }, options, "invalid-center", "second"],
    [{ ...data, edges: [edge("dangling", "direct", "center", "absent")] }, options, "dangling-endpoint", "dangling"],
    [{ ...data, edges: [edge("self", "direct", "center", "center")] }, options, "invalid-endpoints", "self"],
    [{ ...data, edges: [edge("bad", "activity", "center", "p")] }, options, "invalid-endpoints", "bad"],
    [data, { ...options, nodeRadius: 0 }, "invalid-radius", null],
    [data, { ...options, gap: Infinity }, "invalid-gap", null],
    [data, { ...options, nodeRadius: Number.MAX_VALUE }, "invalid-bounds", null],
  ]) {
    const invalid = layoutNetwork(input, settings);
    assert.equal(invalid.ok, false, code);
    assert.ok(invalid.diagnostics.some((finding) => finding.code === code && finding.id === id));
  }
});

test("3D-N: world-space geometry keeps radial placements, directed cycles and exact record IDs", () => {
  const nodes = [center, peer("a", "frequent"), peer("b", "regular"), thread];
  const edges = [
    edge("a-center", "direct", "a", "center"), edge("center-a", "direct", "center", "a"),
    edge("center-thread", "activity", "center", "thread"),
    edge("thread-a", "membership", "thread", "a"),
  ];
  const source = layout({ observation, bands, nodes, edges });
  const result = buildNetworkScene(source);
  assert.equal(result.ok, true, JSON.stringify(result.diagnostics));
  const scene = result.value;
  const { ids } = prepareMeshes(scene.meshes, scene.bounds);
  const key = (kind, id) => JSON.stringify([kind, id]);
  assert.deepEqual(ids, [...nodes.map(({ id }) => key("node", id)), ...edges.map(({ id }) => key("edge", id))].sort());
  const planarScale = 100 / source.bounds.maxX;
  for (const { node, x, y } of source.nodes) {
    const id = key("node", node.id);
    const [worldX, elevation, worldZ] = scene.anchors.get(id);
    assert.ok(Math.abs(worldX - x * planarScale) < 1e-8 && Math.abs(worldZ - y * planarScale) < 1e-8);
    assert.ok(elevation > 0);
    const vertices = scene.meshes.filter((mesh) => mesh.id === id).flatMap(({ positions }) => positions);
    assert.ok(vertices.some((point) => point[1] > elevation) && vertices.some((point) => point[1] < elevation));
  }
  for (const record of edges) {
    const { positions } = scene.meshes.find(({ id }) => id === key("edge", record.id));
    const arrowTip = positions.at(-1);
    const distance = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
    assert.ok(distance(arrowTip, scene.anchors.get(key("node", record.target))) <
      distance(arrowTip, scene.anchors.get(key("node", record.source))));
  }
  assert.notDeepEqual(scene.anchors.get(key("edge", "a-center")), scene.anchors.get(key("edge", "center-a")));
  const reordered = layout({ observation, bands, nodes: [...nodes].reverse(), edges: [...edges].reverse() });
  assert.deepEqual(buildNetworkScene(reordered).value, scene);
});

test("3D-N: a valid 2D network outside the spatial mesh budget is explicitly rejected", () => {
  const manyBands = Array.from({ length: 530 }, (_, i) => ({ id: `band-${i}`, label: `Band ${i}` }));
  const source = layout({ observation, bands: manyBands, nodes: [center], edges: [] });
  const result = buildNetworkScene(source);
  assert.equal(source.bands.length, manyBands.length);
  assert.equal(result.ok, false);
  assert.match(result.diagnostics[0].message, /mesh budget.*2D/);
});
