import { createServer } from "node:http";
import { readFile, realpath, stat } from "node:fs/promises";
import { extname, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

// Match the raw request target before URL normalization can erase dot segments.
const assetPaths = /^\/(?:demo\/[\w-][\w.-]*\.(?:html|css|mjs)|dist\/(?:[\w-]+\/)*[\w-][\w.-]*\.js|src\/[\w-][\w.-]*-browser\.css|docs\/brand\/[\w-][\w.-]*\.svg)$/;
const contentTypes = new Map([
  [".html", "text/html"],
  [".css", "text/css"],
  [".mjs", "text/javascript"],
  [".js", "text/javascript"],
  [".svg", "image/svg+xml"],
]);

export function createDemoServer() {
  const root = new URL("../", import.meta.url);
  return createServer(async (req, res) => {
    const path = req.url === "/" ? "/demo/index.html" : req.url === "/globe" ? "/demo/globe.html" : req.url;
    if (req.method !== "GET" || !assetPaths.test(path)) {
      res.writeHead(404).end("Not found");
      return;
    }
    try {
      const file = resolve(await realpath(root), `.${path}`);
      const actual = await realpath(file);
      if (relative(file, actual) || !(await stat(actual)).isFile()) {
        res.writeHead(404).end("Not found");
        return;
      }
      const body = await readFile(actual);
      const type = contentTypes.get(extname(path));
      res.writeHead(200, { "Content-Type": `${type}; charset=utf-8`, "X-Content-Type-Options": "nosniff" }).end(body);
    } catch (error) {
      if (error.code === "ENOENT" || error.code === "ENOTDIR") {
        res.writeHead(404).end("Not found");
        return;
      }
      console.error(`Could not serve ${path}:`, error);
      res.writeHead(500).end("Demo asset unavailable. Run npm run build before starting the server.");
    }
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const server = createDemoServer();
  server.on("error", (error) => {
    console.error(`Could not start the gallery: ${error.message}`);
    process.exitCode = 1;
  });
  server.listen(4173, "127.0.0.1", () => console.log("Graphiti gallery: http://127.0.0.1:4173"));
}
