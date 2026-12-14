import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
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
import { projectGlobePoint } from "graphiti/globe";
import { mountGlobe } from "graphiti/globe-browser";
import { layoutLineage } from "graphiti/lineage";
import { mountLineage } from "graphiti/lineage-browser";
import { createBarModel } from "graphiti/bars";
import { mountBars } from "graphiti/bars-browser";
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
`);
  writeFileSync(join(consumer, "smoke.mjs"), `
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
${imports}
for (const api of [createGraph, normalizeTemporal, createTimeline, mountTimeline,
  buildTimelineScene, mountTimeline3D, createBarModel, mountBars, layoutLineage, mountLineage,
  createPieModel, mountPie, buildPieScene, mountPie3D, layoutNetwork, mountNetwork, projectGlobePoint, mountGlobe]) {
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
`);
  node([join(root, "node_modules", "typescript", "bin", "tsc"), "--noEmit", "--strict",
    "--module", "NodeNext", "types.mts"], consumer);
  node(["smoke.mjs"], consumer);
  console.log("Packed Graphiti installed offline; all ESM, declaration and CSS entry points resolved.");
} finally {
  rmSync(consumer, { recursive: true });
}
