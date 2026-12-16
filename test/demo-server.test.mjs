import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { get } from "node:http";
import { test } from "node:test";
import { createDemoServer } from "../demo/server.mjs";

test("the demo serves new dist modules and rejects paths outside its asset routes", async (t) => {
  const dist = new URL("../dist/", import.meta.url);
  const name = `demo-server-${randomUUID()}.js`;
  const fixture = new URL(name, dist);
  const source = "export const fixture = true;\n";
  await mkdir(dist, { recursive: true });
  await writeFile(fixture, source, { flag: "wx" });
  t.after(() => unlink(fixture));

  const server = createDemoServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  const module = await fetch(`${base}/dist/${name}`);
  assert.equal(module.status, 200);
  assert.equal(module.headers.get("content-type"), "text/javascript; charset=utf-8");
  assert.equal(module.headers.get("x-content-type-options"), "nosniff");
  assert.equal(await module.text(), source);

  for (const path of ["/", "/globe", "/demo/gallery.mjs", "/src/globe-browser.css", "/docs/brand/graphiti-mark.svg"]) {
    const response = await fetch(`${base}${path}`);
    assert.equal(response.status, 200, path);
    await response.body.cancel();
  }

  for (const path of [`/dist/../dist/${name}`, `/dist/%2e%2e/dist/${name}`, "/package.json", `/dist/missing-${name}`]) {
    // Send the original target without the client's URL normalization.
    const status = await new Promise((resolve, reject) => {
      get({ host: "127.0.0.1", port, path }, (response) => {
        response.resume();
        resolve(response.statusCode);
      }).on("error", reject);
    });
    assert.equal(status, 404, path);
  }
});
