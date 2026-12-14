import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { test } from "node:test";
import { chromium } from "playwright";
import { renderReport } from "../static-report.mjs";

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
    assert.equal(await page.locator("section ul").count(), 3);
    assert.equal(await page.getByRole("combobox").count(), 0);
    assert.ok(await page.getByText("East relay: date not supplied.").isVisible());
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
    assert.equal(await section.locator('[data-graphiti-mark][opacity="0.25"]').count(), 2);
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
