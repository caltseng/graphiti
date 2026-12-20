import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { useBrowser } from "./harness.mjs";

const open = useBrowser({
  beforeNavigate: (page) => page.route("**/", (route) => route.fulfill({
    contentType: "text/html",
    body: '<!doctype html><title>Group counts</title><link rel="stylesheet" href="/src/network-browser.css"><main></main>',
  })),
});

async function mount(page, { pills = true, readableLabels = true, dense = false, square = false, motion = "off" } = {}) {
  await page.evaluate(async ({ pills, readableLabels, dense, square, motion }) => {
    const { mountNetwork } = await import("/dist/network-browser.js");
    const host = document.querySelector("main");
    window.network?.destroy();
    host.replaceChildren();
    const hub = { id: "hub", role: "center", kind: "relay", label: "Synthetic hub" };
    const bands = Array.from({ length: dense ? 5 : 1 }, (_, i) => ({ id: `ring-${i}`, label: `Ring ${i + 1}` }));
    const threads = Array.from({ length: dense ? 550 : 2 }, (_, i) => ({
      id: `group-${i}`, role: "thread", kind: "channel", label: `Synthetic group ${i + 1}`,
      bandId: bands[i % bands.length].id,
    }));
    const members = Array.from({ length: dense ? 150 : 3 }, (_, i) => ({
      id: `member-${i}`, label: `Synthetic member ${i + 1}`, role: "peer", kind: "relay",
      bandId: bands[i % bands.length].id,
    }));
    const nodes = [hub, ...threads, ...members];
    const edges = nodes.slice(1).map(({ id, role }) => ({
      id: `edge-${id}`, label: "Signal", kind: "signal", role: role === "peer" ? "direct" : "activity",
      source: hub.id, target: id,
    }));
    const result = mountNetwork(host, { nodes, edges, bands, observation: { id: "synthetic" } }, {
      name: "Synthetic connections", nodeShape: square ? "role" : "circle", layout: { nodeRadius: 9, gap: 18 },
      showDetails: false, readableLabels, memberFan: "focus", motion: { level: motion },
      presentNode(node) {
        if (square && node.id === "hub") return { avatarFit: "inset", group: {
          members: [], countPill: { text: "11", accessibleLabel: "11 listed members" },
        } };
        if (node.role !== "thread") return dense && !readableLabels && node.role === "peer" ? { label: node.label } : undefined;
        const optIn = pills && node.id !== "group-1";
        return {
          label: node.label,
          ...(optIn && node.id === "group-0" && { showLabel: false }),
          badges: node.id === "group-0" ? Array.from({ length: 12 }, (_, i) => ({ label: `Source ${i + 1}` })) : [],
          group: {
            members: members.slice(0, 3), countText: "11 listed", showCountCaption: !optIn,
            ...(optIn && { countPill: { text: "11", accessibleLabel: "11 listed members" } }),
          },
        };
      },
    });
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    window.network = result.value;
  }, { pills, readableLabels, dense, square, motion });
}

test("NET-09: group pill follows the rim at fixed size and preserves names for keyboard navigation", async (t) => {
  const page = await open(t, { viewport: { width: 1440, height: 900 } });
  await mount(page);
  const map = page.getByRole("region", { name: /Synthetic connections map/ });
  const pill = map.locator('.gn-count-pill[data-network-count-pill="group-0"]');
  const shape = map.locator('[data-network-node="group-0"] .gn-node-shape');
  const gateway = map.locator(".gn-group-focus");
  await map.focus();
  await map.press("-");
  for (let i = 0; i < 12 && (await shape.boundingBox()).width >= 24; i++) await map.press("-");
  assert.ok((await shape.boundingBox()).width < 24);
  assert.equal(await pill.isVisible(), false);
  assert.equal(await gateway.getAttribute("aria-description"), "11 listed members");

  const clearance = async () => {
    const bounds = await pill.boundingBox();
    const node = await shape.boundingBox();
    assert.ok(bounds, "count pill is visible");
    assert.ok(Math.abs(bounds.x + bounds.width / 2 - node.x - node.width / 2) < 1);
    assert.ok(Math.abs(bounds.y + bounds.height / 2 - node.y - node.height) < 1);
    const obstacles = await map.locator(".gn-icon-badge:visible, .gn-caption:visible").evaluateAll((items) =>
      items.map((item) => item.getBoundingClientRect().toJSON()));
    assert.ok(obstacles.length > 0);
    for (const { x, y, width, height } of obstacles) {
      assert.ok(x + width <= bounds.x || x >= bounds.x + bounds.width || y + height <= bounds.y || y >= bounds.y + bounds.height,
        "badges and captions clear the count pill");
    }
    return [bounds.width, bounds.height];
  };
  await map.press("Home");
  const fit = await clearance();
  await map.press("+");
  assert.deepEqual(await clearance(), fit);
  assert.equal(await pill.locator("svg").getAttribute("viewBox"), "0 0 24 24");
  assert.equal(await pill.evaluate((element) => getComputedStyle(element).pointerEvents), "none");
  assert.equal(await map.locator(".gn-caption").getByText("Synthetic group 1", { exact: true }).count(), 0);
  assert.equal(await map.locator(".gn-caption").getByText("Synthetic group 2", { exact: true }).count(), 1);
  await gateway.focus();
  assert.match(await gateway.getAttribute("aria-label"), /Synthetic group 1/);
  assert.equal(await gateway.getAttribute("aria-description"), "11 listed members");
  assert.equal(await map.locator(".gn-caption-group").getByText("Synthetic group 1", { exact: true }).count(), 0);
  assert.equal(await map.locator(".gn-member").count(), 3);
  await gateway.press("ArrowRight");
  assert.equal(await gateway.getAttribute("aria-description"), "11 listed");

  await mount(page, { readableLabels: false });
  assert.equal(await map.locator('[data-network-node="group-0"] .gn-mark-text:not(.gn-portrait-initials)').count(), 0);
});

test("NET-09: square group pill uses the actual vertical rim and size", async (t) => {
  const page = await open(t, { viewport: { width: 1440, height: 900 } });
  await mount(page, { square: true });
  const map = page.locator(".gn-map");
  const shape = map.locator('[data-network-node="hub"] .gn-node-shape');
  const pill = map.locator('.gn-count-pill[data-network-count-pill="hub"]');
  assert.equal(await shape.evaluate((element) => element.localName), "rect");
  await map.press("+");
  const square = await shape.boundingBox();
  const count = await pill.boundingBox();
  assert.ok(count && Math.abs(count.y + count.height / 2 - square.y - square.height) < 1);
  for (let i = 0; i < 12 && (await shape.boundingBox()).height >= 24; i++) await map.press("-");
  assert.ok((await shape.boundingBox()).height < 24);
  assert.equal(await pill.isVisible(), false);
});

test("NET-09: focus glide never paints a detached count and preserves its keyboard description", async (t) => {
  const page = await open(t, { viewport: { width: 1440, height: 900 }, reducedMotion: "no-preference" });
  await mount(page, { motion: "full" });
  const map = page.locator(".gn-map");
  const pill = map.locator('.gn-count-pill[data-network-count-pill="group-0"]');
  const gateway = map.locator(".gn-group-focus");
  await map.press("+");
  await map.press("+");
  await pill.waitFor({ state: "visible" });
  const during = await gateway.evaluate((button) => {
    button.focus();
    const map = button.closest(".gn-map");
    const animation = map.querySelector(".gn-display-glide").getAnimations()[0];
    if (!animation) throw new Error("Expected the focus transform to glide");
    animation.pause();
    animation.currentTime = 120;
    const pill = map.querySelector('.gn-count-pill[data-network-count-pill="group-0"]');
    const result = [getComputedStyle(pill).visibility, button.getAttribute("aria-description")];
    animation.finish();
    return result;
  });
  assert.deepEqual(during, ["hidden", "11 listed members"]);
  await pill.waitFor({ state: "visible" });
  const shape = await map.locator('[data-network-node="group-0"] .gn-node-shape').boundingBox();
  const count = await pill.boundingBox();
  assert.ok(Math.abs(count.y + count.height / 2 - shape.y - shape.height) < 1);
});

async function zoomGroup(map, steps = 4) {
  const node = map.locator('[data-network-node="group-0"] .gn-node-shape');
  const { x, y, width, height } = await node.boundingBox();
  for (let i = 0; i < steps; i++) {
    await map.dispatchEvent("wheel", { clientX: x + width / 2, clientY: y + height / 2, deltaY: -240, cancelable: true });
  }
}

test("NET-09: dense group pills clear scalar SVG captions", async (t) => {
  const page = await open(t, { viewport: { width: 1440, height: 900 } });
  await mount(page, { dense: true, readableLabels: false });
  const map = page.locator(".gn-map");
  await zoomGroup(map, 3);
  const geometry = await map.evaluate((element) => {
    const captions = [...element.querySelectorAll(".gn-mark-text:not(.gn-portrait-initials), .gn-label")]
      .filter((caption) => caption.textContent && getComputedStyle(caption).visibility === "visible")
      .map((caption) => caption.getBoundingClientRect());
    const pills = [...element.querySelectorAll(".gn-count-pill:not([hidden])")];
    const overlaps = pills.flatMap((pill) => {
      const box = pill.getBoundingClientRect();
      return captions.some((caption) => caption.left < box.right && caption.right > box.left &&
        caption.top < box.bottom && caption.bottom > box.top) ? [pill.dataset.networkCountPill] : [];
    });
    return { captions: captions.length, pills: pills.length, overlaps };
  });
  assert.ok(geometry.captions > 0 && geometry.pills > 0, "both captions and unobstructed pills remain visible");
  assert.deepEqual(geometry.overlaps, []);
});

for (const [name, viewport, deviceScaleFactor] of [
  ["desktop", { width: 1440, height: 900 }, 1],
  ["scaled", { width: 1227, height: 870 }, 1.5],
  ["phone", { width: 390, height: 844 }, 1],
]) {
  test(`NET-09: unobstructed two-digit group pill at ${name} Fit on a small mark`, async (t) => {
    const page = await open(t, { viewport, deviceScaleFactor });
    await page.addStyleTag({ content: ".gn-map { height: 280px; }" });
    await mount(page);
    await page.getByRole("button", { name: "Fit map" }).click();
    const map = page.locator(".gn-map");
    const node = await map.locator('[data-network-node="group-0"] .gn-node-shape').boundingBox();
    const pill = map.locator('.gn-count-pill[data-network-count-pill="group-0"]');
    const dir = process.env.GRAPHITI_COUNT_PILL_CAPTURES;
    if (dir) await page.screenshot({ path: join(dir, `${name}-small-fit.png`) });
    assert.ok(node.width >= 24 && node.width < 30, `expected a small Fit mark, got ${node.width}px`);
    const count = await pill.boundingBox();
    assert.ok(count, "unobstructed two-digit count is visible at Fit");
    assert.equal(await pill.textContent(), "11");
    assert.ok(count.width > node.width + 8, "fixture exceeds the former width gate");
    assert.ok(Math.abs(count.x + count.width / 2 - node.x - node.width / 2) < 1);
    assert.ok(Math.abs(count.y + count.height / 2 - node.y - node.height) < 1);
  });

  test(`NET-09: dense group pill ${name} fit and detail`, async (t) => {
    const page = await open(t, { viewport, deviceScaleFactor });
    const map = page.getByRole("region", { name: /Synthetic connections map/ });
    const dir = process.env.GRAPHITI_COUNT_PILL_CAPTURES;
    const capture = (id) => dir && page.screenshot({ path: join(dir, `${name}-${id}.png`) });
    await mount(page, { dense: true });
    const visiblePills = map.locator(".gn-count-pill:visible");
    assert.equal(await visiblePills.count(), 0, "Fit suppresses pills on dense, small nodes");
    await capture("fit");
    await zoomGroup(map);
    assert.ok(await visiblePills.count() > 0, "Detail shows counts where marks can accommodate them");
    await capture("detail");
    if (dir) {
      await mount(page, { pills: false, dense: true });
      await capture("before-fit");
      await zoomGroup(map);
      await capture("before-detail");
    }
  });
}
