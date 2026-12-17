import { activeIn, button, svgEl } from "./dom.js";
import { layoutLineage } from "./lineage.js";
import { bindLineageTrace, isTentativeLink } from "./lineage-trace.js";
import type { TraceMark } from "./lineage-trace.js";
import type { LineageData, LineageEdge, LineageLayout, LineageNode, LineageOptions, LineageProblem } from "./lineage.js";
import type { Result } from "./index.js";
import { bindNetworkGestures } from "./network-gestures.js";
import { chartEntrance, edgeFeedback, entranceSequence } from "./chart-appearance.js";
import { createMotion, validateMotion, type MotionDiagnostic, type MotionHandle, type MotionOption } from "./motion.js";
import { bindDataFlip } from "./data-motion.js";

export type LineageSelection<N extends LineageNode, E extends LineageEdge> =
  | { readonly type: "node"; readonly record: N }
  | { readonly type: "edge"; readonly record: E };

export interface LineageBrowserOptions<N extends LineageNode, E extends LineageEdge> {
  readonly name: string;
  readonly layout?: LineageOptions;
  readonly reducedMotion?: boolean;
  readonly onSelect?: (selection: LineageSelection<N, E> | null) => void;
  readonly onDrill?: (node: N) => void;
}

export interface LineageView<N extends LineageNode, E extends LineageEdge> extends MotionHandle {
  readonly update: (data: LineageData<N, E>) => Result<LineageLayout<N, E>, LineageProblem>;
  readonly getSelection: () => LineageSelection<N, E> | null;
  readonly destroy: () => void;
}

const keyOf = (type: "node" | "edge", id: string) => JSON.stringify([type, id]);
const nodeName = (node: LineageNode) => `${node.label}${node.ordinal === undefined ? "" : `; order ${node.ordinal}`}${
  node.activeToday ? "; active today" : ""}${node.aggregate ? `; ${node.aggregate.memberIds.length} members; activate to drill in` : ""}`;
const edgeName = (edge: LineageEdge, nodes: ReadonlyMap<string, LineageNode>) =>
  `${edge.label}; ${nodes.get(edge.source)!.label} to ${nodes.get(edge.target)!.label}; ${
    edge.role === "collapsed-ancestry" ? `origin context, ${edge.hiddenHops} hidden relationships; not a direct split` : "direct split"}`;

/** Host callbacks own scope and supply replacement snapshots through update(). */
export function mountLineage<N extends LineageNode, E extends LineageEdge>(
  host: HTMLElement, initial: LineageData<N, E>, options: LineageBrowserOptions<N, E> & { readonly motion?: never },
): Result<LineageView<N, E>, LineageProblem>;
export function mountLineage<N extends LineageNode, E extends LineageEdge>(
  host: HTMLElement, initial: LineageData<N, E>, options: LineageBrowserOptions<N, E> & MotionOption,
): Result<LineageView<N, E>, LineageProblem | MotionDiagnostic>;
export function mountLineage<N extends LineageNode, E extends LineageEdge>(
  host: HTMLElement, initial: LineageData<N, E>, options: LineageBrowserOptions<N, E> & MotionOption,
): Result<LineageView<N, E>, LineageProblem | MotionDiagnostic> {
  const config = validateMotion(options.motion);
  if (!config.ok) return config;
  if (!options.name.trim()) return { ok: false, diagnostics: [{
    code: "invalid-label", id: null, field: "name", message: "Expected a nonblank accessible mount name.",
  }] };
  const initialCheck = layoutLineage(initial, options.layout);
  if (!initialCheck.ok) return initialCheck;
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) return { ok: false, diagnostics: [{
    code: "invalid-dimensions", id: null, field: "text", message: "A 2D text measurement context is required for SVG label wrapping.",
  }] };
  context.font = "600 14px system-ui";
  const measurement = context;
  function lines(label: string, width: number): string[] {
    const result: string[] = [];
    let line = "";
    for (const word of label.split(/\s+/)) {
      const candidate = line ? `${line} ${word}` : word;
      if (measurement.measureText(candidate).width <= width) { line = candidate; continue; }
      if (line) { result.push(line); line = ""; }
      for (const character of word) {
        if (line && measurement.measureText(line + character).width > width) {
          result.push(line); line = "";
        }
        line += character;
      }
    }
    if (line) result.push(line);
    return result;
  }
  function details(node: N, width: number) {
    return [
      ...lines(node.ordinal === undefined ? "Order unspecified" : `Order ${node.ordinal}`, width),
      ...(node.aggregate ? lines(`${node.aggregate.memberIds.length} members / Explore group`, width) : []),
      ...(node.activeToday ? lines("Active today", width) : []),
    ];
  }
  function prepare(data: LineageData<N, E>): Result<LineageLayout<N, E>, LineageProblem> {
    const checked = layoutLineage(data, options.layout);
    if (!checked.ok) return checked;
    const width = options.layout?.cardWidth ?? 184;
    if (width < 80) return { ok: false, diagnostics: [{
      code: "invalid-dimensions", id: null, field: "cardWidth", message: "The SVG mount requires a card width of at least 80.",
    }] };
    const count = data.nodes.reduce((max, node) =>
      Math.max(max, lines(node.label, width - 24).length + details(node, width - 24).length), 1);
    return layoutLineage(data, { ...options.layout, cardHeight: Math.max(options.layout?.cardHeight ?? 104, count * 19 + 24) });
  }
  const prepared = prepare(initial);
  if (!prepared.ok) return prepared;
  let data = initial, layout = prepared.value;
  let selection: LineageSelection<N, E> | null = null;
  let destroyed = false;
  const abort = new AbortController();
  const { signal } = abort;
  const root = document.createElement("section");
  root.className = "graphiti-lineage";
  root.setAttribute("aria-label", options.name);
  // There are no animated camera or scope transitions, including in reduced-motion mode.
  const motion = createMotion(host.ownerDocument.defaultView, config.value, options.reducedMotion ? "reduced" : "full");
  motion.observe(undefined, () => { root.dataset.reducedMotion = String(motion.level() !== "full"); });
  const controls = document.createElement("div");
  controls.className = "gl-controls";
  const picker = document.createElement("select");
  const entrance = chartEntrance(root, motion);
  picker.setAttribute("aria-label", `${options.name}: find a card or connection`);
  const surface = document.createElement("div");
  surface.className = "gl-surface";
  surface.tabIndex = 0;
  surface.setAttribute("role", "region");
  surface.setAttribute("aria-label", `${options.name}: pan and zoom`);
  const drawing = svgEl(document, "svg", { role: "group", "aria-label": `${options.name}: lineage cards and directed connections` });
  const scene = svgEl(document, "g");
  const changes = bindDataFlip(motion, function* () {
    for (const node of scene.querySelectorAll<SVGElement>("[data-lineage-node]")) {
      yield [node.dataset.lineageNode!, node] as const;
    }
  }, undefined, scene, { deferStart: true });
  drawing.append(scene);
  surface.append(drawing);
  const help = document.createElement("p");
  help.className = "gl-help";
  help.textContent = "Order only, not elapsed time. Dashed connectors show origin context, not direct splits. On a card: Right/Left follows children/parents, Up/Down cycles connections; Enter/Space selects or drills. Drag to pan, pinch or use zoom buttons.";
  const status = document.createElement("p");
  status.className = "gl-status";
  status.setAttribute("role", "status");
  root.append(controls, help, surface, status);
  const trace = bindLineageTrace(root, motion, () => selection?.type === "node" ? selection.record.id : undefined,
    () => layout.edges.map(({ edge, target }) => ({
      id: edge.id, source: edge.source, target: edge.target, order: target.rank, tentative: isTentativeLink(edge.kind),
    })),
    () => Array.from(elements.values(), (element): TraceMark => {
      const id = element.dataset.lineageNode;
      return id !== undefined ? { element, kind: "node", ids: [id] } : {
        element, kind: "edge", ids: [element.dataset.lineageEdge!],
        paths: Array.from(element.querySelectorAll<SVGPathElement>(".gl-edge-line")),
      };
    }));
  const elements = new Map<string, SVGElement>();
  let zoom = 1, cx = layout.bounds.width / 2, cy = layout.bounds.height / 2;
  // The surface's size doesn't depend on the scene, so the ResizeObserver's reading is reused. Reading
  // clientWidth mid-update would force layout of the new scene at the old zoom, then again at the new one.
  let surfaceSize: { width: number; height: number } | undefined;
  const measure = () => ({ width: Math.max(1, surface.clientWidth), height: Math.max(1, surface.clientHeight) });
  const size = () => surfaceSize ??= measure();
  function paintCamera() {
    const { width, height } = size();
    drawing.setAttribute("viewBox", `0 0 ${width} ${height}`);
    scene.setAttribute("transform", `translate(${width / 2} ${height / 2}) scale(${zoom}) translate(${-cx} ${-cy})`);
  }
  function fit(readable = false) {
    const { width, height } = size();
    zoom = Math.min(1, width / layout.bounds.width, height / layout.bounds.height);
    if (readable) zoom = Math.max(.65, zoom);
    cx = readable ? width / (2 * zoom) : layout.bounds.width / 2;
    cy = readable ? height / (2 * zoom) : layout.bounds.height / 2;
    paintCamera();
  }
  function zoomAt(at: { x: number; y: number }, factor: number) {
    changes.stop();
    const { width, height } = size();
    const next = Math.max(.05, Math.min(4, zoom * factor));
    cx += (at.x - width / 2) * (1 / zoom - 1 / next);
    cy += (at.y - height / 2) * (1 / zoom - 1 / next);
    zoom = next;
    paintCamera();
  }
  function reveal(type: "node" | "edge", id: string) {
    const card = type === "node" ? layout.nodes.find(({ node }) => node.id === id)
      : layout.edges.find(({ edge }) => edge.id === id)?.target;
    if (!card) return;
    const { width, height } = size();
    const fitsAtCurrentZoom = card.width * zoom <= width && card.height * zoom <= height;
    if (!fitsAtCurrentZoom) {
      zoom = Math.min(Math.max(1, width - 8) / card.width, Math.max(1, height - 8) / card.height);
    }
    if (!fitsAtCurrentZoom ||
        Math.abs(card.x + card.width / 2 - cx) + card.width / 2 > width / (2 * zoom) ||
        Math.abs(card.y + card.height / 2 - cy) + card.height / 2 > height / (2 * zoom)) {
      cx = card.x + card.width / 2; cy = card.y + card.height / 2; paintCamera();
    }
  }
  function focus(type: "node" | "edge", id: string) {
    reveal(type, id);
    elements.get(keyOf(type, id))?.focus({ preventScroll: true });
  }
  function select(type: "node" | "edge", id: string, drill = false) {
    changes.stop();
    if (type === "node") {
      const record = data.nodes.find((node) => node.id === id);
      if (!record) return;
      selection = { type, record };
    } else {
      const record = data.edges.find((edge) => edge.id === id);
      if (!record) return;
      selection = { type, record };
    }
    for (const [key, element] of elements) {
      element.classList.toggle("gl-selected", key === keyOf(type, id));
      element.setAttribute("aria-pressed", String(key === keyOf(type, id)));
    }
    picker.value = keyOf(type, id);
    status.textContent = `Selected ${elements.get(picker.value)!.getAttribute("aria-label")}.`;
    reveal(type, id);
    trace.paint(true);
    const selected = selection;
    options.onSelect?.(selected);
    if (!destroyed && drill && selected.type === "node" && selected.record.aggregate) options.onDrill?.(selected.record);
  }
  function addButton(label: string, action: () => void) {
    controls.append(button(document, label, action, signal));
  }
  addButton("Zoom in", () => { const s = size(); zoomAt({ x: s.width / 2, y: s.height / 2 }, 1.3); });
  addButton("Zoom out", () => { const s = size(); zoomAt({ x: s.width / 2, y: s.height / 2 }, 1 / 1.3); });
  addButton("Fit lineage", () => fit());
  addButton("Clear selection", () => {
    const old = selection;
    selection = null; picker.value = "";
    for (const element of elements.values()) {
      element.classList.remove("gl-selected"); element.setAttribute("aria-pressed", "false");
    }
    status.textContent = "Selection cleared.";
    trace.paint(false);
    if (old) focus(old.type, old.record.id);
    options.onSelect?.(null);
  });
  controls.append(picker);
  picker.addEventListener("change", () => {
    for (const [key, element] of elements) {
      if (key !== picker.value) continue;
      const type = element.dataset.lineageNode !== undefined ? "node" : "edge";
      select(type, element.dataset.lineageNode ?? element.dataset.lineageEdge!);
      focus(type, element.dataset.lineageNode ?? element.dataset.lineageEdge!);
      break;
    }
  }, { signal });
  function render() {
    scene.replaceChildren(); elements.clear(); picker.replaceChildren();
    const placeholder = document.createElement("option");
    placeholder.value = ""; placeholder.textContent = "Find a card or connection";
    picker.append(placeholder);
    const nodes = new Map(data.nodes.map((node) => [node.id, node]));
    for (const lane of layout.lanes) {
      const background = svgEl(document, "rect", { x: 8, y: lane.y, width: layout.bounds.width - 16, height: lane.height - 8, rx: 12, class: "gl-lane" });
      const label = svgEl(document, "text", { x: 20, y: lane.y + 19, class: "gl-lane-label" });
      label.textContent = lane.label; scene.append(background, label);
    }
    function register(element: SVGElement, type: "node" | "edge", id: string, name: string) {
      const key = keyOf(type, id);
      elements.set(key, element);
      element.setAttribute("tabindex", "0");
      element.setAttribute("role", "button");
      element.setAttribute("aria-label", name);
      const selected = selection?.type === type && selection.record.id === id;
      element.setAttribute("aria-pressed", String(selected));
      element.classList.toggle("gl-selected", selected);
      element.dataset[type === "node" ? "lineageNode" : "lineageEdge"] = id;
      const option = document.createElement("option");
      option.value = key; option.textContent = name; picker.append(option);
    }
    for (const route of layout.edges) {
      const group = svgEl(document, "g", { class: `gl-edge gl-${route.edge.role}` });
      register(group, "edge", route.edge.id, edgeName(route.edge, nodes));
      const path = svgEl(document, "path", { d: route.path, class: "gl-edge-line" });
      const hit = svgEl(document, "path", { d: route.path, class: "gl-edge-hit" });
      const end = route.points.at(-1)!;
      const arrow = svgEl(document, "path", { d: `M${end.x - 7},${end.y - 4} L${end.x},${end.y} L${end.x - 7},${end.y + 4}`, class: "gl-arrow" });
      group.append(hit, path, arrow); scene.append(group);
    }
    for (const card of layout.nodes) {
      const group = svgEl(document, "g", { class: "gl-card" });
      register(group, "node", card.node.id, nodeName(card.node));
      group.append(svgEl(document, "rect", { x: card.x, y: card.y, width: card.width, height: card.height, rx: 10 }));
      const label = svgEl(document, "text", { x: card.x + 12, y: card.y + 24, class: "gl-card-label", "aria-hidden": "true" });
      for (const [index, line] of lines(card.node.label, card.width - 24).entries()) {
        const span = svgEl(document, "tspan", { x: card.x + 12, dy: index ? 19 : 0 });
        span.textContent = line; label.append(span);
      }
      group.append(label);
      const detailLines = details(card.node, card.width - 24);
      for (const [index, line] of detailLines.entries()) {
        const detail = svgEl(document, "text", {
          x: card.x + 12, y: card.y + card.height - 12 - (detailLines.length - 1 - index) * 19,
          class: "gl-card-detail", "aria-hidden": "true",
        });
        detail.textContent = line; group.append(detail);
      }
      scene.append(group);
    }
    picker.value = selection ? keyOf(selection.type, selection.record.id) : "";
  }
  function target(event: { readonly target: EventTarget | null }) {
    return event.target instanceof Element ? event.target.closest<SVGElement>("[data-lineage-node], [data-lineage-edge]") : null;
  }
  function focusedMark() {
    const active = activeIn(root);
    return surface.contains(active) ? target({ target: active }) : null;
  }
  const feedback = edgeFeedback(root, motion, (source) => {
    if (source === picker) return picker.value || undefined;
    const mark = target({ target: source });
    if (!mark || !scene.contains(mark)) return undefined;
    return mark.dataset.lineageNode !== undefined ? keyOf("node", mark.dataset.lineageNode)
      : keyOf("edge", mark.dataset.lineageEdge!);
  }, (key) => {
    const mark = elements.get(key);
    if (!mark) return [];
    const node = mark.dataset.lineageNode;
    return layout.edges.flatMap(({ edge }) => {
      const wire = elements.get(keyOf("edge", edge.id));
      return wire ? [[wire, node === undefined ? edge.id === mark.dataset.lineageEdge
        : edge.source === node || edge.target === node] as const] : [];
    });
  });
  const appear = () => entrance.play((cleanup) => {
    const draw = entranceSequence(scene, ".gl-edge:not(.gl-collapsed-ancestry) .gl-edge-line",
      { strokeDashoffset: "1" }, 80, 320, 160);
    for (const { node } of draw) {
      node.setAttribute("pathLength", "1");
      node.setAttribute("stroke-dasharray", "1 1");
    }
    cleanup(() => {
      for (const { node } of draw) {
        node.removeAttribute("pathLength");
        node.removeAttribute("stroke-dasharray");
      }
    });
    return [
      ...entranceSequence(scene, ".gl-card", { opacity: 0 }, 0, 320, 160),
      ...entranceSequence(scene, ".gl-arrow, .gl-collapsed-ancestry .gl-edge-line", { opacity: 0 }, 260, 240, 100),
      ...draw,
    ];
  });
  surface.addEventListener("click", (event) => {
    const element = target(event);
    if (!element) return;
    const node = element.dataset.lineageNode, edge = element.dataset.lineageEdge;
    if (node !== undefined) { focus("node", node); select("node", node, true); }
    else if (edge !== undefined) { focus("edge", edge); select("edge", edge); }
  }, { signal });
  surface.addEventListener("focusin", (event) => {
    const element = target(event);
    if (element?.dataset.lineageNode !== undefined) reveal("node", element.dataset.lineageNode);
    else if (element?.dataset.lineageEdge !== undefined) reveal("edge", element.dataset.lineageEdge);
  }, { signal });
  surface.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const element = target(event);
    const node = element?.dataset.lineageNode, edge = element?.dataset.lineageEdge;
    const activate = event.key === "Enter" || event.key === " ";
    if (activate && (node !== undefined || edge !== undefined)) {
      event.preventDefault();
      if (node !== undefined) select("node", node, true);
      else select("edge", edge!);
      return;
    }
    if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      const card = event.key === "Home" ? layout.nodes[0] : layout.nodes.at(-1);
      if (card) focus("node", card.node.id);
      return;
    }
    const direction = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].indexOf(event.key);
    if (direction >= 0) {
      event.preventDefault();
      if (node !== undefined) {
        if (direction < 2) {
          const routes = layout.edges.filter(({ edge }) => direction === 0 ? edge.target === node : edge.source === node);
          const next = routes[0];
          if (next) focus("node", direction === 0 ? next.edge.source : next.edge.target);
        } else {
          const routes = layout.edges.filter(({ edge }) => edge.source === node || edge.target === node);
          const next = direction === 2 ? routes.at(-1) : routes[0];
          if (next) focus("edge", next.edge.id);
        }
      } else if (edge !== undefined) {
        const route = layout.edges.find((route) => route.edge.id === edge)!;
        if (direction < 2) focus("node", direction === 0 ? route.edge.source : route.edge.target);
        else {
          const routes = layout.edges.filter(({ edge: other }) =>
            other.source === route.edge.source || other.target === route.edge.source);
          const i = routes.indexOf(route);
          focus("edge", routes[(i + (direction === 2 ? -1 : 1) + routes.length) % routes.length]!.edge.id);
        }
      } else {
        cx += direction === 0 ? -60 / zoom : direction === 1 ? 60 / zoom : 0;
        cy += direction === 2 ? -60 / zoom : direction === 3 ? 60 / zoom : 0;
        paintCamera();
      }
    } else if (event.key === "+" || event.key === "-" || event.key === "=") {
      event.preventDefault(); const s = size(); zoomAt({ x: s.width / 2, y: s.height / 2 }, event.key === "-" ? 1 / 1.3 : 1.3);
    }
  }, { signal });
  const cancelGestures = bindNetworkGestures(surface, signal, {
    move(from, to) { changes.stop(); cx -= (to.x - from.x) / zoom; cy -= (to.y - from.y) / zoom; paintCamera(); },
    zoom: zoomAt,
    pinch(at) {
      const start = { zoom, cx, cy };
      return (to, factor) => {
        zoom = start.zoom; cx = start.cx; cy = start.cy;
        zoomAt(at, factor);
        cx -= (to.x - at.x) / zoom; cy -= (to.y - at.y) / zoom; paintCamera();
      };
    },
  });
  render(); host.append(root); fit(true);
  appear();
  status.textContent = `${data.scope ?? options.name}: ${layout.nodes.length} cards, ${layout.edges.length} connections.`;
  const resize = new ResizeObserver(() => {
    surfaceSize = measure();
    paintCamera();
    const focused = focusedMark();
    if (focused?.dataset.lineageNode !== undefined) reveal("node", focused.dataset.lineageNode);
    else if (focused?.dataset.lineageEdge !== undefined) reveal("edge", focused.dataset.lineageEdge);
  });
  resize.observe(surface);
  return { ok: true, value: {
    setMotion: motion.setMotion,
    getSelection: () => selection,
    update(next) {
      if (destroyed) return { ok: false, diagnostics: [{
        code: "invalid-bounds", id: null, field: "lifecycle", message: "Cannot update a destroyed lineage mount.",
      }] };
      const replacement = prepare(next);
      if (!replacement.ok) return replacement;
      const focused = focusedMark();
      const oldNode = focused?.dataset.lineageNode, oldEdge = focused?.dataset.lineageEdge;
      const oldSelection = selection;
      const nextIds = changes.enabled() ? new Set(replacement.value.nodes.map(({ node }) => node.id)) : undefined;
      const prior = nextIds ? changes.capture((id) => !nextIds.has(id)) : undefined;
      const scopeChanged = data.scope !== next.scope;
      data = next; layout = replacement.value;
      if (selection?.type === "node") {
        const record = data.nodes.find((node) => node.id === selection!.record.id);
        selection = record ? { type: "node", record } : null;
      } else if (selection?.type === "edge") {
        const record = data.edges.find((edge) => edge.id === selection!.record.id);
        selection = record ? { type: "edge", record } : null;
      }
      entrance.cancel(); feedback.clear(); cancelGestures(); render(); trace.paint(false);
      if (scopeChanged) fit(true); else paintCamera();
      if (oldNode !== undefined || oldEdge !== undefined) {
        const type = oldNode !== undefined ? "node" : "edge", id = oldNode ?? oldEdge!;
        if (elements.has(keyOf(type, id))) focus(type, id);
        else if (layout.nodes[0]) focus("node", layout.nodes[0].node.id);
        else surface.focus({ preventScroll: true });
      }
      changes.play(prior);
      status.textContent = `${data.scope ?? options.name}: ${layout.nodes.length} cards, ${layout.edges.length} connections.${
        oldSelection && !selection ? " Selection no longer in scope." : ""}`;
      if (oldSelection) options.onSelect?.(selection);
      if (!destroyed && !prior) appear();
      return replacement;
    },
    destroy() {
      if (destroyed) return;
      destroyed = true; changes.stop(); entrance.cancel(); feedback.destroy(); trace.clear(); motion.destroy(); cancelGestures();
      abort.abort(); resize.disconnect(); root.remove();
    },
  } };
}
