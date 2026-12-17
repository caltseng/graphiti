import assert from "node:assert/strict";
import { test } from "node:test";
import { geometry, nextFrame, pageFor } from "./timeline-helpers.mjs";

const day = (year) => Date.UTC(year, 0, 1) / 86400000;

async function setup(page, motion, { sections = false } = {}) {
  await page.evaluate(async ({ motion, sections }) => {
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const { createTimeline } = await import("/dist/timeline.js");
    const at = (year) => ({ value: `${year}-01-01` });
    const lifespan = (id, start, end) => ({ id, label: id, kind: "body",
      placement: { kind: "interval", start: at(start), end: end ? { kind: "known", date: at(end) } : { kind: "ongoing" } } });
    const relation = (id, source, target, year) => ({ id, source, target, kind: "transition", phrase: "became",
      placement: { kind: "point", date: at(year) } });
    const data = createTimeline({
      nodes: [lifespan("Archive", 1900, 1904), lifespan("East", 1904, 1908), lifespan("West", 1904, 1908),
        lifespan("Registry", 1908), lifespan("Annex", 1930)],
      edges: [relation("east", "Archive", "East", 1904), relation("west", "Archive", "West", 1904),
        relation("merge-east", "East", "Registry", 1908), relation("merge-west", "West", "Registry", 1908)],
    }, { placementOf: ({ placement }) => placement, edgePlacementOf: ({ placement }) => placement,
      isStructural: () => true });
    if (!data.ok) throw new Error(JSON.stringify(data.diagnostics));
    const host = document.createElement("main");
    host.id = "story-test";
    const outside = document.createElement("button");
    outside.textContent = "Outside";
    document.body.replaceChildren(outside, host);
    const day = (year) => Date.UTC(year, 0, 1) / 86400000;
    window.storySteps = [
      { title: "Founding", caption: "The archive opens.", view: { domain: { start: day(1898), end: day(1940) } } },
      { title: "Split", caption: "The archive splits in two.", view: { focus: ["East", "West"] },
        highlights: ["Archive", "East", "West"] },
      { caption: "The halves merge again.", view: { focus: ["Registry"] }, selection: { kind: "node", id: "Registry" } },
    ];
    if (sections) {
      const steps = document.createElement("div");
      steps.id = "story-sections";
      for (const step of window.storySteps) {
        const section = document.createElement("section");
        section.textContent = step.caption;
        section.style.minHeight = "120vh";
        steps.append(section);
      }
      host.style.position = "sticky";
      host.style.top = "0";
      document.body.append(steps);
    }
    window.mountProbe = (motion) => mountTimeline(host, data.value, {
      motion, nodeLabel: ({ label }) => label, presentationData: { relationshipPhrase: ({ phrase }) => phrase },
      initialView: { version: 1, domain: { start: day(1898), end: day(1940) }, selection: null, orientation: "horizontal" },
    });
    window.probe = window.mountProbe(motion);
    // The chart clamps the opening window to the data, as it does the first step.
    window.initialDomain = window.probe.getView().domain;
    window.storyOptions = () => sections ? { triggers: [...document.querySelectorAll("#story-sections section")] } : undefined;
  }, { motion, sections });
  await nextFrame(page);
}

async function reach(page, step) {
  try {
    await page.waitForFunction((step) => window.probe.story.current() === step, step, { timeout: 5000 });
    // The active index changes before the timeline repaints the step's marks.
    await nextFrame(page);
  } catch (error) {
    throw new Error(JSON.stringify(await page.evaluate(() => ({ current: window.probe.story.current(), scroll: window.scrollY,
      height: window.innerHeight, sections: [...document.querySelectorAll("#story-sections section")].map((node) => {
        const { top, bottom } = node.getBoundingClientRect();
        return [Math.round(top), Math.round(bottom)];
      }) }))), { cause: error });
  }
  // A step updates the view at once but paints its marks in the chart's next queued frame, which
  // can follow the frame that observed the step; wait for it before reading the DOM.
  await nextFrame(page);
}

const domain = (page) => page.evaluate(() => window.probe.getView().domain);

for (const mode of ["story", "trace"]) {
  test(`Timeline overscan keeps ${mode} dimming during a drag`, async (t) => {
    const page = await pageFor(t, { viewport: { width: 1440, height: 900 }, reducedMotion: "no-preference" });
    await setup(page, { stories: mode === "story", trace: mode === "trace", glide: false, transitions: false });
    const active = await page.evaluate((mode) => {
      const { probe } = window;
      const day = (year) => Date.UTC(year, 0, 1) / 86400000;
      probe.setView({ ...probe.getView(), domain: { start: day(1906), end: day(1916) },
        selection: mode === "trace" ? { kind: "node", id: "Annex" } : null });
      if (mode === "trace") return probe.getView().selection?.id === "Annex";
      return probe.story.set([{ caption: "The registry", highlights: ["Registry"] }]).ok &&
        probe.story.go(0) && probe.story.current() === 0;
    }, mode);
    assert.ok(active, `${mode} is active`);
    await nextFrame(page);
    const plot = page.locator("#story-test .gt-viewport");
    const { x, y, width, height } = await geometry(plot);
    await page.mouse.move(x + width / 2, y + height / 2);
    await page.mouse.down();
    await page.mouse.move(x + width / 2 + 160, y + height / 2, { steps: 4 });
    await nextFrame(page);
    const strokes = await plot.evaluate((viewport) => {
      const key = '["node","East"]';
      const source = [...viewport.querySelectorAll(".gt-duration:not(.gt-overscan *)")]
        .find((line) => line.closest("[data-gt-mark]")?.dataset.gtMark === key);
      if (!source) return null;
      const copy = [...viewport.querySelectorAll(".gt-overscan .gt-duration")]
        .find((line) => line.getAttribute("y1") === source.getAttribute("y1") &&
          line.getAttribute("x2") === source.getAttribute("x1"));
      if (!copy) return null;
      const bounds = viewport.getBoundingClientRect(), rect = copy.getBoundingClientRect();
      return {
        revealed: viewport.querySelector(".is-panning") !== null && getComputedStyle(copy).visibility === "visible" &&
          rect.right > bounds.left && rect.left < bounds.right && rect.top >= bounds.top && rect.top < bounds.bottom,
        sourceOpacity: Number(getComputedStyle(source).strokeOpacity),
        copyOpacity: Number(getComputedStyle(copy).strokeOpacity),
        copyKey: copy.closest("[data-gt-mark]")?.dataset.gtMark,
      };
    });
    await page.mouse.up();
    assert.ok(strokes?.revealed, "the off-view lifespan is revealed during the drag");
    assert.equal(strokes.sourceOpacity, .35, "the visible lifespan is dimmed");
    assert.equal(strokes.copyOpacity, strokes.sourceOpacity, "the revealed lifespan is equally dimmed");
    assert.equal(strokes.copyKey, '["node","East"]');
  });
}

test("M3: off and false add no resources; setMotion toggles the story without remounting", async (t) => {
  const page = await pageFor(t);
  await setup(page, { level: "off" });
  const report = await page.evaluate(() => {
    const host = document.querySelector("#story-test");
    window.probe.destroy();
    const mount = (motion) => {
      const saved = [EventTarget.prototype.addEventListener, window.setTimeout, window.requestAnimationFrame,
        window.IntersectionObserver];
      let listeners = 0, timers = 0, frames = 0, observers = 0;
      EventTarget.prototype.addEventListener = function (...args) {
        listeners++;
        return saved[0].apply(this, args);
      };
      window.setTimeout = (...args) => { timers++; return saved[1](...args); };
      window.requestAnimationFrame = (...args) => { frames++; return saved[2](...args); };
      window.IntersectionObserver = class extends saved[3] { constructor(...args) { observers++; super(...args); } };
      try {
        window.probe = window.mountProbe(motion);
        const before = host.innerHTML;
        const sections = document.createElement("div");
        const triggers = window.storySteps.map(() => sections.appendChild(document.createElement("section")));
        const accepted = window.probe.story.set(window.storySteps, { triggers }).ok;
        const moved = [window.probe.story.go(1), window.probe.story.next()];
        return { listeners, timers, frames, observers, accepted, moved, current: window.probe.story.current(),
          nodes: host.querySelectorAll(".gt-story, [data-gt-story-step]").length,
          animations: host.getAnimations({ subtree: true }).length, same: host.innerHTML === before,
          domain: window.probe.getView().domain };
      } finally {
        [EventTarget.prototype.addEventListener, window.setTimeout, window.requestAnimationFrame,
          window.IntersectionObserver] = saved;
      }
    };
    const baseline = mount({ level: "off" });
    window.probe.destroy();
    const off = mount({ stories: true, level: "off" });
    window.probe.destroy();
    // Glide (M8) is on by default and has its own resource test; hold it off so only stories vary.
    const disabled = mount({ stories: false, level: "full", transitions: false, feedback: false, trace: false,
      entrance: false, glide: false, dataChanges: false });
    return { baseline, off, disabled };
  });
  const { listeners, domain: reached, ...baseline } = report.baseline;
  assert.deepEqual(baseline, { timers: 0, frames: 0, observers: 0, accepted: true, moved: [false, false], current: null,
    nodes: 0, animations: 0, same: true });
  assert.deepEqual(reached, await page.evaluate(() => window.initialDomain));
  assert.deepEqual(report.off, report.baseline);
  assert.deepEqual(report.disabled, report.baseline);

  const root = page.locator("#story-test .graphiti-timeline");
  const markup = await root.evaluate((el) => {
    window.savedStoryRoot = el;
    window.probe.setMotion({ level: "off", stories: true });
    return el.outerHTML;
  });
  await root.evaluate(() => window.probe.setMotion({ stories: true }));
  const story = page.getByRole("navigation", { name: "Story" });
  await story.waitFor();
  assert.equal(await page.evaluate(() => window.probe.story.go(1)), true);
  await nextFrame(page);
  assert.ok(await root.locator("[data-gt-story-step=quiet]").count() > 0);
  await root.evaluate(() => window.probe.setMotion({ stories: false }));
  await nextFrame(page);
  assert.deepEqual(await root.evaluate((el) => ({
    same: el === window.savedStoryRoot, resources: el.querySelectorAll(".gt-story, [data-gt-story-step]").length,
    go: window.probe.story.go(0), current: window.probe.story.current(), animations: el.getAnimations({ subtree: true }).length,
  })), { same: true, resources: 0, go: false, current: null, animations: 0 });
  // The chart keeps the view it reached; restoring the earlier view leaves the original markup.
  await page.evaluate(() => window.probe.setView({ ...window.probe.getView(), domain: { start: Date.UTC(1898, 0, 1) / 86400000,
    end: Date.UTC(1940, 0, 1) / 86400000 } }));
  await root.evaluate(() => window.probe.setMotion({ level: "off", stories: true }));
  await nextFrame(page);
  assert.equal(await root.evaluate((el) => el.outerHTML), markup);
});

test("M3: scrolling steps forward and back; captions are polite, focus stays and every step is listed", async (t) => {
  const page = await pageFor(t);
  await setup(page, { stories: true }, { sections: true });
  assert.equal(await page.evaluate(() => window.probe.story.set(window.storySteps, window.storyOptions()).ok), true);
  const outside = page.getByRole("button", { name: "Outside" });
  await outside.focus();
  const story = page.getByRole("navigation", { name: "Story" });
  const caption = story.locator("[role=status][aria-live=polite]");
  const center = (step) => page.evaluate((step) => {
    const section = document.querySelectorAll("#story-sections section")[step];
    window.scrollTo(0, section.offsetTop + section.offsetHeight / 2 - window.innerHeight / 2);
  }, step);
  await center(1);
  await reach(page, 1);
  assert.equal(await caption.textContent(), "Split: The archive splits in two.");
  const split = await domain(page);
  assert.ok(split.start > day(1902) && split.end < day(1911), JSON.stringify(split));
  const quiet = await page.evaluate(() => [...document.querySelectorAll("#story-test [data-gt-story-step=quiet]")]
    .map((node) => node.textContent ?? ""));
  assert.ok(quiet.length > 0);
  assert.ok(quiet.some((text) => text.startsWith("Registry")), quiet.join(" | "));
  assert.ok(!quiet.some((text) => /^(Archive|East|West)(?! became)/.test(text)), quiet.join(" | "));
  assert.equal(await page.evaluate(() => document.activeElement?.textContent), "Outside");

  await center(2);
  await reach(page, 2);
  assert.deepEqual((await page.evaluate(() => window.probe.getView().selection)), { kind: "node", id: "Registry" });
  assert.equal(await page.locator("#story-test [data-gt-story-step]").count(), 0);

  await center(0);
  await reach(page, 0);
  assert.deepEqual(await domain(page), await page.evaluate(() => window.initialDomain));
  assert.equal(await page.evaluate(() => document.activeElement?.textContent), "Outside");

  await story.getByText("Story steps").click();
  const items = story.getByRole("listitem").getByRole("button");
  assert.equal(await items.count(), 3);
  await items.nth(1).focus();
  await page.keyboard.press("Enter");
  assert.equal(await page.evaluate(() => window.probe.story.current()), 1);
  assert.equal(await items.nth(1).getAttribute("aria-current"), "step");
  assert.equal(await page.evaluate(() => document.activeElement?.textContent), "Split The archive splits in two.");
  await story.getByRole("button", { name: "Next step" }).click();
  assert.equal(await page.evaluate(() => window.probe.story.current()), 2);
  assert.equal(await story.getByRole("button", { name: "Next step" }).isDisabled(), true);
});

for (const [name, options, motion] of [
  ["prefers-reduced-motion", { reducedMotion: "reduce" }, { stories: true }],
  ["level reduced", { reducedMotion: "no-preference" }, { stories: true, level: "reduced" }],
]) {
  test(`M3: ${name} jumps between steps without movement`, async (t) => {
    const page = await pageFor(t, options);
    await setup(page, motion);
    const report = await page.evaluate(async () => {
      window.probe.story.set(window.storySteps);
      const root = document.querySelector("#story-test .graphiti-timeline");
      const runs = [];
      const record = (animation) => runs.push({
        duration: animation.effect.getTiming().duration,
        moves: animation.effect.getKeyframes().some((frame) => frame.transform || frame.translate || frame.scale),
      });
      // Step paints run in animation frames, so record every animation created while they paint.
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (...args) {
        const animation = animate.apply(this, args);
        record(animation);
        return animation;
      };
      const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
      try {
        for (const at of [1, 2, 0, 1]) {
          window.probe.story.go(at);
          await frame();
          await frame();
          root.getAnimations({ subtree: true }).forEach(record);
        }
      } finally {
        Element.prototype.animate = animate;
      }
      return { runs, domain: window.probe.getView().domain };
    });
    assert.ok(report.runs.every(({ moves, duration }) => !moves && duration <= 100), JSON.stringify(report.runs));
    assert.ok(report.domain.start > day(1902) && report.domain.end < day(1911));
  });
}

test("M3: input cancels a running step move; a new step retargets from the current position", async (t) => {
  const page = await pageFor(t, { reducedMotion: "no-preference" });
  await setup(page, { stories: true, glide: false });
  const moving = await page.evaluate(() => {
    window.probe.story.set(window.storySteps);
    window.probe.story.go(1);
    // Deferred starts begin within a few frames of the step paint.
    return new Promise((resolve) => {
      let frames = 0;
      const check = () => {
        const count = document.querySelector("#story-test .graphiti-timeline").getAnimations({ subtree: true }).length;
        if (count || ++frames >= 10) resolve(count);
        else requestAnimationFrame(check);
      };
      requestAnimationFrame(check);
    });
  });
  assert.ok(moving > 0);
  await page.evaluate(() => document.querySelector("#story-test .gt-viewport")
    .dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, isPrimary: true })));
  assert.equal(await page.evaluate(() => document.querySelector("#story-test .gt-surface")
    .getAnimations({ subtree: true }).length), 0);
  const retarget = await page.evaluate(async () => {
    window.probe.story.go(2);
    await new Promise((resolve) => setTimeout(resolve, 120));
    window.probe.story.go(1);
    const animations = document.querySelector("#story-test .gt-surface").getAnimations({ subtree: true });
    await Promise.all(animations.map((animation) => animation.finished.catch(() => undefined)));
    return { current: window.probe.story.current(), animations: animations.length };
  });
  assert.equal(retarget.current, 1);
  assert.ok(retarget.animations > 0);
  const split = await domain(page);
  assert.ok(split.start > day(1902) && split.end < day(1911));
});

test("M3: story steps are validated against the chart", async (t) => {
  const page = await pageFor(t);
  await setup(page, { stories: true });
  const fields = await page.evaluate(() => {
    const result = window.probe.story.set([
      { caption: " ", extra: 1 },
      { caption: "Unknown", view: { focus: ["Nowhere"] }, highlights: ["Nowhere"] },
      { caption: "Backwards", view: { domain: { start: 10, end: 5 } }, selection: { kind: "edge", id: "Archive" } },
    ], { triggers: [document.body] });
    return result.ok ? [] : result.diagnostics.map(({ code, field }) => `${code} ${field}`);
  });
  assert.deepEqual(fields, [
    "invalid-story steps[0].extra", "invalid-story steps[0].caption", "invalid-story steps[1].view.focus",
    "invalid-story steps[1].highlights", "invalid-story steps[2].view.domain", "invalid-story steps[2].selection",
    "invalid-story options.triggers",
  ].map((entry) => entry));
  assert.equal(await page.getByRole("navigation", { name: "Story" }).count(), 0);
});
