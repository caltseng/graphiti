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
