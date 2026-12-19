import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { node, packedConsumer } from "../packed-consumer.mjs";
import { useBrowser } from "./harness.mjs";

// NET-09 icon badges: one source, several sources, invalid and missing icons, a group member and old scalar badges.
// Serialized into the separately hashed host script of the offline page.
function badgeDashboard({ api = window.badgeAPI, hostId } = {}) {
  const root = hostId ? document.getElementById(hostId) : document.querySelector("main");
  const solid = (color, size = 16) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const paint = canvas.getContext("2d");
    paint.fillStyle = color;
    paint.fillRect(0, 0, size, size);
    return canvas.toDataURL();
  };
  const red = { label: "Red source", icon: solid("#d0312d") };
  const blue = { label: "Blue source", icon: solid("#1f5fbf") };
  const green = { label: "Green source", icon: solid("#2a8a3a") };
  const portrait = solid("#7a3fa0", 40);
  const bands = [{ id: "inner", label: "Inner" }];
  const center = { id: "hub", kind: "station", role: "center", label: "Hub" };
  const peers = ["one", "two", "invalid", "missing", "legacy", "plain", "many"].map((id) => ({
    id, kind: "station", role: "peer", bandId: "inner", label: `Peer ${id}`,
  }));
  const relay = { id: "relay", kind: "relay", role: "thread", label: "Relay" };
  const nodes = [center, ...peers, relay];
  const edges = nodes.slice(1).map(({ id }) => ({
    id: `link-${id}`, label: `Signal ${id}`, kind: "signal",
    role: id === "relay" ? "activity" : "direct", source: center.id, target: id,
  }));
  const snapshot = { observation: { id: "synthetic", revision: 1 }, bands, nodes, edges };
  const styles = {
    one: { badges: [red] },
    hub: { avatarFit: "cover", initials: "MF" },
    two: { avatar: portrait, avatarFit: "cover", initials: "AB", badge: "R", badges: [red, blue] },
    invalid: { avatarFit: "cover", initials: "B+N",
      badges: [{ label: "Broken source", text: "Xy", icon: "https://invalid.example/icon.png" }] },
    missing: { avatar: "data:image/png;base64,AAAA", avatarFit: "cover", initials: "?",
      badges: [{ label: "signal source" }, { label: "" }, null] },
    legacy: { badge: "<S>" },
    plain: { avatarFit: "cover" },
    many: { badges: Array.from({ length: 12 }, (_, i) => ({ label: `Source ${i + 1}`, text: String(i + 1) })) },
    relay: { group: { countText: "3 members", members: [
      { id: "m-multi", label: "Kit Mora", avatar: portrait, badge: "two", badges: [blue, green] },
      { id: "m-legacy", label: "Lee Neri", badge: "<B>" },
      { id: "m-fallback", label: "Jules Soto", badges: [{ label: "Corrupt source", icon: "data:image/png;base64,AAAA" }] },
    ] } },
  };
  const result = api.mountNetwork(root, snapshot, {
    name: "Badge dashboard", layout: { nodeRadius: 9, gap: 18 }, showDetails: false, motion: { level: "off" },
    readableLabels: true, nodeShape: "circle",
    presentNode: (record) => styles[record.id],
  });
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  window.badges = { handle: result.value, colors: { red: [208, 49, 45], blue: [31, 95, 191], green: [42, 138, 58],
    portrait: [122, 63, 160] } };
}

function writeDashboard(consumer, name, script) {
  const file = join(consumer, name);
  node(["-e", `
    const { createHash } = require("node:crypto");
    const { readFileSync, writeFileSync } = require("node:fs");
    const read = (name) => readFileSync(require.resolve(name), "utf8");
    const bundle = read("graphiti/network-browser-classic.js");
    const css = read("graphiti/network-inline.css");
    const host = ${JSON.stringify(script.replace(/\r\n?/g, "\n"))};
    const hash = (text) => "'sha256-" + createHash("sha256").update(text).digest("base64") + "'";
    writeFileSync(process.argv[1], '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">'
      + '<meta http-equiv="Content-Security-Policy" content="default-src \\'none\\'; script-src ' + hash(bundle) + ' ' + hash(host)
      + '; style-src ' + hash(css) + '; img-src data:"><style>' + css + '</style><title>Badges</title>'
      + '<main></main><script>' + bundle + '</script><script>' + host + '</script>');
  `, file], consumer);
  return file;
}

async function pixels(page, points) {
  const screenshot = await page.screenshot({ scale: "css" });
  return page.evaluate(async ([encoded, points]) => {
    const image = new Image();
    image.src = `data:image/png;base64,${encoded}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const paint = canvas.getContext("2d");
    paint.drawImage(image, 0, 0);
    return points.map(({ x, y }) => Array.from(paint.getImageData(Math.round(x), Math.round(y), 1, 1).data).slice(0, 3));
  }, [screenshot.toString("base64"), points]);
}

const centerOf = ({ x, y, width, height }) => ({ x: x + width / 2, y: y + height / 2 });
const overlaps = (a, b) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;

// Returns a summary compared across the classic and ESM entries.
async function checkBadges(page, map) {
  const { colors } = await page.evaluate(() => window.badges);
  const chips = (scope) => scope.locator(".gn-icon-badge");
  const nodeChips = (id) => map.locator(`.gn-node-badges > [data-network-badges="${id}"]`);
  await map.locator(".gn-node-badges [data-network-badge-loaded]").nth(2).waitFor();
  assert.equal(await map.locator(".gn-node-badges > .gn-icon-badges:not([hidden])").count(), 5);

  const mark = (id) => map.locator(`[data-network-node="${id}"]`);
  await mark("missing").locator("image.gn-avatar").waitFor({ state: "detached" });
  for (const [id, expected] of [["hub", "MF"], ["invalid", "B+N"], ["missing", "?"], ["plain", "PP"]]) {
    const glyph = mark(id).locator("text.gn-portrait-initials");
    await glyph.waitFor();
    assert.equal(await glyph.textContent(), expected, id);
  }
  await mark("two").locator("[data-network-avatar-loaded]").waitFor();
  assert.equal(await mark("two").locator("text.gn-portrait-initials").count(), 0);

  // A long list fills at most one turn; the rest stays in the accessible name.
  const many = chips(nodeChips("many"));
  assert.equal(await many.count(), 12);
  const painted = await many.evaluateAll((list) => list.filter((chip) => !chip.hidden).map((chip) => chip.textContent));
  assert.ok(painted.length >= 5 && painted.length < 12, String(painted));
  assert.deepEqual(painted, painted.map((_, i) => String(i + 1)));

  // Deterministic host order runs clockwise from the top-right rim and stays outside the portrait center.
  const node = map.locator('[data-network-node="two"] .gn-node-shape');
  const nodeBox = await node.boundingBox();
  const nodeCenter = centerOf(nodeBox);
  const two = chips(nodeChips("two"));
  assert.deepEqual(await two.evaluateAll((list) => list.map((chip) => chip.dataset.networkBadge)), ["0", "1"]);
  const boxes = await Promise.all([0, 1].map((i) => two.nth(i).boundingBox()));
  for (const box of boxes) {
    assert.ok(box.width >= 14 && box.width <= 20, JSON.stringify(box));
    const c = centerOf(box);
    assert.ok(c.x > nodeCenter.x, "badges sit on the right rim");
    assert.ok(Math.hypot(c.x - nodeCenter.x, c.y - nodeCenter.y) >= nodeBox.width / 2, "badge centers stay off the portrait");
  }
  assert.ok(centerOf(boxes[0]).y < centerOf(boxes[1]).y);
  assert.ok(Math.hypot(centerOf(boxes[0]).x - centerOf(boxes[1]).x, centerOf(boxes[0]).y - centerOf(boxes[1]).y) >= boxes[0].width,
    "chips are distinct circles");
  const one = (await chips(nodeChips("one")).boundingBox());
  assert.deepEqual(await pixels(page, [centerOf(one), ...boxes.map(centerOf), nodeCenter]),
    [colors.red, colors.red, colors.blue, colors.portrait]);
  assert.equal(await map.locator('[data-network-node="two"] .gn-mark-text').count(), 0, "icons replace the painted scalar badge");

  // Missing and invalid icons fall back to visible text glyphs without requesting anything.
  assert.equal(await chips(nodeChips("invalid")).locator("img").count(), 0);
  assert.equal(await chips(nodeChips("invalid")).textContent(), "Xy");
  assert.equal(await chips(nodeChips("missing")).count(), 1);
  assert.equal(await chips(nodeChips("missing")).textContent(), "S");

  // Scalar text badges keep their existing paint.
  assert.equal(await map.locator('[data-network-node="legacy"] .gn-mark-text').textContent(), "<S>");

  // Badges never take hits from marks and never sit under captions.
  const hit = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest(".gn-icon-badge") ?? null, centerOf(boxes[0]));
  assert.equal(hit, null);
  const captions = await map.locator(".gn-caption:visible").evaluateAll((list) => list.map((e) => e.getBoundingClientRect().toJSON()));
  const allChips = await map.locator(".gn-node-badges .gn-icon-badge:visible").evaluateAll((list) =>
    list.map((e) => e.getBoundingClientRect().toJSON()));
  assert.ok(captions.length >= 3);
  for (const caption of captions) for (const chip of allChips) assert.ok(!overlaps(caption, chip), JSON.stringify({ caption, chip }));

  // Full names reach the picker.
  const options = await page.getByLabel("Find a node or relationship").locator("option").evaluateAll((list) =>
    list.map(({ label }) => label).filter((label) => /^Peer (one|two|invalid|missing|legacy) /.test(label)).sort());

  // Expanded members show the same icons with full accessible names.
  await map.locator('[data-network-node="relay"]').hover();
  const multi = map.getByRole("button", { name: "Kit Mora [m-multi], two, Blue source, Green source" });
  await multi.waitFor();
  await multi.locator(".gn-icon-badge[data-network-badge-loaded]").nth(1).waitFor();
  assert.equal(await multi.locator(".gn-member-badge").count(), 0);
  await multi.locator(".gn-member-face img:not([hidden])").waitFor();
  const memberBox = await multi.boundingBox();
  const memberChips = await Promise.all([0, 1].map((i) => multi.locator(".gn-icon-badge").nth(i).boundingBox()));
  for (const box of memberChips) assert.equal(Math.round(box.width), 16);
  assert.ok(centerOf(memberChips[0]).y < centerOf(memberChips[1]).y);
  assert.deepEqual(await pixels(page, [...memberChips.map(centerOf), centerOf(memberBox)]),
    [colors.blue, colors.green, colors.portrait]);
  const legacyMember = map.getByRole("button", { name: "Lee Neri [m-legacy], <B>" });
  assert.equal(await legacyMember.locator(".gn-member-badge").textContent(), "<B>");
  const fallback = map.getByRole("button", { name: "Jules Soto [m-fallback], Corrupt source" });
  await fallback.locator(".gn-icon-badge img").waitFor({ state: "detached" });
  assert.equal(await fallback.locator(".gn-icon-badge").textContent(), "C");
  const memberHit = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest(".gn-icon-badge") ?? null,
    centerOf(memberChips[1]));
  assert.equal(memberHit, null);
  await multi.click();
  assert.equal((await page.evaluate(() => window.badges.handle.getState())).selection, null);
  await page.mouse.move(0, 0);

  // Detail scale keeps chips readable and painted.
  await map.focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press("+");
  const zoomed = await chips(nodeChips("two")).nth(1).boundingBox();
  assert.ok(zoomed.width >= 14 && zoomed.width <= 20);
  assert.deepEqual(await pixels(page, [centerOf(zoomed)]), [colors.blue]);
  return { options, names: await map.locator(".gn-member").evaluateAll((list) => list.map((e) => e.getAttribute("aria-label"))) };
}

const open = useBrowser({ launchOptions: { args: ["--disable-features=SyntheticPointerActions"] } });
let esm;

test("NET-09: ESM icon badges paint on nodes and expanded members", async (t) => {
  const page = await open(t);
  await page.evaluate(async () => {
    window.badgeAPI = await import("/dist/network-browser.js");
    const root = document.createElement("div");
    root.id = "badges-esm";
    document.body.replaceChildren(root);
  });
  await page.evaluate(badgeDashboard, { hostId: "badges-esm" });
  esm = await checkBadges(page, page.locator("#badges-esm .gn-map"));
  assert.deepEqual(esm.options, [
    "Peer invalid [invalid] - Inner; Broken source",
    "Peer legacy [legacy] - Inner",
    "Peer missing [missing] - Inner; signal source",
    "Peer one [one] - Inner; Red source",
    "Peer two [two] - Inner; Red source, Blue source",
  ]);
});

test("NET-J: installed classic icon badges match ESM offline under exact hashes", async (t) => {
  const { consumer, cleanup } = packedConsumer(process.env.GRAPHITI_SMOKE_TARBALL);
  t.after(cleanup);
  const file = writeDashboard(consumer, "badges.html", `(${badgeDashboard})({api:GraphitiNetwork});`);
  const browser = await chromium.launch({ args: ["--disable-features=SyntheticPointerActions"] });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, offline: true });
  t.after(() => context.close());
  const page = await context.newPage();
  const requests = [], errors = [];
  page.on("request", (request) => requests.push(request.url()));
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    window.violations = [];
    document.addEventListener("securitypolicyviolation", ({ effectiveDirective, blockedURI }) =>
      window.violations.push([effectiveDirective, blockedURI]));
  });
  const url = pathToFileURL(file).href;
  await page.goto(url);
  const classic = await checkBadges(page, page.getByRole("region", { name: /Badge dashboard map/ }));
  if (esm) assert.deepEqual(classic, esm);
  assert.deepEqual(errors, []);
  assert.deepEqual(await page.evaluate(() => window.violations), []);
  assert.deepEqual(requests.filter((request) => !request.startsWith("data:")), [url]);
});
