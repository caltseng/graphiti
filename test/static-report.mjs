import { createHash } from "node:crypto";
import { layoutNetwork } from "graphiti/network";
import { createPieModel } from "graphiti/pie";
import { createTimeline, layoutTimeline, resetTimelineView } from "graphiti/timeline";
import { renderNetworkSvg, renderPieSvg, renderTimelineSvg, staticEnhancementScript, staticMarkKey } from "graphiti/static";

function unwrap(result) {
  if (!result.ok) throw new Error(JSON.stringify(result.diagnostics));
  return result.value;
}

const escapeHtml = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;")
  .replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const id = 'relay "&<north> \u{1F4A1}\uFFFE\uFFFF';
const relayImage = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAAANSURBVBhXYzBvWP4fAASuAl5kbFRPAAAAAElFTkSuQmCC";

export function renderSampleNetwork(label, options) {
  const centerId = id.replace(/[\uFFFE\uFFFF]/g, "\uFFFD");
  const network = unwrap(layoutNetwork({
    observation: { id: "sample" },
    bands: [{ id: "frequent", label: "Frequent relays observed across dates in the synthetic signal ledger" }],
    nodes: [
      { id: centerId, kind: "station", role: "center", label: "Signal desk" },
      { id, kind: "station", role: "peer", bandId: "frequent", label },
      { id: "roundtable", kind: "channel", role: "thread", label: "Relay roundtable" },
    ],
    edges: [
      { id: "signal", source: centerId, target: id, kind: "signal", role: "direct", label: "Signal sent" },
      { id: "activity", source: centerId, target: "roundtable", kind: "event", role: "activity", label: "Signal logged" },
      { id: "membership", source: id, target: "roundtable", kind: "subscription", role: "membership", label: "Roster entry" },
    ],
  }, { nodeRadius: 8, gap: 20 }));
  return renderNetworkSvg(network, "Signal network", options);
}

export function renderReport(label = "North relay", { enhance = true } = {}) {
  const timeline = unwrap(createTimeline({
    nodes: [{ id, kind: "station", label }, { id: "unplaced", kind: "station", label: "East relay" },
      { id: "before-view", kind: "station", label: "Earlier relay" }], edges: [],
  }, {
    placementOf: (node) => node.id === id
      ? { kind: "interval", start: { value: "2026-01-01" }, end: { kind: "known", date: { value: "2026-01-31" } } }
      : node.id === "before-view" ? { kind: "point", date: { value: "2025-12-29" } } : undefined,
    isStructural: () => false,
    lanes: { order: ["reports"], of: () => "reports" },
  }));
  const fullView = resetTimelineView(timeline, { start: 0, end: 1 });
  const view = { ...fullView, domain: { ...fullView.domain, start: Date.UTC(2026, 0, 1) / 86_400_000 } };
  const size = { width: 480, height: 120 };
  const plot = layoutTimeline(timeline, view, {
    size, measureNode: () => ({ width: 100, height: 16 }), measureGroup: () => ({ width: 100, height: 16 }),
  });
  const pie = unwrap(createPieModel({
    id: "inventory", records: [
      { id: "stock", parentId: null, label: "Stock", value: { kind: "numeric", value: 5, display: "5" },
        breakdown: { completeness: "partial", normalization: "denominator-or-sum", denominator: { value: 5, display: "5" } } },
      { id, parentId: "stock", label, value: { kind: "numeric", value: 2, display: "2.00" } },
      { id: "east", parentId: "stock", label: "East relay", value: { kind: "threshold", display: "<1", reason: "Not itemized" } },
    ],
  }));
  const radii = { outer: 50, inner: 22 };
  const panel = unwrap(pie.panel(pie.initialState, radii));

  const charts = [
    ["Signal network", renderSampleNetwork(label, {
      idPrefix: "signal-network",
      ringCaptions: true,
      node: (node) => node.role === "peer" ? {
        label: node.label, caption: "Synthetic ledger", className: "relay", dataAttributes: { "data-station-name": node.label },
        image: relayImage, badges: { "top-right": "5", "bottom-left": "N" },
      } : { label: node.label },
      edge: ({ role }) => ({ directed: role !== "membership", className: `edge-${role}`, dataAttributes: { "data-tie": role } }),
    }), "node",
      `<ul><li>Signal desk sent a signal to ${escapeHtml(label)} (frequent band).</li>` +
      `<li>Signal desk posted to Relay roundtable; ${escapeHtml(label)} is on the roundtable roster.</li></ul>`],
    ["Station timeline", renderTimelineSvg(plot, view, size.width, "Station timeline", (node) => node.label, "station-timeline"), "node",
      `<ul><li>${escapeHtml(label)}: January 1 to January 31, 2026</li><li>East relay: date not supplied.</li></ul>`],
    ["Relay inventory", renderPieSvg(panel, radii.outer, "Relay inventory", "inventory"), "slice",
      `<ul><li>${escapeHtml(label)}: 2.00</li><li>East relay: &lt;1 (Not itemized)</li><li>Hatching: unitemized stock.</li></ul>`],
  ];
  const hash = createHash("sha256").update(staticEnhancementScript, "utf8").digest("base64");
  const csp = `default-src 'none'; script-src ${enhance ? `'sha256-${hash}'` : "'none'"}; img-src 'self' data:; style-src 'none'; base-uri 'none'`;
  return {
    csp,
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Synthetic station report</title></head><body>` +
      charts.map(([title, svg, kind, fallback]) => `<section data-graphiti-static><h2>${title}</h2>${svg}${fallback}` +
        `<select data-graphiti-select aria-label="Highlight ${title}" hidden>` +
        `<option value="">Show all</option><option value="${escapeHtml(staticMarkKey(kind, id))}">${escapeHtml(label)}</option>` +
        `</select></section>`).join("") +
      (enhance ? `<script>${staticEnhancementScript}</script>` : "") + `</body></html>`,
  };
}
