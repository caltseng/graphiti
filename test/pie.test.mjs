import assert from "node:assert/strict";
import test from "node:test";
import { createPieModel } from "graphiti/pie";

const turn = 2 * Math.PI;
const amount = (value, display = String(value)) => ({ value, display, unit: "units" });
const numeric = (value, display) => ({ kind: "numeric", ...amount(value, display) });
const hidden = (kind, display) => ({ kind, display, reason: `Synthetic ${kind} reason`, unit: "units" });
const record = (id, value, parentId = "root", breakdown) => ({
  id, parentId, label: id, value, ...(breakdown ? { breakdown } : {}), metadata: { origin: id },
});
const known = (completeness = "partial", denominator = null) => ({ completeness, normalization: "known-sum", denominator });
const whole = (completeness, denominator) => ({ completeness, normalization: "denominator-or-sum", denominator });
const root = (breakdown) => record("root", numeric(1), null, breakdown);
const input = (rows, policy = known(), id = "synthetic") => ({ id, records: [root(policy), ...rows] });
const ok = (result) => {
  assert.equal(result.ok, true, JSON.stringify(result.diagnostics));
  return result.value;
};
const panel = (rows, policy, radii) => {
  const model = ok(createPieModel(input(rows, policy)));
  return ok(model.panel(model.initialState, radii));
};

test("PIE-A: one positive slice makes a full solid circle or a seamless donut", () => {
  const only = record("only", numeric(10));
  for (const inner of [0, 2]) {
    const { slices: [slice], gap } = panel([only], known("complete"), { outer: 3, inner });
    assert.equal(gap, null);
    assert.deepEqual([slice.start, slice.end, slice.sweep], [0, turn, turn]);
    assert.equal(slice.record, only);
    assert.equal(slice.path, inner === 0
      ? "M 0 -3 A 3 3 0 0 1 0 3 A 3 3 0 0 1 0 -3 Z"
      : "M 0 -3 A 3 3 0 0 1 0 3 A 3 3 0 0 1 0 -3 Z M 0 -2 A 2 2 0 0 0 0 2 A 2 2 0 0 0 0 -2 Z");
  }
});

test("PIE-B: missing and zero stay distinguishable and retain reasons, exact strings and metadata", () => {
  const rows = [
    record("low", hidden("threshold", "< 0.10")),
    record("suppressed", hidden("suppressed", "S")),
    record("unavailable", hidden("unavailable", "n/a")),
  ];
  const zero = record("zero", numeric(0, "0.00"));
  for (const [expected, values] of [["no-numeric-values", rows], ["all-zero", [zero]], ["all-zero", [zero, ...rows]]]) {
    const result = panel(values);
    assert.equal(result.status, expected);
    assert.deepEqual(result.slices, []);
    assert.equal(result.gap, null);
    assert.deepEqual(result.rows, values);
    result.rows.forEach((row, index) => assert.equal(row, values[index]));
  }
});

test("PIE-E/F: denominator, coverage, gap and overflow never rewrite published values", () => {
  const denominator = amount(10, "10.000");
  const knownRow = record("known", numeric(4, "+4.00"));
  const unknown = record("unknown", hidden("threshold", "< 2"));
  const partial = panel([knownRow, unknown], whole("partial", denominator));
  assert.equal(partial.denominator, denominator);
  assert.deepEqual(partial.rows, [knownRow, unknown]);
  assert.equal(partial.slices.length, 1);
  assert.equal(partial.slices[0].sweep, 0.4 * turn);
  assert.equal(partial.gap.start, partial.slices[0].end);
  assert.equal(partial.gap.end, turn);
  assert.equal(partial.gap.sweep, 0.6 * turn);
  assert.equal(partial.gap.kind, "unitemized");
  assert.equal(partial.gap.treatment, "hatch");
  assert.match(partial.gap.path, / Z$/);
  assert.equal(panel([unknown], whole("partial", denominator)).gap.sweep, turn);
  assert.equal(panel([knownRow], whole("complete", denominator)).gap.kind, "rounding");
  assert.equal(panel([knownRow, unknown], known("partial", denominator)).gap, null);

  const rows = [record("a", numeric(5, "5.000")), record("b", numeric(6, "6.00"))];
  const overflow = panel(rows, whole("complete", denominator), { outer: 12, inner: 4 });
  assert.equal(overflow.overflow, true);
  assert.equal(overflow.denominator, denominator);
  assert.equal(overflow.knownTotal, 11);
  assert.equal(overflow.geometryTotal, 11);
  assert.equal(overflow.gap, null);
  assert.deepEqual(overflow.slices.map(({ record, sweep }) => [record.value.display, sweep]), [
    ["5.000", (5 / 11) * turn], ["6.00", (6 / 11) * turn],
  ]);
  assert.equal(overflow.slices[1].end, turn);
  assert.match(overflow.slices[1].path, /A 12 12 0 1 1 .*A 4 4 0 1 0 .* Z$/);
});

test("PIE-A/E: tiny values keep their proportional sweep without forced angular or SVG extent", () => {
  const tiny = record("tiny", numeric(1e-12));
  const big = record("big", numeric(1));
  for (const rows of [[tiny, big], [big, tiny]]) {
    const result = panel(rows);
    const slice = result.slices.find(({ record }) => record === tiny);
    assert.equal(slice.sweep, (1e-12 / (1 + 1e-12)) * turn);
    assert.ok(slice.end > slice.start);
    assert.doesNotMatch(slice.path, /NaN|Infinity/);
  }
  const invisible = record("invisible", numeric(Number.MIN_VALUE));
  const degenerate = panel([big, invisible]).slices[1];
  assert.ok(degenerate.sweep > 0);
  assert.equal(degenerate.start, degenerate.end);
  assert.equal(degenerate.path, null);
  assert.equal(degenerate.record, invisible);
});

test("PIE-F: a finite sum near the numeric limit is accepted in either input order", () => {
  const max = Number.MAX_VALUE;
  const ulp = 2 ** 971;
  const rows = [max - 3 * ulp, 0.75 * ulp, 0.75 * ulp, 0.75 * ulp, 0.5 * ulp]
    .map((value, index) => record(`child-${index}`, numeric(value)));
  for (const order of [rows, [...rows].reverse()]) {
    const result = panel(order);
    assert.equal(result.knownTotal, max);
    assert.equal(result.slices.at(-1).end, turn);
    assert.ok(result.slices.every(({ start, end, sweep }) => [start, end, sweep].every(Number.isFinite)));
  }
});

test("PIE-G: drill, restore, detail and back are host-owned; stale and foreign paths fail", () => {
  const a = record("a", hidden("unavailable", "n/a"), "root", known());
  const b = record("b", numeric(1), "a", known());
  const leaf = record("leaf", numeric(1), "b");
  const data = input([a, b, leaf]);
  const model = ok(createPieModel(data));
  const first = ok(model.activate(model.initialState, "a"));
  const second = ok(model.activate(first.state, "b"));
  assert.equal(first.kind, "drill");
  assert.equal(second.kind, "drill");
  assert.deepEqual(model.initialState.path, ["root"]);
  const restored = JSON.parse(JSON.stringify(second.state));
  assert.equal(ok(model.panel(restored)).group, b);
  assert.deepEqual(ok(model.activate(restored, "leaf")), { kind: "detail", record: leaf });
  assert.deepEqual(ok(model.back(restored)), first.state);
  assert.deepEqual(ok(model.back(first.state)), model.initialState);
  assert.deepEqual(ok(model.back(model.initialState)), model.initialState);
  assert.equal(ok(model.panel(model.initialState)).group, data.records[0]);
  const changed = ok(createPieModel(input([a, b, { ...leaf, parentId: "root" }])));
  assert.equal(changed.panel(restored).diagnostics[0].id, "b");
  const alternate = ok(createPieModel(input([a, b, leaf], known(), "alternate")));
  for (const result of [
    alternate.panel(restored), model.panel({ ...restored, version: 2 }),
    model.panel({ ...restored, path: ["root", "b", "leaf"] }), model.activate(model.initialState, "leaf"),
  ]) {
    assert.equal(result.diagnostics[0].code, "invalid-path");
  }
});

test("PIE-G: invalid hierarchies and radii produce actionable diagnostics without a partial model", () => {
  const invalid = input([
    record("duplicate", numeric(-1), "absent"),
    record("duplicate", numeric(Infinity)),
    record("cycle-a", numeric(1), "cycle-b", known()),
    record("cycle-b", numeric(1), "cycle-a", known()),
    record("extra-root", numeric(1), null),
    record("bad-denominator", numeric(1), "root", whole("complete", amount(NaN))),
  ]);
  const result = createPieModel(invalid);
  assert.equal(result.ok, false);
  assert.equal("value" in result, false);
  for (const [code, id, field] of [
    ["duplicate-id", "duplicate", "id"], ["invalid-value", "duplicate", "value"],
    ["dangling-parent", "duplicate", "parentId"], ["invalid-root", "root", "parentId"],
    ["cycle", "cycle-a", "parentId"], ["invalid-denominator", "bad-denominator", "denominator"],
  ]) {
    assert.ok(result.diagnostics.some((d) => d.code === code && d.id === id && d.field === field), code);
  }
  assert.equal(result.diagnostics.filter(({ code }) => code === "invalid-value").length, 2);
  const huge = [record("a", numeric(Number.MAX_VALUE)), record("b", numeric(Number.MAX_VALUE))];
  assert.equal(createPieModel(input(huge)).diagnostics[0].code, "nonfinite-total");
  const unmarked = [record("parent", numeric(1)), record("child", numeric(1), "parent")];
  assert.equal(createPieModel(input(unmarked)).diagnostics[0].code, "missing-breakdown");
  const model = ok(createPieModel(input([])));
  for (const radii of [{ outer: 1, inner: 1 }, { outer: 1, inner: -1 }, { outer: Infinity, inner: 0 }]) {
    assert.equal(model.panel(model.initialState, radii).diagnostics[0].code, "invalid-radii");
  }
});
