import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { test } from "node:test";
import { chromium } from "playwright";
import { renderReport } from "../static-report.mjs";

test("static charts work without script and enhance independently under strict hash CSP", async (t) => {
  const label = '<img src="/unexpected" onerror="alert(1)"> & demo';
  const requested = [];
  const server = createServer((request, response) => {
    requested.push(request.url);
    const { csp, html } = renderReport(label, { enhance: request.url !== "/static" });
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
  } finally {
    await browser.close();
  }
});
