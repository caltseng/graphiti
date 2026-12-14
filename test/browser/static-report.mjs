import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { test } from "node:test";
import { chromium } from "playwright";
import { renderReport, renderSampleNetwork } from "../static-report.mjs";

function classicReport() {
  const bundle = readFileSync(new URL(import.meta.resolve("graphiti/static-classic.js")), "utf8");
  const host = `document.querySelector("button").addEventListener("click", () => {
    const result = GraphitiStatic.layoutNetwork({
      observation: { id: "sample" },
      bands: [{ id: "active", label: "Active" }],
      nodes: [
        { id: "center", kind: "station", role: "center", label: "Desk" },
        { id: "peer", kind: "station", role: "peer", bandId: "active", label: "New <relay>" },
      ],
      edges: [],
    }, { nodeRadius: 8, gap: 20 });
    if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
    document.querySelector("main").innerHTML = GraphitiStatic.renderNetworkSvg(result.value, "Updated network");
  });`;
  const hashes = [bundle, host].map((source) => `'sha256-${createHash("sha256").update(source, "utf8").digest("base64")}'`);
  return {
    csp: `default-src 'none'; script-src ${hashes.join(" ")}; style-src 'none'; base-uri 'none'`,
    html: `<!doctype html><meta charset="utf-8"><button>Update network</button><main></main>` +
      `<script>${bundle}</script><script>${host}</script>`,
  };
}

test("static charts work without script and enhance independently under strict hash CSP", async (t) => {
  const label = '<img src="/unexpected" onerror="alert(1)"> & demo';
  const requested = [];
  const server = createServer((request, response) => {
    requested.push(request.url);
    const { csp, html } = request.url === "/classic" ? classicReport()
      : renderReport(label, { enhance: request.url !== "/static" });
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": csp }).end(html);
  }).listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  await once(server, "listening");
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.addInitScript(() => {
      window.violations = [];
      document.addEventListener("securitypolicyviolation", (event) => window.violations.push(event.violatedDirective));
    });
    await page.goto(`${origin}/static`);
    assert.equal(await page.getByRole("img").count(), 3);
    assert.equal(await page.locator("svg a, svg [tabindex]").count(), 0);
    assert.equal(await page.locator("section ul").count(), 3);
    assert.equal(await page.getByRole("combobox").count(), 0);
    assert.ok(await page.getByText("East relay: date not supplied.").isVisible());

    const network = page.getByRole("img", { name: "Signal network" });
    const relay = network.locator(".relay");
    assert.equal(await relay.getAttribute("data-station-name"), label);
    assert.equal(await relay.locator('[data-graphiti-node-text="label"]').textContent(), label);
    assert.equal(await relay.locator('[data-graphiti-node-text="caption"]').textContent(), "Synthetic ledger");
    assert.equal(await relay.locator('[data-graphiti-badge="top-right"]').textContent(), "5");
    assert.equal(await relay.locator('[data-graphiti-badge="bottom-left"]').textContent(), "N");
    const activity = network.locator(".edge-activity");
    const membership = network.locator('.edge-membership[data-tie="membership"]');
    assert.equal(await activity.locator("path").count(), 2);
    assert.equal(await membership.locator("path").count(), 1);
    const activityDash = await activity.locator("path").first().getAttribute("stroke-dasharray");
    const membershipDash = await membership.locator("path").getAttribute("stroke-dasharray");
    assert.ok(activityDash && membershipDash && activityDash !== membershipDash);
    assert.equal(await network.locator('[data-graphiti-ring-caption="thread"]').textContent(), "Threads");
    assert.equal(await network.locator('[data-graphiti-ring-caption="band"]').count(), 1);
    await network.scrollIntoViewIfNeeded();
    const visual = await network.evaluate(async (svg) => {
      const image = svg.querySelector(".relay image");
      const decoded = new Image();
      decoded.src = image.getAttribute("href");
      await decoded.decode();
      const hitImage = (x, y) => {
        const point = new DOMPoint(x, y).matrixTransform(image.getScreenCTM());
        return document.elementFromPoint(point.x, point.y) === image;
      };
      const nodes = Array.from(svg.querySelectorAll("[data-graphiti-mark] > g > *"), (mark) => mark.getBoundingClientRect());
      const captions = Array.from(svg.querySelectorAll("[data-graphiti-ring-caption]"));
      const { x, y, width, height } = svg.viewBox.baseVal;
      return {
        insideImage: hitImage(0, 0),
        clippedCorner: !hitImage(image.x.baseVal.value * 0.9, image.y.baseVal.value * 0.9),
        captionsFit: captions.every((caption) => {
          const bounds = caption.getBBox();
          return bounds.x >= x && bounds.y >= y && bounds.x + bounds.width <= x + width && bounds.y + bounds.height <= y + height;
        }),
        captionsClear: captions.every((caption) => {
          const box = caption.getBoundingClientRect();
          return nodes.every((node) => box.right <= node.left || box.left >= node.right ||
            box.bottom <= node.top || box.top >= node.bottom);
        }),
      };
    });
    assert.deepEqual(visual, { insideImage: true, clippedCorner: true, captionsFit: true, captionsClear: true });

    const timeline = page.getByRole("img", { name: "Station timeline" });
    const clipping = await timeline.evaluate((svg) => {
      const { width, height } = svg.viewBox.baseVal;
      svg.setAttribute("width", String(width + 240));
      svg.setAttribute("height", String(height));
      svg.scrollIntoView({ block: "center", inline: "nearest" });
      const dot = Array.from(svg.querySelectorAll("[data-graphiti-mark]"))
        .find((mark) => JSON.parse(mark.getAttribute("data-graphiti-mark"))[1] === "before-view")
        .querySelector("circle");
      const x = dot.cx.baseVal.value;
      const screen = new DOMPoint(x, dot.cy.baseVal.value).matrixTransform(svg.getScreenCTM());
      const left = svg.getBoundingClientRect().left;
      const drawing = dot.closest("[clip-path]");
      const clip = drawing.getAttribute("clip-path");
      const clipped = document.elementFromPoint(screen.x, screen.y) !== dot;
      drawing.removeAttribute("clip-path");
      const wouldPaint = document.elementFromPoint(screen.x, screen.y) === dot;
      drawing.setAttribute("clip-path", clip);
      return { x, inGutter: screen.x > left && screen.y > 0 && screen.y < innerHeight, clipped, wouldPaint };
    });
    assert.ok(clipping.x < 0 && clipping.inGutter, JSON.stringify(clipping));
    assert.ok(clipping.clipped && clipping.wouldPaint, JSON.stringify(clipping));

    await page.goto(`${origin}/enhanced`);
    assert.equal(await page.getByRole("combobox").count(), 3);
    const picker = page.getByRole("combobox", { name: "Highlight Signal network" });
    await picker.selectOption({ label });
    const section = page.locator("section").first();
    const active = section.locator("[data-graphiti-mark]").filter({ has: page.locator("title").filter({ hasText: "peer:" }) });
    assert.equal(await section.locator('[data-graphiti-mark][opacity="0.25"]').count(), 5);
    assert.equal(await active.getAttribute("data-graphiti-mark"), await picker.inputValue());
    assert.equal(await active.getAttribute("opacity"), null);
    assert.equal(await page.locator("section").nth(1).locator("[opacity]").count(), 0);
    assert.equal(await page.locator("section").nth(2).locator("[opacity]").count(), 0);
    await picker.selectOption("");
    assert.equal(await page.locator("[data-graphiti-mark][opacity]").count(), 0);
    assert.equal(await page.locator("img").count(), 0);
    assert.deepEqual(await page.evaluate(() => window.violations), []);
    assert.deepEqual(requested.filter((url) => url !== "/favicon.ico"), ["/static", "/enhanced"]);

    await t.test("the classic bundle lays out and redraws a network under exact script hashes", async () => {
      await page.goto(`${origin}/classic`);
      assert.equal(await page.locator("main svg").count(), 0);
      await page.getByRole("button", { name: "Update network" }).click();
      const network = page.getByRole("img", { name: "Updated network" });
      await network.waitFor();
      assert.equal(await network.locator("[data-graphiti-mark]").count(), 2);
      assert.ok((await network.locator("title").allTextContents()).includes("peer: New <relay>"));
      assert.equal(await network.locator("relay").count(), 0);
      assert.deepEqual(await page.evaluate(() => window.violations), []);
      assert.deepEqual(requested.filter((url) => url !== "/favicon.ico"), ["/static", "/enhanced", "/classic"]);
    });
  } finally {
    await browser.close();
  }
});

test("NET-H: static network links expose names and paint keyboard focus in stable tab order", async (t) => {
  const label = 'North <relay> & "beacon"';
  const svg = renderSampleNetwork(label, {
    interactive: { hrefForMark: ({ id }) => id.includes("\uFFFE") ? "#relay" : `#${encodeURIComponent(id)}` },
    node: ({ role }) => role === "peer" ? { className: "relay", dataAttributes: { "data-station-name": label } } : undefined,
  });
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  const url = "http://graphiti.test/";
  await page.route(url, (route) => route.fulfill({
    contentType: "text/html",
    headers: { "Content-Security-Policy": "default-src 'none'; script-src 'none'; style-src 'none'" },
    body: `<!doctype html><meta charset="utf-8"><p><a href="#before">Before</a></p><div>${svg}</div>` +
      `<p><a href="#after">After</a></p><p id="relay">Relay details</p>`,
  }));
  await page.goto(url);
  const map = page.getByRole("group", { name: "Signal network" });
  await map.evaluate((svg) => {
    svg.setAttribute("width", "320");
    svg.setAttribute("height", "240");
  });
  const names = [
    "activity: Signal logged (Signal desk to Relay roundtable)",
    `membership: Roster entry (${label} to Relay roundtable)`,
    `direct: Signal sent (Signal desk to ${label})`,
    "center: Signal desk", `peer: ${label}`, "thread: Relay roundtable",
  ];
  assert.equal(await map.getByRole("link").count(), names.length);
  const relay = map.getByRole("link", { name: `peer: ${label}`, exact: true });
  assert.equal(await relay.getAttribute("class"), "relay");
  assert.equal(await relay.getAttribute("data-station-name"), label);
  assert.equal(await page.getByRole("img").count(), 0);
  const resting = await map.screenshot();
  await page.keyboard.press("Tab");
  assert.ok(await page.getByRole("link", { name: "Before" }).evaluate((link) => link === document.activeElement));
  let previous = resting;
  for (const name of names) {
    const link = map.getByRole("link", { name, exact: true });
    await page.keyboard.press("Tab");
    assert.ok(await link.evaluate((element) => element === document.activeElement && element.matches(":focus-visible")), name);
    const focused = await map.screenshot();
    assert.ok(!focused.equals(resting) && !focused.equals(previous), `Focus did not visibly move to ${name}`);
    previous = focused;
  }
  await page.keyboard.press("Tab");
  assert.ok(await page.getByRole("link", { name: "After" }).evaluate((link) => link === document.activeElement));
  const after = await map.screenshot();
  if (!after.equals(resting)) {
    const diff = await page.evaluate(async (images) => {
      const bitmaps = await Promise.all(images.map((image) =>
        createImageBitmap(new Blob([Uint8Array.from(atob(image), (char) => char.charCodeAt(0))], { type: "image/png" }))));
      const dimensions = bitmaps.map(({ width, height }) => ({ width, height }));
      const [{ width, height }] = dimensions;
      const ctx = new OffscreenCanvas(width, height).getContext("2d", { willReadFrequently: true });
      const pixels = bitmaps.map((bitmap) => {
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(bitmap, 0, 0);
        return ctx.getImageData(0, 0, width, height).data;
      });
      let changed = 0;
      const bounds = [width, height, -1, -1];
      const examples = [];
      for (let i = 0; i < pixels[0].length; i += 4) {
        const from = Array.from(pixels[0].subarray(i, i + 4));
        const to = Array.from(pixels[1].subarray(i, i + 4));
        if (from.every((value, j) => value === to[j])) continue;
        const x = (i / 4) % width;
        const y = Math.floor(i / 4 / width);
        changed++;
        bounds[0] = Math.min(bounds[0], x);
        bounds[1] = Math.min(bounds[1], y);
        bounds[2] = Math.max(bounds[2], x);
        bounds[3] = Math.max(bounds[3], y);
        if (examples.length < 5) examples.push({ x, y, from, to });
      }
      return { dimensions, changed, bounds, examples };
    }, [resting.toString("base64"), after.toString("base64")]);
    assert.fail(`The SVG retained a visual focus indicator: ${JSON.stringify(diff)}`);
  }
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Enter");
  await page.waitForURL(`${url}#relay`);
});
