import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const consumer = mkdtempSync(join(tmpdir(), "graphiti-consumer-"));
const node = (args, cwd = root) => execFileSync(process.execPath, args, { cwd, encoding: "utf8" });
const npm = (args, cwd) => node([process.env.npm_execpath, ...args], cwd);

try {
  const [{ filename, files }] = JSON.parse(npm(["pack", "--json", "--pack-destination", consumer]));
  for (const { path } of files) {
    assert.match(path, /^(dist\/.+\.(?:js|d\.ts)|src\/(?:timeline|pie|network|bars|lineage|globe)-browser\.css|README\.md|package\.json|LICENSE|THIRD_PARTY_NOTICES\.md)$/);
  }
  for (const notice of ["LICENSE", "THIRD_PARTY_NOTICES.md"]) {
    assert.ok(files.some(({ path }) => path === notice), `Missing packed ${notice}`);
  }
  writeFileSync(join(consumer, "package.json"), JSON.stringify({ name: "graphiti-smoke-consumer", private: true }));
  npm(["install", "--offline", "--ignore-scripts", "--no-audit", "--no-fund", "--no-package-lock", join(consumer, filename)], consumer);
  const imports = `
import { createGraph } from "graphiti";
import { normalizeTemporal } from "graphiti/temporal";
import { createTimeline } from "graphiti/timeline";
import { mountTimeline } from "graphiti/timeline-browser";
import { buildTimelineScene, mountTimeline3D } from "graphiti/timeline-3d";
import { createPieModel } from "graphiti/pie";
import { mountPie } from "graphiti/pie-browser";
import { buildPieScene, mountPie3D } from "graphiti/pie-3d";
import { layoutNetwork } from "graphiti/network";
import { mountNetwork } from "graphiti/network-browser";
import { mountNetwork3D } from "graphiti/network-3d";
import { projectGlobePoint } from "graphiti/globe";
import { mountGlobe } from "graphiti/globe-browser";
import { layoutLineage } from "graphiti/lineage";
import { mountLineage } from "graphiti/lineage-browser";
import { createBarModel } from "graphiti/bars";
import { mountBars } from "graphiti/bars-browser";
import { renderNetworkSvg, renderTimelineSvg, renderPieSvg, staticEnhancementScript, staticMarkKey } from "graphiti/static";
`;
  writeFileSync(join(consumer, "types.mts"), `${imports}
// @ts-expect-error TypeScript must see the timeline input type.
const badTimeline: Parameters<typeof createTimeline>[0] = false;
// @ts-expect-error TypeScript must see the pie input type.
const badPie: Parameters<typeof createPieModel>[0] = false;
// @ts-expect-error TypeScript must see the network mount host type.
const badHost: Parameters<typeof mountNetwork>[0] = false;
// @ts-expect-error TypeScript must see the globe coordinate type.
const badCoordinate: Parameters<typeof projectGlobePoint>[0] = { longitude: 3 };
// @ts-expect-error TypeScript must see the lineage data type.
const badLineage: Parameters<typeof layoutLineage>[0] = false;
// @ts-expect-error TypeScript must see the lineage mount host type.
const badLineageHost: Parameters<typeof mountLineage>[0] = false;
// @ts-expect-error TypeScript must see the bar value contract.
const badBars: Parameters<typeof createBarModel>[0] = { records: [{ id: "a", label: "A", display: "?", value: "?" }] };
// @ts-expect-error TypeScript must see the static layout type.
renderNetworkSvg(false, "Network");
const network = layoutNetwork({
  observation: { id: "sample" },
  bands: [{ id: "outer", label: "Outer", rotationOffset: Math.PI / 4 }],
  nodes: [{ id: "center", kind: "station", role: "center", label: "Center", ledger: "sample source" }],
  edges: [],
}, { nodeRadius: 8, gap: 20 });
if (network.ok) renderNetworkSvg(network.value, "Network", {
  node: (record) => ({ caption: record.ledger, dataAttributes: { "data-station": record.id } }),
  edge: () => ({ directed: false }),
  ringCaptions: true,
});
`);
  copyFileSync(join(root, "test", "static-report.mjs"), join(consumer, "static-report.mjs"));
  writeFileSync(join(consumer, "smoke.mjs"), `
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { renderReport, renderSampleNetwork } from "./static-report.mjs";
${imports}
for (const api of [createGraph, normalizeTemporal, createTimeline, mountTimeline,
  buildTimelineScene, mountTimeline3D, createBarModel, mountBars, layoutLineage, mountLineage,
  createPieModel, mountPie, buildPieScene, mountPie3D, layoutNetwork, mountNetwork, mountNetwork3D, projectGlobePoint, mountGlobe]) {
  assert.equal(typeof api, "function");
}
for (const [path, selector] of [
  ["graphiti/timeline.css", ".graphiti-timeline"],
  ["graphiti/pie.css", ".graphiti-pie"],
  ["graphiti/network.css", ".gn-map"],
  ["graphiti/globe.css", ".graphiti-globe"],
  ["graphiti/lineage.css", ".graphiti-lineage"],
  ["graphiti/bars.css", ".graphiti-bars"],
]) assert.ok(readFileSync(new URL(import.meta.resolve(path)), "utf8").includes(selector), path);
assert.equal(globalThis.document, undefined);
const label = '<img src=x onerror="alert(1)"> & demo';
const report = renderReport(label);
assert.deepEqual(report, renderReport(label));
assert.equal(Array.from(report.html.matchAll(/<svg /g)).length, 3);
assert.match(report.html, /Signal sent/);
assert.match(report.html, /data-graphiti-ring-caption="thread"[^>]*>Threads/);
assert.match(report.html, /clip-path="url\\(#signal-network-network-node-1\\)"/);
assert.ok(report.csp.includes("img-src 'self' data:"));
assert.match(report.html, /2026-01-31/);
assert.match(report.html, /Date not supplied: East relay/);
assert.match(report.html, /2\\.00/);
assert.match(report.html, /fill="url\\(#inventory-gap\\)"/);
assert.ok(report.html.includes("relay") && report.html.includes("\u{1F4A1}"));
const noncharacters = "\\ufffe\\uffff";
const replacement = "\\ufffd\\ufffd";
assert.notEqual(staticMarkKey("node", noncharacters), staticMarkKey("node", replacement));
assert.deepEqual(JSON.parse(staticMarkKey("node", noncharacters)), ["node", noncharacters]);
assert.equal(staticMarkKey("node", noncharacters).includes(noncharacters), false);
assert.ok(report.html.includes("&lt;img") && !report.html.includes("<img"));
const scripts = Array.from(report.html.matchAll(/<script>([\\s\\S]*?)<\\/script>/g));
assert.equal(scripts.length, 1);
assert.equal(scripts[0][1], staticEnhancementScript);
assert.ok(report.csp.includes("sha256-" + createHash("sha256").update(scripts[0][1]).digest("base64")));
assert.ok(!renderReport(label, { enhance: false }).html.includes("<script>"));
assert.equal(renderSampleNetwork(label), renderSampleNetwork(label, {}));
const relative = 'details?q="relay"&band=frequent';
const interactive = renderSampleNetwork(label, { interactive: { hrefForMark: () => relative } });
assert.ok(interactive.includes('href="details?q=&quot;relay&quot;&amp;band=frequent"'));
assert.throws(() => renderSampleNetwork(label, { interactive: { hrefForMark: () => "data:text/plain,relay" } }),
  /Expected a relative or HTTP\\(S\\) URL for network edge "activity"/);
`);
  node([join(root, "node_modules", "typescript", "bin", "tsc"), "--noEmit", "--strict",
    "--module", "NodeNext", "types.mts"], consumer);
  node(["smoke.mjs"], consumer);
  console.log("Packed Graphiti installed offline; ESM/declaration/CSS exports and the static report verified.");
} finally {
  rmSync(consumer, { recursive: true });
}
