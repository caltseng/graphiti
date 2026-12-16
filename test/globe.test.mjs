import assert from "node:assert/strict";
import test from "node:test";
import {
  adjustGlobeView, globeAreaContains, hitTestGlobe, initialGlobeView, projectGlobeLeg, projectGlobeLine,
  projectGlobePoint, projectGlobePolygon,
} from "../dist/globe.js";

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

test("M6: a partial great-circle leg follows the minor arc across the date line and clips at the limb", () => {
  const [partial] = projectGlobeLeg(point(175), point(-145), point(175), 0.25);
  const expected = projectGlobePoint(point(-175), point(175));
  near(partial.at(-1).x, expected.x);
  near(partial.at(-1).y, expected.y);
  const [clipped] = projectGlobeLeg(point(70), point(130), initialGlobeView, 0.5);
  near(clipped.at(-1).x, 1);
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

const box = (west, south, east, north) => [point(west, south), point(east, south), point(east, north), point(west, north)];
const inside = (contours, longitude, latitude, view) =>
  globeAreaContains(contours, projectGlobePoint(point(longitude, latitude), view));
const touchesLimb = (contour) => contour.some(({ x, y }) => Math.abs(Math.hypot(x, y) - 1) < 1e-9);

test("G6: filled polygons select interiors, not holes or ocean, regardless of winding", () => {
  const exterior = box(-30, -30, 30, 30);
  const hole = box(-10, -10, 10, 10);
  for (const polygon of [{ exterior, holes: [hole] }, { exterior: [...exterior].reverse(), holes: [[...hole].reverse()] }]) {
    const contours = projectGlobePolygon(polygon, initialGlobeView);
    assert.equal(contours.length, 2);
    for (const contour of contours) assert.deepEqual(contour.at(-1), contour[0]);
    assert.equal(inside(contours, 20, 0, initialGlobeView), true);
    assert.equal(inside(contours, 0, 0, initialGlobeView), false);
    assert.equal(inside(contours, 45, 0, initialGlobeView), false);
  }
  assert.equal(globeAreaContains(projectGlobePolygon({ exterior }, initialGlobeView), { x: 1.5, y: 0 }), false);
});

test("G6: limb closure keeps disconnected visible pieces and merges a hole crossing the limb", () => {
  const horseshoe = [
    point(80, 20), point(120, 20), point(120, -20), point(80, -20),
    point(80, -10), point(110, -10), point(110, 10), point(80, 10),
  ];
  const pieces = projectGlobePolygon({ exterior: horseshoe }, initialGlobeView);
  assert.equal(pieces.length, 2);
  for (const contour of pieces) assert.ok(touchesLimb(contour));
  assert.equal(inside(pieces, 85, 15, initialGlobeView), true);
  assert.equal(inside(pieces, 85, -15, initialGlobeView), true);
  assert.equal(inside(pieces, 85, 0, initialGlobeView), false);
  assert.equal(inside(pieces, 60, 15, initialGlobeView), false);

  const notched = projectGlobePolygon({ exterior: box(60, -30, 120, 30), holes: [box(80, -10, 100, 10)] }, initialGlobeView);
  assert.equal(notched.length, 1);
  assert.equal(inside(notched, 70, 0, initialGlobeView), true);
  assert.equal(inside(notched, 85, 0, initialGlobeView), false);
  assert.equal(inside(notched, 85, 20, initialGlobeView), true);
  assert.equal(inside(notched, 50, 0, initialGlobeView), false);
});

test("G6: antimeridian seams and pole spikes fill the intended side", () => {
  const seam = point(180);
  const west = projectGlobePolygon({ exterior: box(170, -10, 180, 10) }, seam);
  const east = projectGlobePolygon({ exterior: box(-180, -10, -170, 10) }, seam);
  assert.equal(inside(west, 175, 0, seam), true);
  assert.equal(inside(east, -175, 0, seam), true);
  assert.equal(inside(west, -175, 0, seam), false);
  const across = projectGlobePolygon({ exterior: box(170, -10, -170, 10) }, seam);
  assert.equal(inside(across, 180, 0, seam), true);
  assert.equal(inside(across, 160, 0, seam), false);

  const cap = [...Array.from({ length: 13 }, (_, i) => point(-180 + i * 30, -70)), point(180, -90), point(-180, -90)];
  const south = point(0, -90);
  assert.equal(inside(projectGlobePolygon({ exterior: cap }, south), 0, -90, south), true);
  const capFromEquator = projectGlobePolygon({ exterior: cap }, initialGlobeView);
  assert.equal(capFromEquator.length, 1);
  assert.ok(touchesLimb(capFromEquator[0]));
  assert.equal(inside(capFromEquator, 0, -80, initialGlobeView), true);
  assert.equal(inside(capFromEquator, 0, -60, initialGlobeView), false);
});

test("G6: hidden polygons produce no area and invalid rings are rejected", () => {
  const hidden = projectGlobePolygon({ exterior: box(150, -10, -150, 10) }, initialGlobeView);
  assert.deepEqual(hidden, []);
  assert.equal(globeAreaContains(hidden, { x: 0, y: 0 }), false);
  assert.throws(() => projectGlobePolygon({ exterior: [point(0), point(10), point(0)] }, initialGlobeView), /three distinct/);
  assert.throws(() => projectGlobePolygon({ exterior: [point(0, 0), point(180, 0), point(90, 45)] }, initialGlobeView),
    /add a waypoint/);
  assert.throws(() => projectGlobePolygon({ exterior: [point(0, 91), point(1), point(2, 1)] }, initialGlobeView),
    /Invalid globe coordinates/);
});
