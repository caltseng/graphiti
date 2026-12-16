import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { after, before } from "node:test";
import { chromium } from "playwright";
import { createDemoServer } from "../../demo/server.mjs";

export function useBrowser({
  serve = true,
  requestListener,
  path = "/",
  launchOptions,
  pageOptions,
  beforeNavigate: prepare,
  ready,
  checkResponses = false,
} = {}) {
  let browser, server, origin;
  before(async () => {
    if (serve) {
      server = requestListener ? createServer(requestListener) : createDemoServer();
      server.listen(0, "127.0.0.1");
      await once(server, "listening");
      origin = `http://127.0.0.1:${server.address().port}`;
    }
    browser = await chromium.launch(launchOptions);
  });
  after(async () => {
    try {
      await browser?.close();
    } finally {
      if (server?.listening) await new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
    }
  });

  return async function openPage(t, options, { url = path, beforeNavigate = prepare, launch } = {}) {
    const instance = launch ? await chromium.launch({ ...launchOptions, ...launch }) : browser;
    const errors = [];
    let page;
    t.after(async () => {
      try {
        await page?.context().close();
      } finally {
        if (launch) await instance.close();
      }
      assert.deepEqual(errors, [], "Unexpected browser errors");
    });
    page = await instance.newPage({
      baseURL: origin,
      viewport: { width: 1280, height: 900 },
      reducedMotion: "reduce",
      ...pageOptions,
      ...options,
    });
    page.on("pageerror", (error) => errors.push(error.message));
    if (checkResponses) page.on("response", (response) => {
      if (!response.ok()) errors.push(`${response.status()} ${response.url()}`);
    });
    await beforeNavigate?.(page);
    await page.goto(url);
    await ready?.(page);
    return page;
  };
}
