import assert from "node:assert/strict";
import test from "node:test";
import { adjustGlobeView, hitTestGlobe, initialGlobeView, projectGlobeLine, projectGlobePoint } from "../dist/globe.js";

const point = (longitude, latitude = 0) => ({ longitude, latitude });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-10, `${a} should be near ${b}`);

test("G1: orthographic projection hides the rear and follows the centered meridian and latitude", () => {
  const view = point(178, 40);
  const center = projectGlobePoint(point(-182, 40), view);
  near(center.x, 0);
  near(center.y, 0);
  assert.ok(projectGlobePoint(point(178, 45), view).y < 0);
  assert.equal(projectGlobePoint(point(-2, -40), view), null);
});

test("G2: lines end at the limb and do not bridge hidden arcs", () => {
  const paths = projectGlobeLine([point(40, 15), point(120, 25), point(45, 50)], initialGlobeView);
  assert.equal(paths.length, 2);
  for (const { x, y } of [paths[0].at(-1), paths[1][0]]) near(Math.hypot(x, y), 1);
  assert.deepEqual(projectGlobeLine([point(170), point(-170)], initialGlobeView), []);
  assert.equal(projectGlobeLine([point(170), point(-170)], point(180)).length, 1);
  assert.throws(() => projectGlobeLine([point(0), point(180)], initialGlobeView), /add a waypoint/);
});

test("G3: hits prefer a nearby marker to a line and never select beyond the limb", () => {
  const targets = [
    { id: "route", paths: [[{ x: -0.5, y: 0 }, { x: 0.5, y: 0 }]] },
    { id: "beacon", paths: [[{ x: 0, y: 0.02 }]] },
    { id: "hidden", paths: [] },
    { id: "limb", paths: [[{ x: 1, y: 0 }]] },
  ];
  assert.equal(hitTestGlobe(targets, { x: 0, y: 0 }, 0.04), "beacon");
  assert.equal(hitTestGlobe(targets, { x: 0.3, y: 0.01 }, 0.04), "route");
  assert.equal(hitTestGlobe(targets, { x: 0, y: -0.25 }, 0.04), null);
  assert.equal(hitTestGlobe(targets, { x: 1.01, y: 0 }, 0.04), null);
});

test("G4: view changes wrap longitude, clamp at the poles and keep zoom bounded", () => {
  const turned = adjustGlobeView({ longitude: 170, latitude: 80, zoom: 2 }, 20, 32, 4);
  assert.deepEqual(turned, { longitude: -170, latitude: 90, zoom: 4 });
  assert.equal(adjustGlobeView(turned, 0, 0, 0.125).zoom, 1);
  assert.throws(() => adjustGlobeView(turned, 0, 0, 0), /positive/);
});

test("G2/G3: a line touching the limb without a painted segment is not selectable", () => {
  const paths = projectGlobeLine([point(120), point(90), point(140)], initialGlobeView);
  const limb = { x: 1, y: 0 };
  const targets = [{ id: "route", paths }];
  assert.equal(hitTestGlobe(targets, limb, 0.04), null);
  assert.equal(hitTestGlobe([...targets, { id: "marker", paths: [[limb]] }], limb, 0.04), "marker");
});
