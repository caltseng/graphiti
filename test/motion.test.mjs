import assert from "node:assert/strict";
import { test } from "node:test";
import { createMotion, interruptibleAnimation, motionEffect, resolveMotionLevel, validateMotion } from "../dist/motion.js";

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
