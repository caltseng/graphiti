// Renders the timeline design mocks with a locally installed Chrome over the DevTools protocol.
// Design reference only: it has no package dependencies and nothing under src/ may import it.
// Usage (repository root): node --experimental-websocket docs/design/mocks/timeline/mock-shoot.mjs [cases.json] [name...]
// Set GRAPHITI_CHROME to the browser executable when it is not in a standard location.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

if (typeof WebSocket === "undefined") {
  console.error("This script needs a global WebSocket: use Node 22+ or run Node 20 with --experimental-websocket.");
  process.exit(1);
}

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../../../..");
const [casesArg, ...only] = process.argv.slice(2);
const cases = JSON.parse(await readFile(casesArg ? resolve(casesArg) : join(here, "cases.json"), "utf8"))
  .filter(([name]) => only.length === 0 || only.includes(name));

const chromePath = process.env.GRAPHITI_CHROME ?? [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].find((path) => existsSync(path));
if (!chromePath) {
  console.error("Chrome not found; set GRAPHITI_CHROME to its executable.");
  process.exit(1);
}

const types = { ".html": "text/html", ".mjs": "text/javascript", ".js": "text/javascript", ".json": "application/json" };
const server = createServer(async (req, res) => {
  const path = resolve(root, "." + decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (relative(root, path).startsWith("..") || !path.startsWith(root + sep)) { res.writeHead(403); res.end(); return; }
  try {
    const body = await readFile(path);
    res.writeHead(200, { "content-type": types[extname(path)] ?? "application/octet-stream" });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
const page = `http://127.0.0.1:${server.address().port}/${relative(root, here).split(sep).join("/")}/mocks.html`;

const profile = await mkdtemp(join(tmpdir(), "graphiti-mocks-"));
const chrome = spawn(chromePath, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`,
  "--hide-scrollbars", "--no-first-run", "--no-default-browser-check", "--force-color-profile=srgb", "about:blank"],
  { stdio: "ignore" });
let port;
for (let i = 0; i < 100 && !port; i++) {
  await new Promise((r) => setTimeout(r, 100));
  port = (await readFile(join(profile, "DevToolsActivePort"), "utf8").catch(() => "")).split("\n")[0];
}
if (!port) throw new Error("Chrome did not open a DevTools port");

const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const socket = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
await new Promise((open, fail) => { socket.onopen = open; socket.onerror = fail; });
let nextId = 0;
const pending = new Map();
const errors = [];
socket.onmessage = ({ data }) => {
  const msg = JSON.parse(data);
  if (msg.id && pending.has(msg.id)) {
    const { ok, fail } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? fail(new Error(msg.error.message)) : ok(msg.result);
  } else if (msg.method === "Runtime.exceptionThrown") {
    errors.push(msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text);
  }
};
const send = (method, params = {}) => new Promise((ok, fail) => {
  const id = ++nextId;
  pending.set(id, { ok, fail });
  socket.send(JSON.stringify({ id, method, params }));
});
const evaluate = async (expression) => (await send("Runtime.evaluate", { expression, returnByValue: true })).result.value;

await send("Runtime.enable");
await send("Page.enable");
let failed = false;
try {
  for (const [name, query, width = 1440, fullPage = true, height = 900] of cases) {
    errors.length = 0;
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    await send("Page.navigate", { url: `${page}?${query}` });
    let ready = false;
    for (let i = 0; i < 100 && !ready && errors.length === 0; i++) {
      await new Promise((r) => setTimeout(r, 100));
      ready = await evaluate("window.ready === true").catch(() => false);
    }
    await new Promise((r) => setTimeout(r, 150));
    if (!ready || errors.length) {
      console.error(name, "failed:", errors.join("; ") || "window.ready not set");
      failed = true;
      continue;
    }
    const pageHeight = fullPage ? await evaluate("document.documentElement.scrollHeight") : height;
    const { data } = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: fullPage,
      clip: { x: 0, y: 0, width, height: pageHeight, scale: 1 } });
    await writeFile(join(here, `${name}.png`), Buffer.from(data, "base64"));
    console.log(`${name}.png ${width}x${pageHeight}`);
  }
} finally {
  socket.close();
  chrome.kill();
  server.close();
  await new Promise((r) => setTimeout(r, 300));
  await rm(profile, { recursive: true, force: true }).catch(() => {});
}
process.exit(failed ? 1 : 0);
