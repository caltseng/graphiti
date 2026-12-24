import assert from "node:assert/strict";
import { copyFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { node, packedConsumer, root } from "./packed-consumer.mjs";

const { consumer, files, cleanup } = packedConsumer();

try {
  for (const { path } of files) {
    assert.match(path, /^(dist\/(?:.+\.(?:js|cjs|d\.ts|d\.cts)|network-inline\.css)|src\/(?:timeline|pie|network|bars|lineage|globe|citations)-browser\.css|README\.md|package\.json|LICENSE|THIRD_PARTY_NOTICES\.md)$/);
  }
  for (const notice of ["LICENSE", "THIRD_PARTY_NOTICES.md"]) {
    assert.ok(files.some(({ path }) => path === notice), `Missing packed ${notice}`);
  }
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
import type { ChartCitation, GraphDiagnostic, MotionDiagnostic, MotionOption, Result } from "graphiti";
import type { PieBrowserOptions } from "graphiti/pie-browser";
import type { Pie3DOptions } from "graphiti/pie-3d";
import type { LineageBrowserOptions } from "graphiti/lineage-browser";
import type { NetworkBrowserOptions, NetworkGroupPresentation, NetworkMemberActivation } from "graphiti/network-browser";
import type { Network3DOptions } from "graphiti/network-3d";
import type { PieDiagnostic, PieModel, PieRecord } from "graphiti/pie";
import type { LineageEdge, LineageNode, LineageProblem } from "graphiti/lineage";
import type { NetworkDiagnostic, NetworkEdge, NetworkLayout, NetworkNode, NetworkObservation } from "graphiti/network";

interface AnnotatedNetworkLayout extends NetworkLayout<NetworkNode, NetworkEdge, NetworkObservation> {
  readonly caption: string;
}
declare const annotatedNetwork: AnnotatedNetworkLayout;
renderNetworkSvg(annotatedNetwork, annotatedNetwork.caption);
const packedNetwork = layoutNetwork({ observation: { id: "sample" }, bands: [], nodes: [], edges: [] },
  { nodeRadius: 8, gap: 20, mode: "packed-rings" });
if (packedNetwork.ok && packedNetwork.value.mode === "packed-rings") {
  const slotCounts: number[][] = packedNetwork.value.bands.map(
    band => band.lanes.map(lane => lane.slotCount),
  );
}

declare const host: HTMLElement;
declare const pie: PieModel<PieRecord>;
declare const lineage: Parameters<typeof mountLineage>[1];
declare const snapshot: Parameters<typeof mountNetwork>[1];
const roster: NetworkGroupPresentation = {
  members: [{ id: "operator-a", label: "Kit Avery Mora", caption: "Kit Mora", badge: "A" }, { id: "operator-b", label: "Mina Voss" }],
  countText: "2 listed", showCountCaption: true, relatedNodeIds: ["base"],
};
const mountOptions: NetworkBrowserOptions<NetworkNode, NetworkEdge, NetworkObservation> =
  { name: "Sample", layout: { nodeRadius: 8, gap: 20 } };
const depthOptions: Network3DOptions<NetworkNode, NetworkEdge, NetworkObservation> = mountOptions;
const pieOptions: PieBrowserOptions<PieRecord> = {};
const depthPieOptions: Pie3DOptions<PieRecord> = { initialMode: "2d" };
const lineageOptions: LineageBrowserOptions<LineageNode, LineageEdge> = { name: "Lineage", reducedMotion: true };
const legacyPie: Result<unknown, PieDiagnostic> = mountPie(host, pie);
const typedLegacyPie: Result<unknown, PieDiagnostic> = mountPie(host, pie, pieOptions);
const legacyPie3D: Result<unknown, PieDiagnostic> = mountPie3D(host, pie, depthPieOptions);
const legacyLineage: Result<unknown, LineageProblem> = mountLineage(host, lineage, lineageOptions);
const legacyNetwork: Result<unknown, NetworkDiagnostic | GraphDiagnostic> = mountNetwork(host, snapshot, mountOptions);
const legacyNetwork3D: Result<unknown, NetworkDiagnostic | GraphDiagnostic> = mountNetwork3D(host, snapshot, depthOptions);
const hostNetwork = mountNetwork(host, {
  observation: { id: "sample", revision: 3 }, bands: [{ id: "recent", label: "Recent" }], edges: [],
  nodes: [
    { id: "base", kind: "station", role: "center" as const, label: "Base", caption: "Station" },
    { id: "relay", kind: "channel", role: "thread" as const, bandId: "recent", label: "Relay", caption: "Channel" },
  ],
}, {
  name: "Host", layout: mountOptions.layout, showDetails: false, readableLabels: true, nodeShape: "circle",
  presentNode(record, observation) {
    return { label: record.caption + observation.revision, avatarFit: "cover", group: roster };
  },
  onMemberActivate(activation) {
    const typed: NetworkMemberActivation<typeof activation.group, typeof activation.observation> = activation;
    typed.group.caption.toUpperCase();
    typed.member.id.toUpperCase();
    typed.observation.revision.toFixed();
  },
  onSelectionChange({ selection, observation }) {
    if (selection?.kind === "node") selection.record.caption.toUpperCase();
    observation.revision.toFixed();
  },
  onViewChange({ state, date }) {
    state.center.x.toFixed();
    date?.slice(0, 4);
  },
});
if (hostNetwork.ok) {
  hostNetwork.value.select({ kind: "node", id: "base" });
  // @ts-expect-error An untyped ID is not a selection.
  hostNetwork.value.select("base");
}
const citation: ChartCitation = { marker: 8, name: "Sample ledger", href: "#ledger" };
const optedIn: PieBrowserOptions<PieRecord> & MotionOption = { motion: { level: "off" }, citations: () => [citation] };
const withMotion = mountPie(host, pie, optedIn);
if (!withMotion.ok) {
  for (const problem of withMotion.diagnostics) {
    if (problem.code === "invalid-motion") {
      const diagnostic: MotionDiagnostic = problem;
    }
  }
}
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
const history = createBarModel({
  records: [{ id: "sample", label: "Sample", display: "1", value: 1, metadata: { hostKey: 17 } }],
});
if (history.ok) {
  const chart = mountBars(host, history.value, {
    caption: "Measurements",
    emptyMessage: "No measurements yet.",
    onSelect(record) {
      const key: number = record.metadata.hostKey;
      chart.setSelected(key === 17 ? record.id : undefined);
    },
  });
}
// @ts-expect-error TypeScript must see the bar value contract.
const badBars: Parameters<typeof createBarModel>[0] = { records: [{ id: "a", label: "A", display: "?", value: "?" }] };
// @ts-expect-error TypeScript must see the static layout type.
renderNetworkSvg(false, "Network");
// @ts-expect-error TypeScript must see the 3D timeline mount host type.
const badTimeline3DHost: Parameters<typeof mountTimeline3D>[0] = false;
// @ts-expect-error TypeScript must see the 3D pie model type.
const badPie3DModel: Parameters<typeof mountPie3D>[1] = false;
// @ts-expect-error TypeScript must see the 3D network mount host type.
const badNetwork3DHost: Parameters<typeof mountNetwork3D>[0] = false;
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
  writeFileSync(join(consumer, "types.cts"), `
import network = require("graphiti/network");
import report = require("graphiti/static");
const result = network.layoutNetwork({ observation: { id: "sample" }, bands: [], nodes: [], edges: [] },
  { nodeRadius: 8, gap: 20 });
if (result.ok) report.renderNetworkSvg(result.value, "Network");
// @ts-expect-error CommonJS consumers must also see the static layout type.
report.renderNetworkSvg(false, "Network");
`);
  copyFileSync(join(root, "test", "static-report.mjs"), join(consumer, "static-report.mjs"));
  writeFileSync(join(consumer, "smoke.mjs"), `
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import { renderReport } from "./static-report.mjs";
${imports}
for (const api of [createGraph, normalizeTemporal, createTimeline, mountTimeline,
  buildTimelineScene, mountTimeline3D, createBarModel, mountBars, layoutLineage, mountLineage,
  createPieModel, mountPie, buildPieScene, mountPie3D, layoutNetwork, mountNetwork, mountNetwork3D, projectGlobePoint, mountGlobe]) {
  assert.equal(typeof api, "function");
}
for (const [path, selector] of [
  ["graphiti/timeline.css", ".graphiti-timeline"],
  ["graphiti/timeline.css", ".gt3d-stage"],
  ["graphiti/pie.css", ".graphiti-pie"],
  ["graphiti/pie.css", ".gp3d-stage"],
  ["graphiti/network.css", ".gn-map"],
  ["graphiti/network.css", ".gn-spatial-stage"],
  ["graphiti/globe.css", ".graphiti-globe"],
  ["graphiti/lineage.css", ".graphiti-lineage"],
  ["graphiti/bars.css", ".graphiti-bars"],
]) assert.ok(readFileSync(new URL(import.meta.resolve(path)), "utf8").includes(selector), path);
for (const name of ["timeline", "pie", "network", "bars"]) {
  const css = new URL(import.meta.resolve("graphiti/" + name + ".css"));
  const relative = "./citations-browser.css";
  assert.ok(readFileSync(css, "utf8").includes('@import "' + relative + '"'), name);
  assert.ok(readFileSync(new URL(relative, css), "utf8").includes(".graphiti-citations a:focus-visible"), name);
}
assert.equal(globalThis.document, undefined);
const label = '<img src=x onerror="alert(1)"> & demo';
const report = renderReport(label);
assert.deepEqual(report, renderReport(label));
assert.equal(Array.from(report.html.matchAll(/<svg /g)).length, 3);
assert.match(report.html, /Signal sent/);
assert.match(report.html, /data-graphiti-ring-caption="thread"[^>]*>Threads/);
assert.match(report.html, /clip-path="url\\(#signal-network-network-node-1\\)"/);
assert.ok(report.csp.includes("img-src 'self' data:"));
assert.match(report.html, /1 Jan 2026 to 31 Jan 2026/);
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

const require = createRequire(import.meta.url);
const classic = readFileSync(require.resolve("graphiti/static-classic.js"), "utf8");
assert.doesNotMatch(classic, /<\\/script|\\r|\\u0000|^\\uFEFF/i);
const context = { URL };
runInNewContext(classic, context);
const commonLayout = require("graphiti/network").layoutNetwork;
const commonStatic = require("graphiti/static");
const input = {
  observation: { id: "sample" }, bands: [],
  nodes: [{ id: "center", kind: "station", role: "center", label }],
  edges: [],
};
const options = { nodeRadius: 8, gap: 20 };
const esm = layoutNetwork(input, options);
assert.ok(esm.ok);
const expectedSvg = renderNetworkSvg(esm.value, "Network");
const relative = 'details?q="relay"&band=frequent';
const links = { interactive: { hrefForMark: () => relative } };
const expectedLinks = renderNetworkSvg(esm.value, "Network", links);
assert.ok(expectedLinks.includes('href="details?q=&quot;relay&quot;&amp;band=frequent"'));
assert.throws(() => renderNetworkSvg(esm.value, "Network", { interactive: { hrefForMark: () => "data:text/plain,relay" } }),
  /Expected a relative or HTTP\\(S\\) URL for network node "center"/);
for (const [layout, render] of [
  [commonLayout, commonStatic.renderNetworkSvg],
  [context.GraphitiStatic.layoutNetwork, context.GraphitiStatic.renderNetworkSvg],
]) {
  const result = layout(input, options);
  assert.ok(result.ok);
  assert.equal(render(result.value, "Network"), expectedSvg);
  assert.equal(render(result.value, "Network", links), expectedLinks);
}
for (const api of [commonStatic, context.GraphitiStatic]) {
  assert.equal(typeof api.renderTimelineSvg, "function");
  assert.equal(typeof api.renderPieSvg, "function");
  assert.equal(api.staticEnhancementScript, staticEnhancementScript);
  assert.equal(api.staticMarkKey("node", label), staticMarkKey("node", label));
}
`);
  node([join(root, "node_modules", "typescript", "bin", "tsc"), "--noEmit", "--strict",
    "--module", "NodeNext", "types.mts", "types.cts"], consumer);
  node(["smoke.mjs"], consumer);
  console.log("Packed Graphiti installed offline; ESM, CommonJS, CSS, and classic-script exports verified.");
} finally {
  cleanup();
}
