import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createGlide, createMotion, interruptibleAnimation, motionEffect, resolveMotionLevel, roundScale, validateMotion,
} from "../dist/motion.js";
import { snapCalendarDay } from "../dist/timeline-calendar.js";

test("M0: invalid motion is rejected atomically and reset restores defaults", () => {
  const options = { transitions: false };
  const initial = validateMotion(options);
  assert.ok(initial.ok);
  const motion = createMotion(null, initial.value);
  options.transitions = true;
  const result = motion.setMotion({ level: "fast", transitions: 0, unknown: true });
  assert.equal(result.ok, false);
  assert.deepEqual(result.diagnostics.map(({ field }) => field), ["motion.level", "motion.transitions", "motion.unknown"]);
  assert.equal(validateMotion(null).ok, false);
  assert.equal(motion.enabled("transitions"), false);
  assert.equal(motion.enabled("entrance"), true);
  assert.equal(motion.enabled("stories"), false);
  assert.ok(motion.setMotion().ok);
  assert.equal(motion.enabled("transitions"), true);
  assert.ok(motion.setMotion({ level: "off", transitions: true }).ok);
  assert.equal(motion.enabled("transitions"), false);
  motion.destroy();
  assert.equal(motion.setMotion().ok, false);
});

test("M0: OS preference wins and capability resources exist only while enabled", () => {
  const preference = Object.assign(new EventTarget(), { matches: true });
  let queries = 0, setups = 0, cleanups = 0;
  const motion = createMotion({ matchMedia: () => { queries++; return preference; } }, { feedback: false });
  const effect = motionEffect(() => { setups++; return () => cleanups++; });
  motion.observe("feedback", () => effect(motion.enabled("feedback") && motion.level() === "full"));
  assert.deepEqual([queries, setups, cleanups], [0, 0, 0]);
  motion.setMotion({ level: "full" });
  assert.equal(motion.level(), "reduced");
  preference.matches = false;
  preference.dispatchEvent(new Event("change"));
  assert.equal(motion.level(), "full");
  assert.deepEqual([queries, setups, cleanups], [1, 1, 0]);
  motion.setMotion({ level: "off" });
  assert.deepEqual([queries, setups, cleanups], [1, 1, 1]);
  assert.equal(resolveMotionLevel("off", true), "off");
  assert.equal(resolveMotionLevel("reduced", false), "reduced");
});

test("M0: retargeting starts from the last painted sample and cancels the old completion", () => {
  let now = 0, id = 0;
  const frames = new Map(), samples = [];
  const win = {
    performance: { now: () => now },
    requestAnimationFrame: (fn) => { frames.set(++id, fn); return id; },
    cancelAnimationFrame: (key) => frames.delete(key),
  };
  function tick(time) {
    now = time;
    const pending = [...frames.values()];
    frames.clear();
    pending.forEach((fn) => fn(time));
  }
  const motion = interruptibleAnimation(win, 0, (value) => samples.push(value));
  motion.to(10, 100, undefined, () => assert.fail("superseded completion"));
  tick(40);
  motion.to(0, 100);
  assert.equal(frames.size, 1);
  tick(90);
  tick(140);
  assert.deepEqual(samples, [4, 2, 0]);
  motion.to(12, 0);
  assert.deepEqual(samples, [4, 2, 0, 12]);
  assert.equal(frames.size, 0);
});

function frameClock() {
  let now = 0, id = 0;
  const frames = new Map();
  const win = {
    performance: { now: () => now },
    requestAnimationFrame: (fn) => { frames.set(++id, fn); return id; },
    cancelAnimationFrame: (key) => frames.delete(key),
  };
  const advance = (ms) => {
    now += ms;
    const pending = [...frames.values()];
    frames.clear();
    pending.forEach((fn) => fn(now));
  };
  return { win, frames, advance, set: (time) => { now = time; } };
}

test("M8: a released flick coasts, bounces back inside its bounds and eases onto the settle point", () => {
  const clock = frameClock();
  const glide = createGlide(clock.win);
  const painted = [];
  let rested;
  for (let x = 0; x <= 80; x += 16) {
    glide.track({ x, y: 0 });
    clock.set(clock.win.performance.now() + 16);
  }
  const target = { bounds: { minX: -Infinity, maxX: 200, minY: 0, maxY: 0 },
    settle: ({ x, y }) => ({ x: Math.round(x / 50) * 50, y }),
    paint: (point) => painted.push(point.x), done: (point) => { rested = point; } };
  assert.equal(glide.release({ x: 80, y: 0 }, target), true);
  assert.equal(glide.active, true);
  for (let frame = 0; frame < 200 && glide.active; frame++) clock.advance(16);
  assert.equal(glide.active, false);
  assert.ok(Math.max(...painted) > 200, "the throw overshoots the extent before bouncing");
  const bounce = painted.slice(painted.findIndex((x) => x > 200));
  assert.ok(Math.min(...bounce) >= 200, "the bounce lands on the extent without swinging back inside it");
  assert.ok(painted.at(-1) <= 200 && painted.at(-1) % 50 === 0);
  assert.deepEqual(rested, { x: painted.at(-1), y: 0 });
  assert.equal(clock.frames.size, 0);
});

test("M8: a skipped easing frame still paints the destination before settlement", () => {
  const clock = frameClock();
  const glide = createGlide(clock.win);
  const moving = [];
  let rested;
  glide.release({ x: 30, y: 0 }, {
    bounds: { minX: 0, maxX: 100, minY: 0, maxY: 0 },
    settle: () => ({ x: 50, y: 0 }),
    paint: point => { if (glide.active) moving.push(point.x); },
    done: point => { rested = point.x; },
  });
  clock.advance(16);
  clock.advance(1000);
  clock.advance(16);
  assert.equal(rested, 50);
  assert.equal(moving.at(-1), rested);
});

test("M8: a still release past the extent springs straight back onto it, never past it inward", () => {
  const clock = frameClock();
  const glide = createGlide(clock.win);
  const painted = [];
  let rested;
  glide.track({ x: 150, y: 0 });
  clock.set(400);
  const target = { bounds: { minX: -1000, maxX: 0, minY: 0, maxY: 0 },
    settle: ({ x, y }) => ({ x: Math.round(x / 70) * 70 - 35, y }),
    paint: (point) => painted.push(point.x), done: (point) => { rested = point; } };
  assert.equal(glide.release({ x: 150, y: 0 }, target), true);
  for (let frame = 0; frame < 200 && glide.active; frame++) clock.advance(16);
  assert.ok(painted.length > 3, "the pull-back is animated");
  assert.ok(painted.every((x, i) => x >= 0 && (i === 0 || x <= painted[i - 1])), painted.join(", "));
  assert.deepEqual(rested, { x: 0, y: 0 }, "it rests on the extent, not on a round unit inside it");
});

test("M8: a pause before release does not throw, and stop keeps the last painted point", () => {
  const clock = frameClock();
  const glide = createGlide(clock.win);
  const idle = { bounds: { minX: -100, maxX: 100, minY: -100, maxY: 100 }, paint() {}, done: () => assert.fail("idle") };
  glide.track({ x: 0, y: 0 });
  clock.set(16);
  glide.track({ x: 40, y: 0 });
  clock.set(200);
  assert.equal(glide.release({ x: 40, y: 0 }, idle), false);
  assert.equal(clock.frames.size, 0);
  glide.track({ x: 40, y: 0 });
  clock.set(216);
  glide.track({ x: 80, y: 0 });
  let last;
  assert.equal(glide.release({ x: 80, y: 0 }, { ...idle, paint: (point) => { last = point; } }), true);
  clock.advance(16);
  clock.advance(16);
  assert.deepEqual(glide.stop(), last);
  assert.equal(glide.active, false);
  assert.equal(clock.frames.size, 0);
});

test("M8: zoom settles to round scales and pans settle on the axis's calendar unit", () => {
  assert.equal(roundScale(1.13), 1);
  assert.equal(roundScale(2.6), 3);
  assert.equal(roundScale(7.2), 8);
  assert.equal(roundScale(0.62, 0.5, 32), 0.6);
  assert.equal(roundScale(3.6, 1, 3), 3);
  const at = (year) => { const value = new Date(0); value.setUTCFullYear(year, 0, 1); return value.getTime() / 86_400_000; };
  const decades = { start: at(1905), end: at(1962) };
  assert.equal(snapCalendarDay(at(1913), decades, 600), at(1910));
  assert.equal(snapCalendarDay(at(1916), decades, 600), at(1920));
  const centuries = { start: at(1000), end: at(2025) };
  assert.equal(snapCalendarDay(at(1449), centuries, 1200), at(1400));
  const bce = { start: at(-499), end: at(500) };
  assert.equal(snapCalendarDay(at(-95), bce, 1200), at(-99));
  const months = { start: at(1946), end: at(1947) };
  assert.equal(snapCalendarDay(at(1946) + 40, months, 1200), at(1946) + 31);
});