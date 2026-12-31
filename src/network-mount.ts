import { activeIn, button, el, svgEl } from "./dom.js";
import { appendCitations, type ChartCitation } from "./chart-citations.js";
import { chartEntrance, edgeFeedback, entranceSequence } from "./chart-appearance.js";
import { createGlide, createMotion, glideTiming, interruptibleAnimation, motionEffect, roundScale, validateMotion,
  type MotionDiagnostic, type MotionHandle, type MotionOption } from "./motion.js";
import { bindDataFlip } from "./data-motion.js";
import { layoutNetwork } from "./network.js";
import type { GraphData, GraphDiagnostic, Result } from "./index.js";
import type {
  NetworkBand, NetworkDiagnostic, NetworkEdge, NetworkLane, NetworkLayout, NetworkNode,
  NetworkObservation, NetworkOptions, NetworkPoint,
} from "./network.js";
import { bindNetworkGestures } from "./network-gestures.js";
import { networkBandAnnuli, networkBandShading } from "./network-band-shading.js";
import { networkCompound } from "./network-compound.js";
import { networkEdgeGeometry } from "./network-geometry.js";
import { applyNetworkStroke, decorateNetworkNode, networkBadgeNames, networkMarkText, networkNodeCaption,
  type NetworkEdgePresentation, type NetworkMemberPresentation, type NetworkNodePresentation, type NetworkRing,
  type NetworkRingPresentation } from "./network-presentation.js";
import { networkFades, prepareNetworkTime, type NetworkPeriod } from "./network-time.js";
import type { Network3D, Network3DMode } from "./network-3d.js";
import type { NetworkIdentity, NetworkScene } from "./network-scene.js";

export type NetworkSnapshot<N extends NetworkNode, E extends NetworkEdge, O extends NetworkObservation> =
  GraphData<N, E> & { readonly bands: readonly NetworkBand[]; readonly observation: O;
    readonly periods?: readonly NetworkPeriod[] };
export type NetworkSelection<N extends NetworkNode, E extends NetworkEdge> =
  | { readonly kind: "node"; readonly record: N }
  | { readonly kind: "edge"; readonly record: E };

export interface NetworkBrowserState {
  readonly version: 1;
  readonly center: NetworkPoint;
  readonly zoom: number;
  readonly selection: NetworkIdentity | null;
}

export interface NetworkSelectionChange<N extends NetworkNode, E extends NetworkEdge, O extends NetworkObservation> {
  readonly selection: NetworkSelection<N, E> | null;
  readonly observation: O;
  readonly reason: "mount" | "select" | "clear" | "update" | "period";
}

export interface NetworkViewChange {
  readonly state: NetworkBrowserState;
  readonly date: string | null;
}

export interface NetworkMemberActivation<N extends NetworkNode, O extends NetworkObservation> {
  readonly group: N;
  readonly member: NetworkMemberPresentation;
  readonly observation: O;
}

export interface NetworkBrowserOptions<N extends NetworkNode, E extends NetworkEdge, O extends NetworkObservation> {
  readonly name: string;
  readonly layout: NetworkOptions;
  readonly state?: NetworkBrowserState;
  readonly describeObservation?: (observation: O) => string;
  readonly citations?: (selection: NetworkSelection<N, E>, observation: O) => readonly ChartCitation[] | undefined;
  readonly renderDetails?: (container: HTMLElement, selection: NetworkSelection<N, E>, observation: O) => void;
  readonly showDetails?: boolean;
  /** Omit the built-in picker when the host supplies an accessible equivalent. Defaults to true. */
  readonly showPicker?: boolean;
  readonly onSelectionChange?: (change: NetworkSelectionChange<N, E, O>) => void;
  readonly onViewChange?: (change: NetworkViewChange) => void;
  readonly onMemberActivate?: (activation: NetworkMemberActivation<N, O>) => void;
  readonly readableLabels?: boolean;
  /** Keep record name and caption together; the priority variant keeps visible group names on the map. */
  readonly nodeLabels?: "anchored" | "anchored-priority-groups";
  /** Show labels from presentRing as unnumbered pills on a shared radial line. */
  readonly bandLabels?: "on-ring";
  /** In the 2D-only mount, show center relationships only as a passive hint for the active node. */
  readonly centerEdges?: "focused";
  /** In the 2D-only mount, draw straight hints for the active person's direct center link and visible related groups. */
  readonly personFocusConnectors?: "straight";
  /** Defaults to the three-per-page fan. Rings show up to forty members together. */
  readonly memberFan?: "paged" | "rings" | "focus";
  /**
   * With `memberFan: "focus"`, `"stationary"` opens the roster over a still scene after a short pointer
   * intent instead of fitting the scene around the group. Defaults to `"fit"`.
   */
  readonly focusPreview?: "fit" | "stationary";
  /**
   * Keep the exact rendered 2D scale and world center across updates and period changes whose layout bounds
   * differ; Fit map, Home and `fit()` rescale against the current bounds. Defaults to false.
   */
  readonly stableCamera?: boolean;
  /** A nonblank replacement for the generated picker and accessible record name. */
  readonly selectionLabel?: (selection: NetworkSelection<N, E>, observation: O) => string | undefined;
  readonly nodeShape?: "role" | "circle";
  readonly presentNode?: (node: N, observation: O) => NetworkNodePresentation | undefined;
  readonly presentEdge?: (edge: E, observation: O) => NetworkEdgePresentation | undefined;
  readonly presentRing?: (ring: NetworkRing<N>, observation: O) => NetworkRingPresentation | undefined;
}

export interface NetworkBrowser<N extends NetworkNode, E extends NetworkEdge, O extends NetworkObservation> extends MotionHandle {
  getState(): NetworkBrowserState;
  select(identity: NetworkIdentity): boolean;
  clearSelection(): void;
  revealSelection(): boolean;
  fit(): void;
  /** Select a supplied period's ISO date. Returns false if unavailable in the current view. */
  setDate(date: string): boolean;
  update(data: NetworkSnapshot<N, E, O>): Result<undefined, NetworkDiagnostic | GraphDiagnostic>;
  destroy(): void;
}

type SpatialMount = {
  readonly map: HTMLElement;
  readonly mode: Network3DMode;
  setMode(mode: Network3DMode): boolean;
  fit(): void;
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
    modeChanged(mode: Network3DMode): void;
  }): SpatialMount;
};

type Camera = { x: number; y: number; zoom: number };
const maxZoom = 32;
const minZoom = 0.5;
const clampZoom = (zoom: number) => Math.min(maxZoom, Math.max(minZoom, zoom));
const edgeRoles = { direct: "Observed direct", activity: "Observed thread activity", membership: "Thread membership" };
const nodeRoles = { center: "Center", peer: "Peer", thread: "Thread" };
const routeMidpoint = ({ source, control, target }: { source: NetworkPoint; control: NetworkPoint; target: NetworkPoint }) => ({
  x: source.x / 4 + control.x / 2 + target.x / 4,
  y: source.y / 4 + control.y / 2 + target.y / 4,
});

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
  const { getState, select, clearSelection, revealSelection, fit, setDate, setMotion, update, destroy } = mounted.value;
  return { ok: true, value: { getState, select, clearSelection, revealSelection, fit, setDate, setMotion, update, destroy } };
}

export function mountNetworkView<N extends NetworkNode, E extends NetworkEdge, O extends NetworkObservation>(
  host: HTMLElement, data: NetworkSnapshot<N, E, O>, options: NetworkBrowserOptions<N, E, O> & MotionOption,
  adapter?: NetworkSpatialAdapter,
): Result<Network3D<N, E, O>, NetworkDiagnostic | GraphDiagnostic | MotionDiagnostic> {
  const config = validateMotion(options.motion);
  if (!config.ok) return config;
  const { mode: layoutMode = "radar" } = options.layout;
  const packed = layoutMode === "packed-rings";
  if (adapter && packed) {
    return { ok: false, diagnostics: [{
      code: "invalid-layout-mode", id: null, field: "mode", message: "The spatial network mount supports only radar.",
    }] };
  }
  const layoutOptions = (): NetworkOptions => {
    const { nodeRadius, gap } = options.layout;
    return { nodeRadius, gap, mode: layoutMode };
  };
  const initialSettings = layoutOptions();
  const initial = layoutNetwork(data, initialSettings);
  if (!initial.ok) return initial;
  const prepared = data.periods?.length ? prepareNetworkTime(data, initialSettings) : undefined;
  if (prepared && !prepared.ok) return prepared;
  const initialScene = adapter?.prepare(initial.value);
  if (initialScene && !initialScene.ok) return initialScene;
  let baseLayout = initial.value;
  let layout = baseLayout;
  let time = prepared?.value;
  let date: string | undefined;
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
  const { AbortController } = win;
  const listeners = new AbortController();
  const { signal } = listeners;
  const root = el(doc, "section", "gn");
  root.setAttribute("aria-label", options.name);
  const observation = el(doc, "p", "gn-observation");
  const legend = el(doc, "ul", "gn-legend");
  legend.setAttribute("aria-label", "Map legend");
  const bandKey = el(doc, "p", "gn-band-key");
  const controls = el(doc, "div", "gn-controls");
  const grid = el(doc, "div", "gn-grid");
  if (options.showDetails === false) grid.classList.add("gn-external-details");
  const map = el(doc, "div", "gn-map");
  map.tabIndex = 0;
  map.setAttribute("role", "region");
  map.setAttribute("aria-label", `${options.name} map; arrow keys pan, plus and minus zoom, Home fits`);
  const svg = svgEl(doc, "svg", { "aria-hidden": "true" });
  const offsetLayer = svgEl(doc, "g");
  const scene = svgEl(doc, "g");
  const bandShading = networkBandShading(host, map, scene, signal);
  const changes = bindDataFlip(motion, function* () {
    for (const node of scene.querySelectorAll<SVGElement>("[data-network-node]")) {
      yield [node.dataset.networkNode!, node] as const;
    }
  }, undefined, scene);
  const mapLabel = svgEl(doc, "text", { class: "gn-label", "text-anchor": "middle" });
  const rings = options.memberFan === "rings" || options.memberFan === "focus";
  if (rings) offsetLayer.append(scene);
  svg.append(rings ? offsetLayer : scene, mapLabel);
  const empty = el(doc, "p", "gn-empty", "No records for this observation.");
  map.append(svg, empty);
  const info = el(doc, "div", "gn-info");
  const picker = options.showPicker === false ? undefined : el(doc, "select");
  const entrance = chartEntrance(root, motion);
  const inspector = el(doc, "div", "gn-inspector");
  const details = el(doc, "div", "gn-details");
  const status = el(doc, "p", "gn-status");
  status.setAttribute("role", "status");
  const clear = button(doc, "Clear selection", clearSelection, signal);
  const reveal = button(doc, "Reveal selection", revealSelection, signal);
  inspector.append(clear, reveal, details);
  if (picker) {
    const chooser = el(doc, "label", "gn-chooser", "Find a node or relationship");
    chooser.append(picker);
    info.append(chooser);
  }
  if (options.showDetails !== false) info.append(inspector);
  const priorityGroups = options.nodeLabels === "anchored-priority-groups";
  const anchored = options.nodeLabels === "anchored" || priorityGroups;
  const onRing = Boolean(options.presentRing) &&
    (options.bandLabels === "on-ring" || (packed && options.memberFan !== "focus"));
  const readableLabels = anchored || Boolean(options.readableLabels);
  const bandOverflow = (options.memberFan === "focus" && options.presentRing) || onRing || anchored
    ? el(doc, "ul", "gn-band-overflow") : undefined;
  const overflowLeaders = anchored ? svgEl(doc, "svg", { class: "gn-overflow-leaders", "aria-hidden": "true" }) : undefined;
  if (bandOverflow || packed) {
    const mapColumn = el(doc, "div", anchored ? "gn-map-column" : "");
    mapColumn.append(map);
    if (bandOverflow) {
      bandOverflow.hidden = true;
      bandOverflow.setAttribute("aria-label", anchored ? "Map label key" : "Band labels");
      mapColumn.append(bandOverflow);
    }
    if (packed) mapColumn.append(bandKey);
    if (overflowLeaders) mapColumn.append(overflowLeaders);
    grid.append(mapColumn, info);
  } else grid.append(map, info);
  root.append(observation, legend);
  if (!packed) root.append(bandKey);
  root.append(controls, grid, status);
  const circles = options.nodeShape === "circle";
  for (const [symbol, label] of [
    ["center", circles ? "Center" : "Center (square)"], ["peer", circles ? "Peer" : "Peer (circle)"],
    ["thread", circles ? "Thread" : "Thread (diamond)"],
    ["direct", "Observed direct (solid)"], ["activity", "Thread activity (dashes)"],
    ["membership", "Membership (dots)"],
  ] as const) {
    const item = el(doc, "li");
    const swatch = el(doc, "span", `gn-swatch gn-${symbol}${circles && Object.hasOwn(nodeRoles, symbol) ? " gn-circle" : ""}`);
    swatch.setAttribute("aria-hidden", "true");
    item.append(swatch, doc.createTextNode(label));
    legend.append(item);
  }

  const keyOf = ({ kind, id }: NetworkIdentity) => JSON.stringify([kind, id]);
  const focusedCenterEdges = !adapter && options.centerEdges === "focused";
  const straightPersonFocus = !adapter && options.personFocusConnectors === "straight";
  const centerHint = focusedCenterEdges ? svgEl(doc, "path", { class: "gn-center-hint gn-edge-line" }) : undefined;
  let pointedNode: string | undefined;
  let focusedNode: string | undefined;
  const compound = readableLabels || options.presentNode || options.presentRing || straightPersonFocus ? networkCompound<N>(map, signal, readableLabels,
    (id) => select(keyOf({ kind: "node", id }), map),
    (group, member) => {
      if (options.onMemberActivate) options.onMemberActivate({ group, member, observation: layout.observation });
      else select(keyOf({ kind: "node", id: member.id }), map, map);
    }, mapLabel, rings, offsetLayer, Boolean(options.presentRing), options.memberFan === "focus",
    () => motion.level() === "full", { packed, bandOverflow, overflowLeaders, onRing, anchored, priorityGroups,
      directCenter: straightPersonFocus ? (id) => layout.incidentEdges(id).some(({ edge }) => edge.role === "direct" && touchesCenter(edge))
        ? layout.center?.node.id : undefined : undefined }, centerHint ? (id) => {
      focusedNode = id;
      drawCenterHint();
    } : undefined, options.memberFan === "focus" && options.focusPreview === "stationary") : undefined;
  let entries = new Map<string, NetworkSelection<N, E>>();
  let marks = new Map<string, SVGElement>();
  let placements = new Map<string, NetworkPoint>();
  const hits = new WeakMap<EventTarget, string>();
  const fades = networkFades(win, scene);
  let temporal: {
    label: HTMLLabelElement; slider: HTMLInputElement; caption: HTMLSpanElement; abort: AbortController;
    edges: SVGGElement; nodes: SVGGElement; cache: Map<string, SVGElement>;
  } | undefined;
  let selected = saved?.selection ? keyOf(saved.selection) : "";
  let origin: HTMLElement | undefined;
  let spatial: SpatialMount | undefined;
  let mode: Network3DMode = "2d";
  let active = true;
  let initialized = false;
  let viewFrame: number | undefined;
  let notifiedView: NetworkViewChange | undefined;
  const midpoint = () => ({
    x: layout.bounds.minX / 2 + layout.bounds.maxX / 2,
    y: layout.bounds.minY / 2 + layout.bounds.maxY / 2,
    zoom: 1,
  });
  let camera: Camera = saved ? { ...saved.center, zoom: saved.zoom } : midpoint();
  // A stable camera measures zoom against the bounds at mount or the last explicit fit.
  let fitBounds: NetworkLayout<N, E, O>["bounds"] | undefined;
  let width = 1;
  let height = 1;
  let labelWidth = 0;
  function getState(): NetworkBrowserState {
    const entry = entries.get(selected);
    return { version: 1, center: { x: camera.x, y: camera.y }, zoom: camera.zoom,
      selection: entry ? { kind: entry.kind, id: entry.record.id } : null };
  }
  function notifyView() {
    if (!initialized || !active || !options.onViewChange || viewFrame !== undefined) return;
    viewFrame = win.requestAnimationFrame(() => {
      viewFrame = undefined;
      if (!active) return;
      const next = { state: getState(), date: temporal ? date ?? null : null };
      const prior = notifiedView;
      if (prior && next.date === prior.date && next.state.zoom === prior.state.zoom &&
          next.state.center.x === prior.state.center.x && next.state.center.y === prior.state.center.y &&
          next.state.selection?.id === prior.state.selection?.id &&
          next.state.selection?.kind === prior.state.selection?.kind) return;
      notifiedView = { state: getState(), date: next.date };
      options.onViewChange?.(next);
    });
  }
  function notifySelection(reason: NetworkSelectionChange<N, E, O>["reason"]) {
    if (!initialized || !active) return;
    options.onSelectionChange?.({ reason, selection: entries.get(selected) ?? null, observation: layout.observation });
  }
  function scale(zoom = camera.zoom) {
    const { minX, minY, maxX, maxY } = fitBounds ?? layout.bounds;
    return zoom * Math.min(
      Math.max(1, width - 32) / (maxX - minX),
      Math.max(1, height - 32) / (maxY - minY),
      Number.MAX_VALUE / maxZoom,
    );
  }
  function drawCamera(refreshed = false) {
    notifyView();
    const factor = scale();
    const transform = `translate(${width / 2} ${height / 2}) scale(${factor}) translate(${-camera.x} ${-camera.y})`;
    if (pointedNode !== undefined && scene.getAttribute("transform") !== transform) pointCenterHint();
    scene.setAttribute("transform", transform);
    const entry = entries.get(selected);
    drawMapLabel(factor, entry);
    compound?.view({ ...camera, scale: factor, width, height, radius: layout.nodeRadius * factor },
      entry?.kind === "node" ? entry.record.id : undefined, mode === "2d", refreshed);
  }
  function touchesCenter({ source, target }: E) {
    const center = layout.center?.node.id;
    return source === center || target === center;
  }
  function drawCenterHint() {
    if (!centerHint) return;
    const entry = entries.get(selected);
    const id = entry ? entry.kind === "node" ? entry.record.id : undefined : focusedNode ?? pointedNode;
    const route = id !== undefined && id !== layout.center?.node.id
      ? layout.incidentEdges(id).find(({ edge }) => touchesCenter(edge)) : undefined;
    if (!route) {
      centerHint.remove();
      return;
    }
    centerHint.setAttribute("d", networkEdgeGeometry(route, layout.nodeRadius).path);
    centerHint.setAttribute("class", `gn-center-hint gn-edge-line gn-center-hint-${route.edge.role}`);
    if (!centerHint.parentNode) {
      if (temporal) temporal.edges.prepend(centerHint);
      else if (bandShading.layer) bandShading.layer.after(centerHint);
      else scene.prepend(centerHint);
    }
  }
  function pointCenterHint(id?: string) {
    if (id === pointedNode) return;
    pointedNode = id;
    drawCenterHint();
  }
  function drawMapLabel(factor: number, entry: NetworkSelection<N, E> | undefined) {
    if (readableLabels) {
      mapLabel.textContent = "";
      return;
    }
    const node = !temporal && entry?.kind === "node" ? entry.record : layout.center?.node;
    const point = node && placements.get(node.id);
    const mark = node && marks.get(keyOf({ kind: "node", id: node.id }));
    if (!node || !point || mark?.hasAttribute("data-network-custom-label")) {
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
    const below = y + offset <= height - 4 && !mark?.hasAttribute("data-network-count-pill");
    mapLabel.setAttribute("y", String(Math.max(13, Math.min(height - 4, below ? y + offset : y - offset))));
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
  let dragging = false;
  let holdFeedback = (_held: boolean) => {};
  /** Stop a coasting pan or settling zoom where it is; the camera is already live. */
  function haltGlide() {
    glide.stop();
    zoomSettle?.stop();
    zoomSettle = undefined;
    if (settleTimer !== undefined) win.clearTimeout(settleTimer);
    settleTimer = undefined;
    if (!dragging) holdFeedback(false);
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
    if (!Number.isFinite(factor) || factor <= 0) {
      holdFeedback(false);
      return glide.reset();
    }
    const moving = glide.release(panPoint(factor), {
      bounds: { minX: -maxX * factor, maxX: -minX * factor, minY: -maxY * factor, maxY: -minY * factor },
      paint: ({ x, y }) => {
        camera = { ...camera, x: -x / factor, y: -y / factor };
        drawCamera();
      },
      done: () => holdFeedback(false),
    });
    if (!moving) holdFeedback(false);
  }
  function zoomAt(from: NetworkPoint, to: NetworkPoint, zoom: number, base = camera) {
    haltGlide();
    changes.stop();
    fades.finish();
    placeCamera(from, to, zoom, base);
  }
  const centerZoom = (factor: number) => {
    const center = { x: width / 2, y: height / 2 };
    zoomAt(center, center, camera.zoom * factor);
  };
  function fit() {
    if (!active) return;
    cancelGestures();
    haltGlide();
    fades.finish();
    if (fitBounds) fitBounds = layout.bounds;
    camera = midpoint();
    drawCamera();
  }
  controls.append(button(doc, "Zoom in", () => centerZoom(1.35), signal), button(doc, "Zoom out", () => centerZoom(1 / 1.35), signal),
    button(doc, "Fit map", fit, signal));

  const bandLabelsByNode = new Map<string, string>();
  const hostLabel = (entry: NetworkSelection<N, E>) => options.selectionLabel?.(entry, layout.observation)?.trim() || undefined;
  function nodeLabel(node: N) {
    const band = bandLabelsByNode.get(node.id);
    const role = nodeRoles[node.role];
    return `${node.label} [${node.id}] - ${band && node.role === "thread" ? `${role}; ${band}` : band ?? role}`;
  }
  const edgeLabel = (route: NetworkLayout<N, E, O>["edges"][number]) =>
    hostLabel({ kind: "edge", record: route.edge }) ??
      `${edgeRoles[route.edge.role]}: ${route.edge.label} [${route.edge.id}] - ${route.source.node.label} [${route.edge.source}] to ${route.target.node.label} [${route.edge.target}]${temporal && time?.undated.has(route.edge.id) ? " (undated)" : ""}`;
  function selectionText(entry: NetworkSelection<N, E>) {
    if (entry.kind === "node") return hostLabel(entry) ?? nodeLabel(entry.record);
    const route = layout.edges.find(({ edge }) => edge.id === entry.record.id);
    return route ? edgeLabel(route) : entry.record.label;
  }
  function presentSpatial(scene?: NetworkScene) {
    if (!spatial) return;
    const entry = entries.get(selected);
    spatial.show(selected, entry ? `Selected: ${hostLabel(entry) ?? `${entry.record.label} [${entry.record.id}]`}`
      : layout.center ? `Center: ${layout.center.node.label}` : "No records for this observation.", scene);
  }
  function presentSelection(scene?: NetworkScene) {
    presentSpatial(scene);
    const entry = entries.get(selected);
    if (picker) picker.value = selected;
    if (options.showDetails === false) return;
    inspector.hidden = !entry;
    details.replaceChildren();
    if (!entry) return;
    const heading = el(doc, "h3", "", selectionText(entry));
    appendCitations(heading, options.citations?.(entry, layout.observation));
    details.append(heading);
    if (entry.record.evidenceKeys?.length) {
      details.append(el(doc, "p", "", `Evidence: ${entry.record.evidenceKeys.join(", ")}`));
    }
    if (entry.kind === "node") {
      const related = layout.incidentEdges(entry.record.id)
        .filter(({ edge }) => !focusedCenterEdges || !touchesCenter(edge));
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
          if (incident.value) select(incident.value, origin ?? picker, reveal);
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
  function select(key: string, from?: HTMLElement, focus?: HTMLElement, pointer = false) {
    if (!active) return false;
    const entry = entries.get(key);
    if (!entry) return false;
    const changed = key !== selected;
    const prior = entries.get(selected);
    const keepCaptions = pointer && mode === "2d" && entry.kind === "node" && entry.record.role !== "thread" &&
      (!prior || (prior.kind === "node" && prior.record.role !== "thread")) &&
      !changes.running() && !scene.hasAttribute("data-network-fading") &&
      (!compound || compound.canKeepCaptions(entry.record.id));
    changes.stop();
    fades.finish();
    marks.get(selected)?.classList.remove("gn-selected");
    origin = from ?? origin;
    selected = key;
    compound?.select(entry.kind === "node" ? entry.record.id : undefined);
    drawCenterHint();
    marks.get(key)?.classList.add("gn-selected");
    presentSelection();
    if (keepCaptions) {
      notifyView();
      drawMapLabel(scale(), entry);
      compound?.drawSelection();
    } else drawCamera();
    status.textContent = `Selected ${selectionText(entry)}.`;
    focus?.focus({ preventScroll: true });
    if (changed) notifySelection("select");
    return true;
  }
  function clearSelection(restoreFocus = true) {
    if (!active || !selected) return;
    fades.finish();
    marks.get(selected)?.classList.remove("gn-selected");
    selected = "";
    pointedNode = focusedNode = undefined;
    compound?.select(undefined);
    drawCenterHint();
    presentSelection();
    drawCamera();
    const activeMap = spatial?.mode === "3d" ? spatial.map : map;
    if (restoreFocus) {
      if (origin?.isConnected && (origin === picker || origin === activeMap)) origin.focus({ preventScroll: true });
      else focusList();
    }
    origin = undefined;
    status.textContent = "Selection cleared.";
    notifySelection("clear");
  }
  function revealSelection(moveFocus = true) {
    if (!active) return false;
    const entry = entries.get(selected);
    if (!entry) return false;
    fades.finish();
    if (spatial?.mode === "3d") {
      if (!spatial.reveal(selected)) return false;
      if (moveFocus) focusMap(spatial.map);
      status.textContent = `Revealed ${selectionText(entry)}.`;
      return true;
    }
    const route = entry.kind === "edge" ? layout.edges.find(({ edge }) => edge.id === entry.record.id) : undefined;
    const point = entry.kind === "node"
      ? layout.nodes.find(({ node }) => node.id === entry.record.id)
      : route && routeMidpoint(route);
    if (!point) return false;
    cancelGestures();
    haltGlide();
    compound?.select(entry.kind === "node" ? entry.record.id : undefined, true);
    camera = { x: point.x, y: point.y,
      zoom: clampZoom(Math.max(camera.zoom, 9 / (scale(1) * layout.nodeRadius))) };
    drawCamera();
    if (moveFocus) focusMap(map);
    status.textContent = `Revealed ${selectionText(entry)}.`;
    return true;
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

  const packedBoundaries = new Map<string | undefined, SVGCircleElement>();

  function render(spatialScene?: NetworkScene, animate = false) {
    const focused = activeIn(root);
    const hadDetailsFocus = focused !== null && inspector.contains(focused);
    bandLabelsByNode.clear();
    for (const { label, members } of layout.bands) {
      for (const { node } of members) bandLabelsByNode.set(node.id, label);
    }
    observation.textContent = options.describeObservation?.(layout.observation) ?? `Observation: ${layout.observation.id}`;
    empty.hidden = layout.nodes.length > 0;
    const hasBandedThreads = layout.bands.some(({ members }) => members.some(({ node }) => node.role === "thread"));
    const threadKey = hasBandedThreads
      ? layout.threads ? " Threads without a band use the outer ring." : ""
      : " Threads use the outer ring.";
    bandKey.textContent = layout.bands.length
      ? `Bands from center outward: ${layout.bands.map(({ label, members }) =>
        temporal ? `${label} (${members.length})` : label).join(" / ")}.${threadKey}`
      : "Threads use the outer ring.";
    const layersAttached = temporal?.edges.parentNode === scene;
    pointedNode = focusedNode = undefined;
    centerHint?.remove();
    if (!layersAttached) {
      scene.replaceChildren();
      packedBoundaries.clear();
    }
    entries = new Map();
    marks = new Map();
    placements = new Map(layout.nodes.map((point) => [point.node.id, point]));
    if (picker) {
      const placeholder = el(doc, "option", "", "No selection");
      placeholder.value = "";
      picker.replaceChildren(placeholder);
      picker.disabled = !layout.nodes.length;
    }
    const bandCaptions: { radius: number; label: string; key: string; id: string }[] = [];
    const fills: (NetworkRingPresentation["fill"])[] = [];
    const ring = (identity: NetworkRing<N>, radius: number, className: string, key: string) => {
      const style = options.presentRing?.(identity, layout.observation);
      fills.push(style?.fill);
      const bandId = identity.kind === "band" ? identity.band.id : undefined;
      if (style?.label?.trim()) bandCaptions.push({ radius, label: style.label, key, id: bandId ?? "" });
      const existing = identity.packed ? packedBoundaries.get(bandId) : undefined;
      if (existing) {
        existing.removeAttribute("stroke");
        existing.removeAttribute("stroke-width");
        applyNetworkStroke(existing, style);
      } else if (!layersAttached) {
        const mark = svgEl(doc, "circle", {
          r: radius, class: className, ...(identity.packed && { "aria-hidden": "true" }),
        });
        applyNetworkStroke(mark, style);
        scene.append(mark);
        if (identity.packed) packedBoundaries.set(bandId, mark);
      }
    };
    if (layout.mode === "packed-rings") {
      const keyLabels: string[] = [];
      const packedRing = (identity: NetworkRing<N>, { radius, members, lanes }:
        NonNullable<NetworkRing<N>["packed"]> & { lanes: readonly NetworkLane<N>[] },
        key: string, fallback: string) => {
        if (!layersAttached) {
          for (const lane of lanes.slice(0, -1)) {
            scene.append(svgEl(doc, "circle", { r: lane.radius, class: "gn-ring gn-packed-lane", "aria-hidden": "true" }));
          }
        }
        const previous = bandCaptions.length;
        ring({ ...identity, packed: { radius, members } }, radius,
          `gn-ring gn-packed-boundary${identity.kind === "threads" ? " gn-thread-ring" : ""}`, key);
        if (previous === bandCaptions.length) keyLabels.push(`${key}: ${fallback}`);
      };
      layout.bands.forEach((band, i) => packedRing({ kind: "band", band }, band, `Ring ${i + 1}`, band.label));
      if (layout.threads) packedRing({ kind: "threads" }, layout.threads, "Threads ring", "Threads");
      bandKey.textContent = keyLabels.join(" / ");
      bandKey.hidden = !keyLabels.length;
    } else {
      layout.bands.forEach((band, i) => ring({ kind: "band", band }, band.radius, "gn-ring", `Ring ${i + 1}`));
      if (layout.threads) ring({ kind: "threads" }, layout.threads.radius, "gn-ring gn-thread-ring", "Threads ring");
    }
    if (!layersAttached && temporal) scene.append(temporal.edges, temporal.nodes);
    const group = (name: string) => {
      if (!picker) return undefined;
      const result = el(doc, "optgroup");
      result.label = name;
      picker.append(result);
      return result;
    };
    const nodes = group("Nodes");
    const edges = group("Relationships");
    const nextMarks = new Set<SVGElement>();
    function register(entry: NetworkSelection<N, E>, group: HTMLOptGroupElement | undefined, label: string,
      geometry: string, draw: () => SVGElement) {
      const key = keyOf({ kind: entry.kind, id: entry.record.id });
      const variant = temporal ? JSON.stringify([key, geometry]) : "";
      let mark = temporal?.cache.get(variant);
      if (!mark) {
        mark = draw();
        const title = svgEl(doc, "title");
        mark.prepend(title);
        temporal?.cache.set(variant, mark);
      }
      const title = mark.firstElementChild;
      if (title?.textContent !== label && title) title.textContent = label;
      entries.set(key, entry);
      marks.set(key, mark);
      hits.set(mark, key);
      mark.classList.toggle("gn-selected", key === selected);
      if (group) {
        const option = el(doc, "option", "", label);
        option.value = key;
        group.append(option);
      }
      if (!mark.parentNode) (temporal?.[entry.kind === "node" ? "nodes" : "edges"] ?? scene).append(mark);
      if (temporal) nextMarks.add(mark);
      return mark;
    }
    const r = layout.nodeRadius;
    const edgeMarks: { source: string; target: string; mark: SVGElement }[] = [];
    for (const route of layout.edges) {
      const { edge } = route;
      if (focusedCenterEdges && touchesCenter(edge)) continue;
      const { path, arrow, transform } = networkEdgeGeometry(route, r);
      const edgeMark = register({ kind: "edge", record: edge }, edges, edgeLabel(route), path, () => {
        const mark = svgEl(doc, "g", { class: `gn-edge gn-${edge.role}`, "data-network-edge": edge.id });
        const line = svgEl(doc, "path", { d: path, class: "gn-edge-line" });
        const arrowMark = svgEl(doc, "path", { d: arrow, class: "gn-arrow", transform });
        const style = options.presentEdge?.(edge, layout.observation);
        applyNetworkStroke(line, style);
        applyNetworkStroke(arrowMark, style);
        mark.append(svgEl(doc, "path", { d: path, class: "gn-edge-hit" }), line, arrowMark);
        if (style?.label) {
          const { x, y } = routeMidpoint(route);
          mark.append(networkMarkText(doc, style.label, x, y - r / 3, r * 0.8));
        }
        return mark;
      });
      if (compound) edgeMarks.push({ source: edge.source, target: edge.target, mark: edgeMark });
    }
    const presentation = [];
    for (const { x, y, node } of layout.nodes) {
      const box = r / Math.SQRT2;
      const transform = `translate(${x} ${y})`;
      const supplied = options.presentNode?.(node, layout.observation);
      const groupPortrait = rings && Boolean(supplied?.group || (node.role === "thread" && supplied?.avatar));
      const style: NetworkNodePresentation | undefined = groupPortrait && supplied?.avatarFit === undefined
        ? { ...supplied, avatarFit: "circle-cover" } : supplied;
      const badgeNames = networkBadgeNames(style?.badges);
      const accessibleLabel = hostLabel({ kind: "node", record: node });
      const caption = anchored ? networkNodeCaption(style, true) : undefined;
      const label = accessibleLabel ?? `${nodeLabel(node)}${caption ? `; ${caption}` : ""}${badgeNames ? `; ${badgeNames}` : ""}`;
      const mark = register({ kind: "node", record: node }, nodes, label, transform, () => {
        const mark = svgEl(doc, "g", { class: `gn-node gn-${node.role}${circles ? " gn-circle" : ""}`,
          "data-network-node": node.id, transform });
        const attrs = { class: "gn-node-shape" };
        const shape = circles || node.role === "peer" || style?.avatarFit === "circle-cover"
          ? svgEl(doc, "circle", { ...attrs, r })
          : node.role === "center" ? svgEl(doc, "rect", { ...attrs, x: -box, y: -box, width: 2 * box, height: 2 * box })
          : svgEl(doc, "path", { ...attrs, d: `M 0 ${-r} L ${r} 0 L 0 ${r} L ${-r} 0 Z` });
        applyNetworkStroke(shape, style);
        mark.append(shape);
        if (style) {
          decorateNetworkNode(mark, style, r, node.label, !readableLabels);
          if (style.label || style.showLabel === false) mark.setAttribute("data-network-custom-label", "");
          if (style.group?.countPill?.text.trim()) mark.setAttribute("data-network-count-pill", "");
        }
        return mark;
      });
      if (compound) presentation.push({ x, y, node, mark, ...(style && { style }), ...(accessibleLabel && { accessibleLabel }) });
    }
    compound?.replace(presentation, bandCaptions, edgeMarks);
    if (temporal) fades.show(nextMarks, animate);
    const annuli = fills.some(Boolean)
      ? networkBandAnnuli(layout.threads ? [...layout.bands, layout.threads] : layout.bands, r, layout.bounds.maxX)
      : [];
    bandShading.replace(annuli, fills);
    const retained = entries.has(selected);
    if (!retained) selected = "";
    map.setAttribute("aria-label", `${options.name} map; arrow keys pan, plus and minus zoom, Home fits${
      compound?.interactive ? ", R reveals the selection; Tab reaches the group navigator when visible" : ""}`);
    marks.get(selected)?.classList.add("gn-selected");
    drawCenterHint();
    presentSelection(spatialScene);
    if (hadDetailsFocus && (!retained || !focused?.isConnected)) {
      if (retained) reveal.focus({ preventScroll: true });
      else focusList();
    }
    drawCamera(true);
    return retained;
  }

  let pinchAt: NetworkPoint | undefined;
  let draggedSinceDown = false;
  function setDate(next: string) {
    if (!active || !temporal || !time?.layouts.has(next)) return false;
    if (next === date) return true;
    entrance.cancel();
    showPeriod(next, motion.level() === "full");
    notifySelection("period");
    return true;
  }
  function syncTimeAndNotify() {
    const previous = temporal;
    syncTime();
    if (previous !== temporal) notifySelection("period");
  }
  function showPeriod(next: string, animate: boolean, spatialScene?: NetworkScene) {
    if (!temporal || !time) return;
    cancelGestures();
    haltGlide();
    date = next;
    const index = time.periods.findIndex((period) => period.date === next);
    const period = time.periods[index]!;
    layout = time.layouts.get(next)!;
    temporal.slider.value = String(index);
    temporal.caption.textContent = period.label ?? next;
    temporal.slider.setAttribute("aria-valuetext", period.label ? `${period.label} (${next})` : next);
    const hadSelection = Boolean(selected);
    const keptSelection = render(spatialScene, animate);
    if (!keptSelection) origin = undefined;
    status.textContent = `Period: ${period.label ?? next}.${hadSelection && !keptSelection
      ? " Selection cleared: record is not in this period." : ""}`;
  }
  function removeTime() {
    if (!temporal) return;
    temporal.abort.abort();
    temporal.label.remove();
    temporal = undefined;
    fades.clear();
    layout = baseLayout;
  }
  function syncTime(refresh = false, spatialScene?: NetworkScene) {
    if (mode === "3d" || !motion.enabled("networkTime") || !time?.periods.length) {
      const hadTime = Boolean(temporal);
      const hadSliderFocus = temporal !== undefined && activeIn(root) === temporal.slider;
      if (hadTime) {
        cancelGestures();
        haltGlide();
      }
      removeTime();
      if (hadTime || refresh) render(spatialScene);
      if (hadTime && !refresh) status.textContent = "";
      if (hadSliderFocus) focusList();
      return;
    }
    if (temporal) {
      if (motion.level() !== "full") fades.finish();
      return;
    }
    const label = el(doc, "label", "gn-time");
    const slider = el(doc, "input");
    const caption = el(doc, "span");
    slider.setAttribute("aria-label", "Observation date");
    slider.type = "range";
    slider.min = "0";
    slider.max = String(time.periods.length - 1);
    const abort = new AbortController();
    slider.addEventListener("input", () => {
      const period = time?.periods[slider.valueAsNumber];
      if (period) setDate(period.date);
    }, { signal: abort.signal });
    label.append(el(doc, "strong", "", "Observation date"), slider, caption);
    controls.after(label);
    temporal = { label, slider, caption, abort, edges: svgEl(doc, "g"), nodes: svgEl(doc, "g"), cache: new Map() };
    showPeriod(date && time.layouts.has(date) ? date : time.periods[0]!.date, false, spatialScene);
  }

  const cancelGestures = bindNetworkGestures(map, signal, {
    move: (from, to) => {
      draggedSinceDown = true;
      // Pointer capture, release and marks gliding under a still pointer would flip feedback on every edge
      // each time; feedback rests until the pan does.
      if (!dragging) compound?.dismiss();
      pointCenterHint();
      dragging = true;
      holdFeedback(true);
      zoomAt(from, to, camera.zoom);
      if (gliding()) glide.track(panPoint());
    },
    endDrag: (commit) => {
      dragging = false;
      if (commit && gliding()) releaseGlide();
      else {
        glide.reset();
        holdFeedback(false);
      }
    },
    pinch: (at) => {
      compound?.dismiss();
      pointCenterHint();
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
      if (key && marks.get(key) === target && select(key, map, map, event.detail > 0)) break;
    }
  }, { signal });
  if (compound) {
    if (rings) map.addEventListener("click", (event) => {
      if (compound.pinAt(event)) event.stopPropagation();
    }, { signal, capture: true });
    map.addEventListener("pointerleave", compound.leave, { signal });
    map.addEventListener("pointercancel", compound.dismiss, { signal });
  }
  if (compound || centerHint) {
    map.addEventListener("pointermove", (event) => {
      const target = event.target;
      const mark = target instanceof win.Element && target.closest("[data-network-node]");
      const id = mark instanceof win.SVGElement && scene.contains(mark) && !mark.hasAttribute("data-network-exiting")
        ? mark.dataset.networkNode : undefined;
      if (centerHint && !event.buttons && event.pointerType !== "touch") pointCenterHint(id);
      compound?.pointer(id, event);
    }, { signal });
  }
  if (centerHint) {
    map.addEventListener("pointerleave", () => pointCenterHint(), { signal });
    map.addEventListener("pointercancel", () => pointCenterHint(), { signal });
  }
  picker?.addEventListener("change", () => {
    if (!picker.value) clearSelection();
    else select(picker.value, picker);
  }, { signal });
  map.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const delta: Record<string, NetworkPoint> = {
      ArrowLeft: { x: 40, y: 0 }, ArrowRight: { x: -40, y: 0 },
      ArrowUp: { x: 0, y: 40 }, ArrowDown: { x: 0, y: -40 },
    };
    if (event.key === "Escape" && compound?.dismiss()) {
      event.preventDefault();
      return;
    }
    if (Object.hasOwn(delta, event.key)) {
      compound?.dismiss();
      zoomAt({ x: 0, y: 0 }, delta[event.key]!, camera.zoom);
    } else if (event.key === "+" || event.key === "=") centerZoom(1.35);
    else if (event.key === "-") centerZoom(1 / 1.35);
    else if (event.key === "Home") fit();
    else if (event.key.toLowerCase() === "r" && compound?.interactive && selected) revealSelection(false);
    else if (event.key === "Escape" && selected) clearSelection();
    else return;
    event.preventDefault();
  }, { signal });
  const resize = new win.ResizeObserver(([entry]) => {
    if (!entry || !active) return;
    ({ width, height } = entry.contentRect);
    cancelGestures();
    haltGlide();
    bandShading.refresh();
    drawCamera();
  });
  const feedback = edgeFeedback(root, motion, (target) => {
    if (picker && target === picker) return picker.value || undefined;
    const mark = target instanceof win.Element && target.closest(".gn-node, .gn-edge");
    return mark instanceof win.SVGElement && scene.contains(mark) ? hits.get(mark) : undefined;
  }, (key) => {
    const entry = entries.get(key);
    if (!entry) return [];
    return layout.edges.flatMap(({ edge }) => {
      const mark = marks.get(keyOf({ kind: "edge", id: edge.id }));
      return mark ? [[mark, entry.kind === "node"
        ? edge.source === entry.record.id || edge.target === entry.record.id
        : edge.id === entry.record.id] as const] : [];
    });
  });
  holdFeedback = feedback.hold;
  const appear = () => {
    if (spatial?.mode === "3d") return;
    entrance.play(() => [
      ...entranceSequence(scene, ".gn-node", { opacity: 0 }, 0, 320, 160),
      ...entranceSequence(scene, ".gn-edge", { opacity: 0 }, 200, 320, 80),
    ]);
  };
  const hadSelection = Boolean(selected);
  if (!render() && hadSelection) status.textContent = "Saved selection is not in this observation.";
  host.append(root);
  bandShading.refresh();
  resize.observe(map);
  function focusList() {
    (picker && !picker.disabled ? picker : spatial?.mode === "3d" ? spatial.map : map).focus({ preventScroll: true });
  }
  if (adapter && initialScene?.ok) {
    spatial = adapter.mount({ map, controls, signal }, initialScene.value, {
      pick: (key, from) => {
        select(key, from, from);
      },
      focusList,
      cancel2D: () => {
        compound?.dismiss();
        cancelGestures();
        haltGlide();
      },
      modeChanged(next) {
        mode = next;
        if (spatial) syncTimeAndNotify();
        if (compound) drawCamera();
      },
    });
    presentSpatial();
  }
  motion.observe("networkTime", syncTimeAndNotify);
  appear();
  const browser: Network3D<N, E, O> = {
    setMotion: motion.setMotion,
    setDate,
    select: (identity) => select(keyOf(identity)),
    clearSelection: () => clearSelection(false),
    revealSelection: () => revealSelection(false),
    fit() {
      if (!active) return;
      if (spatial?.mode === "3d") spatial.fit();
      else fit();
    },
    get mode() { return spatial?.mode ?? "2d"; },
    setMode(mode) {
      if (!active) return false;
      entrance.cancel();
      return spatial?.setMode(mode) ?? mode === "2d";
    },
    locate(identity) { return spatial?.locate(keyOf(identity)); },
    resize() { spatial?.resize(); },
    getState,
    update(next) {
      if (!active) throw new Error("Cannot update a destroyed network.");
      const settings = layoutOptions();
      const result = layoutNetwork(next, settings);
      function reject<T extends NetworkDiagnostic | GraphDiagnostic>(diagnostics: readonly T[]) {
        status.textContent = `Network update rejected: ${diagnostics.map(({ id, message }) =>
          id ? `${id}: ${message}` : message).join(" ")}`;
        return { ok: false as const, diagnostics };
      }
      if (!result.ok) return reject(result.diagnostics);
      const nextTime = next.periods?.length ? prepareNetworkTime(next, settings) : undefined;
      if (nextTime && !nextTime.ok) return reject(nextTime.diagnostics);
      const nextScene = adapter?.prepare(result.value);
      if (nextScene && !nextScene.ok) return reject(nextScene.diagnostics);
      const focused = activeIn(root);
      const hadSliderFocus = temporal !== undefined && focused === temporal.slider;
      const hadSelection = Boolean(selected);
      cancelGestures();
      haltGlide();
      const nextIds = spatial?.mode !== "3d" && changes.enabled() ? new Set(result.value.nodes.map(({ node }) => node.id)) : undefined;
      const previous = nextIds ? changes.capture((id) => !nextIds.has(id)) : undefined;
      entrance.cancel();
      feedback.clear();
      removeTime();
      baseLayout = layout = result.value;
      time = nextTime?.value;
      syncTime(true, nextScene?.value);
      const retained = Boolean(selected);
      if (hadSliderFocus) {
        if (temporal) temporal.slider.focus({ preventScroll: true });
        else focusList();
      }
      if (!retained) origin = undefined;
      if (picker?.disabled && focused === picker) focusList();
      if (previous) changes.play(previous);
      else appear();
      status.textContent = hadSelection && !retained ? "Selection cleared: record is not in the new observation." : "Observation updated.";
      notifySelection("update");
      return { ok: true, value: undefined };
    },
    destroy() {
      if (!active) return;
      active = false;
      if (viewFrame !== undefined) win.cancelAnimationFrame(viewFrame);
      changes.stop();
      cancelGestures();
      haltGlide();
      glideInput(false);
      entrance.cancel();
      feedback.destroy();
      removeTime();
      motion.destroy();
      listeners.abort();
      resize.disconnect();
      spatial?.destroy();
      spatial = undefined;
      root.remove();
    },
  };
  if (options.stableCamera) fitBounds = layout.bounds;
  initialized = true;
  try {
    notifySelection("mount");
  } catch (error) {
    browser.destroy();
    throw error;
  }
  notifyView();
  return { ok: true, value: browser };
}
