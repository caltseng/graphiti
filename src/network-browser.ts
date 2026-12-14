import { layoutNetwork } from "./network.js";
import type { GraphData, GraphDiagnostic, Result } from "./index.js";
import type {
  NetworkBand, NetworkDiagnostic, NetworkEdge, NetworkLayout, NetworkNode,
  NetworkObservation, NetworkOptions, NetworkPoint,
} from "./network.js";
import { bindNetworkGestures } from "./network-gestures.js";

type Snapshot<N extends NetworkNode, E extends NetworkEdge, O extends NetworkObservation> =
  GraphData<N, E> & { readonly bands: readonly NetworkBand[]; readonly observation: O };
type Identity = { readonly kind: "node" | "edge"; readonly id: string };
export type NetworkSelection<N extends NetworkNode, E extends NetworkEdge> =
  | { readonly kind: "node"; readonly record: N }
  | { readonly kind: "edge"; readonly record: E };

export interface NetworkBrowserState {
  readonly version: 1;
  readonly center: NetworkPoint;
  readonly zoom: number;
  readonly selection: Identity | null;
}

export interface NetworkBrowserOptions<N extends NetworkNode, E extends NetworkEdge, O extends NetworkObservation> {
  readonly name: string;
  readonly layout: NetworkOptions;
  readonly state?: NetworkBrowserState;
  readonly describeObservation?: (observation: O) => string;
  readonly renderDetails?: (container: HTMLElement, selection: NetworkSelection<N, E>, observation: O) => void;
}

export interface NetworkBrowser<N extends NetworkNode, E extends NetworkEdge, O extends NetworkObservation> {
  getState(): NetworkBrowserState;
  update(data: Snapshot<N, E, O>): Result<undefined, NetworkDiagnostic | GraphDiagnostic>;
  destroy(): void;
}

type Camera = { x: number; y: number; zoom: number };
const maxZoom = 32;
const minZoom = 0.5;
const clampZoom = (zoom: number) => Math.min(maxZoom, Math.max(minZoom, zoom));
const edgeRoles = { direct: "Observed direct", activity: "Observed thread activity", membership: "Thread membership" };
const nodeRoles = { center: "Center", peer: "Peer", thread: "Thread" };

export function mountNetwork<N extends NetworkNode, E extends NetworkEdge, O extends NetworkObservation>(
  host: HTMLElement,
  data: Snapshot<N, E, O>,
  options: NetworkBrowserOptions<N, E, O>,
): Result<NetworkBrowser<N, E, O>, NetworkDiagnostic | GraphDiagnostic> {
  const initial = layoutNetwork(data, options.layout);
  if (!initial.ok) return initial;
  let layout = initial.value;
  const saved = options.state;
  if (saved && (saved.version !== 1 || !Number.isFinite(saved.center.x) || !Number.isFinite(saved.center.y) ||
      !Number.isFinite(saved.zoom) || saved.zoom < minZoom || saved.zoom > maxZoom ||
      (saved.selection !== null && (typeof saved.selection.id !== "string" ||
        !["node", "edge"].includes(saved.selection.kind))))) {
    throw new TypeError("Invalid version 1 network browser state.");
  }
  const doc = host.ownerDocument;
  if (!doc.defaultView) throw new TypeError("Mount the network in a document with a window.");
  const win = doc.defaultView;
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = "") => {
    const element = doc.createElement(tag);
    if (className) element.className = className;
    element.textContent = text;
    return element;
  };
  const svgEl = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}) => {
    const element = doc.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, String(value));
    return element;
  };
  const listeners = new win.AbortController();
  const { signal } = listeners;
  const root = el("section", "gn");
  root.setAttribute("aria-label", options.name);
  const observation = el("p", "gn-observation");
  const legend = el("ul", "gn-legend");
  legend.setAttribute("aria-label", "Map legend");
  const bandKey = el("p", "gn-band-key");
  const controls = el("div", "gn-controls");
  const grid = el("div", "gn-grid");
  const map = el("div", "gn-map");
  map.tabIndex = 0;
  map.setAttribute("role", "region");
  map.setAttribute("aria-label", `${options.name} map; arrow keys pan, plus and minus zoom, Home fits`);
  const svg = svgEl("svg", { "aria-hidden": "true" });
  const scene = svgEl("g");
  const mapLabel = svgEl("text", { class: "gn-label", "text-anchor": "middle" });
  svg.append(scene, mapLabel);
  const empty = el("p", "gn-empty", "No records for this observation.");
  map.append(svg, empty);
  const info = el("div", "gn-info");
  const chooser = el("label", "gn-chooser", "Find a node or relationship");
  const picker = el("select");
  chooser.append(picker);
  const inspector = el("div", "gn-inspector");
  const details = el("div", "gn-details");
  const status = el("p", "gn-status");
  status.setAttribute("role", "status");
  const button = (label: string, handler: () => void) => {
    const control = el("button", "", label);
    control.type = "button";
    control.addEventListener("click", handler, { signal });
    return control;
  };
  const clear = button("Clear selection", clearSelection);
  const reveal = button("Reveal selection", revealSelection);
  inspector.append(clear, reveal, details);
  info.append(chooser, inspector);
  grid.append(map, info);
  root.append(observation, legend, bandKey, controls, grid, status);
  for (const [symbol, label] of [
    ["center", "Center (square)"], ["peer", "Peer (circle)"], ["thread", "Thread (diamond)"],
    ["direct", "Observed direct (solid)"], ["activity", "Thread activity (dashes)"],
    ["membership", "Membership (dots)"],
  ] as const) {
    const item = el("li");
    const swatch = el("span", `gn-swatch gn-${symbol}`);
    swatch.setAttribute("aria-hidden", "true");
    item.append(swatch, doc.createTextNode(label));
    legend.append(item);
  }

  const keyOf = ({ kind, id }: Identity) => JSON.stringify([kind, id]);
  let entries = new Map<string, NetworkSelection<N, E>>();
  let marks = new Map<string, SVGElement>();
  let placements = new Map<string, NetworkPoint>();
  const hits = new WeakMap<EventTarget, string>();
  let selected = saved?.selection ? keyOf(saved.selection) : "";
  let origin: HTMLElement | undefined;
  let active = true;
  const midpoint = () => ({
    x: layout.bounds.minX / 2 + layout.bounds.maxX / 2,
    y: layout.bounds.minY / 2 + layout.bounds.maxY / 2,
    zoom: 1,
  });
  let camera: Camera = saved ? { ...saved.center, zoom: saved.zoom } : midpoint();
  let width = 1;
  let height = 1;
  let labelWidth = 0;
  function scale(zoom = camera.zoom) {
    const { minX, minY, maxX, maxY } = layout.bounds;
    return zoom * Math.min(
      Math.max(1, width - 32) / (maxX - minX),
      Math.max(1, height - 32) / (maxY - minY),
      Number.MAX_VALUE / maxZoom,
    );
  }
  function drawCamera() {
    const factor = scale();
    scene.setAttribute("transform",
      `translate(${width / 2} ${height / 2}) scale(${factor}) translate(${-camera.x} ${-camera.y})`);
    const entry = entries.get(selected);
    const node = entry?.kind === "node" ? entry.record : layout.center?.node;
    const point = node && placements.get(node.id);
    if (!node || !point) {
      mapLabel.textContent = "";
      return;
    }
    const x = width / 2 + (point.x - camera.x) * factor;
    const y = height / 2 + (point.y - camera.y) * factor;
    const available = Math.floor((width - 16) / 9);
    const text = available > 1 && x >= 0 && x <= width && y >= 0 && y <= height
      ? node.label.length > available ? `${node.label.slice(0, available - 1)}…` : node.label : "";
    if (mapLabel.textContent !== text) {
      mapLabel.textContent = text;
      labelWidth = mapLabel.getComputedTextLength();
    }
    const half = text ? Math.min(width / 2, labelWidth / 2 + 4) : 0;
    mapLabel.setAttribute("x", String(Math.max(half, Math.min(width - half, x))));
    const offset = factor * layout.nodeRadius + 14;
    mapLabel.setAttribute("y", String(Math.max(13, Math.min(height - 4, y + offset <= height - 4 ? y + offset : y - offset))));
  }
  function zoomAt(from: NetworkPoint, to: NetworkPoint, zoom: number, base = camera) {
    const next = clampZoom(zoom);
    const before = scale(base.zoom);
    const after = scale(next);
    camera = {
      x: base.x + (from.x - width / 2) / before - (to.x - width / 2) / after,
      y: base.y + (from.y - height / 2) / before - (to.y - height / 2) / after,
      zoom: next,
    };
    drawCamera();
  }
  const centerZoom = (factor: number) => {
    const center = { x: width / 2, y: height / 2 };
    zoomAt(center, center, camera.zoom * factor);
  };
  function fit() {
    camera = midpoint();
    drawCamera();
  }
  controls.append(button("Zoom in", () => centerZoom(1.35)), button("Zoom out", () => centerZoom(1 / 1.35)),
    button("Fit map", fit));

  const bandLabel = (node: N) => layout.bands.find(({ id }) => id === node.bandId)?.label;
  const nodeLabel = (node: N) => `${node.label} [${node.id}] - ${bandLabel(node) ?? nodeRoles[node.role]}`;
  const edgeLabel = (route: NetworkLayout<N, E, O>["edges"][number]) =>
    `${edgeRoles[route.edge.role]}: ${route.edge.label} [${route.edge.id}] - ${route.source.node.label} [${route.edge.source}] to ${route.target.node.label} [${route.edge.target}]`;
  function selectionText(entry: NetworkSelection<N, E>) {
    if (entry.kind === "node") return nodeLabel(entry.record);
    const route = layout.edges.find(({ edge }) => edge.id === entry.record.id);
    return route ? edgeLabel(route) : entry.record.label;
  }
  function presentSelection() {
    const entry = entries.get(selected);
    picker.value = selected;
    inspector.hidden = !entry;
    details.replaceChildren();
    if (!entry) return;
    details.append(el("h3", "", selectionText(entry)));
    if (entry.record.evidenceKeys?.length) {
      details.append(el("p", "", `Evidence: ${entry.record.evidenceKeys.join(", ")}`));
    }
    if (entry.kind === "node") {
      const related = layout.incidentEdges(entry.record.id);
      if (related.length) {
        const label = el("label", "gn-chooser", "Incident relationships");
        const incident = el("select");
        const prompt = el("option", "", "Choose a relationship");
        prompt.value = "";
        incident.append(prompt);
        for (const route of related) {
          const option = el("option", "", edgeLabel(route));
          option.value = keyOf({ kind: "edge", id: route.edge.id });
          incident.append(option);
        }
        incident.addEventListener("change", () => {
          if (incident.value && select(incident.value, origin ?? picker)) reveal.focus({ preventScroll: true });
        });
        label.append(incident);
        details.append(label);
      }
    }
    if (options.renderDetails) {
      const custom = el("div");
      details.append(custom);
      options.renderDetails(custom, entry, layout.observation);
    }
  }
  function select(key: string, from?: HTMLElement) {
    const entry = entries.get(key);
    if (!entry) return false;
    marks.get(selected)?.classList.remove("gn-selected");
    origin = from ?? origin;
    selected = key;
    marks.get(key)?.classList.add("gn-selected");
    presentSelection();
    drawCamera();
    status.textContent = `Selected ${selectionText(entry)}.`;
    return true;
  }
  function clearSelection() {
    marks.get(selected)?.classList.remove("gn-selected");
    selected = "";
    presentSelection();
    drawCamera();
    (origin?.isConnected ? origin : picker).focus({ preventScroll: true });
    origin = undefined;
    status.textContent = "Selection cleared.";
  }
  function revealSelection() {
    const entry = entries.get(selected);
    if (!entry) return;
    const route = entry.kind === "edge" ? layout.edges.find(({ edge }) => edge.id === entry.record.id) : undefined;
    const point = entry.kind === "node"
      ? layout.nodes.find(({ node }) => node.id === entry.record.id)
      : route && {
        x: route.source.x / 4 + route.control.x / 2 + route.target.x / 4,
        y: route.source.y / 4 + route.control.y / 2 + route.target.y / 4,
      };
    if (!point) return;
    camera = { x: point.x, y: point.y,
      zoom: clampZoom(Math.max(camera.zoom, 9 / (scale(1) * layout.nodeRadius))) };
    drawCamera();
    const box = map.getBoundingClientRect();
    const tree = map.getRootNode();
    const hitRoot = tree instanceof win.ShadowRoot ? tree : doc;
    const hitsAtCenter = hitRoot.elementsFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    if (!hitsAtCenter.includes(map)) {
      map.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
    }
    map.focus({ preventScroll: true });
    status.textContent = `Revealed ${selectionText(entry)}.`;
  }

  function render() {
    observation.textContent = options.describeObservation?.(layout.observation) ?? `Observation: ${layout.observation.id}`;
    empty.hidden = layout.nodes.length > 0;
    bandKey.textContent = layout.bands.length
      ? `Bands from center outward: ${layout.bands.map(({ label }) => label).join(" / ")}. Threads use the outer ring.`
      : "Threads use the outer ring.";
    scene.replaceChildren();
    entries = new Map();
    marks = new Map();
    placements = new Map(layout.nodes.map((point) => [point.node.id, point]));
    const placeholder = el("option", "", "No selection");
    placeholder.value = "";
    picker.replaceChildren(placeholder);
    picker.disabled = !layout.nodes.length;
    for (const { radius } of layout.bands) scene.append(svgEl("circle", { r: radius, class: "gn-ring" }));
    if (layout.threads) scene.append(svgEl("circle", { r: layout.threads.radius, class: "gn-ring gn-thread-ring" }));
    const group = (name: string) => {
      const result = el("optgroup");
      result.label = name;
      picker.append(result);
      return result;
    };
    const nodes = group("Nodes");
    const edges = group("Relationships");
    function register(entry: NetworkSelection<N, E>, mark: SVGElement, group: HTMLOptGroupElement, label: string) {
      const key = keyOf({ kind: entry.kind, id: entry.record.id });
      entries.set(key, entry);
      marks.set(key, mark);
      hits.set(mark, key);
      const title = svgEl("title");
      title.textContent = label;
      mark.prepend(title);
      const option = el("option", "", label);
      option.value = key;
      group.append(option);
      scene.append(mark);
    }
    const r = layout.nodeRadius;
    const clip = (point: NetworkPoint, toward: NetworkPoint, opposite: NetworkPoint) => {
      let length = Math.hypot(toward.x - point.x, toward.y - point.y);
      if (length <= r) {
        toward = opposite;
        length = Math.hypot(toward.x - point.x, toward.y - point.y);
      }
      return {
        x: point.x + (toward.x - point.x) * r / length,
        y: point.y + (toward.y - point.y) * r / length,
      };
    };
    for (const route of layout.edges) {
      const { source, target, control, edge } = route;
      const start = clip(source, control, target);
      const end = clip(target, control, source);
      const tangent = end.x === control.x && end.y === control.y ? start : control;
      const angle = Math.atan2(end.y - tangent.y, end.x - tangent.x) * 180 / Math.PI;
      const path = `M ${start.x} ${start.y} Q ${control.x} ${control.y} ${end.x} ${end.y}`;
      const mark = svgEl("g", { class: `gn-edge gn-${edge.role}`, "data-network-edge": edge.id });
      mark.append(svgEl("path", { d: path, class: "gn-edge-hit" }), svgEl("path", { d: path, class: "gn-edge-line" }),
        svgEl("path", { d: `M ${-r * 0.7} ${-r * 0.32} L 0 0 L ${-r * 0.7} ${r * 0.32}`,
          class: "gn-arrow", transform: `translate(${end.x} ${end.y}) rotate(${angle})` }));
      register({ kind: "edge", record: edge }, mark, edges, edgeLabel(route));
    }
    for (const { x, y, node } of layout.nodes) {
      const box = r / Math.SQRT2;
      const mark = svgEl("g", { class: `gn-node gn-${node.role}`, "data-network-node": node.id, transform: `translate(${x} ${y})` });
      if (node.role === "peer") mark.append(svgEl("circle", { r }));
      if (node.role === "center") mark.append(svgEl("rect", { x: -box, y: -box, width: 2 * box, height: 2 * box }));
      if (node.role === "thread") mark.append(svgEl("path", { d: `M 0 ${-r} L ${r} 0 L 0 ${r} L ${-r} 0 Z` }));
      register({ kind: "node", record: node }, mark, nodes, nodeLabel(node));
    }
    const retained = entries.has(selected);
    if (!retained) selected = "";
    marks.get(selected)?.classList.add("gn-selected");
    presentSelection();
    drawCamera();
    return retained;
  }

  const cancelGestures = bindNetworkGestures(map, signal, {
    move: (from, to) => zoomAt(from, to, camera.zoom),
    pinch: (at) => {
      const base = camera;
      return (to, factor) => zoomAt(at, to, base.zoom * factor, base);
    },
    zoom: (at, factor) => zoomAt(at, at, camera.zoom * factor),
  });
  map.addEventListener("click", (event) => {
    for (const target of event.composedPath()) {
      const key = hits.get(target);
      if (key && select(key, map)) {
        map.focus({ preventScroll: true });
        break;
      }
    }
  }, { signal });
  picker.addEventListener("change", () => {
    if (!picker.value) clearSelection();
    else select(picker.value, picker);
  }, { signal });
  map.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const delta: Record<string, NetworkPoint> = {
      ArrowLeft: { x: 40, y: 0 }, ArrowRight: { x: -40, y: 0 },
      ArrowUp: { x: 0, y: 40 }, ArrowDown: { x: 0, y: -40 },
    };
    if (Object.hasOwn(delta, event.key)) zoomAt({ x: 0, y: 0 }, delta[event.key]!, camera.zoom);
    else if (event.key === "+" || event.key === "=") centerZoom(1.35);
    else if (event.key === "-") centerZoom(1 / 1.35);
    else if (event.key === "Home") fit();
    else if (event.key === "Escape" && selected) clearSelection();
    else return;
    event.preventDefault();
  }, { signal });
  const resize = new win.ResizeObserver(([entry]) => {
    if (!entry || !active) return;
    ({ width, height } = entry.contentRect);
    cancelGestures();
    drawCamera();
  });
  const hadSelection = Boolean(selected);
  if (!render() && hadSelection) status.textContent = "Saved selection is not in this observation.";
  host.append(root);
  resize.observe(map);
  const browser: NetworkBrowser<N, E, O> = {
    getState() {
      const entry = entries.get(selected);
      return { version: 1, center: { x: camera.x, y: camera.y }, zoom: camera.zoom,
        selection: entry ? { kind: entry.kind, id: entry.record.id } : null };
    },
    update(next) {
      if (!active) throw new Error("Cannot update a destroyed network.");
      const result = layoutNetwork(next, options.layout);
      if (!result.ok) {
        status.textContent = `Network update rejected: ${result.diagnostics.map(({ id, message }) =>
          id ? `${id}: ${message}` : message).join(" ")}`;
        return result;
      }
      const tree = root.getRootNode();
      const focused = tree instanceof win.ShadowRoot ? tree.activeElement : doc.activeElement;
      const hadDetailsFocus = focused !== null && inspector.contains(focused);
      const hadSelection = Boolean(selected);
      cancelGestures();
      layout = result.value;
      const retained = render();
      if (hadDetailsFocus && (!retained || !focused?.isConnected)) {
        (retained ? reveal : picker.disabled ? map : picker).focus({ preventScroll: true });
      }
      if (!retained) origin = undefined;
      if (focused === picker && picker.disabled) map.focus({ preventScroll: true });
      status.textContent = hadSelection && !retained ? "Selection cleared: record is not in the new observation." : "Observation updated.";
      return { ok: true, value: undefined };
    },
    destroy() {
      if (!active) return;
      active = false;
      listeners.abort();
      cancelGestures();
      resize.disconnect();
      root.remove();
    },
  };
  return { ok: true, value: browser };
}
