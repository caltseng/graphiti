// Inline the shared runtime, clip code and data into standalone HTML prototypes.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const src = (f) => path.join(here, "src", f);
const read = (f) => (fs.existsSync(src(f)) ? fs.readFileSync(src(f), "utf8").replace(/^\uFEFF/, "") : "");

export const CLIPS = [
  { name: "pie-entrance-and-update", title: "M5 \u00b7 M7 \u00b7 M4 donut motion prototype" },
  { name: "bars-race", title: "M5 \u00b7 M4 bars motion prototype" },
  { name: "lineage-trace", title: "M5 \u00b7 M2 lineage motion prototype" },
  { name: "globe-journey", title: "M6 globe journeys motion prototype" },
  { name: "network-over-time", title: "M10 network over time motion prototype" },
];

function worldScript() {
  const world = JSON.parse(fs.readFileSync(src("world-110m.json"), "utf8"));
  const features = world.features.map((f) => ({ id: f.id, p: f.polygons }));
  const s = world.source;
  return (
    `/* Country outlines: ${s.title}, ${s.publisher} ${s.version}, ${s.license} (${s.url}). ${s.transform} */\n` +
    `window.WORLD = ${JSON.stringify(features)};`
  );
}

const only = process.argv.slice(2);
for (const clip of CLIPS) {
  if (only.length && !only.includes(clip.name)) continue;
  const data = clip.name === "globe-journey" ? worldScript() : "";
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=1280">
<title>Graphiti \u00b7 ${clip.title}</title>
<style>
${read("common.css")}
${read(clip.name + ".css")}
</style>
</head>
<body>
<div class="stage" id="stage"></div>
<script>
${read("common.js")}
</script>
${data ? `<script>\n${data}\n</script>\n` : ""}<script>
${read(clip.name + ".js")}
</script>
</body>
</html>
`;
  fs.writeFileSync(path.join(here, clip.name + ".html"), html, "utf8");
  console.log("built", clip.name, (html.length / 1024).toFixed(1) + " KB");
}
