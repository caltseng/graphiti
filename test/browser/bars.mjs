import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { useBrowser } from "./harness.mjs";
import { assertCitations } from "./citations-helpers.mjs";

const openPage = useBrowser({ pageOptions: { viewport: undefined, reducedMotion: "no-preference" } });
const screenshots = process.env.GRAPHITI_BAR_SCREENSHOTS;

for (const width of [360, 768, 1280]) {
  test(`BAR-E/F: ${width}px layout, table accessibility and fixed geometry in both orientations`, async (t) => {
    const page = await openPage(t, { viewport: { width, height: 900 }, reducedMotion: "reduce" });
    const chart = page.locator("#observation-bars");
    const table = chart.getByRole("table", { name: "Observation-day coverage by station" });
    await table.waitFor();
    assert.equal(await table.getByRole("columnheader").count(), 3);
    assert.equal(await table.getByRole("rowheader").count(), 8);
    const tree = await table.ariaSnapshot();
    for (const name of ["Northern stations", "Southern stations", "Clifftop lookout", "45%", "<1%", "Withheld", "Synthetic log A"]) assert.ok(tree.includes(name), name);
    assert.equal(await chart.locator(".gb-track").count(), 4);
    assert.equal(await chart.locator('[data-bar-id="shelf"] .gb-track, [data-bar-id="island"] .gb-track').count(), 0);
    assert.match(await chart.locator('[data-bar-id="shelf"]').textContent(), /<1%.*no numeric estimate/);
    for (const orientation of ["horizontal", "vertical"]) {
      await page.selectOption("#bar-orientation", orientation);
      const ratio = await chart.locator('[data-bar-id="cliff"] .gb-track').evaluate((track, orientation) => {
        const outer = track.getBoundingClientRect();
        const inner = track.firstElementChild.getBoundingClientRect();
        return orientation === "horizontal" ? inner.width / (outer.width - 1) : inner.height / (outer.height - 1);
      }, orientation);
      assert.ok(Math.abs(ratio - .45) < .02, `${orientation} fraction ${ratio}`);
      const overflow = await chart.evaluate((root) => [...root.querySelectorAll("th, td, .gb-track")].some((node) => {
        const rect = node.getBoundingClientRect();
        return rect.left < 0 || rect.right > innerWidth || node.scrollWidth > node.clientWidth + 1;
      }));
      assert.equal(overflow, false);
      const endpoints = orientation === "horizontal" ? chart.locator(".gb-axis") : chart.locator(".gb-vertical").first();
      assert.deepEqual(await endpoints.locator(":scope > span:not(.gb-track)").allTextContents(),
        orientation === "horizontal" ? ["0%", "100%"] : ["100%", "0%"]);
      const motions = await chart.evaluate((root) => [...root.querySelectorAll("*")].filter((node) => {
        const css = getComputedStyle(node);
        return css.animationName !== "none" || css.transitionDuration !== "0s";
      }).length);
      assert.equal(motions, 0);
      if (screenshots) await page.locator("#bars-exhibit").screenshot({
        path: join(screenshots, `bars-${width}-${orientation}.png`), animations: "disabled",
      });
    }
    await page.emulateMedia({ forcedColors: "active" });
    assert.notEqual(await chart.locator(".gb-fill").first().evaluate((node) => getComputedStyle(node).backgroundColor), "rgba(0, 0, 0, 0)");
  });
}

test("BAR-G: safe text, custom domain, independent update/destroy and text-only rendering", async (t) => {
  const page = await openPage(t);
  const outcome = await page.evaluate(async () => {
    const { createBarModel } = await import("/dist/bars.js");
    const { mountBars } = await import("/dist/bars-browser.js");
    const host = document.createElement("div");
    document.body.prepend(host);
    const model = createBarModel({ records: [{ id: "x", label: "<img src=x>", value: 50, display: "<50 exactly>", metadata: "Source <script>" }], domain: [0, 200] }).value;
    const options = { caption: "Probe", describeMetadata: (record) => record.metadata };
    const a = mountBars(host, model, options);
    const b = mountBars(host, model, {
      ...options, textOnly: true,
      axisLabel() { throw new Error("Text-only rendering must not format graphical axes."); },
    });
    const roots = host.children;
    const before = {
      text: roots[0].textContent,
      images: host.querySelectorAll("img, script").length,
      fraction: roots[0].querySelector(".gb-fill").style.getPropertyValue("--gb-fraction"),
      hidden: roots[0].querySelector(".gb-track").getAttribute("aria-hidden"),
      textOnlyTracks: roots[1].querySelectorAll(".gb-track, .gb-axis").length,
    };
    a.update(createBarModel({ records: [] }).value);
    before.empty = roots[0].querySelectorAll("tbody tr").length;
    a.destroy();
    a.update(model);
    before.remaining = host.children.length;
    b.destroy();
    before.destroyed = host.children.length;
    return before;
  });
  assert.match(outcome.text, /<img src=x>.*<50 exactly>.*Source <script>/);
  assert.equal(outcome.images, 0);
  assert.equal(outcome.fraction, "0.25");
  assert.equal(outcome.hidden, "true");
  assert.equal(outcome.textOnlyTracks, 0);
  assert.equal(outcome.empty, 0);
  assert.equal(outcome.remaining, 1);
  assert.equal(outcome.destroyed, 0);
});

for (const width of [360, 1227, 1440]) {
  test(`BAR-G/I: ${width}px cited values keep links beside the value with or without selection`, (t) => checkCitedValues(t, width));
}

async function checkCitedValues(t, width) {
  const scaled = width === 1227;
  const page = await openPage(t, {
    viewport: { width, height: scaled ? 870 : 900 },
    deviceScaleFactor: scaled ? 1.5 : 1, hasTouch: width === 360, reducedMotion: "reduce",
  });
  await page.evaluate(async () => {
    const { createBarModel } = await import("/dist/bars.js");
    const { mountBars } = await import("/dist/bars-browser.js");
    const records = [{ id: "x", label: "Relay", value: 50, display: "50 days" }];
    for (const mode of ["horizontal", "vertical", "text-only"]) {
      const host = document.createElement("section");
      host.id = `citations-${mode}`;
      document.body.prepend(host);
      const model = createBarModel({ records, orientation: mode === "vertical" ? "vertical" : "horizontal" }).value;
      const options = {
        textOnly: mode === "text-only",
        describeMetadata: () => "Synthetic station ledger, folio 2.",
        citations: () => [
          { marker: 3, name: "Station ledger", href: "/#ledger" },
          { marker: 8, name: "Published audit", href: "/#audit" },
        ],
      };
      mountBars(host, model, { ...options, caption: `${mode}: read only` });
      mountBars(host, model, {
        ...options, caption: `${mode}: selectable`,
        onSelect() { host.dataset.selections = String(Number(host.dataset.selections ?? 0) + 1); },
      });
    }
  });
  const modes = ["horizontal", "vertical", "text-only"];
  if (process.env.GRAPHITI_BAR_CITATION_SCREENSHOTS) {
    for (const mode of modes) await page.locator(`#citations-${mode}`).screenshot({
      path: join(process.env.GRAPHITI_BAR_CITATION_SCREENSHOTS, `bar-citations-${width}-${mode}.png`),
      animations: "disabled",
    });
  }
  for (const mode of modes) {
    const host = page.locator(`#citations-${mode}`);
    for (const kind of ["read only", "selectable"]) {
      const table = host.getByRole("table", { name: `${mode}: ${kind}` });
      const line = table.locator(".gb-display");
      await assertCitations(line, [[3, "Station ledger", "/#ledger"], [8, "Published audit", "/#audit"]]);
      assert.equal(await table.getByText("Synthetic station ledger, folio 2.").count(), 1);
      assert.doesNotMatch(await table.textContent(), /\bSource:/);
      assert.ok(await line.evaluate((node) => {
        const range = document.createRange();
        range.selectNodeContents(node.querySelector("button") ?? node.firstChild);
        const value = range.getBoundingClientRect();
        const marker = node.querySelector("a").getBoundingClientRect();
        return marker.left >= value.right && marker.left - value.right < 12 &&
          marker.top < value.bottom && marker.bottom > value.top;
      }), `${mode} ${kind}: first source is on the value line`);
    }
    const table = host.getByRole("table", { name: `${mode}: selectable` });
    const button = table.getByRole("button", { name: "Relay: 50 days" });
    const link = table.getByRole("link", { name: "Source 3: Station ledger" });
    assert.equal(await button.getByRole("link").count(), 0);
    await page.evaluate(() => history.replaceState(null, "", "/"));
    await button.focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Space");
    if (mode === "text-only") await button.click();
    else await pointAtBar(page, table.locator(".gb-track"), width === 360);
    assert.equal(await host.getAttribute("data-selections"), "3");
    assert.equal(new URL(page.url()).hash, "");
    await button.focus();
    await page.keyboard.press("Tab");
    assert.equal(await link.evaluate((node) => document.activeElement === node), true);
    await page.keyboard.press("Enter");
    assert.equal(new URL(page.url()).hash, "#ledger");
    await table.getByRole("link", { name: "Source 8: Published audit" }).click();
    assert.equal(new URL(page.url()).hash, "#audit");
    assert.equal(await host.getAttribute("data-selections"), "3");
  }
}

async function pointAtBar(page, track, touch) {
  await track.scrollIntoViewIfNeeded();
  const { x, y, width, height } = await track.boundingBox();
  if (touch) await page.touchscreen.tap(x + width / 2, y + height / 2);
  else await page.mouse.click(x + width / 2, y + height / 2);
}

for (const width of [360, 1227, 1440]) {
  test(`BAR-I: ${width}px inspection preserves order, selection, focus, and scale`, async (t) => {
    const phone = width === 360;
    const scaled = width === 1227;
    const page = await openPage(t, {
      viewport: { width, height: scaled ? 870 : 900 },
      deviceScaleFactor: scaled ? 1.5 : 1, hasTouch: phone, reducedMotion: "reduce",
    });
    await page.evaluate(async (capture) => {
      const { createBarModel } = await import("/dist/bars.js");
      const { mountBars } = await import("/dist/bars-browser.js");
      const host = document.createElement("section");
      host.id = "inspection-probe";
      document.body.prepend(host);
      const first = { id: "z", label: "First sample", value: 32, display: "32 points" };
      const second = { id: "a", label: "Second sample", value: 76, display: "76 points" };
      const unplotted = { id: "u", label: "Not reported", value: { kind: "unplotted", reason: "Missing" }, display: "Unavailable" };
      const model = (records) => {
        const result = createBarModel({ records });
        if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
        return result.value;
      };
      const initial = model([first, second, unplotted]);
      const labels = {
        caption: "Measurements", categoryHeader: "Sample", valueHeader: "Score", detailsHeader: "Notes",
      };
      const baseline = capture ? mountBars(host, initial, labels) : undefined;
      const chart = mountBars(host, initial, {
        ...labels,
        emptyMessage: "No measurements yet.", selectedId: first.id,
        onSelect(record) {
          host.dataset.selected = record === first || record === second ? record.id : "wrong record";
        },
      });
      window.inspectionProbe = {
        removeBaseline() { baseline?.destroy(); },
        showFirstAndSecond() { chart.update(model([first, second])); },
        showFirst() { chart.update(model([first])); },
        showEmpty() { chart.update(model([])); },
        select: chart.setSelected,
      };
    }, Boolean(screenshots));
    const host = page.locator("#inspection-probe");
    if (screenshots) {
      await host.locator(".graphiti-bars").first().screenshot({
        path: join(screenshots, `bars-inspection-before-${width}.png`), animations: "disabled",
      });
      await page.evaluate(() => window.inspectionProbe.removeBaseline());
    }
    const buttons = host.getByRole("button");
    assert.deepEqual(await buttons.allTextContents(), ["32 points", "76 points"]);
    const first = host.getByRole("button", { name: "First sample: 32 points" });
    const second = host.getByRole("button", { name: "Second sample: 76 points" });
    assert.equal(await first.getAttribute("aria-current"), "true");
    assert.equal(await second.getAttribute("aria-current"), null);
    assert.equal(await host.evaluate((node) => node.scrollWidth <= node.clientWidth), true);
    const secondRow = host.locator('[data-bar-id="a"]');
    if (phone) assert.ok((await secondRow.locator(".gb-selectable").boundingBox()).height >= 44);
    await pointAtBar(page, secondRow.locator(".gb-track"), phone);
    assert.equal(await host.getAttribute("data-selected"), "a");
    assert.equal(await first.getAttribute("aria-current"), "true");
    await second.focus();
    await page.keyboard.press("Shift+Tab");
    assert.equal(await first.evaluate((node) => document.activeElement === node), true);
    await page.keyboard.press("Enter");
    assert.equal(await host.getAttribute("data-selected"), "z");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Space");
    assert.equal(await host.getAttribute("data-selected"), "a");
    if (screenshots) await host.screenshot({ path: join(screenshots, `bars-inspection-${width}.png`), animations: "disabled" });

    await first.focus();
    await page.evaluate(() => window.inspectionProbe.showFirst());
    assert.equal(await buttons.count(), 1);
    assert.equal(await first.evaluate((node) => document.activeElement === node), true);
    assert.equal(await first.getAttribute("aria-current"), "true");
    assert.equal(await host.locator('[data-bar-id="z"] .gb-fill').evaluate((node) => node.style.getPropertyValue("--gb-fraction")), "0.32");
    await page.evaluate(() => window.inspectionProbe.select());
    assert.equal(await first.getAttribute("aria-current"), null);
    await page.evaluate(() => window.inspectionProbe.select("z"));
    assert.equal(await first.getAttribute("aria-current"), "true");
    await page.evaluate(() => window.inspectionProbe.showFirstAndSecond());
    await second.focus();
    await page.evaluate(() => window.inspectionProbe.showFirst());
    assert.equal(await first.evaluate((node) => document.activeElement === node), true);
    await page.evaluate(() => window.inspectionProbe.showEmpty());
    assert.equal(await buttons.count(), 0);
    assert.equal(await host.getByRole("group", { name: "Measurements" }).evaluate((node) => document.activeElement === node), true);
    assert.equal(await host.locator(".gb-axis").count(), 0);
    assert.match(await host.getByRole("table", { name: "Measurements" }).innerText(), /No measurements yet\./);
  });
}

test("BAR-H: gallery has readable no-JavaScript fallback", async (t) => {
  const page = await openPage(t, { javaScriptEnabled: false });
  assert.match(await page.locator("#bars-exhibit noscript").innerText(), /Clifftop lookout 45%.*below reporting threshold.*Withheld.*incomplete log/);
  assert.equal(await page.locator("#observation-bars .gb-track").count(), 0);
});

test("BAR-E: long unbroken axis labels wrap within a narrow chart", async (t) => {
  const page = await openPage(t, { viewport: { width: 360, height: 900 } });
  const outcome = await page.evaluate(async () => {
    const { createBarModel } = await import("/dist/bars.js");
    const { mountBars } = await import("/dist/bars-browser.js");
    const host = document.createElement("div");
    document.body.prepend(host);
    mountBars(host, createBarModel({ records: [] }).value, {
      caption: "Long axis labels", axisLabel: (value) => `${value}${"measurement".repeat(12)}`,
    });
    const axis = host.querySelector(".gb-axis");
    const bounds = axis.getBoundingClientRect();
    return {
      values: [...axis.children].map((node) => node.textContent),
      fits: [...axis.children].every((node) => {
        const rect = node.getBoundingClientRect();
        return rect.left >= bounds.left && rect.right <= bounds.right &&
          node.scrollWidth <= node.clientWidth + 1;
      }) && axis.scrollWidth <= axis.clientWidth + 1,
    };
  });
  assert.deepEqual(outcome.values, [`0${"measurement".repeat(12)}`, `100${"measurement".repeat(12)}`]);
  assert.equal(outcome.fits, true);
});
