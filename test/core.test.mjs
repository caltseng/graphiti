import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";
import { createGraph, validateLineage } from "graphiti";
import { normalizeTemporal } from "graphiti/temporal";

const valueOf = (result) => {
  assert.equal(result.ok, true, JSON.stringify(result.diagnostics));
  return result.value;
};
const diagnosticsOf = (result) => {
  assert.equal(result.ok, false);
  assert.equal("value" in result, false);
  return result.diagnostics;
};
const node = (id) => ({ id, kind: "entity" });
const edge = (id, source, target, kind = "lineage") => ({ id, source, target, kind });
const date = (value) => ({ value });
const point = (value) => ({ kind: "point", date: date(value) });
const interval = (start, end) => ({ kind: "interval", start: date(start), end });
const known = (value) => ({ kind: "known", date: date(value) });
const uncertain = (earliest, latest) => ({ kind: "uncertain", earliest: date(earliest), latest: date(latest) });
const normalize = (records) => normalizeTemporal(records, (record) => record.temporal);
const normalized = (temporal) => valueOf(normalize([{ id: "item", temporal }]))[0].placement;

test("P0-01 / A: lineage retains every predecessor, metadata and nonstructural links", () => {
  const parent = Object.freeze({ ...node("parent"), metadata: Object.freeze({ locator: "p. 7" }) });
  const nodes = [parent, node("left"), node("right"), node("merge")];
  const edges = [
    edge("parent", "parent", "left"), edge("split", "parent", "right"),
    edge("merge-left", "left", "merge"),
    { ...edge("merge-right", "right", "merge"), metadata: { origin: "p. 8" } },
    edge("influence", "merge", "parent", "influence"),
  ];
  const graph = valueOf(createGraph({ nodes, edges }));
  assert.equal(valueOf(validateLineage(graph, (link) => link.kind === "lineage")), graph);
  assert.deepEqual(graph.edges.map(({ id }) => id), edges.map(({ id }) => id));
  assert.equal(graph.node("parent"), parent);
  assert.equal(graph.edge("parent"), edges[0]);
  assert.equal(graph.edge("merge-right").metadata, edges[3].metadata);
  const [foundation] = valueOf(normalizeTemporal(graph.nodes, (record) =>
    record.id === "parent" ? point("1900-01-01") : undefined));
  const [split] = valueOf(normalizeTemporal(graph.edges, (record) =>
    record.id === "parent" ? point("1950-01-01") : undefined));
  assert.equal(foundation.placement.date.original.value, "1900-01-01");
  assert.equal(split.placement.date.original.value, "1950-01-01");
  nodes.pop();
  edges.pop();
  assert.equal(graph.nodes.length, 4);
  assert.equal(graph.edges.length, 5);
});

test("P0-10: general graph allows cycles, but selected lineage rejects cycles without blaming tails", () => {
  const graph = valueOf(createGraph({
    nodes: ["a", "b", "tail"].map(node),
    edges: [edge("forward", "a", "b"), edge("back", "b", "a"), edge("tail", "b", "tail"), edge("self", "tail", "tail")],
  }));
  assert.deepEqual(
    diagnosticsOf(validateLineage(graph, () => true)).map(({ code, id }) => [code, id]),
    [["structural-cycle", "back"], ["structural-cycle", "self"]],
  );
});

test("P0-09/10: actionable invalid graph diagnostics leave the prior snapshot intact", () => {
  const previous = valueOf(createGraph({ nodes: [node("a")], edges: [] }));
  const failed = createGraph({
    nodes: [node("a"), node("a"), { id: "", kind: " " }],
    edges: [edge("e", "a", "missing"), edge("e", "other", "a")],
  });
  assert.deepEqual(
    diagnosticsOf(failed).map(({ collection, index, field, code }) => [collection, index, field, code]),
    [
      ["nodes", 1, "id", "duplicate-id"], ["nodes", 2, "id", "invalid-id"], ["nodes", 2, "kind", "invalid-kind"],
      ["edges", 1, "id", "duplicate-id"], ["edges", 0, "target", "dangling-endpoint"], ["edges", 1, "source", "dangling-endpoint"],
    ],
  );
  assert.equal(previous.node("a").id, "a");
  assert.deepEqual(valueOf(createGraph({ nodes: [], edges: [] })).nodes, []);
});

test("P0-01/02 / F: actual duration, uncertainty, precision, approximation, open ends and unplaced are distinct", () => {
  const long = normalized(interval("1900-01-01", known("2000-01-01")));
  const short = normalized(interval("2000-01-01", known("2000-01-02")));
  assert.equal(long.end.date.anchorDay - long.start.anchorDay, 36_524);
  assert.equal(short.end.date.anchorDay - short.start.anchorDay, 1);
  assert.equal(normalized(interval("2000-01-01", known("2000-01-01"))).end.date.anchorDay, short.start.anchorDay);
  assert.deepEqual(normalized(interval("2000", { kind: "ongoing" })).end, { kind: "ongoing" });
  assert.deepEqual(normalized(interval("2000", { kind: "unknown" })).end, { kind: "unknown" });
  const overlap = normalized(interval("2020", known("2020-02")));
  assert.equal(overlap.start.anchorDay, null);
  assert.equal(overlap.end.date.precision, "month");

  const window = normalized(uncertain("2020-02", "2020-03"));
  assert.equal(window.kind, "uncertain");
  assert.equal(window.window.afterLastDay - window.window.firstDay, 60);
  const original = Object.freeze({ kind: "point", date: Object.freeze({ value: "2020-02-29", approximate: true }) });
  const dated = Object.freeze({ id: "dated", temporal: original, metadata: { source: "fixture" } });
  const undated = { id: "undated" };
  const items = valueOf(normalize([dated, undated, { id: "explicit", temporal: { kind: "unplaced" } }]));
  assert.equal(items[0].record, dated);
  assert.equal(items[0].original, original);
  assert.equal(items[0].placement.date.original, original.date);
  assert.equal(items[0].placement.date.precision, "day");
  assert.equal(items[0].placement.date.anchorDay, null);
  assert.equal(items[1].record, undated);
  assert.deepEqual(items.slice(1).map(({ placement }) => placement), [{ kind: "unplaced" }, { kind: "unplaced" }]);
  assert.deepEqual(valueOf(normalize([undated])).map(({ placement }) => placement), [{ kind: "unplaced" }]);
  assert.deepEqual(valueOf(normalize([])), []);
});

test("P0-02 / F: Gregorian boundaries use epoch days and precision uses half-open bounds", () => {
  assert.equal(normalized(point("0001-01-01")).date.anchorDay, -719162);
  assert.equal(normalized(point("0099-12-31")).date.afterLastDay, normalized(point("0100-01-01")).date.firstDay);
  assert.equal(normalized(point("1970-01-01")).date.anchorDay, 0);
  assert.equal(normalized(point("2000-02-29")).date.afterLastDay, normalized(point("2000-03-01")).date.firstDay);
  const endYear = normalized(point("9999")).date;
  assert.equal(endYear.afterLastDay, 2932897);
  assert.equal(endYear.afterLastDay - endYear.firstDay, 365);
  assert.equal(endYear.anchorDay, null);
  assert.equal(normalized(point("9999-12")).date.afterLastDay, endYear.afterLastDay);
  assert.equal(normalized(point("9999-12-31")).date.afterLastDay, endYear.afterLastDay);
});

test("P0-10 / F: invalid dates and impossible bounds reject the entire batch", () => {
  const badDates = ["0000", "10000", "1900-02-29", "2024-04-31", "2024-00", "2024-13", "2024-1", "2024-01-00", "2024\n", "2024-01-01T00:00Z"];
  const records = badDates.map((input) => ({ id: input, temporal: point(input) }));
  records.push(
    { id: "valid", temporal: point("2024-01") },
    { id: "interval", temporal: interval("2024-03", known("2024-02")) },
    { id: "window", temporal: uncertain("2024-03-01", "2024-02") },
    { id: "kind", temporal: { kind: "future" } },
    { id: "ending", temporal: interval("2024", { kind: "future" }) },
  );
  assert.deepEqual(
    diagnosticsOf(normalize(records)).map(({ id, field, code }) => [id, field, code]),
    [
      ...badDates.map((id) => [id, "date", "unsupported-date"]),
      ["interval", "end.date", "invalid-bound"], ["window", "latest", "invalid-bound"],
      ["kind", "kind", "unsupported-placement"], ["ending", "end.kind", "unsupported-ending"],
    ],
  );
});

test("P0-02: calendar normalization does not change across viewer timezones or a DST jump", () => {
  const script = `
    import { normalizeTemporal } from "graphiti/temporal";
    const records = ["0001-01-01", "2024-03-09", "2024-03-11", "9999-12"].map(id => ({ id }));
    console.log(JSON.stringify(normalizeTemporal(records, r => ({ kind: "point", date: { value: r.id } }))));
  `;
  const run = (TZ) => execFileSync(process.execPath, ["--input-type=module", "-e", script], {
    encoding: "utf8", env: { ...process.env, TZ },
  });
  const west = run("America/Los_Angeles");
  const east = run("Pacific/Kiritimati");
  assert.equal(west, east);
  const result = JSON.parse(west);
  const rows = valueOf(result);
  assert.equal(rows[2].placement.date.anchorDay - rows[1].placement.date.anchorDay, 2);
});

test("P0-10: sparse node, edge and temporal arrays fail at their missing indices", () => {
  const nodes = [node("a")];
  nodes.length = 2;
  const edges = new Array(1);
  edges.push(edge("loop", "a", "a"), undefined);
  const missingGraph = diagnosticsOf(createGraph({ nodes, edges }));
  assert.deepEqual(
    missingGraph.map(({ code, collection, index, id, field }) => [code, collection, index, id, field]),
    [
      ["missing-record", "nodes", 1, null, "record"], ["missing-record", "edges", 0, null, "record"],
      ["missing-record", "edges", 2, null, "record"],
    ],
  );
  const temporal = diagnosticsOf(normalize(nodes));
  assert.deepEqual(
    temporal.map(({ code, index, id, field }) => [code, index, id, field]),
    [["missing-record", 1, null, "record"]],
  );
});
