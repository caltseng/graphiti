import { activeIn, button, el, svgEl } from "./dom.js";
import { createGlide, createMotion, glideTiming, interruptibleAnimation, motionEffect, roundScale, validateMotion,
  type MotionDiagnostic, type MotionHandle, type MotionOption } from "./motion.js";
import { layoutNetwork } from "./network.js";
import type { GraphData, GraphDiagnostic, Result } from "./index.js";
import type {
  NetworkBand, NetworkDiagnostic, NetworkEdge, NetworkLayout, NetworkNode,
  NetworkObservation, NetworkOptions, NetworkPoint,
} from "./network.js";
import { bindNetworkGestures } from "./network-gestures.js";
import { networkEdgeGeometry } from "./network-geometry.js";
import type { Network3D, Network3DMode } from "./network-3d.js";
import type { NetworkIdentity, NetworkScene } from "./network-scene.js";

export type NetworkSnapshot<N extends NetworkNode, E extends NetworkEdge, O extends NetworkObservation> =
  GraphData<N, E> & { readonly bands: readonly NetworkBand[]; readonly observation: O };
export type NetworkSelection<N extends NetworkNode, E extends NetworkEdge> =
  | { readonly kind: "node"; readonly record: N }
  | { readonly kind: "edge"; readonly record: E };

export interface NetworkBrowserState {
  readonly version: 1;
  readonly center: NetworkPoint;
  readonly zoom: number;
  readonly selection: NetworkIdentity | null;
}

export interface NetworkBrowserOptions<N extends NetworkNode, E extends NetworkEdge, O extends NetworkObservation> {
  readonly name: string;
  readonly layout: NetworkOptions;
  readonly state?: NetworkBrowserState;
  readonly describeObservation?: (observation: O) => string;
  readonly renderDetails?: (container: HTMLElement, selection: NetworkSelection<N, E>, observation: O) => void;
}

export interface NetworkBrowser<N extends NetworkNode, E extends NetworkEdge, O extends NetworkObservation> extends MotionHandle {
  getState(): NetworkBrowserState;
  update(data: NetworkSnapshot<N, E, O>): Result<undefined, NetworkDiagnostic | GraphDiagnostic>;
  destroy(): void;
}

type SpatialMount = {
  readonly map: HTMLElement;
  readonly mode: Network3DMode;
  setMode(mode: Network3DMode): boolean;
  show(key: string, label: string, scene?: NetworkScene): void;
  reveal(key: string): boolean;
  locate(key: string): NetworkPoint | undefined;
  resize(): void;
  destroy(): void;
};
export type NetworkSpatialAdapter = {
  prepare(layout: NetworkLayout<NetworkNode, NetworkEdge, NetworkObservation>): Result<NetworkScene, NetworkDiagnostic>;
  mount(elements: { map: HTMLElement; controls: HTMLElement; signal: AbortSignal }, scene: NetworkScene, events: {
    pick(key: string, from: HTMLElement): void;
    focusList(): void;
    cancel2D(): void;
  }): SpatialMount;
};

type Camera = { x: number; y: number; zoom: number };
const maxZoom = 32;
const minZoom = 0.5;
const clampZoom = (zoom: number) => Math.min(maxZoom, Math.max(minZoom, zoom));
const edgeRoles = { direct: "Observed direct", activity: "Observed thread activity", membership: "Thread membership" };
const nodeRoles = { center: "Center", peer: "Peer", thread: "Thread" };

export function mountNetwork<N extends NetworkNode, E extends NetworkEdge, O extends NetworkObservation>(
  host: HTMLElement, data: NetworkSnapshot<N, E, O>,
  options: NetworkBrowserOptions<N, E, O> & { readonly motion?: never },
): Result<NetworkBrowser<N, E, O>, NetworkDiagnostic | GraphDiagnostic>;
export function mountNetwork<N extends NetworkNode, E extends NetworkEdge, O extends NetworkObservation>(
  host: HTMLElement, data: NetworkSnapshot<N, E, O>, options: NetworkBrowserOptions<N, E, O> & MotionOption,
): Result<NetworkBrowser<N, E, O>, NetworkDiagnostic | GraphDiagnostic | MotionDiagnostic>;
export function mountNetwork<N extends NetworkNode, E extends NetworkEdge, O extends NetworkObservation>(
  host: HTMLElement,
  data: NetworkSnapshot<N, E, O>,
  options: NetworkBrowserOptions<N, E, O> & MotionOption,
): Result<NetworkBrowser<N, E, O>, NetworkDiagnostic | GraphDiagnostic | MotionDiagnostic> {
  const mounted = mountNetworkView(host, data, options);
  if (!mounted.ok) return mounted;
  const { getState, setMotion, update, destroy } = mounted.value;
  return { ok: true, value: { getState, setMotion, update, destroy } };
}

export function mountNetworkView<N extends NetworkNode, E extends NetworkEdge, O extends NetworkObservation>(
  host: HTMLElement, data: NetworkSnapshot<N, E, O>, options: NetworkBrowserOptions<N, E, O> & MotionOption,
  adapter?: NetworkSpatialAdapter,
): Result<Network3D<N, E, O>, NetworkDiagnostic | GraphDiagnostic | MotionDiagnostic> {
  const config = validateMotion(options.motion);
  if (!config.ok) return config;
  const initial = layoutNetwork(data, options.layout);
  if (!initial.ok) return initial;
  const initialScene = adapter?.prepare(initial.value);
  if (initialScene && !initialScene.ok) return initialScene;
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
  const motion = createMotion(win, config.value);
  const listeners = new win.AbortController();
  const { signal } = listeners;
  const root = el(doc, "section", "gn");
  root.setAttribute("aria-label", options.name);
  const observation = el(doc, "p", "gn-observation");
  const legend = el(doc, "ul", "gn-legend");
  legend.setAttribute("aria-label", "Map legend");
  const bandKey = el(doc, "p", "gn-band-key");
  const controls = el(doc, "div", "gn-controls");
  const grid = el(doc, "div", "gn-grid");
  const map = el(doc, "div", "gn-map");
  map.tabIndex = 0;
  map.setAttribute("role", "region");
  map.setAttribute("aria-label", `${options.name} map; arrow keys pan, plus and minus zoom, Home fits`);
  const svg = svgEl(doc, "svg", { "aria-hidden": "true" });
  const scene = svgEl(doc, "g");
  const mapLabel = svgEl(doc, "text", { class: "gn-label", "text-anchor": "middle" });
  svg.append(scene, mapLabel);
  const empty = el(doc, "p", "gn-empty", "No records for this observation.");
  map.append(svg, empty);
  const info = el(doc, "div", "gn-info");
  const chooser = el(doc, "label", "gn-chooser", "Find a node or relationship");
  const picker = el(doc, "select");
  chooser.append(picker);
  const inspector = el(doc, "div", "gn-inspector");
  const details = el(doc, "div", "gn-details");
  const status = el(doc, "p", "gn-status");
  status.setAttribute("role", "status");
  const clear = button(doc, "Clear selection", clearSelection, signal);
  const reveal = button(doc, "Reveal selection", revealSelection, signal);
  inspector.append(clear, reveal, details);
  info.append(chooser, inspector);
  grid.append(map, info);
  root.append(observation, legend, bandKey, controls, grid, status);
  for (const [symbol, label] of [
    ["center", "Center (square)"], ["peer", "Peer (circle)"], ["thread", "Thread (diamond)"],
    ["direct", "Observed direct (solid)"], ["activity", "Thread activity (dashes)"],
    ["membership", "Membership (dots)"],
  ] as const) {
    const item = el(doc, "li");
    const swatch = el(doc, "span", `gn-swatch gn-${symbol}`);
    swatch.setAttribute("aria-hidden", "true");
    item.append(swatch, doc.createTextNode(label));
    legend.append(item);
  }

  const keyOf = ({ kind, id }: NetworkIdentity) => JSON.stringify([kind, id]);
  let entries = new Map<string, NetworkSelection<N, E>>();
  let marks = new Map<string, SVGElement>();
  let placements = new Map<string, NetworkPoint>();
  const hits = new WeakMap<EventTarget, string>();
  let selected = saved?.selection ? keyOf(saved.selection) : "";
  let origin: HTMLElement | undefined;
  let spatial: SpatialMount | undefined;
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
  function placeCamera(from: NetworkPoint, to: NetworkPoint, zoom: number, base = camera) {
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
  const glide = createGlide(win);
  const gliding = () => motion.enabled("glide") && motion.level() === "full";
  let zoomSettle: ReturnType<typeof interruptibleAnimation> | undefined;
  let settleTimer: number | undefined;
  /** Stop a coasting pan or settling zoom where it is; the camera is already live. */
  function haltGlide() {
    glide.stop();
    zoomSettle?.stop();
    zoomSettle = undefined;
    if (settleTimer !== undefined) win.clearTimeout(settleTimer);
    settleTimer = undefined;
  }
  // After a wheel or pinch zoom rests, ease the zoom to a round scale about the same point.
  function scheduleZoomSettle(at: NetworkPoint) {
    if (settleTimer !== undefined) win.clearTimeout(settleTimer);
    settleTimer = undefined;
    if (!gliding()) return;
    settleTimer = win.setTimeout(() => {
      settleTimer = undefined;
      const target = roundScale(camera.zoom, minZoom, maxZoom);
      if (!active || !gliding() || Math.abs(Math.log(target / camera.zoom)) < 1e-3) return;
      const animation = interruptibleAnimation(win, camera.zoom, (zoom) => placeCamera(at, at, zoom));
      zoomSettle = animation;
      animation.to(target, glideTiming.settle, (progress) => 1 - (1 - progress) ** 3, () => {
        if (zoomSettle === animation) zoomSettle = undefined;
      });
    }, glideTiming.wheelIdle);
  }
  const panPoint = (factor = scale()) => ({ x: -camera.x * factor, y: -camera.y * factor });
  function releaseGlide() {
    const factor = scale();
    const { minX, minY, maxX, maxY } = layout.bounds;
    if (!Number.isFinite(factor) || factor <= 0) return glide.reset();
    glide.release(panPoint(factor), {
      bounds: { minX: -maxX * factor, maxX: -minX * factor, minY: -maxY * factor, maxY: -minY * factor },
      paint: ({ x, y }) => {
        camera = { ...camera, x: -x / factor, y: -y / factor };
        drawCamera();
      },
      done() {},
    });
  }
  function zoomAt(from: NetworkPoint, to: NetworkPoint, zoom: number, base = camera) {
    haltGlide();
    placeCamera(from, to, zoom, base);
  }
  const centerZoom = (factor: number) => {
    const center = { x: width / 2, y: height / 2 };
    zoomAt(center, center, camera.zoom * factor);
  };
  function fit() {
    haltGlide();
    camera = midpoint();
    drawCamera();
  }
  controls.append(button(doc, "Zoom in", () => centerZoom(1.35), signal), button(doc, "Zoom out", () => centerZoom(1 / 1.35), signal),
    button(doc, "Fit map", fit, signal));

  const bandLabel = (node: N) => layout.bands.find(({ id }) => id === node.bandId)?.label;
  const nodeLabel = (node: N) => `${node.label} [${node.id}] - ${bandLabel(node) ?? nodeRoles[node.role]}`;
  const edgeLabel = (route: NetworkLayout<N, E, O>["edges"][number]) =>
    `${edgeRoles[route.edge.role]}: ${route.edge.label} [${route.edge.id}] - ${route.source.node.label} [${route.edge.source}] to ${route.target.node.label} [${route.edge.target}]`;
  function selectionText(entry: NetworkSelection<N, E>) {
    if (entry.kind === "node") return nodeLabel(entry.record);
    const route = layout.edges.find(({ edge }) => edge.id === entry.record.id);
    return route ? edgeLabel(route) : entry.record.label;
  }
  function presentSpatial(scene?: NetworkScene) {
    if (!spatial) return;
    const entry = entries.get(selected);
    spatial.show(selected, entry ? `Selected: ${entry.record.label} [${entry.record.id}]`
      : layout.center ? `Center: ${layout.center.node.label}` : "No records for this observation.", scene);
  }
  function presentSelection(scene?: NetworkScene) {
    presentSpatial(scene);
    const entry = entries.get(selected);
    picker.value = selected;
    inspector.hidden = !entry;
    details.replaceChildren();
    if (!entry) return;
    details.append(el(doc, "h3", "", selectionText(entry)));
    if (entry.record.evidenceKeys?.length) {
      details.append(el(doc, "p", "", `Evidence: ${entry.record.evidenceKeys.join(", ")}`));
    }
    if (entry.kind === "node") {
      const related = layout.incidentEdges(entry.record.id);
      if (related.length) {
        const label = el(doc, "label", "gn-chooser", "Incident relationships");
        const incident = el(doc, "select");
        const prompt = el(doc, "option", "", "Choose a relationship");
        prompt.value = "";
        incident.append(prompt);
        for (const route of related) {
          const option = el(doc, "option", "", edgeLabel(route));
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
      const custom = el(doc, "div");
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
    const activeMap = spatial?.mode === "3d" ? spatial.map : map;
    (origin?.isConnected && (origin === picker || origin === activeMap) ? origin : picker).focus({ preventScroll: true });
    origin = undefined;
    status.textContent = "Selection cleared.";
  }
  function revealSelection() {
    const entry = entries.get(selected);
    if (!entry) return;
    if (spatial?.mode === "3d") {
      if (spatial.reveal(selected)) {
        focusMap(spatial.map);
        status.textContent = `Revealed ${selectionText(entry)}.`;
      }
      return;
    }
    const route = entry.kind === "edge" ? layout.edges.find(({ edge }) => edge.id === entry.record.id) : undefined;
    const point = entry.kind === "node"
      ? layout.nodes.find(({ node }) => node.id === entry.record.id)
      : route && {
        x: route.source.x / 4 + route.control.x / 2 + route.target.x / 4,
        y: route.source.y / 4 + route.control.y / 2 + route.target.y / 4,
      };
    if (!point) return;
    haltGlide();
    camera = { x: point.x, y: point.y,
      zoom: clampZoom(Math.max(camera.zoom, 9 / (scale(1) * layout.nodeRadius))) };
    drawCamera();
    focusMap(map);
    status.textContent = `Revealed ${selectionText(entry)}.`;
  }
  function focusMap(surface: HTMLElement) {
    const box = surface.getBoundingClientRect();
    const tree = surface.getRootNode();
    const hitRoot = tree instanceof win.ShadowRoot ? tree : doc;
    const hitsAtCenter = hitRoot.elementsFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    if (!hitsAtCenter.includes(surface)) {
      surface.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
    }
    surface.focus({ preventScroll: true });
  }

  function render(spatialScene?: NetworkScene) {
    observation.textContent = options.describeObservation?.(layout.observation) ?? `Observation: ${layout.observation.id}`;
    empty.hidden = layout.nodes.length > 0;
    bandKey.textContent = layout.bands.length
      ? `Bands from center outward: ${layout.bands.map(({ label }) => label).join(" / ")}. Threads use the outer ring.`
      : "Threads use the outer ring.";
    scene.replaceChildren();
    entries = new Map();
    marks = new Map();
    placements = new Map(layout.nodes.map((point) => [point.node.id, point]));
    const placeholder = el(doc, "option", "", "No selection");
    placeholder.value = "";
    picker.replaceChildren(placeholder);
    picker.disabled = !layout.nodes.length;
    for (const { radius } of layout.bands) scene.append(svgEl(doc, "circle", { r: radius, class: "gn-ring" }));
    if (layout.threads) scene.append(svgEl(doc, "circle", { r: layout.threads.radius, class: "gn-ring gn-thread-ring" }));
    const group = (name: string) => {
      const result = el(doc, "optgroup");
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
      const title = svgEl(doc, "title");
      title.textContent = label;
      mark.prepend(title);
      const option = el(doc, "option", "", label);
      option.value = key;
      group.append(option);
      scene.append(mark);
    }
    const r = layout.nodeRadius;
    for (const route of layout.edges) {
      const { edge } = route;
      const { path, arrow, transform } = networkEdgeGeometry(route, r);
      const mark = svgEl(doc, "g", { class: `gn-edge gn-${edge.role}`, "data-network-edge": edge.id });
      mark.append(svgEl(doc, "path", { d: path, class: "gn-edge-hit" }), svgEl(doc, "path", { d: path, class: "gn-edge-line" }),
        svgEl(doc, "path", { d: arrow, class: "gn-arrow", transform }));
      register({ kind: "edge", record: edge }, mark, edges, edgeLabel(route));
    }
    for (const { x, y, node } of layout.nodes) {
      const box = r / Math.SQRT2;
      const mark = svgEl(doc, "g", { class: `gn-node gn-${node.role}`, "data-network-node": node.id, transform: `translate(${x} ${y})` });
      if (node.role === "peer") mark.append(svgEl(doc, "circle", { r }));
      if (node.role === "center") mark.append(svgEl(doc, "rect", { x: -box, y: -box, width: 2 * box, height: 2 * box }));
      if (node.role === "thread") mark.append(svgEl(doc, "path", { d: `M 0 ${-r} L ${r} 0 L 0 ${r} L ${-r} 0 Z` }));
      register({ kind: "node", record: node }, mark, nodes, nodeLabel(node));
    }
    const retained = entries.has(selected);
    if (!retained) selected = "";
    marks.get(selected)?.classList.add("gn-selected");
    presentSelection(spatialScene);
    drawCamera();
    return retained;
  }

  let pinchAt: NetworkPoint | undefined;
  let draggedSinceDown = false;
  const cancelGestures = bindNetworkGestures(map, signal, {
    move: (from, to) => {
      draggedSinceDown = true;
      zoomAt(from, to, camera.zoom);
      if (gliding()) glide.track(panPoint());
    },
    endDrag: (commit) => {
      if (commit && gliding()) releaseGlide();
      else glide.reset();
    },
    pinch: (at) => {
      haltGlide();
      glide.reset();
      const base = camera;
      return (to, factor) => {
        pinchAt = to;
        zoomAt(at, to, base.zoom * factor, base);
      };
    },
    endPinch: () => {
      glide.reset();
      if (pinchAt) scheduleZoomSettle(pinchAt);
      pinchAt = undefined;
    },
    zoom: (at, factor) => {
      zoomAt(at, at, camera.zoom * factor);
      scheduleZoomSettle(at);
    },
  });
  const glideInput = motionEffect(() => {
    const listeners = new win.AbortController();
    const capture = { capture: true, signal: listeners.signal };
    let stoppedByTap = false;
    // A press that stops a glide only stops it; lifting without a drag springs back inside the bounds.
    map.addEventListener("pointerdown", () => {
      stoppedByTap = glide.active;
      draggedSinceDown = false;
      haltGlide();
    }, capture);
    map.addEventListener("pointerup", () => {
      if (stoppedByTap && !draggedSinceDown) releaseGlide();
    }, capture);
    map.addEventListener("click", (event) => {
      if (!stoppedByTap || !event.detail) return;
      stoppedByTap = false;
      event.preventDefault();
      event.stopImmediatePropagation();
    }, capture);
    map.addEventListener("keydown", haltGlide, capture);
    return () => {
      listeners.abort();
      haltGlide();
    };
  });
  motion.observe("glide", () => glideInput(active && gliding()));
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
    haltGlide();
    cancelGestures();
    drawCamera();
  });
  const hadSelection = Boolean(selected);
  if (!render() && hadSelection) status.textContent = "Saved selection is not in this observation.";
  host.append(root);
  resize.observe(map);
  const focusList = () => (picker.disabled ? spatial?.mode === "3d" ? spatial.map : map : picker)
    .focus({ preventScroll: true });
  if (adapter && initialScene?.ok) {
    spatial = adapter.mount({ map, controls, signal }, initialScene.value, {
      pick: (key, from) => {
        if (select(key, from)) from.focus({ preventScroll: true });
      },
      focusList,
      cancel2D: () => {
        haltGlide();
        cancelGestures();
      },
    });
    presentSpatial();
  }
  const browser: Network3D<N, E, O> = {
    setMotion: motion.setMotion,
    get mode() { return spatial?.mode ?? "2d"; },
    setMode(mode) { return active && (spatial?.setMode(mode) ?? mode === "2d"); },
    locate(identity) { return spatial?.locate(keyOf(identity)); },
    resize() { spatial?.resize(); },
    getState() {
      const entry = entries.get(selected);
      return { version: 1, center: { x: camera.x, y: camera.y }, zoom: camera.zoom,
        selection: entry ? { kind: entry.kind, id: entry.record.id } : null };
    },
    update(next) {
      if (!active) throw new Error("Cannot update a destroyed network.");
      const result = layoutNetwork(next, options.layout);
      function reject<T extends NetworkDiagnostic | GraphDiagnostic>(diagnostics: readonly T[]) {
        status.textContent = `Network update rejected: ${diagnostics.map(({ id, message }) =>
          id ? `${id}: ${message}` : message).join(" ")}`;
        return { ok: false as const, diagnostics };
      }
      if (!result.ok) return reject(result.diagnostics);
      const nextScene = adapter?.prepare(result.value);
      if (nextScene && !nextScene.ok) return reject(nextScene.diagnostics);
      const focused = activeIn(root);
      const hadDetailsFocus = focused !== null && inspector.contains(focused);
      const hadSelection = Boolean(selected);
      haltGlide();
      cancelGestures();
      layout = result.value;
      const retained = render(nextScene?.value);
      if (hadDetailsFocus && (!retained || !focused?.isConnected)) {
        if (retained) reveal.focus({ preventScroll: true });
        else focusList();
      }
      if (!retained) origin = undefined;
      if (focused === picker && picker.disabled) focusList();
      status.textContent = hadSelection && !retained ? "Selection cleared: record is not in the new observation." : "Observation updated.";
      return { ok: true, value: undefined };
    },
    destroy() {
      if (!active) return;
      active = false;
      haltGlide();
      glideInput(false);
      motion.destroy();
      listeners.abort();
      cancelGestures();
      resize.disconnect();
      spatial?.destroy();
      spatial = undefined;
      root.remove();
    },
  };
  return { ok: true, value: browser };
}
