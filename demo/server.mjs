import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const files = new Map([
  ["/", ["demo/index.html", "text/html"]],
  ["/globe", ["demo/globe.html", "text/html"]],
  ["/demo/globe-gallery.mjs", ["demo/globe-gallery.mjs", "text/javascript"]],
  ["/src/globe-browser.css", ["src/globe-browser.css", "text/css"]],
  ["/demo/gallery.css", ["demo/gallery.css", "text/css"]],
  ["/demo/gallery.mjs", ["demo/gallery.mjs", "text/javascript"]],
  ["/demo/fixtures.mjs", ["demo/fixtures.mjs", "text/javascript"]],
  ["/src/timeline-browser.css", ["src/timeline-browser.css", "text/css"]],
  ["/demo/pie-fixtures.mjs", ["demo/pie-fixtures.mjs", "text/javascript"]],
  ["/demo/pie-gallery.mjs", ["demo/pie-gallery.mjs", "text/javascript"]],
  ["/demo/pie-gallery.css", ["demo/pie-gallery.css", "text/css"]],
  ["/src/pie-browser.css", ["src/pie-browser.css", "text/css"]],
  ...["favicon", "mark", "mark-dark", "wordmark", "wordmark-dark"].map((name) =>
    [`/docs/brand/graphiti-${name}.svg`, [`docs/brand/graphiti-${name}.svg`, "image/svg+xml"]]),
  ["/demo/network-gallery.mjs", ["demo/network-gallery.mjs", "text/javascript"]],
  ["/demo/network-fixtures.mjs", ["demo/network-fixtures.mjs", "text/javascript"]],
  ["/src/network-browser.css", ["src/network-browser.css", "text/css"]],
  ["/demo/lineage-gallery.mjs", ["demo/lineage-gallery.mjs", "text/javascript"]],
  ["/demo/lineage-fixtures.mjs", ["demo/lineage-fixtures.mjs", "text/javascript"]],
  ["/src/lineage-browser.css", ["src/lineage-browser.css", "text/css"]],
  ...["lineage", "lineage-browser"].map((name) =>
    [`/dist/${name}.js`, [`dist/${name}.js`, "text/javascript"]]),
  ["/demo/bars-gallery.mjs", ["demo/bars-gallery.mjs", "text/javascript"]],
  ["/demo/dense-gallery.mjs", ["demo/dense-gallery.mjs", "text/javascript"]],
  ["/demo/dense-fixtures.mjs", ["demo/dense-fixtures.mjs", "text/javascript"]],
  ["/demo/ww2-gallery.mjs", ["demo/ww2-gallery.mjs", "text/javascript"]],
  ["/demo/ww2-fixtures.mjs", ["demo/ww2-fixtures.mjs", "text/javascript"]],
  ["/src/bars-browser.css", ["src/bars-browser.css", "text/css"]],
  ...["network", "network-browser", "network-mount", "network-gestures", "network-geometry", "network-3d", "network-scene"].map((name) =>
    [`/dist/${name}.js`, [`dist/${name}.js`, "text/javascript"]]),
  ...["index", "dom", "validation", "pan-zoom-gestures", "wheel", "temporal", "timeline", "timeline-viewport", "timeline-annotations", "timeline-calendar",
    "timeline-action", "timeline-browser", "timeline-gestures", "timeline-motion", "timeline-plot", "timeline-route-plot", "timeline-detail-routes",
    "timeline-detail-cards", "timeline-groups", "timeline-key", "timeline-level", "timeline-months",
    "timeline-overview", "timeline-phone-overview", "timeline-preview", "timeline-selection", "timeline-story", "timeline-vertical",
    "pie", "pie-browser", "pie-mount", "pie-3d", "pie-scene",
    "bars", "bars-browser",
    "timeline-3d", "timeline-scene", "spatial-view", "spatial-camera", "spatial-renderer",
    "globe", "globe-browser"].map((name) =>
    [`/dist/${name}.js`, [`dist/${name}.js`, "text/javascript"]]),
]);

export function createDemoServer() {
  return createServer(async (req, res) => {
    const file = files.get(req.url);
    if (!file || req.method !== "GET") {
      res.writeHead(404).end("Not found");
      return;
    }
    const [path, type] = file;
    try {
      const body = await readFile(new URL(`../${path}`, import.meta.url));
      res.writeHead(200, { "Content-Type": `${type}; charset=utf-8`, "X-Content-Type-Options": "nosniff" }).end(body);
    } catch (error) {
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
