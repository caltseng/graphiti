import assert from "node:assert/strict";
import { test } from "node:test";
import { useBrowser } from "./harness.mjs";

// Integrated 3D acceptance across every gallery chart family: both timelines,
// the sample register and both relationship networks, all live on one page.
const openPage = useBrowser({
  launchOptions: { args: ["--disable-features=SyntheticPointerActions", "--enable-unsafe-swiftshader"] },
});

const exhibits = [
  {
    name: "station log", section: 'section[aria-labelledby="log-title"]', root: "#station-log-3d", flat: "#station-log",
    stage: "#station-log-3d .gt3d-stage", group: "Station log timeline view", handle: "window.graphitiTimelines[0].spatial",
    selected: "window.graphitiTimelines[0].spatial.getView().selection?.id",
    active: "window.graphitiTimelines[0].spatial?.available === true",
    flatSelected: "window.graphitiTimelines[0].flat.getView().selection?.id",
    anchor: { kind: "node", id: "east" }, pick: { kind: "node", id: "buoy" }, reset: "Fit timeline",
  },
  {
    name: "long view", section: 'section[aria-labelledby="centuries-title"]', root: "#long-view-3d", flat: "#long-view",
    stage: "#long-view-3d .gt3d-stage", group: "Long view timeline view", handle: "window.graphitiTimelines[1].spatial",
    selected: "window.graphitiTimelines[1].spatial.getView().selection?.id",
    active: "window.graphitiTimelines[1].spatial?.available === true",
    flatSelected: "window.graphitiTimelines[1].flat.getView().selection?.id",
    anchor: { kind: "node", id: "bell" }, pick: { kind: "node", id: "watch" }, reset: "Fit timeline",
  },
  {
    name: "sample register", section: 'section[aria-labelledby="inventory-title"]', root: "#sample-inventory",
    flat: "#sample-inventory .gp-plot", stage: "#sample-inventory .gp3d-stage", enter: "#sample-3d", leave: "#sample-2d",
    handle: "window.graphitiPie", active: "window.graphitiPie.available && window.graphitiPie.getMode() === '3d'",
    selected: "(() => { const text = document.querySelector('#sample-detail')?.textContent; "
      + "return Object.keys(window.pieLabels).find((id) => text?.startsWith(`${window.pieLabels[id]}:`)); })()",
    anchor: "shallows", pick: "site-1", reset: "Reset camera",
  },
  {
    name: "frequency network", section: "#frequency-exhibit", root: "#frequency-map", flat: "#frequency-map .gn-map",
    stage: "#frequency-map .gn-spatial-stage", handle: "window.graphitiNetworks[0].view",
    selected: "window.graphitiNetworks[0].view.getState().selection?.id",
    active: "window.graphitiNetworks[0].view.mode === '3d'",
    anchor: { kind: "node", id: "mira-north" }, pick: { kind: "node", id: "station" }, reset: "Reset 3D",
  },
  {
    name: "recency network", section: "#recency-exhibit", root: "#recency-map", flat: "#recency-map .gn-map",
    stage: "#recency-map .gn-spatial-stage", handle: "window.graphitiNetworks[1].view",
    selected: "window.graphitiNetworks[1].view.getState().selection?.id",
    active: "window.graphitiNetworks[1].view.mode === '3d'",
    anchor: { kind: "node", id: "relay-30" }, pick: { kind: "node", id: "relay-01" }, reset: "Reset 3D",
  },
];
// The fallback may already have opened the list; clicking its summary again would close it.
async function openCatalogue(page, root) {
  if (!await page.locator(`${root} .gt-catalogue`).evaluate((details) => details.open)) {
    await page.locator(`${root} .gt-catalogue summary`).click();
  }
}
const pickId = (exhibit) => typeof exhibit.pick === "string" ? exhibit.pick : exhibit.pick.id;
const cameraControls = ["Orbit left", "Orbit right", "Orbit up", "Orbit down",
  "Pan left", "Pan right", "Pan up", "Pan down", "Zoom in", "Zoom out"];

async function open(t, options = {}, init) {
  const page = await openPage(t, options, {
    beforeNavigate: init && ((page) => page.addInitScript(init)),
  });
  await page.locator("#station-log .gt-surface svg > g").waitFor({ state: "attached" });
  await page.locator("#recency-map .gn-map svg").waitFor();
  await page.evaluate(async () => {
    const { sampleInventory } = await import("/demo/pie-fixtures.mjs");
    window.pieLabels = Object.fromEntries(sampleInventory.records.map(({ id, label }) => [id, label]));
  });
  return page;
}

const frames = (page, count = 2) => page.evaluate((count) => new Promise((resolve) => {
  const step = (left) => left ? requestAnimationFrame(() => step(left - 1)) : resolve();
  step(count);
}), count);
const modeButton = (page, exhibit, label) => exhibit.group
  ? page.getByRole("group", { name: exhibit.group }).getByRole("button", { name: label, exact: true })
  : exhibit.enter ? page.locator(label === "3D" ? exhibit.enter : exhibit.leave)
    : page.locator(exhibit.root).getByRole("button", { name: label, exact: true });
const control = (page, exhibit, name) => page.locator(exhibit.root).getByRole("button", { name, exact: true });
const evaluate = (page, expression) => page.evaluate((expression) => new Function(`return ${expression}`)(), expression);
const locate = (page, exhibit, target = exhibit.anchor) => page.evaluate(({ handle, target }) =>
  new Function("target", `return ${handle}.locate(target) ?? null`)(target), { handle: exhibit.handle, target });
const anchors = (page) => Promise.all(exhibits.map((exhibit) => locate(page, exhibit)));

const isActive = (page, exhibit) => evaluate(page, exhibit.active);

async function enter(page, exhibit) {
  await modeButton(page, exhibit, "3D").click();
  await page.locator(exhibit.stage).waitFor();
  await page.waitForFunction((expression) => new Function(`return ${expression}`)(), exhibit.active);
}

// Hides timeline overlay labels so a click reaches the canvas pick buffer at a record's own mark.
async function canvasOnly(page, run) {
  const style = await page.addStyleTag({ content: ".gt3d-overlay button { visibility: hidden !important; }" });
  try { return await run(); } finally { await style.evaluate((node) => node.remove()); }
}

// Page coordinates of a record's own mark, checked to reach the canvas rather than an overlay.
async function markPoint(page, exhibit, target = exhibit.pick) {
  const canvas = page.locator(`${exhibit.stage} canvas`);
  await canvas.scrollIntoViewIfNeeded();
  await frames(page);
  const local = await locate(page, exhibit, target);
  assert.ok(local, `${exhibit.name}: ${JSON.stringify(target)} is in view`);
  const box = await canvas.boundingBox();
  const point = { x: box.x + local.x, y: box.y + local.y };
  assert.equal(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName, point), "CANVAS");
  return point;
}

// A canvas point away from records and overlay labels, for drags that must not select.
async function emptyPoint(page, exhibit) {
  const canvas = page.locator(`${exhibit.stage} canvas`);
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  for (const [fx, fy] of [[.06, .9], [.94, .9], [.06, .12], [.94, .12], [.5, .94], [.25, .5]]) {
    const point = { x: box.x + box.width * fx, y: box.y + box.height * fy };
    if (await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName, point) === "CANVAS") return point;
  }
  throw new Error(`${exhibit.name}: no uncovered canvas point`);
}

test("Gallery header keeps the plot in view and exposes help by keyboard at desktop and phone widths", async (t) => {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 1227, height: 870 }, { width: 390, height: 844 }]) {
    const phone = viewport.width === 390;
    const page = await open(t, { viewport, reducedMotion: "reduce", hasTouch: phone, deviceScaleFactor: viewport.width === 1227 ? 1.5 : 1 });
    const plot = page.locator("#station-log .gt-surface");
    const guide = page.locator(".explore-3d");
    const summary = page.locator(".atlas-actions summary").filter({ hasText: "Explore in 3D" });
    const motion = page.locator("#motion-panel summary");
    const heading = page.getByRole("heading", { level: 1, name: "Coastal Signal Atlas" });
    assert.equal(await heading.count(), 1);
    assert.equal(await page.getByRole("heading", { level: 1 }).count(), 1);
    const before = (await plot.boundingBox()).y;
    const budget = viewport.height * (phone ? .5 : .15);
    assert.ok(before <= budget, `2D plot starts at ${before}px`);
    assert.equal(await guide.isHidden(), true);
    await page.keyboard.press("Tab");
    assert.equal(await page.getByRole("button", { name: "Dark theme" }).evaluate(el => el === document.activeElement), true);
    await page.keyboard.press("Tab");
    assert.equal(await summary.evaluate(el => el === document.activeElement), true);
    await page.keyboard.press("Enter");
    await guide.getByRole("heading", { name: "Explore in 3D" }).waitFor();
    assert.match(await guide.textContent(), /arrow keys[\s\S]*presentation only/);
    assert.equal((await plot.boundingBox()).y, before, "opening help does not shift the plot");
    await page.keyboard.press("Tab");
    assert.equal(await guide.evaluate(el => el === document.activeElement), true);
    if (phone) {
      await page.keyboard.press("End");
      await page.waitForFunction(() => {
        const panel = document.querySelector(".explore-3d");
        const note = panel.querySelector(".explore-note").getBoundingClientRect();
        const bounds = panel.getBoundingClientRect();
        return panel.scrollTop > 0 && note.top >= bounds.top && note.bottom <= bounds.bottom;
      });
    }
    await page.keyboard.press("Escape");
    assert.equal(await guide.isHidden(), true);
    await page.keyboard.press("Tab");
    assert.equal(await motion.evaluate(el => el === document.activeElement), true);
    await page.keyboard.press("Space");
    await page.keyboard.press("Tab");
    assert.equal(await page.getByLabel("Motion level").evaluate(el => el === document.activeElement), true);
    await page.keyboard.press("Escape");
    await page.keyboard.press("Tab");
    assert.equal(await modeButton(page, exhibits[0], "2D").evaluate(el => el === document.activeElement), true);
    await page.keyboard.press("Tab");
    assert.equal(await modeButton(page, exhibits[0], "3D").evaluate(el => el === document.activeElement), true);
    await page.keyboard.press("Enter");
    const canvas = page.locator(`${exhibits[0].stage} canvas`);
    await canvas.waitFor();
    const spatialTop = await canvas.evaluate(el => el.getBoundingClientRect().top + scrollY);
    t.diagnostic(`${viewport.width}x${viewport.height}: plot starts at ${before}px in 2D and ${spatialTop}px in 3D`);
    assert.ok(spatialTop <= budget, `3D plot starts at ${spatialTop}px`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), await page.evaluate(() => document.documentElement.clientWidth));
    await page.keyboard.press("Tab");
    assert.equal(await control(page, exhibits[0], "Orbit left").evaluate(el => el === document.activeElement), true);
  }
});

test("3D-01/02/03/05/06: every gallery exhibit orbits, pans, zooms, resets and selects independently, then returns to 2D", async (t) => {
  const page = await open(t);
  await page.mouse.move(40, 200);
  await page.mouse.wheel(0, 300);
  await page.waitForFunction(() => scrollY > 0);

  for (const exhibit of exhibits) {
    await enter(page, exhibit);
    const root = page.locator(exhibit.root);
    assert.equal(await page.locator(exhibit.flat).isHidden(), true, `${exhibit.name}: 2D yields to 3D`);
    const inlineHelp = root.getByText(/Drag to orbit[,;] Shift\+drag to pan/).first();
    assert.equal(await inlineHelp.isVisible(), exhibit !== exhibits[0], `${exhibit.name}: inline help visibility`);
    for (const name of [...cameraControls, exhibit.reset]) {
      assert.equal(await control(page, exhibit, name).count(), 1, `${exhibit.name}: ${name}`);
    }
  }
  for (const exhibit of exhibits) await control(page, exhibit, exhibit.reset).click();
  await frames(page);
  const base = await anchors(page);
  base.forEach((point, i) => assert.ok(point, `${exhibits[i].name}: anchor visible at the reading pose`));

  for (const [i, exhibit] of exhibits.entries()) {
    const stage = page.locator(exhibit.stage);
    for (const [action, key] of [["Orbit right", "ArrowRight"], ["Pan right", "Shift+ArrowRight"], ["Zoom in", "="]]) {
      const before = await anchors(page);
      await control(page, exhibit, action).click();
      assert.equal(await control(page, exhibit, action).evaluate((node) => node === document.activeElement), true,
        `${exhibit.name}: ${action} keeps focus`);
      const moved = await anchors(page);
      assert.notDeepEqual(moved[i], before[i], `${exhibit.name}: ${action} moves its own camera`);
      moved.forEach((point, j) => {
        if (j !== i) assert.deepEqual(point, before[j], `${exhibit.name}: ${action} leaves ${exhibits[j].name} still`);
      });
      await control(page, exhibit, exhibit.reset).click();
      assert.deepEqual(await locate(page, exhibit), base[i], `${exhibit.name}: ${exhibit.reset} restores the reading pose`);
      await stage.press(key);
      assert.deepEqual(await locate(page, exhibit), moved[i], `${exhibit.name}: ${key} matches ${action}`);
      assert.equal(await stage.evaluate((node) => node === document.activeElement), true);
      await page.keyboard.press("Home");
      assert.deepEqual(await locate(page, exhibit), base[i], `${exhibit.name}: Home restores the reading pose`);
    }

    const selected = await evaluate(page, exhibit.selected);
    const start = await emptyPoint(page, exhibit);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + (start.x > 640 ? -70 : 70), start.y - 20, { steps: 6 });
    await page.mouse.up();
    const released = await locate(page, exhibit);
    assert.notDeepEqual(released, base[i], `${exhibit.name}: mouse drag orbits`);
    await frames(page, 10);
    assert.deepEqual(await locate(page, exhibit), released, `${exhibit.name}: no inertia after release`);
    assert.equal(await evaluate(page, exhibit.selected), selected, `${exhibit.name}: a drag never selects`);

    const scroll = await page.evaluate(() => scrollY);
    await page.mouse.move(start.x, start.y);
    await page.mouse.wheel(0, -240);
    await frames(page);
    assert.equal(await page.evaluate(() => scrollY), scroll, `${exhibit.name}: wheel over the plot does not scroll the page`);
    assert.notDeepEqual(await locate(page, exhibit), released, `${exhibit.name}: wheel zooms`);
    await control(page, exhibit, exhibit.reset).click();

    await canvasOnly(page, async () => {
      const point = await markPoint(page, exhibit);
      await page.mouse.click(point.x, point.y);
    });
    await page.waitForFunction(({ expression, id }) => new Function(`return ${expression}`)() === id,
      { expression: exhibit.selected, id: pickId(exhibit) });
    await control(page, exhibit, "Orbit left").click();
    assert.equal(await evaluate(page, exhibit.selected), pickId(exhibit), `${exhibit.name}: camera keeps selection`);
  }

  const final = await anchors(page);
  for (const [i, exhibit] of exhibits.entries()) {
    assert.notDeepEqual(final[i], base[i]);
    await modeButton(page, exhibit, "2D").click();
    assert.equal(await page.locator(exhibit.stage).isHidden(), true, `${exhibit.name}: 3D stage hidden in 2D`);
    assert.equal(await page.locator(exhibit.flat).isVisible(), true, `${exhibit.name}: 2D is restored`);
    const carried = await evaluate(page, exhibit.flatSelected ?? exhibit.selected);
    assert.equal(carried, pickId(exhibit), `${exhibit.name}: selection carries into 2D`);
  }
  assert.equal(await page.evaluate(() => window.graphitiPie.getMode()), "2d");
});

test("3D-05/06: desktop, 320px and short landscape in both themes keep controls clear of the plot and selection intact", async (t) => {
  const page = await open(t, { deviceScaleFactor: 2 });
  for (const exhibit of exhibits) await enter(page, exhibit);
  await page.evaluate(() => {
    for (const [i, id] of [[0, "atlas"], [1, "watch"]].values()) {
      const { spatial } = window.graphitiTimelines[i];
      spatial.setView({ ...spatial.getView(), selection: { kind: "node", id } });
    }
  });
  await page.locator('#sample-inventory .gp-row-action[data-gp-id="site-2"]').click();
  await page.locator("#frequency-map").getByLabel("Find a node or relationship").selectOption(JSON.stringify(["node", "oro"]));
  await page.locator("#recency-map").getByLabel("Find a node or relationship").selectOption(JSON.stringify(["node", "relay-60"]));
  const expected = ["atlas", "watch", "site-2", "oro", "relay-60"];

  for (const [width, height] of [[320, 640], [740, 360], [1280, 900], [320, 640]]) {
    await page.locator("#theme").click();
    await page.setViewportSize({ width, height });
    await frames(page, 4);
    const theme = await page.evaluate(() => document.documentElement.dataset.theme);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true,
      `${width}x${height} ${theme}: no horizontal page overflow`);
    for (const [i, exhibit] of exhibits.entries()) {
      const where = `${exhibit.name} at ${width}x${height} ${theme}`;
      await page.locator(exhibit.stage).scrollIntoViewIfNeeded();
      await frames(page, 3);
      assert.equal(await evaluate(page, exhibit.selected), expected[i], `${where}: selection survives resize`);
      assert.equal(await isActive(page, exhibit), true, `${where}: 3D keeps drawing`);
      const layout = await page.evaluate(({ section, stage }) => {
        const canvas = document.querySelector(`${stage} canvas`);
        const plot = canvas.getBoundingClientRect();
        const gl = canvas.getContext("webgl2");
        const limit = Math.min(2048, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
        const ratio = Math.min(devicePixelRatio, 2, limit / Math.max(plot.width, plot.height));
        const visible = (node) => node.getClientRects().length > 0 && getComputedStyle(node).visibility !== "hidden";
        const buttons = [...document.querySelector(section).querySelectorAll("button")]
          .filter((node) => visible(node) && !node.closest(stage));
        const rects = buttons.map((node) => node.getBoundingClientRect());
        const overlaps = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > .5
          && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > .5;
        const help = [...document.querySelector(section).querySelectorAll(".gt3d-help, .gp3d-help, .gn-spatial-help")]
          .filter(visible);
        return {
          size: [plot.width, plot.height],
          backing: Math.abs(canvas.width - Math.round(plot.width * ratio)) <= 1
            && Math.abs(canvas.height - Math.round(plot.height * ratio)) <= 1,
          coveringPlot: buttons.filter((_, j) => overlaps(rects[j], plot)).map((node) => node.textContent),
          colliding: rects.flatMap((a, j) => rects.slice(j + 1).filter((b) => overlaps(a, b))
            .map(() => buttons[j].textContent)),
          clipped: buttons.filter((node) => node.scrollWidth > node.clientWidth + 1).map((node) => node.textContent),
          helpCount: help.length,
          helpOverlapsPlot: help.some((node) => overlaps(node.getBoundingClientRect(), plot)),
        };
      }, exhibit);
      assert.ok(layout.size[0] >= 200 && layout.size[1] >= 150, `${where}: usable plot ${layout.size}`);
      assert.equal(layout.backing, true, `${where}: canvas backing store matches its CSS size`);
      assert.deepEqual(layout.coveringPlot, [], `${where}: no control covers the plot`);
      assert.deepEqual(layout.colliding, [], `${where}: controls do not overlap`);
      assert.deepEqual(layout.clipped, [], `${where}: control text fits`);
      if (i === 0) {
        assert.equal(layout.helpCount, 0, `${where}: help is in the masthead disclosure`);
      } else {
        assert.ok(layout.helpCount > 0, `${where}: interaction help is visible beside the plot`);
        assert.equal(layout.helpOverlapsPlot, false, `${where}: interaction help does not cover the plot`);
      }
    }
  }
});

test("3D-02: phone timeline camera and mode buttons have independent 44px targets and visible keyboard focus", async (t) => {
  for (const [width, height] of [[320, 844], [390, 844], [740, 390]]) {
    const page = await open(t, { viewport: { width, height }, isMobile: true, hasTouch: true });
    assert.equal(await page.evaluate(() => matchMedia("(pointer: coarse)").matches), true);
    for (const exhibit of exhibits.slice(0, 2)) {
      const group = page.getByRole("group", { name: exhibit.group });
      const mode = modeButton(page, exhibit, "3D");
      await mode.tap();
      await page.locator(exhibit.stage).waitFor();
      const toolbar = page.locator(`${exhibit.root} .gt3d-controls`);
      const buttons = group.getByRole("button").or(toolbar.getByRole("button"));
      const context = `${width}px ${exhibit.name}`;
      assert.equal(await buttons.count(), 13, context);
      await group.evaluate((node) => node.scrollIntoView({ block: "start" }));
      await buttons.evaluateAll((nodes, context) => {
        const boxes = nodes.map((node) => node.getBoundingClientRect());
        for (const [i, box] of boxes.entries()) {
          const node = nodes[i];
          const name = `${context}: ${node.getAttribute("aria-label") ?? node.textContent}`;
          const { left, right, top, bottom, width, height } = box;
          const x = left + width / 2, y = top + height / 2;
          if (width < 44 || height < 44 || left < 0 || right > document.documentElement.clientWidth) {
            throw new Error(`${name}: ${width}x${height} target does not fit`);
          }
          for (const [px, py] of [[x, y], [left + 0.5, y], [right - 0.5, y], [x, top + 0.5], [x, bottom - 0.5]]) {
            if (!node.contains(document.elementFromPoint(px, py))) throw new Error(`${name}: missed hit at ${px}, ${py}`);
          }
          if (boxes.slice(0, i).some((other) => left < other.right && other.left < right &&
              top < other.bottom && other.top < bottom)) throw new Error(`${name}: overlaps another target`);
        }
      }, context);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, context);
      await mode.focus();
      await page.keyboard.press("Shift+Tab");
      for (const [i, button] of (await buttons.all()).entries()) {
        if (i) await page.keyboard.press("Tab");
        assert.ok(await button.evaluate((node) => {
          const style = getComputedStyle(node);
          return node === document.activeElement && node.matches(":focus-visible") &&
            style.outlineStyle !== "none" && parseFloat(style.outlineWidth) >= 2;
        }), `${context}: focus on control ${i + 1}`);
      }
      const flat = modeButton(page, exhibit, "2D");
      const edge = await flat.evaluate((node) => ({
        x: node.clientWidth - 2,
        y: node.clientHeight / 2,
      }));
      await flat.tap({ position: edge });
      assert.equal(await flat.getAttribute("aria-pressed"), "true", context);
    }
  }
});

test("3D-02/03: one-finger orbit, two-finger pinch and tap selection on every exhibit without page scroll", async (t) => {
  const page = await open(t, { viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, ...touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
  for (const exhibit of exhibits) await canvasOnly(page, async () => {
    await modeButton(page, exhibit, "3D").tap();
    await page.locator(exhibit.stage).waitFor();
    await control(page, exhibit, exhibit.reset).tap();
    const base = await locate(page, exhibit);
    assert.ok(base, `${exhibit.name}: anchor visible`);
    const selected = await evaluate(page, exhibit.selected);
    const start = await emptyPoint(page, exhibit);
    const scroll = await page.evaluate(() => scrollY);
    const x = Math.round(start.x);
    const y = Math.round(start.y);
    const dx = x > 206 ? -12 : 12;
    await touch("touchStart", { id: 1, x, y });
    for (let step = 1; step <= 4; step++) await touch("touchMove", { id: 1, x: x + dx * step, y });
    await touch("touchEnd");
    await frames(page);
    assert.notDeepEqual(await locate(page, exhibit), base, `${exhibit.name}: one finger orbits`);
    assert.equal(await page.evaluate(() => scrollY), scroll, `${exhibit.name}: touch on the plot does not scroll`);
    assert.equal(await evaluate(page, exhibit.selected), selected, `${exhibit.name}: orbit does not select`);

    await control(page, exhibit, exhibit.reset).tap();
    const canvas = page.locator(`${exhibit.stage} canvas`);
    await canvas.scrollIntoViewIfNeeded();
    const box = await canvas.boundingBox();
    const cx = Math.round(box.x + box.width / 2);
    const cy = Math.round(box.y + box.height / 2);
    const a = { id: 1, x: cx - 30, y: cy };
    const b = { id: 2, x: cx + 30, y: cy };
    await touch("touchStart", a);
    await touch("touchStart", a, b);
    await touch("touchMove", { ...a, x: cx - 60 }, { ...b, x: cx + 60 });
    await touch("touchEnd");
    await frames(page);
    assert.notDeepEqual(await locate(page, exhibit), base, `${exhibit.name}: two fingers pinch`);
    assert.equal(await evaluate(page, exhibit.selected), selected, `${exhibit.name}: pinch does not select`);

    await control(page, exhibit, exhibit.reset).tap();
    const point = await markPoint(page, exhibit);
    await page.touchscreen.tap(point.x, point.y);
    await page.waitForFunction(({ expression, id }) => new Function(`return ${expression}`)() === id,
      { expression: exhibit.selected, id: pickId(exhibit) });
  });
});

test("3D-04: simultaneous context loss returns each exhibit to 2D/list once, then explicit retry restores 3D", async (t) => {
  const page = await open(t);
  for (const exhibit of exhibits) await enter(page, exhibit);
  // With all five 3D stages mounted, a wheel outside every plot still scrolls the page.
  const header = page.locator(".atlas-mast");
  await header.scrollIntoViewIfNeeded();
  const headerBox = await header.boundingBox();
  const scrolled = await page.evaluate(() => scrollY);
  await page.mouse.move(headerBox.x + headerBox.width / 2, headerBox.y + headerBox.height / 2);
  await page.mouse.wheel(0, 240);
  await page.waitForFunction((before) => scrollY !== before, scrolled);
  await page.locator(exhibits[0].stage).focus();
  await page.evaluate((stages) => {
    window.lost = stages.map((stage) =>
      document.querySelector(`${stage} canvas`).getContext("webgl2").getExtension("WEBGL_lose_context"));
    for (const extension of window.lost) extension.loseContext();
  }, exhibits.map(({ stage }) => stage));

  for (const exhibit of exhibits) {
    const root = page.locator(exhibit.root);
    const message = root.getByText(/3D (view )?unavailable: WebGL2 context lost/);
    await message.waitFor();
    assert.equal(await message.count(), 1, `${exhibit.name}: one explanation`);
    assert.equal(((await message.textContent()).match(/unavailable/g) ?? []).length, 1, `${exhibit.name}: not repeated`);
    assert.equal(await page.locator(exhibit.stage).isHidden(), true, `${exhibit.name}: no dead canvas`);
  }
  assert.equal(await page.locator("#sample-inventory .gp-plot").isVisible(), true);
  assert.equal(await page.locator("#sample-2d").getAttribute("aria-pressed"), "true");
  for (const map of ["#frequency-map", "#recency-map"]) assert.equal(await page.locator(`${map} .gn-map`).isVisible(), true);
  for (const list of ["#station-log-3d", "#long-view-3d"]) {
    assert.ok(await page.locator(`${list} .gt-catalogue summary`).isVisible(), `${list}: list stays reachable`);
  }
  assert.equal(await page.evaluate(() => {
    const active = document.activeElement;
    return document.querySelector("#station-log-3d").contains(active) && active.getClientRects().length > 0;
  }), true, "focus moves from the lost canvas to a visible equivalent control");
  await openCatalogue(page, "#station-log-3d");
  await page.locator("#station-log-3d .gt-catalogue").getByRole("button", { name: /^Shoal Observatory\. / }).click();
  await page.locator("#station-log-3d .gt-inspector h3", { hasText: "Shoal Observatory" }).waitFor();

  await page.evaluate(() => { for (const extension of window.lost) extension.restoreContext(); });
  for (const exhibit of exhibits) {
    const root = page.locator(exhibit.root);
    if (exhibit.root.endsWith("-map")) {
      await root.getByText(/3D is available to retry/).waitFor();
      await root.getByRole("button", { name: "3D", exact: true }).click();
    } else {
      await root.getByRole("button", { name: "Retry 3D" }).click();
      if (exhibit.enter) await page.locator(exhibit.enter).click();
    }
    await page.waitForFunction((expression) => new Function(`return ${expression}`)(), exhibit.active);
    assert.equal(await page.locator(exhibit.stage).isVisible(), true, `${exhibit.name}: 3D restored`);
  }
  assert.equal(await evaluate(page, exhibits[0].selected), "shoal");
});

test("3D-04: timeline gallery has one warning through a failed retry and none after recovery", async (t) => {
  const page = await open(t, {}, () => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      return type === "webgl2" && window.blockWebGL2 ? null : original.call(this, type, ...rest);
    };
  });
  const exhibit = exhibits[0];
  await enter(page, exhibit);
  const root = page.locator(exhibit.root);
  const canvas = root.locator("canvas");
  const warnings = page.locator(exhibit.section).locator(':is([role="status"], [aria-live])')
    .filter({ hasText: /3D (?:view |is )?unavailable/ });
  const status = root.getByRole("status").filter({ hasText: /3D view unavailable/ });
  const retry = root.getByRole("button", { name: "Retry 3D" });
  await canvas.evaluate((element) => {
    window.lostTimeline = element.getContext("webgl2").getExtension("WEBGL_lose_context");
    window.lostTimeline.loseContext();
  });
  await status.filter({ hasText: "WebGL2 context lost" }).waitFor();
  assert.equal(await warnings.count(), 1);

  await page.evaluate(() => {
    window.blockWebGL2 = true;
    window.lostTimeline.restoreContext();
  });
  await retry.click();
  await status.filter({ hasText: "WebGL2 is unavailable" }).waitFor();
  assert.equal(await warnings.count(), 1);
  assert.match(await status.textContent(), /list below; switch to 2D/);
  assert.equal(await isActive(page, exhibit), false);

  await root.locator(".gt-catalogue").getByRole("button", { name: /^Shoal Observatory\. / }).click();
  await modeButton(page, exhibit, "2D").click();
  await page.locator(`${exhibit.flat} .gt-surface`).waitFor();
  assert.equal(await evaluate(page, exhibit.flatSelected), "shoal");
  await modeButton(page, exhibit, "3D").click();

  // Signal the next opportunity to retry after the simulated renderer failure.
  await canvas.evaluate((element) => {
    window.blockWebGL2 = false;
    element.dispatchEvent(new Event("webglcontextrestored"));
  });
  await retry.click();
  await page.locator(exhibit.stage).waitFor();
  assert.equal(await isActive(page, exhibit), true);
  assert.equal(await warnings.count(), 0);
  assert.equal(await retry.isHidden(), true);
  assert.equal(await evaluate(page, exhibit.selected), "shoal");
});

test("3D-04: without WebGL2, each 3D request explains once and keeps the 2D chart and list working", async (t) => {
  const page = await open(t, {}, () => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      return type === "webgl2" ? null : original.call(this, type, ...rest);
    };
  });
  for (const exhibit of exhibits) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const button = modeButton(page, exhibit, "3D");
      if (await button.isEnabled()) await button.click();
    }
    const message = page.locator(exhibit.section).getByText(/3D (?:view |is )?unavailable/);
    await message.first().waitFor();
    assert.equal(await message.count(), 1, `${exhibit.name}: one explanation, even after a second request`);
  }
  await openCatalogue(page, "#station-log-3d");
  await page.locator("#station-log-3d .gt-catalogue").getByRole("button", { name: /^Atlas Field Program\. / }).click();
  await page.locator("#station-log-3d .gt-inspector h3", { hasText: "Atlas Field Program" }).waitFor();
  await modeButton(page, exhibits[0], "2D").click();
  assert.equal(await page.locator("#station-log").isVisible(), true);
  assert.equal(await page.evaluate(() => window.graphitiTimelines[0].flat.getView().selection?.id), "atlas");
  assert.equal(await page.locator("#sample-2d").getAttribute("aria-pressed"), "true");
  await page.locator('#sample-inventory .gp-row-action[data-gp-id="site-1"]').click();
  assert.equal(await evaluate(page, exhibits[2].selected), "site-1");
  for (const map of ["#frequency-map", "#recency-map"]) {
    const root = page.locator(map);
    assert.equal(await root.getByRole("button", { name: "3D", exact: true }).isDisabled(), true);
    assert.equal(await root.locator(".gn-map").isVisible(), true);
    await root.getByLabel("Find a node or relationship").selectOption(JSON.stringify(["node", "station"]));
    assert.match(await root.getByRole("status").textContent(), /Harbor Signal Desk/);
  }
});

test("3D-05: destroying every 3D mount releases GPU objects, window listeners and observers; survivors keep drawing", async (t) => {
  const page = await open(t, {}, () => {
    const live = new Set();
    const draws = new Map();
    const proto = WebGL2RenderingContext.prototype;
    for (const kind of ["Buffer", "Program", "Shader", "Framebuffer", "Renderbuffer", "VertexArray", "Texture"]) {
      const create = proto[`create${kind}`];
      const remove = proto[`delete${kind}`];
      proto[`create${kind}`] = function (...args) {
        const object = create.apply(this, args);
        if (object) live.add(object);
        return object;
      };
      proto[`delete${kind}`] = function (object) {
        live.delete(object);
        return remove.call(this, object);
      };
    }
    const drawArrays = proto.drawArrays;
    proto.drawArrays = function (...args) {
      draws.set(this.canvas, (draws.get(this.canvas) ?? 0) + 1);
      return drawArrays.apply(this, args);
    };
    const listeners = new Set();
    const tracked = (target) => target === window || target === document || target === document.fonts
      || target instanceof MediaQueryList;
    const capture = (options) => typeof options === "boolean" ? options : Boolean(options?.capture);
    const add = EventTarget.prototype.addEventListener;
    const remove = EventTarget.prototype.removeEventListener;
    EventTarget.prototype.addEventListener = function (type, listener, options) {
      add.call(this, type, listener, options);
      if (!listener || !tracked(this)) return;
      const signal = typeof options === "object" ? options?.signal : undefined;
      if (signal?.aborted) return;
      const entry = [this, type, listener, capture(options)];
      if ([...listeners].some((e) => e.every((value, i) => value === entry[i]))) return;
      listeners.add(entry);
      signal?.addEventListener("abort", () => listeners.delete(entry), { once: true });
    };
    EventTarget.prototype.removeEventListener = function (type, listener, options) {
      remove.call(this, type, listener, options);
      for (const entry of listeners) {
        if (entry[0] === this && entry[1] === type && entry[2] === listener && entry[3] === capture(options)) {
          listeners.delete(entry);
        }
      }
    };
    const observers = new Set();
    const Native = window.ResizeObserver;
    window.ResizeObserver = class extends Native {
      observe(...args) { observers.add(this); return super.observe(...args); }
      disconnect() { observers.delete(this); return super.disconnect(); }
    };
    window.resources = () => ({ gl: live.size, listeners: listeners.size, observers: observers.size });
    window.drawsOn = (canvas) => draws.get(canvas) ?? 0;
  });
  const baseline = await page.evaluate(() => window.resources());
  assert.equal(baseline.gl, 0, "the 2D gallery allocates no GPU objects");

  await page.evaluate(async () => {
    const { createTimeline } = await import("/dist/timeline.js");
    const { mountTimeline3D } = await import("/dist/timeline-3d.js");
    const { createPieModel } = await import("/dist/pie.js");
    const { mountPie3D } = await import("/dist/pie-3d.js");
    const { mountNetwork3D } = await import("/dist/network-3d.js");
    const { stationLog, timelineOptions } = await import("/demo/fixtures.mjs");
    const { sampleInventory } = await import("/demo/pie-fixtures.mjs");
    const { recency, networkOptions } = await import("/demo/network-fixtures.mjs");
    const unwrap = (result) => {
      if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
      return result.value;
    };
    const timeline = unwrap(createTimeline(stationLog, timelineOptions));
    const pie = unwrap(createPieModel(sampleInventory));
    const host = (id) => {
      const node = document.createElement("div");
      node.id = id;
      node.style.width = "640px";
      document.querySelector("main").prepend(node);
      return node;
    };
    window.probes = [];
    for (const n of [0, 1]) {
      const node = host(`t${n}`);
      window.probes.push({ host: node, view: mountTimeline3D(node, timeline, { name: `Timeline ${n}`, nodeLabel: (record) => record.label }) });
    }
    for (const n of [0, 1]) {
      const node = host(`p${n}`);
      window.probes.push({ host: node, view: unwrap(mountPie3D(node, pie, { name: `Pie ${n}`, initialMode: "3d" })) });
    }
    for (const n of [0, 1]) {
      const node = host(`n${n}`);
      window.probes.push({ host: node, view: unwrap(mountNetwork3D(node, recency, { name: `Network ${n}`, layout: networkOptions })) });
    }
  });
  await frames(page, 3);
  const mounted = await page.evaluate(() => ({
    resources: window.resources(),
    drew: window.probes.map(({ host }) => window.drawsOn(host.querySelector("canvas"))),
  }));
  assert.ok(mounted.resources.gl > 0 && mounted.resources.observers > baseline.observers);
  mounted.drew.forEach((count, i) => assert.ok(count > 0, `probe ${i} drew`));

  const survivor = await page.evaluate(async () => {
    const frames = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const pie = window.probes[2];
    window.probes[4].view.destroy();
    const before = window.drawsOn(pie.host.querySelector("canvas"));
    pie.host.querySelector(".gp3d-stage").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    await frames();
    return { drew: window.drawsOn(pie.host.querySelector("canvas")) > before };
  });
  assert.equal(survivor.drew, true, "a surviving mount keeps drawing after a neighbour is destroyed");

  const canvases = await page.evaluateHandle(() => window.probes.map(({ host }) => host.querySelector("canvas")));
  const released = await page.evaluate(async (canvases) => {
    const frames = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    for (const { view } of window.probes) view.destroy();
    const before = canvases.map((canvas) => canvas ? window.drawsOn(canvas) : 0);
    dispatchEvent(new Event("resize"));
    for (const { host } of window.probes) host.style.width = "500px";
    await frames();
    await frames();
    return {
      resources: window.resources(),
      redrawn: canvases.map((canvas, i) => (canvas ? window.drawsOn(canvas) : 0) - before[i]),
      emptied: window.probes.map(({ host }) => host.querySelector(".gt3d, .graphiti-pie, .gn") === null),
    };
  }, canvases);
  assert.deepEqual(released.resources, baseline, "every GPU object, global listener and observer is released");
  assert.deepEqual(released.redrawn, [0, 0, 0, 0, 0, 0], "destroyed mounts never draw again");
  assert.deepEqual(released.emptied, [true, true, true, true, true, true]);
});
