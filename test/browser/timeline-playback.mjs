import assert from "node:assert/strict";
import { test } from "node:test";
import { nextFrame, pageFor } from "./timeline-helpers.mjs";

async function setup(page, motion, fakeClock = false) {
  await page.evaluate(async (motion) => {
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const { createTimeline } = await import("/dist/timeline.js");
    const at = (year) => ({ value: `${year}-01-01` });
    const lifespan = (id, year) => ({ id, label: id, kind: "body",
      placement: { kind: "interval", start: at(year), end: { kind: "ongoing" } } });
    const relation = (id, source, target, year, phrase) => ({ id, source, target, kind: "transition", phrase,
      placement: { kind: "point", date: at(year) } });
    const data = createTimeline({
      nodes: [lifespan("Archive", 1900), lifespan("East", 1904), lifespan("West", 1904), lifespan("Registry", 1908),
        { id: "Accession", label: "Accession", kind: "body", placement: { kind: "point", date: at(1912) } }],
      edges: [relation("east", "Archive", "East", 1904, "split into"), relation("west", "Archive", "West", 1904, "split into"),
        relation("merge-east", "East", "Registry", 1908, "merged into"), relation("merge-west", "West", "Registry", 1908, "merged into")],
    }, { placementOf: ({ placement }) => placement, edgePlacementOf: ({ placement }) => placement,
      isStructural: () => true });
    if (!data.ok) throw new Error(JSON.stringify(data.diagnostics));
    const host = document.createElement("main");
    host.id = "playback-test";
    document.body.replaceChildren(host);
    window.mountProbe = (motion, initialView, mount = host) => mountTimeline(mount, data.value, {
      motion, initialView, nodeLabel: ({ label }) => label, presentationData: { relationshipPhrase: ({ phrase }) => phrase },
    });
    window.probe = window.mountProbe(motion);
  }, motion);
  if (fakeClock) await page.clock.runFor(64);
  else await nextFrame(page);
}

test("M1: playback Stop restores the header toggle only from inside playback", async (t) => {
  const page = await pageFor(t);
  await setup(page, { playback: true });
  for (const mode of ["light", "open", "closed"]) {
    const actual = await page.evaluate((mode) => {
      const wrapper = document.createElement("div");
      document.body.append(wrapper);
      const tree = mode === "light" ? wrapper : wrapper.attachShadow({ mode });
      const host = document.createElement("div");
      const outside = document.createElement("button");
      tree.append(host, outside);
      const scope = host.getRootNode();
      const chart = window.mountProbe({ playback: true }, undefined, host);
      const toggle = host.querySelector(".gt-playback-toggle");
      const strip = host.querySelector(".gt-playback");
      const stop = [...strip.querySelectorAll("button")].find((button) => button.textContent.includes("Stop"));
      chart.playback.play();
      stop.focus();
      stop.click();
      const restored = strip.hidden && scope.activeElement === toggle;
      chart.playback.play();
      outside.focus();
      chart.playback.stop();
      const untouched = strip.hidden && scope.activeElement === outside;
      chart.destroy();
      wrapper.remove();
      return { restored, untouched };
    }, mode);
    assert.deepEqual(actual, { restored: true, untouched: true }, mode);
  }
});

test("M1: fit permits revealing the last card and a retained pan updates the playback camera", async t => {
  const page = await pageFor(t, { reducedMotion: "reduce" });
  await setup(page, { playback: true });
  const root = page.locator("#playback-test");
  const plot = root.locator(".gt-viewport");
  const before = await page.evaluate(() => window.probe.getView().domain);
  const box = await plot.boundingBox();
  await page.evaluate(day => window.probe.playback.seek(day), (before.start + before.end) / 2);
  const line = root.locator(".gt-playback-cursor");
  const origin = await line.boundingBox();
  await page.mouse.move(box.x + box.width * 0.8, box.y + 30);
  await page.mouse.down();
  await page.mouse.move(box.x + 10, box.y + 30, { steps: 8 });
  await nextFrame(page);
  const held = await line.boundingBox();
  assert.ok(held.x < origin.x - 20);
  await page.mouse.up();
  await nextFrame(page);
  assert.ok(Math.abs((await line.boundingBox()).x - held.x) < 2);
  await page.evaluate(() => window.probe.playback.stop());
  const after = await page.evaluate(() => window.probe.getView().domain);
  assert.ok(after.start > before.start);
  const last = await plot.locator('.gt-node-label[data-gt-action*="Accession"]').boundingBox();
  assert.ok(last.x + last.width <= box.x + box.width);
  const scrub = root.locator(".gt-playback input");
  assert.equal(Number(await scrub.getAttribute("min")), after.start);
  assert.equal(Number(await scrub.getAttribute("max")), after.end);
  await page.evaluate(day => window.probe.playback.seek(day), (after.start + after.end) / 2);
  const cursor = await root.locator(".gt-playback-cursor").boundingBox();
  assert.ok(Math.abs(cursor.x - box.x - box.width / 2) < 2);
  const mask = await root.locator("clipPath rect").evaluate(rect => {
    const matrix = new DOMMatrix(getComputedStyle(rect).transform);
    return { start: matrix.e, end: matrix.e + matrix.a * rect.width.baseVal.value };
  });
  assert.ok(Math.abs(mask.start) < 1, "reverse pan can expose all original history");
  assert.ok(Math.abs(mask.end - mask.start - (box.width - 32) / 2 - (origin.x - held.x)) < 2);
  await page.evaluate(() => {
    window.probe.playback.stop();
    window.probe.reveal({ kind: "node", id: "Accession" });
  });
  await nextFrame(page);
  assert.deepEqual(await page.evaluate(() => window.probe.getView().domain), after);
  await page.evaluate(() => {
    const view = window.probe.getView();
    window.savedCamera = view;
    window.probe.reveal(view.selection);
    window.probe.setView({ ...view, domain: { start: view.domain.start, end: view.domain.start + 365 } });
  });
  await nextFrame(page);
  assert.equal(await page.evaluate(() => window.probe.getView().domain.start), after.start);
  await page.evaluate(() => window.probe.setView(window.savedCamera));
  await nextFrame(page);
  assert.deepEqual(await page.evaluate(() => window.probe.getView().domain), after);
  await page.evaluate(() => {
    window.probe.setView(window.savedCamera);
    window.probe.fit();
  });
  await nextFrame(page);
  assert.deepEqual(await page.evaluate(() => window.probe.getView().domain), before);
  await page.evaluate(() => {
    const saved = window.savedCamera;
    window.probe.destroy();
    window.probe = window.mountProbe({ playback: true }, saved);
  });
  await nextFrame(page);
  assert.deepEqual(await page.evaluate(() => window.probe.getView().domain), after);
});

test("M1: off and false add no resources; runtime disable restores the original chart", async (t) => {
  const page = await pageFor(t);
  await setup(page, { playback: false, level: "off" });
  const report = await page.evaluate(() => {
    const host = document.querySelector("#playback-test");
    const original = host.innerHTML;
    window.probe.destroy();
    const mount = (motion) => {
      const saved = [EventTarget.prototype.addEventListener, window.setTimeout, window.requestAnimationFrame];
      let listeners = 0, timers = 0, frames = 0;
      EventTarget.prototype.addEventListener = function (...args) {
        listeners++;
        return saved[0].apply(this, args);
      };
      window.setTimeout = (...args) => { timers++; return saved[1](...args); };
      window.requestAnimationFrame = (...args) => { frames++; return saved[2](...args); };
      try {
        window.probe = window.mountProbe(motion);
        const api = window.probe.playback;
        const accepted = [api.play(), api.seek(0)];
        return { listeners, timers, frames, nodes: host.querySelectorAll(".gt-playback, clipPath").length,
          animations: host.getAnimations({ subtree: true }).length, accepted, same: host.innerHTML === original };
      } finally {
        [EventTarget.prototype.addEventListener, window.setTimeout, window.requestAnimationFrame] = saved;
      }
    };
    const baseline = mount({ level: "off" });
    window.probe.destroy();
    const off = mount({ playback: true, level: "off" });
    window.probe.destroy();
    // Glide (M8) is on by default and has its own resource test; hold it off so only playback varies.
    const disabled = mount({ playback: false, level: "full", transitions: false, feedback: false, trace: false,
      entrance: false, glide: false, dataChanges: false });
    return { baseline, off, disabled };
  });
  const { listeners, ...baseline } = report.baseline;
  assert.deepEqual(baseline, { timers: 0, frames: 0, nodes: 0, animations: 0, accepted: [false, false], same: true });
  assert.deepEqual(report.off, { listeners, ...baseline });
  assert.deepEqual(report.disabled, { listeners, ...baseline });
  const root = page.locator("#playback-test .graphiti-timeline");
  await nextFrame(page);
  await root.evaluate((el) => {
    window.savedPlaybackRoot = el;
    window.savedPlaybackMarkup = el.outerHTML;
    window.probe.setMotion({ playback: true });
  });
  await nextFrame(page);
  await page.getByRole("button", { name: "Play history" }).click();
  await root.evaluate(() => window.probe.setMotion({ level: "off", playback: true }));
  await nextFrame(page);
  assert.deepEqual(await root.evaluate((el) => ({
    same: el === window.savedPlaybackRoot, resources: el.querySelectorAll(".gt-playback, .gt-playback-cursor, clipPath, [data-gt-playback-future]").length,
    markup: el.outerHTML === window.savedPlaybackMarkup,
    playing: window.probe.playback.play(), animations: el.getAnimations({ subtree: true }).length,
  })), { same: true, markup: true, resources: 0, playing: false, animations: 0 });
});

test("M1: scrub reveals dated bodies, split and merge routes; inputs pause without losing position", async (t) => {
  const page = await pageFor(t, { reducedMotion: "no-preference" },
    { beforeNavigate: (page) => page.clock.install({ time: new Date(0) }) });
  await page.clock.pauseAt(new Date(3_600_000));
  await setup(page, { playback: true }, true);
  const root = page.locator("#playback-test");
  const cursor = root.locator(".gt-playback-cursor");
  const position = () => cursor.evaluate((node) => node.style.transform);
  const scrub = root.getByRole("slider", { name: "Playback date" });
  const caption = root.locator("[aria-live=polite].gt-playback-caption");
  const action = (kind, id) => root.locator(`[data-gt-action='${JSON.stringify([kind, id])}']:not(.gt-hit)`).first();
  const merger = root.locator('svg .gt-calendar-route[data-route-ids*="merge-east"]').first();
  const seek = (date) => page.evaluate((date) => window.probe.playback.seek(Date.parse(date) / 86_400_000), date);
  assert.equal(await cursor.isVisible(), false, "Opt-in does not autoplay");
  assert.equal(await seek("1903-01-01"), true);
  assert.equal(await action("node", "East").isVisible(), false);
  assert.ok(await root.locator("svg g[clip-path]").count(), "clip grows existing lifespan marks");
  await seek("1904-01-01");
  assert.equal(await action("node", "East").isVisible(), true);
  assert.match(await caption.textContent(), /Archive split into East/);
  assert.equal(await action("node", "Registry").isVisible(), false);
  assert.equal(await merger.getAttribute("data-gt-playback-future"), "");
  await seek("1908-01-01");
  assert.match(await caption.textContent(), /East merged into Registry/);
  assert.equal(await action("node", "Registry").isVisible(), true);
  assert.equal(await merger.getAttribute("data-gt-playback-future"), null);
  await scrub.press("Home");
  assert.equal(await action("node", "East").isVisible(), false);
  const start = await position();
  await page.evaluate(() => window.probe.playback.play());
  await page.clock.runFor(500);
  assert.notEqual(await position(), start, "cursor sweeps while playing");
  await root.locator(".gt-viewport").press("Escape");
  const paused = await position();
  await page.clock.runFor(400);
  assert.equal(await position(), paused);
  await scrub.press("End");
  assert.equal(await action("node", "Registry").isVisible(), true);
  const stop = root.getByRole("button", { name: "Stop" });
  await stop.focus();
  await stop.dispatchEvent("click");
  const toggle = root.getByRole("button", { name: "Play history", exact: true });
  assert.equal(await toggle.evaluate((node) => document.activeElement === node), true,
    "stopping hides the strip and returns focus to the header toggle");
  assert.equal(await root.locator(".gt-playback").isHidden(), true);
  assert.equal(await cursor.isVisible(), false);
  await root.getByRole("button", { name: "Key and lists", exact: true }).click();
  const steps = page.getByRole("region", { name: "Playback steps" });
  await steps.waitFor();
  assert.match((await steps.locator("li").allTextContents()).join(" "), /West merged into Registry/);
});

test("M1: paused playback exposes rail hits and whole names only before the cursor", async (t) => {
  const page = await pageFor(t, { reducedMotion: "reduce" });
  await setup(page, { playback: true });
  const key = JSON.stringify(["node", "Archive"]);
  for (const orientation of ["horizontal", "vertical"]) {
    const point = await page.evaluate(async ({ orientation, key }) => {
      const day = (year) => Date.UTC(year, 0, 1) / 86_400_000;
      const chart = window.probe;
      chart.setView({ ...chart.getView(), orientation, domain: { start: day(1902), end: day(1910) } });
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      chart.playback.seek(day(1906));
      const plot = document.querySelector(".gt-viewport").getBoundingClientRect();
      const cursor = document.querySelector(".gt-playback-cursor").getBoundingClientRect();
      const rail = document.querySelector('line[data-member="Archive"]').getBoundingClientRect();
      const labels = document.querySelector(".gt-labels");
      const name = labels.querySelector(`.gt-lifespan-name[data-gt-action='${key}']:not(.gt-lifespan-hit)`);
      const vertical = orientation === "vertical";
      const at = (along) => vertical ? [rail.left, along] : [along, rail.top];
      const middle = vertical ? cursor.top : cursor.left;
      const bounds = name.getBoundingClientRect();
      const domain = chart.getView().domain;
      const dayPerPixel = (domain.end - domain.start) / parseFloat(labels.style.getPropertyValue("--gt-view-length"));
      const nameMiddle = day(1906) + ((vertical ? bounds.top + bounds.height / 2 : bounds.left + bounds.width / 2)
        - middle) * dayPerPixel;
      return { before: at(middle - 70), after: at(Math.min(middle + 70, (vertical ? plot.bottom : plot.right) - 20)),
        nameMiddle };
    }, { orientation, key });
    const hit = (point) => page.evaluate(([x, y]) => document.elementFromPoint(x, y)
      ?.closest("button[data-gt-action]")?.dataset.gtAction, point);
    assert.equal(await hit(point.before), key, `${orientation}: the visible rail can still be inspected`);
    assert.notEqual(await hit(point.after), key, `${orientation}: an unrevealed rail cannot receive pointer hits`);
    const name = page.locator(`.gt-lifespan-name[data-gt-action='${key}']`);
    const text = name.locator("span");
    const tabIndex = () => name.evaluate(button => button.tabIndex);
    await page.evaluate(day => window.probe.playback.seek(day), point.nameMiddle);
    assert.equal(await text.isVisible(), false, `${orientation}: the cursor does not cut a name in half`);
    assert.equal(await tabIndex(), -1, `${orientation}: the hidden name is not a Tab stop`);
    await page.evaluate(day => window.probe.playback.seek(day), Date.UTC(1906, 0, 1) / 86_400_000);
    assert.equal(await text.isVisible(), true, `${orientation}: seeking forward reveals the whole name`);
    assert.equal(await tabIndex(), 0, `${orientation}: the visible name is a Tab stop`);
    await name.focus();
    await page.evaluate(day => window.probe.playback.seek(day), point.nameMiddle);
    assert.equal(await page.locator(".gt-viewport").evaluate(plot => document.activeElement === plot),
      true, `${orientation}: seeking backward moves focus out of the hidden name`);
    await page.evaluate(() => window.probe.playback.stop());
    assert.equal(await tabIndex(), 0, `${orientation}: stopping restores the name's Tab stop`);
    assert.equal(await hit(point.after), key, `${orientation}: stopping restores the rail's full hit region`);
  }
});

test("M1: zooming the paused date out of view restores the ordinary chart", async (t) => {
  const page = await pageFor(t);
  await setup(page, { playback: true, transitions: false });
  const root = page.locator("#playback-test");
  const day = (year) => Date.parse(`${year}-01-01`) / 86_400_000;
  await page.evaluate((date) => window.probe.playback.seek(date), day(1908));
  assert.equal(await root.locator(".gt-playback-cursor").isVisible(), true);
  await page.evaluate((end) => window.probe.setView({ ...window.probe.getView(),
    domain: { start: end - 6 * 365.2425, end } }), day(1906));
  await nextFrame(page);
  await nextFrame(page);
  assert.deepEqual(await root.evaluate((node) => ({
    cursor: node.querySelector(".gt-playback-cursor").hidden,
    clipped: node.querySelectorAll("svg g[clip-path], [data-gt-playback-future]").length,
  })), { cursor: true, clipped: 0 });
});

for (const preference of ["system", "host"]) {
  test(`M1: ${preference} reduced motion jumps only at steps and uses no animations`, async (t) => {
    const page = await pageFor(t, { reducedMotion: preference === "system" ? "reduce" : "no-preference" },
      { beforeNavigate: (page) => page.clock.install({ time: new Date(0) }) });
    await page.clock.pauseAt(new Date(3_600_000));
    await setup(page, { playback: true, level: preference === "host" ? "reduced" : "full" }, true);
    const root = page.locator("#playback-test");
    const cursor = root.locator(".gt-playback-cursor");
    const position = () => cursor.evaluate((node) => node.style.transform);
    await page.evaluate(() => window.probe.playback.play());
    const start = await position();
    await page.clock.runFor(1200);
    assert.equal(await position(), start);
    await page.clock.runFor(1200);
    const step = await position();
    assert.notEqual(step, start);
    await page.clock.runFor(400);
    assert.equal(await position(), step);
    assert.match(await root.locator(".gt-playback-caption").textContent(), /split into/);
    assert.equal(await root.evaluate((node) => node.getAnimations({ subtree: true }).length), 0);
  });
}

for (const [start, missed] of [["native-key", true], ["host-key", true], ["pointer", true], ["native-key", false],
  ["pointer", false]]) {
  test(`M1: reduced motion mid-play pauses ${start}-started playback at 844x390${missed ? " when the change event is missed" : ""}`, async (t) => {
    const page = await pageFor(t, { reducedMotion: "no-preference", viewport: { width: 844, height: 390 } });
    if (missed) await page.evaluate(() => {
      // Reproduce browsers that keep matches current but never deliver the change event.
      const add = MediaQueryList.prototype.addEventListener;
      MediaQueryList.prototype.addEventListener = function (type, ...rest) {
        if (type === "change" && /prefers-reduced-motion/.test(this.media)) return;
        return add.call(this, type, ...rest);
      };
    });
    await setup(page, { playback: true, compactPlayback: true });
    const root = page.locator("#playback-test");
    const toggle = root.getByRole("button", { name: "Play history", exact: true });
    const scrub = root.locator(".gt-playback input[type=range]");
    await scrub.evaluate((node) => {
      window.dateTicks = 0;
      new MutationObserver(() => window.dateTicks++).observe(node, { attributeFilter: ["aria-valuetext"] });
    });
    if (start === "native-key") {
      await toggle.focus();
      await page.keyboard.press("Enter");
    } else if (start === "host-key") {
      await page.evaluate(() => {
        const open = document.createElement("button");
        open.textContent = "Playback";
        open.addEventListener("click", () => {
          const play = document.createElement("button");
          play.textContent = "Play history";
          play.addEventListener("click", () => window.probe.playback.play());
          open.after(play);
          play.focus();
        });
        document.body.prepend(open);
      });
      await page.getByRole("button", { name: "Playback", exact: true }).focus();
      await page.keyboard.press("Enter");
      await page.locator("body > button", { hasText: "Play history" }).press("Enter");
    } else await toggle.click();
    assert.equal(await toggle.getAttribute("aria-pressed"), "true");
    await page.waitForFunction(() => window.dateTicks >= 2);
    await page.emulateMedia({ reducedMotion: "reduce" });
    assert.equal(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches), true);
    await nextFrame(page);
    const paused = Number(await scrub.inputValue());
    await nextFrame(page);
    await page.waitForTimeout(600);
    assert.equal(await toggle.getAttribute("aria-pressed"), "false");
    assert.equal(Number(await scrub.inputValue()), paused);
    assert.ok(paused < Number(await scrub.getAttribute("max")), "playback never jumps to the end");
  });
}

test("M1 with M4: hiding a lane while paused never shows masked future labels", async (t) => {
  const page = await pageFor(t);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const report = await page.evaluate(async () => {
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const { createTimeline } = await import("/dist/timeline.js");
    const body = (id, lane, year) => ({ id, label: id, lane, kind: "body",
      placement: { kind: "interval", start: { value: `${year}-01-01` }, end: { kind: "ongoing" } } });
    const data = createTimeline({ nodes: [body("EarlyA", "A", 1900), body("EarlyB", "B", 1901), body("LateA", "A", 1950),
      body("LateB", "B", 1951)], edges: [] }, { placementOf: ({ placement }) => placement,
      edgePlacementOf: ({ placement }) => placement, isStructural: () => true,
      lanes: { order: ["A", "B"], of: ({ lane }) => lane } });
    if (!data.ok) throw new Error(JSON.stringify(data.diagnostics));
    const host = document.createElement("main");
    document.body.replaceChildren(host);
    const chart = mountTimeline(host, data.value, { density: "compact", maxPlotHeight: 620, motion: { playback: true },
      nodeLabel: ({ label }) => label, laneTitle: (lane) => lane });
    chart.setOrientation("vertical");
    for (let i = 0; i < 4; i++) await new Promise((done) => requestAnimationFrame(done));
    const columns = host.querySelector(".graphiti-timeline").hasAttribute("data-columns");
    const seeked = chart.playback.seek(Date.parse("1925-01-01") / 86_400_000);
    const masked = [...host.querySelectorAll("[data-gt-playback-future]")].map(({ textContent }) => textContent).join(" ");
    chart.setVisibleLanes(["A"]);
    await new Promise((done) => requestAnimationFrame(done));
    const copies = [...document.body.querySelectorAll("[aria-hidden=true][inert] *")].map(({ textContent }) => textContent).join(" ");
    return { columns, seeked, masked: /LateB/.test(masked), leaked: /Late/.test(copies), exited: /EarlyB/.test(copies) };
  });
  assert.deepEqual(report, { columns: true, seeked: true, masked: true, leaked: false, exited: true });
});

async function mountDated(page, dates, motion = { playback: true }, domain) {
  await page.evaluate(async ({ dates, motion, domain }) => {
    const { mountTimeline } = await import("/dist/timeline-browser.js");
    const { createTimeline } = await import("/dist/timeline.js");
    const data = createTimeline({
      nodes: dates.map((value, i) => ({ id: `Body ${i}`, label: `Body ${i}`, kind: "body",
        placement: { kind: "interval", start: { value }, end: { kind: "ongoing" } } })),
      edges: [],
    }, { placementOf: ({ placement }) => placement, edgePlacementOf: ({ placement }) => placement,
      isStructural: () => true });
    if (!data.ok) throw new Error(JSON.stringify(data.diagnostics));
    const host = document.createElement("main");
    host.id = "playback-test";
    document.body.replaceChildren(host);
    const options = { motion, nodeLabel: ({ label }) => label };
    const chart = mountTimeline(host, data.value, options);
    if (!domain) {
      window.probe = chart;
      return;
    }
    const initialView = { ...chart.getView(), domain };
    chart.destroy();
    window.probe = mountTimeline(host, data.value, { ...options, initialView, initialViewDomain: "exact" });
  }, { dates, motion, domain });
  await nextFrame(page);
}

test("M1: playback clips at the cursor in an exact sub-day range", async (t) => {
  const page = await pageFor(t);
  await mountDated(page, ["1900-01-01", "2024-01-01"], { playback: true }, { start: 0, end: 1e-306 });
  assert.equal(await page.evaluate(() => window.probe.playback.seek(5e-307)), true);
  const clip = await page.locator('clipPath[id^="gt-playback-clip-"] rect').evaluate((rect) => {
    const matrix = new DOMMatrix(getComputedStyle(rect).transform);
    return { leading: matrix.e / rect.width.baseVal.value, trailing: matrix.e / rect.width.baseVal.value + matrix.a };
  });
  assert.ok(clip.leading <= 0);
  assert.ok(Math.abs(clip.trailing - 0.5) < 1e-6, `clip ends at ${clip.trailing} of the axis`);
});

for (const [precision, dates, position, steps] of [
  ["year", ["1054", "1100"], "1054", ["1054: Body 0", "1100: Body 1"]],
  ["month", ["1054-07", "1100-03"], "Jul 1054", ["Jul 1054: Body 0", "Mar 1100: Body 1"]],
  ["day", ["1054-07-04", "1100-03-15"], "1054-07-04", ["1054-07-04: Body 0", "1100-03-15: Body 1"]],
  ["mixed", ["1054", "1100-03-15"], "1054-07-04", ["1054: Body 0", "1100-03-15: Body 1"]],
]) {
  test(`M1: ${precision}-precision data labels the playback position at its precision`, async (t) => {
    const page = await pageFor(t);
    await mountDated(page, dates);
    const root = page.locator("#playback-test");
    assert.equal(await page.evaluate((day) => window.probe.playback.seek(day), Date.parse("1054-07-04") / 86_400_000), true);
    assert.equal(await root.getByRole("slider", { name: "Playback date" }).getAttribute("aria-valuetext"), position);
    assert.equal(await root.locator(".gt-playback-date").textContent(), position);
    assert.equal(await root.locator(".gt-playback-cursor span").textContent(), position);
    assert.deepEqual(await root.locator(".gt-playback-steps li").allTextContents(), steps);
  });
}

for (const [name, viewport, compactPlayback] of [
  ["default controls", { width: 1280, height: 900 }, false],
  ["compact controls on a 390x844 phone", { width: 390, height: 844 }, true],
  ["compact controls in a 480px-tall layout", { width: 1024, height: 480 }, true],
]) {
  test(`M1: ${name} expose the toggle state with aria-pressed and a stable name`, async (t) => {
    const page = await pageFor(t, { viewport });
    await setup(page, { playback: true, compactPlayback });
    const root = page.locator("#playback-test");
    const panel = root.locator(".gt-playback");
    const toggle = root.getByRole("button", { name: "Play history", exact: true });
    assert.equal(await panel.evaluate((node) => node.hasAttribute("data-compact")), compactPlayback);
    assert.equal(await toggle.getAttribute("aria-pressed"), "false");
    assert.equal(await toggle.getAttribute("data-gt-state"), "paused");
    await toggle.focus();
    await page.keyboard.press("Space");
    assert.equal(await toggle.getAttribute("aria-pressed"), "true");
    assert.equal(await toggle.getAttribute("data-gt-state"), "playing");
    assert.equal(await root.getByRole("button", { name: "Play history", exact: true, pressed: true }).count(), 1);
    await page.keyboard.press("Enter");
    assert.equal(await toggle.getAttribute("aria-pressed"), "false");
    assert.equal(await toggle.getAttribute("data-gt-state"), "paused");
    if (!compactPlayback) return;
    const report = await panel.evaluate((node) => {
      const box = (el) => el.getBoundingClientRect();
      const targets = [...node.querySelectorAll("button, select, summary")].map((el) => {
        const { width, height, left, top, bottom } = box(el);
        const x = left + width / 2;
        // The visible control is at most 40px tall; its hit area extends to 44px.
        const hit = [top - 1.5, bottom + 1.5].every((y) => el.contains(document.elementFromPoint(x, y)) ||
          el.localName === "select");
        return { name: el.textContent.trim() || el.localName, width, height, hit };
      });
      const controls = [...node.querySelector(".gt-playback-controls").children].map((el) => {
        const { top, bottom } = box(el);
        return (top + bottom) / 2;
      });
      return { targets, rowSpread: Math.max(...controls) - Math.min(...controls), height: box(node).height,
        overflow: node.scrollWidth - node.clientWidth };
    });
    for (const target of report.targets) {
      assert.ok(target.width >= 44 && target.height >= 38 && target.hit, `${target.name} is ${target.width}x${target.height}`);
    }
    assert.ok(report.rowSpread < 1, "compact controls share one row");
    assert.ok(report.height <= 40, `compact strip is ${report.height}px tall`);
    assert.ok(report.overflow <= 0, "compact strip fits its width");
    const compact = await panel.ariaSnapshot();
    await page.evaluate(() => window.probe.setMotion({ playback: true }));
    await nextFrame(page);
    assert.equal(await panel.evaluate((node) => node.hasAttribute("data-compact")), false);
    assert.equal(await panel.ariaSnapshot(), compact, "compact mode keeps the same accessibility tree");
  });
}
