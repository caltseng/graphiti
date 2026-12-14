import assert from "node:assert/strict";
import { test } from "node:test";
import { createPieModel } from "../dist/pie.js";
import { buildPieScene, pieSceneThickness, pieSceneSegmentLimit } from "../dist/pie-3d.js";
import { prepareMeshes } from "../dist/spatial-renderer.js";
import { sampleInventory, root, record, numeric } from "../demo/pie-fixtures.mjs";

const unwrap = (result) => {
  assert.equal(result.ok, true, JSON.stringify(result.diagnostics));
  return result.value;
};
const make = (records) => unwrap(createPieModel({ id: "spatial-pie", records }));
const panelOf = (model) => unwrap(model.panel(model.initialState));
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-10, `${a} != ${b}`);

test("3D-P: normalized solid/donut sectors preserve angles, tiny values and constant thickness", () => {
  const model = unwrap(createPieModel(sampleInventory));
  const panel = panelOf(model);
  for (const inner of [0, .58]) {
    const scene = buildPieScene(panel, { outer: Number.MAX_VALUE, inner: Number.MAX_VALUE * inner });
    prepareMeshes(scene.meshes, scene.bounds);
    for (const slice of panel.slices.filter(({ sweep }) => sweep > 0)) {
      const top = scene.meshes.find(({ id }) => id === slice.record.id);
      assert.ok(top);
      near(Math.hypot(top.positions[0][0], top.positions[0][2]), inner);
      near(top.positions[1][0], Math.sin(slice.start));
      near(top.positions[1][2], -Math.cos(slice.start));
      const end = top.positions.at(-2);
      near(end[0], Math.sin(slice.end));
      near(end[2], -Math.cos(slice.end));
      const vertices = scene.meshes.filter(({ id }) => id === slice.record.id).flatMap(({ positions }) => positions);
      near(Math.max(...vertices.map((p) => p[1])) - Math.min(...vertices.map((p) => p[1])), pieSceneThickness);
    }
    assert.ok(scene.anchors.has("site-15"), "tiny value retains its own original sweep and anchor");
    assert.ok(!scene.anchors.has("unavailable"), "missing values have no invented geometry");
    assert.ok(scene.meshes.some(({ id }) => id === null), "coverage gap has no category identity");
  }
});

test("3D-P: full circles close exactly without radial walls or hole fill", () => {
  const model = make([root("Whole", 12), record("only", "root", "Only", numeric(12))]);
  for (const inner of [0, .5]) {
    const scene = buildPieScene(panelOf(model), { outer: 1, inner });
    const [top, bottom, walls] = scene.meshes;
    assert.equal(top.positions.length, 192 * 4);
    assert.deepEqual(top.positions[0], top.positions.at(-1));
    assert.deepEqual(top.positions[1], top.positions.at(-2));
    assert.equal(walls.positions.length, 192 * 4 * (inner ? 2 : 1));
    for (const mesh of [top, bottom]) for (const point of mesh.positions) {
      assert.ok(Math.hypot(point[0], point[2]) >= inner - 1e-12);
    }
  }
});

test("3D-P: zero/missing/rounded overflow reuse model totals and explicit resource limits", () => {
  const model = unwrap(createPieModel(sampleInventory));
  const activated = unwrap(model.activate(model.initialState, "shallows"));
  const panel = unwrap(model.panel(activated.state));
  assert.equal(panel.overflow, true);
  const scene = buildPieScene(panel);
  assert.ok(scene.meshes.every(({ id }) => id !== null), "rounded overflow creates no gap");
  for (const value of [numeric(0, "0.00"), { kind: "unavailable", display: "?", reason: "No count" }]) {
    const empty = make([root("Empty", 0, "partial"), record("empty", "root", "Empty", value)]);
    assert.equal(buildPieScene(panelOf(empty)).meshes.length, 0);
  }
  assert.throws(() => buildPieScene(panel, { outer: 1, inner: 1 }), /radii/);
  const many = make([root("Many", pieSceneSegmentLimit + 1),
    ...Array.from({ length: pieSceneSegmentLimit + 1 }, (_, i) => record(`r${i}`, "root", `${i}`, numeric(1)))]);
  assert.throws(() => buildPieScene(panelOf(many)), /exceeds 4096.*r4096/);
});
