import assert from "node:assert/strict";
import { test } from "node:test";
import { createBarModel } from "../dist/bars.js";

const row = (id, value, extra = {}) => ({ id, label: id, value, display: `${value}%`, ...extra });

test("BAR-A: fixed scale preserves independent values, exact display and metadata", () => {
  const metadata = { source: "Synthetic" };
  const records = [row("a", 45, { display: "45.00 percent", metadata }), row("b", 100), row("zero", 0)];
  const result = createBarModel({ records });
  assert.equal(result.ok, true);
  assert.deepEqual(result.value.domain, [0, 100]);
  assert.deepEqual(result.value.rows.map(({ fraction }) => fraction), [.45, 1, 0]);
  assert.equal(result.value.rows[0].record, records[0]);
  assert.equal(result.value.rows[0].record.metadata, metadata);
  assert.equal(result.value.rows[0].record.display, "45.00 percent");
  assert.equal(createBarModel({ records: [row("x", 45)] }).value.rows[0].fraction, .45);
  assert.equal(createBarModel({ records: [row("x", 45)], domain: [0, 200], orientation: "vertical" }).value.rows[0].fraction, .225);
});

test("BAR-B: thresholds and withheld rows have no fabricated numeric geometry", () => {
  const result = createBarModel({ records: [
    row("threshold", { kind: "unplotted", reason: "Below reporting threshold" }, { display: "<1%" }),
    row("withheld", { kind: "unplotted", reason: "Incomplete observation" }, { display: "Withheld" }),
  ] });
  assert.equal(result.ok, true);
  assert.deepEqual(result.value.rows.map(({ fraction }) => fraction), [null, null]);
  assert.equal(result.value.rows[0].record.display, "<1%");
});

test("BAR-C: diagnostics reject invalid domains, values and identities atomically", () => {
  for (const domain of [[1, 100], [0, 0], [0, -1], [0, NaN], [0, Infinity], [0, 100, 200]]) {
    const result = createBarModel({ records: [], domain });
    assert.equal(result.ok, false);
    assert.ok(result.diagnostics.some(({ code, field }) => code === "invalid-domain" && field === "domain"));
  }
  for (const value of [-1, 101, Infinity, -Infinity, NaN, { kind: "unplotted", reason: " " }]) {
    const result = createBarModel({ records: [row("bad", value)] });
    assert.equal(result.ok, false);
    assert.deepEqual(result.diagnostics.map(({ id, field }) => [id, field]), [["bad", "value"]]);
  }
  assert.equal(createBarModel({ records: [row("a", 1), row("a", 2)] }).diagnostics[0].code, "duplicate-id");
  assert.equal(createBarModel({ records: [row("", 1)] }).diagnostics[0].code, "invalid-id");
  assert.equal(createBarModel({ records: [], orientation: "stacked" }).diagnostics[0].code, "invalid-orientation");
  assert.equal(createBarModel({ records: [undefined] }).diagnostics[0].code, "missing-record");
});

test("BAR-D: explicit groups retain order and reject dangling or duplicate IDs", () => {
  const groups = [{ id: "g", label: "Group" }];
  const records = [row("b", 20, { groupId: "g" }), row("a", 10)];
  const result = createBarModel({ records, groups });
  assert.equal(result.ok, true);
  assert.deepEqual(result.value.groups, groups);
  assert.deepEqual(result.value.rows.map(({ record }) => record.id), ["b", "a"]);
  assert.equal(createBarModel({ records, groups: [] }).diagnostics[0].code, "unknown-group");
  assert.equal(createBarModel({ records, groups: [...groups, ...groups] }).diagnostics[0].code, "duplicate-id");
  assert.equal(createBarModel({ records: [] }).value.rows.length, 0);
});
