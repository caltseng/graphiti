import assert from "node:assert/strict";
import { test } from "node:test";
import { dolly, fitCamera, orbit, project, pointOnPlane, unprojectDepth, viewProjection } from "../dist/spatial-camera.js";
import { prepareMeshes } from "../dist/spatial-renderer.js";

const size = { width: 360, height: 480 };
const bounds = { center: [0, 0, 0], radius: 2 };
const near = (a, b, delta = 1e-8) => {
  assert.equal(a.length, b.length);
  for (let i = 0; i < a.length; i++) assert.ok(Math.abs(a[i] - b[i]) < delta, `${a[i]} vs ${b[i]}`);
};

test("3D-01: clip matrix, CSS projection and depth/plane inverses agree after orbit", () => {
  const camera = orbit(fitCamera(bounds, size), 1.1, 0.4);
  const world = [0.5, 0.8, -0.5];
  const m = viewProjection(camera, size);
  const clip = [0, 1, 2, 3].map((i) => world.reduce((sum, v, j) => sum + v * m[j * 4 + i], m[12 + i]));
  const pixel = project(camera, size, world);
  near(pixel, [(1 + clip[0] / clip[3]) * size.width / 2, (1 - clip[1] / clip[3]) * size.height / 2], 1e-5);
  near(pointOnPlane(camera, size, pixel, world), world);
  near(unprojectDepth(camera, size, pixel, (clip[2] / clip[3] + 1) / 2), world, 1e-5);
  for (const p of [[0, 0], [359, 479]]) {
    near(project(camera, size, pointOnPlane(camera, size, p, bounds.center)), p);
  }
});

test("3D-01: pinch translation and dolly preserve an off-center surface anchor", () => {
  const camera = fitCamera(bounds, size);
  const world = [0.5, 0.25, 0.6];
  const from = project(camera, size, world);
  const to = [from[0] + 15, from[1] - 25];
  near(project(dolly(camera, size, from, to, 0.6, world), size, world), to);
  const edge = dolly(camera, size, from, from, 1e10);
  const clamped = dolly(edge, size, from, from, 2);
  near(clamped.target, edge.target);
  assert.equal(clamped.distance, edge.distance);
});

test("3D-01: a pinch stops before a picked surface and can reverse without resetting", () => {
  const camera = { ...fitCamera(bounds, size), yaw: 0, pitch: 0, distance: 6 };
  const world = [0.01, 0, 1.8];
  const pixel = project(camera, size, world);
  const pinch = (factor) => dolly(camera, size, pixel, pixel, factor, world);
  const approach = pinch(0.31);
  const stopped = pinch(0.29);
  assert.ok(stopped.distance < approach.distance);
  assert.ok(stopped.distance > world[2]);
  assert.ok(stopped.distance < 1.85);
  near(project(stopped, size, world), pixel);
  assert.equal(pinch(0.1).distance, stopped.distance);
  near(pinch(0.31).target, approach.target);
});

test("3D-01/03: near, behind and far clipping; degenerate scenes and extremes stay finite", () => {
  const camera = { ...fitCamera(bounds, size), yaw: 0, pitch: 0, distance: 0.2 };
  assert.equal(project(camera, size, [0, 0, 0.199]), undefined);
  assert.equal(project(camera, size, [0, 0, 1]), undefined);
  assert.equal(project(camera, size, [0, 0, -10]), undefined);
  assert.equal(pointOnPlane(camera, size, [180, 240], [0, 0, 1]), undefined);
  let extreme = fitCamera({ ...bounds, radius: 0 }, { width: 1, height: 4000 });
  for (let i = 0; i < 200; i++) {
    extreme = orbit(extreme, 1e10, 1e10);
    extreme = dolly(extreme, size, [20, 45], [1e6, 1e6], 0.001);
  }
  assert.ok(extreme.pitch < Math.PI / 2 && extreme.distance >= 0.001);
  assert.ok(Math.hypot(...extreme.target) <= 0.16 + 1e-9);
  assert.ok(viewProjection(extreme, size).every(Number.isFinite));
});

test("3D-03/05: preserve stable ID order across input permutations and reject invalid geometry", () => {
  const mark = { id: "z", color: [0, 1, 0], positions: [[0, 0, 0], [1, 0, 0], [0, 1, 0]], indices: [0, 1, 2] };
  const a = { ...mark, id: "a" }, decorative = { ...mark, id: null };
  assert.deepEqual(prepareMeshes([mark, decorative, a], bounds), prepareMeshes([a, mark, decorative], bounds));
  assert.throws(() => prepareMeshes([{ ...mark, indices: [0, 1, 3] }], bounds), /mesh.*z/);
  assert.throws(() => prepareMeshes([mark], { ...bounds, radius: .5 }), /mesh.*z/);
});
