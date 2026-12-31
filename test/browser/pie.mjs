import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { useBrowser } from "./harness.mjs";
import { assertCitations } from "./citations-helpers.mjs";

const pageFor = useBrowser({
  ready: (page) => page.locator("#sample-inventory .gp-catalogue button").first().waitFor(),
});

const row = (root, id) => root.locator(`.gp-row-action[data-gp-id="${id}"]`);
const callout = (root, id) => root.locator(`.gp-callouts button[data-gp-id="${id}"]`);
const slice = (root, id) => root.locator(`.gp-slice[data-gp-id="${id}"]`);
const title = (root) => root.locator(".gp-title").textContent();
const gap = (root) => root.locator('.gp-chart g > path[fill^="url("]');

async function setupProbes(page) {
  await page.evaluate(async () => {
    const { createPieModel } = await import("/dist/pie.js");
    const { mountPie } = await import("/dist/pie-browser.js");
    const { sampleInventory, record, root, numeric } = await import("/demo/pie-fixtures.mjs");
    function unwrap(result) {
      if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
      return result.value;
    }

    const model = unwrap(createPieModel(sampleInventory));
    const makeModel = (records, id = "probe") => unwrap(createPieModel({ id, records }));
    function mount(id, current, options) {
      const host = document.createElement("div");
      host.id = id;
      document.querySelector("main").prepend(host);
      return unwrap(mountPie(host, current, options));
    }
    window.pie = { mount, unwrap, model, makeModel, root, numeric, record };
  });
}

test("M0: the gallery motion panel switches pie drill motion without replacing the pie", async (t) => {
  const page = await pageFor(t, { reducedMotion: "no-preference" });
  const panel = page.locator("#motion-panel");
  const openMotionSettings = async () => {
    if (!await panel.evaluate((details) => details.open)) {
      await panel.getByText("Motion settings", { exact: true }).click();
    }
  };
  await openMotionSettings();
  assert.equal(await panel.getByRole("checkbox").count(), 13);
  const root = page.locator("#sample-inventory");
  const instance = await root.locator(".graphiti-pie").elementHandle();
  assert.equal(await page.evaluate(() => window.graphitiPie.getMode()), "2d");
  await panel.getByRole("checkbox", { name: "transitions", exact: true }).uncheck();
  const drill = () => row(root, "shallows").evaluate((control) => {
    const instance = control.closest(".graphiti-pie");
    control.click();
    const chart = window.graphitiPie;
    const layer = instance.querySelector(".gp-drill-motion");
    const animations = layer?.getAnimations({ subtree: true }) ?? [];
    return { path: chart.getState().path, animations: animations.length,
      duration: animations[0]?.effect.getTiming().duration };
  });
  const off = await drill();
  assert.equal(off.animations, 0);
  await page.evaluate(() => window.graphitiPie.back());
  await openMotionSettings();
  await panel.getByRole("checkbox", { name: "transitions", exact: true }).check();
  const full = await drill();
  assert.deepEqual(full.path, off.path);
  assert.ok(full.animations > 0);
  assert.ok(full.duration >= 300 && full.duration <= 400);
  const up = await root.locator(".gp-up").evaluate((control) => {
    const previousLayer = control.closest(".graphiti-pie").querySelector(".gp-drill-motion");
    control.click();
    return { removed: !previousLayer?.isConnected, active: !!control.closest(".graphiti-pie").querySelector(".gp-drill-motion") };
  });
  assert.deepEqual(up, { removed: true, active: true });
  await openMotionSettings();
  await panel.getByRole("combobox", { name: "Motion level" }).selectOption("off");
  assert.equal(await root.locator(".gp-drill-motion").count(), 0);
  await panel.getByRole("combobox", { name: "Motion level" }).selectOption("full");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForFunction(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  assert.equal((await drill()).animations, 0);
  assert.ok(await instance.evaluate((node) => node.isConnected));
});

test("PIE-A/B/E/F: rendered geometry, unavailable values and published versus geometric totals", async (t) => {
  const page = await pageFor(t);
  const gallery = page.locator("#sample-inventory");
  assert.match(await gallery.locator(".gp-coverage").textContent(), /Partial breakdown.*1000 samples.*940.*not an estimated category/);
  assert.equal(await gap(gallery).count(), 1);
  assert.equal(await gallery.locator(".gp-slice").count(), 16);
  assert.equal(await slice(gallery, "unavailable").count(), 0);
  await row(gallery, "shallows").click();
  assert.match(await gallery.locator(".gp-coverage").textContent(), /420 samples.*421.*angles use the known total/);
  assert.match(await row(gallery, "shore").textContent(), /201 \(rounded\)/);
  assert.equal(await gap(gallery).count(), 0);
  await row(gallery, "shore").click();
  assert.equal(await gallery.locator(".gp-slice").count(), 1);
  assert.equal(await gap(gallery).count(), 1);
  assert.match(await gallery.locator(".gp-catalogue").textContent(), /Below reporting threshold.*does not publish a count.*Withheld.*does not disclose.*Rock lagoon: 0/);
  await page.locator("#sample-variant").click();
  assert.equal(await page.locator("#sample-variant").getAttribute("aria-pressed"), "true");
  assert.equal((await slice(gallery, "ridge").getAttribute("d")).includes(" L 0 0 Z"), true);

  await setupProbes(page);
  const probe = page.locator("#states");
  await page.evaluate(() => {
    const { makeModel, mount, numeric, root, record } = window.pie;
    const model = makeModel([root("Circle", 12), record("only", "root", "Only value", numeric(12))]);
    window.states = mount("states", model, { radii: { outer: Number.MAX_VALUE, inner: 0 },
      citations: () => [{ marker: 8, name: "Sample ledger", href: "#sample-register" }] });
    window.circleModel = model;
  });
  const fullPath = () => slice(probe, "only").getAttribute("d");
  await assertCitations(probe.locator(".gp-coverage"), [[8, "Sample ledger", "#sample-register"]]);
  await assertCitations(probe.locator(".gp-catalogue .graphiti-cited-control"), [[8, "Sample ledger", "#sample-register"]]);
  assert.equal(await probe.locator(".gp-chart > svg").getAttribute("viewBox"), "-1.06 -1.06 2.12 2.12");
  assert.match(await fullPath(), /^M 0 -1 A .* A .* 0 -1 Z$/);
  assert.doesNotMatch(await fullPath(), /NaN|Infinity| L /);
  await page.evaluate(() => window.pie.unwrap(window.states.update(window.circleModel, undefined, { outer: 1, inner: 0.5 })));
  const donut = await fullPath();
  assert.equal(donut.split(" Z").length - 1, 2);
  await page.evaluate(() => window.pie.unwrap(window.states.update(window.circleModel, undefined, {
    outer: Number.MAX_VALUE, inner: Number.MAX_VALUE / 2,
  })));
  assert.equal(await fullPath(), donut);
  for (const missing of [false, true]) {
    await page.evaluate((missing) => {
      const { makeModel, root, record, numeric, unwrap } = window.pie;
      const values = missing ? [
        { kind: "threshold", display: "<1", reason: "Not reported" },
        { kind: "suppressed", display: "Withheld", reason: "Suppression" },
        { kind: "unavailable", display: "—", reason: "No observation" },
      ] : [numeric(0, "0.00")];
      unwrap(window.states.update(makeModel([root("Empty", 0, missing ? "partial" : "complete"),
        ...values.map((value, index) => record(`empty-${index}`, "root", `Category ${index}`, value))])));
    }, missing);
    assert.equal(await probe.locator(".gp-chart g > path").count(), 0);
    assert.match(await probe.locator(".gp-coverage").textContent(), missing ? /No numeric values/ : /All known numeric values are zero/);
    assert.match(await probe.locator(".gp-catalogue").textContent(), missing ? /<1.*Not reported.*Withheld.*Suppression.*No observation/ : /0\.00/);
  }

  await row(gallery, "ridge").click();
  const detail = page.locator("#sample-detail");
  await assertCitations(detail, [[2, "Synthetic field register, ridge transect 04", "/demo/sample-register.html#ridge-transect-04"]]);
  await detail.getByRole("link").press("Enter");
  await page.getByRole("heading", { name: "[2] Ridge transect 04" }).waitFor();
});

test("PIE-C/D/H: narrow readable callouts, desktop connectors, all categories and synchronized keyboard targets", async (t) => {
  const page = await pageFor(t, { viewport: { width: 320, height: 900 } });
  const gallery = page.locator("#sample-inventory");
  const plot = gallery.locator(".gp-plot");
  const tiny = callout(gallery, "site-15");
  const labels = gallery.locator(".gp-callouts button");
  const d = await slice(gallery, "site-15").getAttribute("d");
  assert.equal(await plot.getAttribute("data-compact"), "true");
  assert.match(await tiny.textContent(), /Easternmost inlet beneath the old navigation beacon: 1/);
  const bounds = await labels.evaluateAll((buttons) => buttons.map((button) => {
    const { left, top, right, bottom } = button.getBoundingClientRect();
    return { left, top, right, bottom, fits: button.scrollWidth <= button.clientWidth && button.scrollHeight <= button.clientHeight };
  }));
  assert.ok(bounds.length > 2);
  assert.ok(bounds.every(({ left, right, fits }) => left >= 0 && right <= 320 && fits));
  assert.ok(bounds.every((a, i) => bounds.slice(i + 1).every((b) =>
    a.bottom <= b.top || b.bottom <= a.top || a.right <= b.left || b.right <= a.left)));
  const catalogue = gallery.locator(".gp-row-action");
  assert.equal(await catalogue.count(), 17);
  const citedGroup = gallery.locator(".gp-catalogue .graphiti-cited-control").first();
  await assertCitations(citedGroup, [[1, "Synthetic field register, shallow shelf", "/demo/sample-register.html#shallow-shelf"]]);
  assert.match(await citedGroup.textContent(), /Shallow shelf: 420\s*\[1\]$/);
  const source = citedGroup.getByRole("link");
  await source.focus();
  await page.evaluate(async () => {
    const { createPieModel } = await import("/dist/pie.js");
    const { sampleInventory } = await import("/demo/pie-fixtures.mjs");
    const result = window.graphitiPie.update(createPieModel(sampleInventory).value);
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  });
  assert.equal(await source.evaluate((link) => document.activeElement === link), true);
  assert.equal(await gallery.locator('.gp-row-action[tabindex="0"]').count(), 1);
  assert.match(await row(gallery, "unavailable").evaluate((button) =>
    document.getElementById(button.getAttribute("aria-describedby")).textContent), /field log was incomplete/);
  await tiny.focus();
  assert.match(await row(gallery, "site-15").getAttribute("class"), /gp-highlight/);
  assert.match(await slice(gallery, "site-15").getAttribute("class"), /gp-highlight/);
  await tiny.press("Space");
  assert.match(await page.locator("#sample-detail").textContent(), /Easternmost inlet/);
  await row(gallery, "shallows").focus();
  await page.keyboard.press("End");
  assert.equal(await page.locator(":focus").getAttribute("data-gp-id"), "unavailable");
  assert.match(await gallery.locator(".gp-catalogue").textContent(), /Not recorded.*field log was incomplete/);
  await page.keyboard.press("ArrowDown");
  assert.equal(await page.locator(":focus").getAttribute("data-gp-id"), "shallows");
  await page.keyboard.press("ArrowRight");
  assert.equal(await page.locator(":focus").getAttribute("data-gp-id"), "site-1");
  await page.keyboard.press("Home");
  assert.equal(await page.locator(":focus").getAttribute("data-gp-id"), "shallows");
  await page.keyboard.press("Enter");
  assert.equal(await title(gallery), "Shallow shelf");
  await gallery.getByRole("button", { name: "Up one level", exact: true }).click();
  assert.equal(await page.locator(":focus").getAttribute("data-gp-id"), "shallows");

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.waitForFunction(() => document.querySelector("#sample-inventory .gp-connectors").children.length > 0);
  assert.equal(await plot.getAttribute("data-compact"), "false");
  assert.equal(await gallery.locator(".gp-connectors polyline").count(), await labels.count());
  assert.equal(await slice(gallery, "site-15").getAttribute("d"), d);
  await tiny.hover();
  assert.match(await row(gallery, "site-15").getAttribute("class"), /gp-highlight/);
  const expected = await page.evaluate(async () => {
    const { createPieModel } = await import("/dist/pie.js");
    const { sampleInventory } = await import("/demo/pie-fixtures.mjs");
    const { value: model } = createPieModel(sampleInventory);
    const { value: panel } = model.panel(model.initialState, { outer: 1, inner: 0.58 });
    return panel.slices.find(({ record }) => record.id === "site-15").path;
  });
  assert.equal(d, expected);
});

test("PIE-H: many intact citation markers wrap without horizontal overflow", async (t) => {
  const page = await pageFor(t, { viewport: { width: 320, height: 900 } });
  await setupProbes(page);
  await page.evaluate(() => {
    const { makeModel, mount, numeric, root, record } = window.pie;
    const model = makeModel([root("Sample count", 5),
      record("only", "root", "Only value from the shallow shelf survey with its exact published total", numeric(5))]);
    mount("long-citations", model, { citations: () =>
      Array.from({ length: 12 }, (_, i) => ({ marker: 100 + i, name: "Register", href: `#entry-${i}` })) });
  });
  for (const selector of [".gp-coverage", ".graphiti-cited-control"]) {
    const line = page.locator(`#long-citations ${selector}`);
    assert.equal(await line.locator("a").count(), 12);
    assert.ok(await line.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
    assert.ok(await line.locator("a").evaluateAll((anchors) => anchors.every((link) => {
      const text = document.createRange();
      text.selectNodeContents(link);
      return text.getClientRects().length === 1;
    })));
  }
  const row = page.locator("#long-citations .graphiti-cited-control");
  await assertCitations(row, Array.from({ length: 12 }, (_, i) => [100 + i, "Register", `#entry-${i}`]));
  assert.ok(await row.evaluate((line) => {
    const links = line.querySelectorAll("a");
    const range = document.createRange();
    range.selectNodeContents(line.querySelector("button"));
    return range.getClientRects().length > 1 &&
      links[0].getBoundingClientRect().top < links[links.length - 1].getBoundingClientRect().top;
  }), "the cited value wraps and later markers continue below its last line");
});

test("PIE-D/H: broad slices carry names on phones and desktop without losing fallback access", async (t) => {
  const page = await pageFor(t, { viewport: { width: 320, height: 900 } });
  await setupProbes(page);
  const longName = "The inlet underneath the old navigation beacon";
  await page.evaluate((longName) => {
    const { makeModel, mount, numeric, root, record } = window.pie;
    mount("named-slices", makeModel([root("Survey", 100), record("bay", "root", "Bay", numeric(42)),
      record("cove", "root", "Cove", numeric(34)), record("reef", "root", "Reef", numeric(23)),
      record("inlet", "root", longName, numeric(1))]));
  }, longName);
  const probe = page.locator("#named-slices");
  const names = probe.locator(".gp-names text");
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await probe.locator(`.gp-plot[data-compact="${width === 320}"]`).waitFor();
    // Resize and font callbacks replace the labels; query and measure them in one DOM snapshot.
    const labels = await probe.evaluate((host) => {
      const svg = host.querySelector(".gp-chart > svg");
      return Array.from(svg.querySelectorAll(".gp-names text"), (label) => {
        const name = label.textContent;
        const { x, y, width, height } = label.getBBox();
        const path = svg.querySelector(`.gp-slice[data-gp-id="${name.toLowerCase()}"]`);
        const matrix = svg.getCTM().inverse().multiply(label.getCTM());
        const contained = [0, .5, 1].every((u) => [0, .5, 1].every((v) =>
          path.isPointInFill(new DOMPoint(x + u * width, y + v * height).matrixTransform(matrix))));
        return { name, contained };
      });
    });
    assert.deepEqual(labels.map(({ name }) => name), ["Bay", "Cove", "Reef"]);
    assert.ok(labels.every(({ contained }) => contained), "every measured name stays in its own slice and clear of the hole");
    assert.equal(await probe.getByRole("button", { name: "1. Bay: 42", exact: true }).count(), 1);
    assert.match(await callout(probe, "inlet").textContent(), new RegExp(longName));
    assert.equal(await probe.locator(".gp-connectors polyline").count(), width === 320 ? 0 : 1);
  }
  const bay = names.filter({ hasText: /^Bay$/ });
  await bay.scrollIntoViewIfNeeded();
  const { x, y, width, height } = await bay.boundingBox();
  await page.mouse.click(x + width / 2, y + height / 2);
  assert.equal(await row(probe, "bay").getAttribute("aria-pressed"), "true");
  assert.match(await bay.getAttribute("class"), /gp-highlight/);

  await probe.evaluate((host) => { host.style.width = "112px"; });
  await callout(probe, "bay").focus();
  await probe.evaluate((host) => { host.style.width = ""; });
  await bay.waitFor();
  assert.equal(await row(probe, "bay").evaluate((control) => control === document.activeElement), true);

  // A host may fade inactive slices; each name keeps a halo in its own slice color.
  const halo = await probe.evaluate((host) => {
    const svg = host.querySelector(".gp-chart > svg");
    const label = Array.from(svg.querySelectorAll(".gp-names text")).find((text) => text.textContent === "Bay");
    const style = getComputedStyle(label);
    const fill = svg.querySelector('.gp-slice[data-gp-id="bay"]').getAttribute("fill");
    const probe = document.createElement("span");
    probe.style.color = fill;
    document.body.append(probe);
    const expected = getComputedStyle(probe).color;
    probe.remove();
    return { stroke: style.stroke, expected, width: parseFloat(style.strokeWidth), order: style.paintOrder };
  });
  assert.equal(halo.stroke, halo.expected);
  assert.ok(halo.width >= 3);
  assert.match(halo.order, /^stroke/);

  // With the catalogue hidden by the host, a focused callout stays until it loses focus.
  await page.addStyleTag({ content: "#named-slices .gp-catalogue { display: none; }" });
  await probe.evaluate((host) => { host.style.width = "112px"; });
  await callout(probe, "cove").waitFor();
  await callout(probe, "cove").focus();
  await probe.evaluate((host) => { host.style.width = ""; });
  await names.filter({ hasText: /^Cove$/ }).waitFor();
  assert.equal(await callout(probe, "cove").evaluate((control) => control === document.activeElement), true);
  await page.locator("#theme").focus();
  await callout(probe, "cove").waitFor({ state: "detached" });
});

test("PIE-D: compact callouts favor wedges that can show their number", async (t) => {
  const page = await pageFor(t, { viewport: { width: 390, height: 900 } });
  await setupProbes(page);
  await page.evaluate(() => {
    const { makeModel, mount, numeric, root, record } = window.pie;
    const medium = ["Regional assemblies of the northern coast", "Federated congregations of the river valley",
      "Associated fellowships of the southern plains", "United conferences of the eastern highlands"];
    mount("numbered", makeModel([root("Survey", 100), record("big", "root", "Majority", numeric(60)),
      ...medium.map((label, i) => record(`medium-${i}`, "root", label, numeric(7))),
      ...Array.from({ length: 6 }, (_, i) => record(`tiny-${i}`, "root", `Small group ${i + 1}`, numeric(2)))]));
  });
  const probe = page.locator("#numbered");
  await probe.locator('.gp-plot[data-compact="true"]').waitFor();
  const painted = await probe.locator(".gp-names text").allTextContents();
  for (const [i, number] of ["2", "3", "4", "5"].entries()) {
    assert.ok(painted.includes(number), `medium wedge ${number} shows its number`);
    assert.equal(await callout(probe, `medium-${i}`).count(), 1);
  }
  assert.ok(await probe.locator('.gp-callouts button[data-gp-id^="tiny-"]').count() > 0, "tiny slices keep a callout");
});

test("PIE-G/H: slice and category drill, center/back/reset, leaf detail and restored host state", async (t) => {
  const page = await pageFor(t);
  const gallery = page.locator("#sample-inventory");
  const chart = gallery.locator(".gp-chart > svg");
  await chart.scrollIntoViewIfNeeded();
  const bounds = await chart.boundingBox();
  await page.mouse.click(bounds.x + bounds.width * 0.87, bounds.y + bounds.height * 0.5);
  assert.equal(await title(gallery), "Shallow shelf");
  // Some browsers do not move focus on pointer activation of buttons.
  const clickWithoutFocus = async (control) => {
    await page.locator("#theme").focus();
    await control.evaluate((button) => button.click());
  };
  await clickWithoutFocus(row(gallery, "shore"));
  assert.equal(await title(gallery), "Rocky shore");
  assert.equal(await page.locator(":focus").textContent(), "Rocky shore");
  await row(gallery, "ridge").click();
  assert.match(await page.locator("#sample-detail").textContent(), /Tide pool ridge.*ridge transect 04/);
  assert.equal(await title(gallery), "Rocky shore");
  await clickWithoutFocus(gallery.getByRole("button", { name: "Up one level" }));
  assert.equal(await page.locator(":focus").getAttribute("data-gp-id"), "shore");
  await clickWithoutFocus(gallery.getByRole("button", { name: "Reset", exact: true }));
  assert.equal(await title(gallery), "Samples from the coastal survey");
  assert.equal(await page.locator(":focus").getAttribute("data-gp-id"), "shallows");

  await setupProbes(page);
  const states = await page.evaluate(() => {
    const { mount, model, unwrap, makeModel, root } = window.pie;
    const restored = { ...model.initialState, path: ["root", "shallows", "shore"] };
    const state = JSON.parse(JSON.stringify(restored));
    const instance = mount("restored", model, { initialState: state });
    state.path.pop();
    const report = document.querySelector("#restored .gp-title").textContent;
    const invalid = instance.setState({ ...restored, path: ["root", "ridge"] });
    const unchanged = instance.getState();
    document.getElementById("theme").focus();
    unwrap(instance.back());
    const externalFocus = document.activeElement.id;
    const alternative = makeModel([root("Alternate classification", 0)], "alternative");
    const stale = instance.update(alternative);
    const changed = unwrap(instance.update(alternative, alternative.initialState));
    return { report, invalid, unchanged, stale, changed, externalFocus };
  });
  assert.equal(states.report, "Rocky shore");
  assert.equal(states.invalid.diagnostics[0].code, "invalid-path");
  assert.deepEqual(states.unchanged.path, ["root", "shallows", "shore"]);
  assert.equal(states.stale.diagnostics[0].field, "path");
  assert.equal(states.externalFocus, "theme");
  assert.equal(states.changed.hierarchyId, "alternative");
  assert.equal(await title(page.locator("#restored")), "Alternate classification");
});

test("PIE-H: the icon fills the 2D donut hole without intercepting wedges", async (t) => {
  const page = await pageFor(t, { hasTouch: true });
  const gallery = page.locator("#sample-inventory");
  const up = gallery.getByRole("button", { name: "Up one level" });
  const chart = gallery.locator(".gp-chart > svg");

  assert.equal(await up.count(), 0);
  for (const [width, activate] of [[1280, "click"], [390, "tap"]]) {
    await page.setViewportSize({ width, height: 900 });
    await row(gallery, "shallows").click();
    assert.equal(await up.count(), 1);
    assert.equal((await up.textContent()).trim(), "");
    await chart.scrollIntoViewIfNeeded();
    const edge = await chart.evaluate((svg) => {
      const up = svg.nextElementSibling;
      const point = (x, y) => new DOMPoint(x, y).matrixTransform(svg.getScreenCTM());
      const hit = (x, y) => {
        const pixel = point(x, y);
        return document.elementFromPoint(pixel.x, pixel.y);
      };
      return {
        actual: up.getBoundingClientRect().toJSON(),
        topLeft: point(-0.58, -0.58).toJSON(),
        bottomRight: point(0.58, 0.58).toJSON(),
        inside: [[0.56, 0], [-0.56, 0], [0, 0.56], [0, -0.56]].every(([x, y]) => up.contains(hit(x, y))),
        wedge: hit(0.49, 0.49)?.classList.contains("gp-slice"),
        tapPoint: point(0.50, 0).toJSON(),
      };
    });
    assert.ok(edge.actual.width >= 44 && edge.actual.height >= 44);
    for (const [actual, expected] of [
      [edge.actual.left, edge.topLeft.x], [edge.actual.top, edge.topLeft.y],
      [edge.actual.right, edge.bottomRight.x], [edge.actual.bottom, edge.bottomRight.y],
    ]) assert.ok(Math.abs(actual - expected) < 1, `Up edge ${actual} must match hole edge ${expected}`);
    assert.equal(edge.inside, true);
    assert.equal(edge.wedge, true);
    const { x, y } = edge.tapPoint;
    if (activate === "tap") await page.touchscreen.tap(x, y);
    else await page.mouse.click(x, y);
    assert.equal(await title(gallery), "Samples from the coastal survey");
    assert.equal(await up.count(), 0);
  }

  for (const key of ["Enter", "Space"]) {
    await row(gallery, "shallows").click();
    await up.focus();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Shift+Tab");
    assert.equal(await up.evaluate((button) => button.matches(":focus-visible") &&
      getComputedStyle(button).outlineStyle === "solid"), true);
    await page.keyboard.press(key);
    assert.equal(await title(gallery), "Samples from the coastal survey");
    assert.equal(await page.locator(":focus").getAttribute("data-gp-id"), "shallows");
  }

  await setupProbes(page);
  await page.evaluate(() => {
    const { model, mount } = window.pie;
    window.narrowHole = mount("narrow-hole", model, {
      initialState: { ...model.initialState, path: ["root", "shallows"] },
      radii: { outer: 1, inner: 0.1 },
    });
  });
  const narrow = page.locator("#narrow-hole");
  const narrowUp = narrow.locator(".gp-up");
  assert.equal(await narrowUp.isVisible(), false);
  const back = narrow.getByRole("button", { name: "Up one level", exact: true });
  assert.ok((await back.boundingBox()).height >= 44);
  const updateRadius = (inner) => page.evaluate((inner) => {
    const { unwrap, model } = window.pie;
    unwrap(window.narrowHole.update(model, undefined, { outer: 1, inner }));
  }, inner);
  await updateRadius(0.4);
  const svgWidth = (await narrow.locator(".gp-chart > svg").boundingBox()).width;
  assert.ok(Math.abs((await narrowUp.boundingBox()).width - svgWidth * 0.8 / 2.12) < 1);
  await updateRadius(0);
  assert.equal(await narrowUp.isVisible(), false);
  await back.click();
  assert.equal(await title(narrow), "Samples from the coastal survey");
});

test("PIE-G/H: leaf stays selected on the same pie until dismissed", async (t) => {
  const page = await pageFor(t, { viewport: { width: 1440, height: 900 } });
  const gallery = page.locator("#sample-inventory");
  const svg = gallery.locator(".gp-chart > svg");
  const original = await svg.elementHandle();
  await row(gallery, "shallows").click();
  await row(gallery, "shore").click();
  const ridge = row(gallery, "ridge");
  const mark = slice(gallery, "ridge");
  const detail = gallery.locator(".gp-detail");
  const levelPath = await mark.getAttribute("d");
  const view = () => page.evaluate(() => window.graphitiPie.getState().path);
  const selected = async () => {
    assert.equal(await ridge.getAttribute("aria-pressed"), "true");
    assert.match(await mark.getAttribute("class"), /gp-highlight/);
    assert.equal(await detail.isVisible(), true);
    assert.equal(await mark.getAttribute("d"), levelPath);
    assert.deepEqual(await view(), ["root", "shallows", "shore"]);
    assert.ok(await original.evaluate((node) => node.isConnected));
  };
  const cleared = async () => {
    assert.equal(await ridge.getAttribute("aria-pressed"), "false");
    assert.doesNotMatch(await mark.getAttribute("class"), /gp-highlight/);
    assert.equal(await detail.isVisible(), false);
    assert.equal(await title(gallery), "Rocky shore");
  };
  const selectMark = async () => {
    const position = await mark.evaluate((node) => {
      const p = new DOMPoint(.02, -.75).matrixTransform(node.getScreenCTM());
      return [p.x, p.y];
    });
    await page.mouse.click(...position);
  };
  await svg.scrollIntoViewIfNeeded();
  await selectMark();
  await selected();
  for (const { name, width, height, scale, dark } of [
    { name: "desktop-light", width: 1440, height: 900, scale: 1, dark: false },
    { name: "desktop-dark", width: 1227, height: 870, scale: 1.5, dark: true },
    { name: "phone-dark", width: 390, height: 844, scale: 1, dark: true },
  ]) {
    await page.setViewportSize({ width, height });
    // Chromium device scale is set explicitly for the alternate desktop capture.
    const devtools = await page.context().newCDPSession(page);
    await devtools.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: false });
    await page.evaluate((dark) => { document.documentElement.dataset.theme = dark ? "dark" : "light"; }, dark);
    const surface = await gallery.locator(".graphiti-pie").evaluate((root) => {
      const bg = getComputedStyle(root).backgroundColor;
      const gap = root.querySelector('.gp-sector[fill^="url("]');
      const rail = root.querySelector(".gp-detail");
      return { bg, stroke: getComputedStyle(gap).stroke, hatch: getComputedStyle(root.querySelector("pattern path")).stroke,
        railWidth: rail.clientWidth,
        viewWidth: root.clientWidth, fits: root.scrollWidth <= root.clientWidth };
    });
    assert.equal(surface.bg, dark ? "rgb(23, 43, 48)" : "rgb(255, 255, 255)");
    assert.equal(surface.stroke, surface.bg);
    assert.notEqual(surface.hatch, surface.bg);
    assert.ok(surface.fits && surface.railWidth < surface.viewWidth);
    if (width > 620) {
      await page.waitForFunction(() => {
        const plot = document.querySelector("#sample-inventory .gp-plot");
        const callout = plot.querySelector(".gp-right button");
        if (!callout) return plot.querySelector(".gp-names text")?.textContent === "Tide pool ridge";
        const button = callout.getBoundingClientRect();
        const connector = plot.querySelector(".gp-connectors polyline").points.getItem(2);
        return Math.abs(plot.getBoundingClientRect().top + connector.y - button.top - button.height / 2) < 1;
      });
    }
    if (process.env.GRAPHITI_PIE_SNAPSHOTS) {
      await page.locator('section[aria-labelledby="inventory-title"]').screenshot({
        path: join(process.env.GRAPHITI_PIE_SNAPSHOTS, `pie-${name}.png`),
      });
    }
    await devtools.detach();
  }
  await svg.scrollIntoViewIfNeeded();
  for (let i = 0; i < 2; i++) {
    await selectMark();
    await selected();
  }
  await ridge.focus();
  await page.keyboard.press("Enter");
  await selected();
  await page.keyboard.press("Escape");
  await cleared();
  assert.equal(await ridge.evaluate((node) => node === document.activeElement), true);
  await page.keyboard.press("Enter");
  await gallery.locator(".gp-title").click();
  await cleared();
  await ridge.focus();
  await page.keyboard.press("Escape");
  assert.equal(await title(gallery), "Shallow shelf");
});

test("PIE-G/M3: keyboard opens a story-selected leaf and repeat activation preserves detail", async (t) => {
  const page = await pageFor(t);
  await setupProbes(page);
  await page.evaluate(() => {
    const { mount, model, unwrap } = window.pie;
    const deep = { ...model.initialState, path: ["root", "shallows", "shore"] };
    window.leafEvents = [];
    const chart = mount("leaf-probe", model, {
      initialState: deep,
      motion: { stories: true },
      renderDetail: (record) => {
        const detail = document.createElement("p");
        detail.textContent = record.id;
        return detail;
      },
      onDetail: (record) => window.leafEvents.push(record.id),
      onDetailClear: () => window.leafEvents.push("clear"),
    });
    unwrap(chart.story.set([{ caption: "Tide pool ridge", view: deep, selection: "ridge" }]));
    chart.story.go(0);
  });
  const probe = page.locator("#leaf-probe");
  const ridge = row(probe, "ridge");
  const detail = probe.locator(".gp-detail p");
  assert.equal(await ridge.getAttribute("aria-pressed"), "true");
  assert.equal(await detail.count(), 0);
  await ridge.press("Enter");
  assert.equal(await detail.textContent({ timeout: 1000 }), "ridge");
  const original = await detail.elementHandle();
  for (const key of ["Enter", "Space"]) {
    await ridge.press(key);
    assert.equal(await ridge.getAttribute("aria-pressed"), "true");
    assert.equal(await detail.textContent(), "ridge");
    assert.ok(await original.evaluate((node) => node.isConnected));
    assert.deepEqual(await page.evaluate(() => window.leafEvents), ["ridge"]);
  }
  const lagoon = row(probe, "lagoon");
  await lagoon.press("Enter");
  assert.equal(await ridge.getAttribute("aria-pressed"), "false");
  assert.equal(await lagoon.getAttribute("aria-pressed"), "true");
  assert.equal(await detail.textContent(), "lagoon");
  assert.deepEqual(await page.evaluate(() => window.leafEvents), ["ridge", "lagoon"]);
});

test("PIE-I/J: interrupted animation, reduced motion, safe text and independent lifecycle", async (t) => {
  const page = await pageFor(t, { reducedMotion: "no-preference" });
  await setupProbes(page);
  const result = await page.evaluate(() => {
    const { mount, model, unwrap, makeModel, root, record, numeric } = window.pie;
    const a = mount("instance-a", model);
    const b = mount("instance-b", model);
    const box = document.getElementById("instance-a");
    const marks = box.querySelector(".gp-chart g");
    box.querySelector('.gp-row-action[data-gp-id="shallows"]').click();
    const active = marks.getAnimations().length;
    box.querySelector('.gp-row-action[data-gp-id="shore"]').click();
    box.querySelector(".gp-up").click();
    const activeAfterInterrupt = marks.getAnimations().length;
    const expected = unwrap(model.panel(a.getState(), { outer: 1, inner: 0.58 })).slices.map(({ path }) => path);
    const actual = [...marks.querySelectorAll("path")].map((node) => node.getAttribute("d"));
    const alt = makeModel([root("Literal text", 1), record("one", "root", "<img src=x onerror=alert(1)>", numeric(1))], "safe");
    const invalid = a.update(alt, alt.initialState, { outer: 1, inner: 2 });
    const beforeUpdate = a.getState();
    a.setMotion({ dataChanges: false });
    unwrap(a.update(alt, alt.initialState));
    const afterUpdate = marks.getAnimations().length;
    const safe = { text: box.querySelector(".gp-row-action").textContent, images: box.querySelectorAll("img").length };
    const ids = [...document.querySelectorAll(".gp-chart pattern")].map((node) => node.id);
    b.resize();
    const bMarkup = document.getElementById("instance-b").innerHTML;
    unwrap(a.update(model, model.initialState));
    box.querySelector('.gp-row-action[data-gp-id="shallows"]').click();
    a.destroy();
    return { active, activeAfterInterrupt, expected, actual, invalid, beforeUpdate, afterUpdate, safe, ids,
      afterDestroy: marks.getAnimations().length, aChildren: box.childElementCount,
      bUnchanged: document.getElementById("instance-b").innerHTML === bMarkup };
  });
  assert.equal(result.active, 1);
  assert.equal(result.activeAfterInterrupt, 1);
  assert.deepEqual(result.actual, result.expected);
  assert.equal(result.invalid.diagnostics[0].code, "invalid-radii");
  assert.deepEqual(result.beforeUpdate.path, ["root", "shallows"]);
  assert.equal(result.afterUpdate, 0);
  assert.deepEqual(result.safe, { text: "1. <img src=x onerror=alert(1)>: 1", images: 0 });
  assert.equal(new Set(result.ids).size, 3);
  assert.equal(result.aChildren, 0);
  assert.equal(result.afterDestroy, 0);
  assert.equal(result.bUnchanged, true);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const remaining = page.locator("#instance-b");
  await row(remaining, "shallows").click();
  assert.equal(await remaining.locator(".gp-chart > svg > g").evaluate((marks) => marks.getAnimations().length), 0);
  assert.equal(await title(remaining), "Shallow shelf");
});

test("M3: pie stories show a level and selection without moving focus, and stay inert while off", async (t) => {
  const page = await pageFor(t, { reducedMotion: "no-preference" });
  await setupProbes(page);
  const report = await page.evaluate(() => {
    const { mount, model } = window.pie;
    const chart = mount("story-pie", model, { motion: { stories: false } });
    const host = document.querySelector("#story-pie");
    const outside = document.createElement("button");
    outside.textContent = "Outside";
    host.before(outside);
    outside.focus();
    const drilled = model.activate(model.initialState, "shallows");
    if (!drilled.ok || drilled.value.kind !== "drill") throw new Error("Expected a drill");
    const deep = drilled.value.state;
    const leaf = model.panel(deep, { outer: 1, inner: 0.58 }).value.rows
      .find(({ id }) => { const kind = model.activate(deep, id); return kind.ok && kind.value.kind !== "drill"; }).id;
    const steps = [
      { title: "All samples", caption: "The whole survey.", view: model.initialState },
      { title: "Shallow shelf", caption: "Most samples came from the shelf.", view: deep, selection: leaf },
    ];
    const invalid = chart.story.set([{ caption: "Bad", view: { hierarchyId: "nope", path: ["x"] }, highlights: [] }]);
    const before = host.innerHTML;
    const accepted = chart.story.set(steps).ok;
    const off = { go: chart.story.go(1), panel: host.querySelectorAll(".gp-story").length, same: host.innerHTML === before };
    chart.setMotion({ stories: true });
    const panel = host.querySelectorAll(".gp-story").length;
    const moved = chart.story.go(1);
    const on = { moved, panel, path: chart.getState().path, focus: document.activeElement?.textContent,
      highlighted: host.querySelector(`.gp-row-action.gp-highlight`)?.dataset.gpId === leaf,
      caption: host.querySelector(".gp-story [role=status]").textContent };
    chart.story.go(0);
    const back = { path: chart.getState().path, focus: document.activeElement?.textContent };
    chart.setMotion({ stories: false });
    return { invalid: invalid.ok ? [] : invalid.diagnostics.map(({ field }) => field), accepted, off, on, back,
      removed: host.querySelectorAll(".gp-story").length, deep: deep.path };
  });
  assert.deepEqual(report.invalid, ["steps[0].view", "steps[0].highlights"]);
  assert.equal(report.accepted, true);
  assert.deepEqual(report.off, { go: false, panel: 0, same: true });
  assert.deepEqual(report.on, { moved: true, panel: 1, path: report.deep, focus: "Outside", highlighted: true,
    caption: "Shallow shelf: Most samples came from the shelf." });
  assert.equal(report.back.focus, "Outside");
  assert.equal(report.back.path.length, 1);
  assert.equal(report.removed, 0);
});

test("M3: pie story progress follows the actual panel and leaf through drill and data updates", async (t) => {
  const page = await pageFor(t);
  await setupProbes(page);
  const report = await page.evaluate(() => {
    const { mount, unwrap, makeModel, root, record, numeric } = window.pie;
    const survey = root("Coastal survey", 100);
    const shelf = { ...root("Shallow shelf", 60), id: "shelf", parentId: "root" };
    const channel = record("channel", "root", "Open channel", numeric(40));
    const basin = record("basin", "shelf", "Inshore basin", numeric(60));
    const original = makeModel([survey, shelf, channel, basin], "coast");
    let afterMove;
    let afterClear;
    const chart = mount("story-pie", original, {
      motion: { stories: true }, onStateChange: () => afterMove?.(), onDetailClear: () => afterClear?.(),
    });
    const host = document.querySelector("#story-pie");
    const deep = unwrap(original.activate(original.initialState, shelf.id)).state;
    unwrap(chart.story.set([
      { caption: "Open channel on the survey.", selection: channel.id },
      { caption: "Inshore basin on the shelf.", view: deep, selection: basin.id },
    ]));
    const observe = (shown) => ({
      shown, current: chart.story.current(), path: chart.getState().path,
      pressed: host.querySelector(".gp-row-action[aria-pressed=true]")?.dataset.gpId ?? null,
      caption: host.querySelector(".gp-story-caption")?.textContent ?? null,
    });
    const entered = observe(chart.story.next());
    const drilled = observe(chart.story.next());
    const backed = observe(chart.story.previous());
    host.querySelector('.gp-row-action[data-gp-id="shelf"]').click();
    const retried = observe(chart.story.go(0));
    const rejectedUpdate = observe(chart.update(original, { ...deep, path: ["root", "missing"] }).ok);

    // The same ID still exists, but only on the wrong panel; the valid shelf step survives.
    const movedLeaf = makeModel([survey, shelf, basin, { ...channel, parentId: "shelf" }], "coast");
    unwrap(chart.update(movedLeaf));
    const retained = observe(chart.story.go(1));
    const wrongPanel = observe(chart.story.previous());
    const rejectedRetry = observe(chart.story.go(0));
    const removedLeaf = makeModel([survey, shelf, basin], "coast");
    unwrap(chart.update(removedLeaf, removedLeaf.initialState));
    const removed = observe(chart.story.go(0));
    const removedLevel = makeModel([survey, channel, { ...basin, parentId: "root" }], "coast");
    unwrap(chart.update(removedLevel, removedLevel.initialState));
    const rejectedPanel = observe(chart.story.go(1));

    const replacement = makeModel([root("River survey", 100), channel], "river");
    unwrap(chart.update(replacement, replacement.initialState));
    const reused = observe(chart.story.go(0));
    chart.setMotion({ stories: false });
    const off = observe(chart.story.go(0));
    chart.setMotion({ stories: true });
    const reenabled = observe(chart.story.go(0));
    unwrap(chart.story.set([{ caption: "Open channel on the river.", selection: channel.id }]));
    const newStory = observe(chart.story.go(0));

    unwrap(chart.update(original, deep));
    unwrap(chart.story.set([{ caption: "Start on the shelf.", selection: basin.id }]));
    unwrap(chart.back());
    const startsDrilled = observe(chart.story.go(0));
    unwrap(chart.back());
    let notified;
    afterMove = () => {
      notified = observe(true);
      unwrap(chart.story.set([{ caption: "A new story on the shelf." }]));
      chart.story.go(0);
    };
    const superseded = observe(chart.story.go(0));
    afterMove = undefined;
    unwrap(chart.back());
    unwrap(chart.story.set([{ caption: "Open channel on the survey.", selection: channel.id }]));
    host.querySelector('.gp-row-action[data-gp-id="channel"]').click();
    afterClear = () => unwrap(chart.update(removedLeaf, removedLeaf.initialState));
    const removedDuringClear = observe(chart.story.go(0));
    afterClear = undefined;
    unwrap(chart.update(original, original.initialState));
    unwrap(chart.story.set([{ caption: "Inshore basin on the shelf.", view: deep, selection: basin.id }]));
    host.querySelector('.gp-row-action[data-gp-id="channel"]').click();
    afterClear = () => {
      unwrap(chart.story.set([{ caption: "Open channel on the survey.", selection: channel.id }]));
      chart.story.go(0);
    };
    const supersededDuringClear = observe(chart.story.go(0));
    afterClear = undefined;
    host.querySelector('.gp-row-action[data-gp-id="channel"]').click();
    let replayedDuringReplacement;
    afterClear = () => { replayedDuringReplacement = chart.story.go(0); };
    const reusedDuringClear = makeModel([survey, shelf, basin, channel], "coast");
    unwrap(chart.update(reusedDuringClear));
    const replacedDuringClear = observe(replayedDuringReplacement);
    afterClear = undefined;
    unwrap(chart.story.set([{ caption: "Clear the current panel.", selection: null }]));
    host.querySelector('.gp-row-action[data-gp-id="shelf"]').click();
    host.querySelector('.gp-row-action[data-gp-id="basin"]').click();
    const clearOnly = observe(chart.story.go(0));
    return { entered, drilled, backed, retried, rejectedUpdate, retained, wrongPanel, rejectedRetry,
      removed, rejectedPanel, reused, off, reenabled, newStory, startsDrilled, notified,
      superseded, removedDuringClear, supersededDuringClear, replacedDuringClear, clearOnly };
  });
  const rootStep = { shown: true, current: 0, path: ["root"], pressed: "channel", caption: "Open channel on the survey." };
  const drillStep = { shown: true, current: 1, path: ["root", "shelf"], pressed: "basin", caption: "Inshore basin on the shelf." };
  const unstarted = { shown: false, current: null, path: ["root"], pressed: null, caption: "" };
  assert.deepEqual(report, {
    entered: rootStep, drilled: drillStep, backed: rootStep, retried: rootStep,
    rejectedUpdate: { ...rootStep, shown: false },
    retained: drillStep, wrongPanel: { ...drillStep, shown: false }, rejectedRetry: { ...drillStep, shown: false },
    removed: unstarted, rejectedPanel: unstarted, reused: unstarted, off: { ...unstarted, caption: null }, reenabled: unstarted,
    newStory: { ...rootStep, caption: "Open channel on the river." },
    startsDrilled: { ...drillStep, current: 0, caption: "Start on the shelf." },
    notified: { ...drillStep, current: 0, caption: "Start on the shelf." },
    superseded: { ...drillStep, current: 0, pressed: null, caption: "A new story on the shelf." },
    removedDuringClear: unstarted,
    supersededDuringClear: { ...rootStep, shown: false },
    replacedDuringClear: unstarted,
    clearOnly: { ...drillStep, current: 0, pressed: null, caption: "Clear the current panel." },
  });
});

test("M3: pie story preserves host detail and reports a panel committed before focus cancellation", async (t) => {
  const page = await pageFor(t);
  await setupProbes(page);
  const report = await page.evaluate(() => {
    const { mount, unwrap, makeModel, root, record, numeric } = window.pie;
    const shelf = { ...root("Shelf", 60), id: "shelf", parentId: "root" };
    const model = makeModel([root("Survey", 100), shelf,
      record("a", "root", "A", numeric(20)), record("b", "root", "B", numeric(20)),
      record("basin", "shelf", "Basin", numeric(60))], "coast");
    const row = (id) => document.querySelector(`#story-pie .gp-row-action[data-gp-id="${id}"]`);
    const notifications = [];
    let openOtherDetail = true;
    const chart = mount("story-pie", model, {
      motion: { stories: true },
      renderDetail: ({ id }) => document.createTextNode(id),
      onDetailClear: () => { if (openOtherDetail) row("b").click(); },
      onStateChange: ({ path }) => notifications.push(path),
    });
    const host = document.querySelector("#story-pie");
    unwrap(chart.story.set([{ caption: "Select A.", selection: "a" }]));
    chart.story.go(0);
    row("a").click();
    const detail = {
      retried: chart.story.go(0), pressed: row("b").getAttribute("aria-pressed"),
      text: host.querySelector(".gp-detail").textContent,
    };
    openOtherDetail = false;
    const deep = unwrap(model.activate(model.initialState, shelf.id)).state;
    unwrap(chart.story.set([{ caption: "Show the shelf.", view: deep }]));
    row("a").focus();
    host.addEventListener("focusin", () => chart.story.clear(), { once: true });
    const shown = chart.story.go(0);
    return { detail, shown, notifications, path: chart.getState().path, current: chart.story.current() };
  });
  assert.deepEqual(report, {
    detail: { retried: false, pressed: "true", text: "b" },
    shown: false, notifications: [["root", "shelf"]], path: ["root", "shelf"], current: null,
  });
});

for (const [name, options, motion] of [
  ["prefers-reduced-motion", { reducedMotion: "reduce" }, { stories: true }],
  ["level reduced", { reducedMotion: "no-preference" }, { stories: true, level: "reduced" }],
]) {
  test(`M3: pie story steps jump without movement under ${name}`, async (t) => {
    const page = await pageFor(t, options);
    await setupProbes(page);
    const report = await page.evaluate(async (motion) => {
      const { mount, model } = window.pie;
      const chart = mount("story-pie", model, { motion });
      const host = document.querySelector("#story-pie");
      const drilled = model.activate(model.initialState, "shallows");
      if (!drilled.ok || drilled.value.kind !== "drill") throw new Error("Expected a drill");
      chart.story.set([
        { caption: "The whole survey.", view: model.initialState },
        { caption: "The shelf.", view: drilled.value.state },
      ]);
      const runs = [];
      const record = (animation) => runs.push({
        duration: animation.effect.getTiming().duration,
        moves: animation.effect.getKeyframes().some((frame) => frame.transform || frame.translate || frame.scale
          || frame.d || frame.rotate),
      });
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (...args) {
        const animation = animate.apply(this, args);
        record(animation);
        return animation;
      };
      const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
      try {
        for (const at of [1, 0, 1]) {
          chart.story.go(at);
          await frame();
          await frame();
          host.getAnimations({ subtree: true }).forEach(record);
        }
      } finally {
        Element.prototype.animate = animate;
      }
      return { runs, path: chart.getState().path, deep: drilled.value.state.path };
    }, motion);
    assert.ok(report.runs.every(({ moves, duration }) => !moves && duration <= 100), JSON.stringify(report.runs));
    assert.deepEqual(report.path, report.deep);
  });
}