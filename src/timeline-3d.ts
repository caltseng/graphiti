import type { GraphEdge, GraphNode } from "./index.js";
import { actionKey, parseActionKey } from "./timeline-action.js";
import { parseTimelineView, resetTimelineView, updateTimelineView } from "./timeline.js";
import type { TimeDomain, Timeline, TimelineView } from "./timeline.js";
import { addQualifier, describePlacement, placementQualifier } from "./timeline-plot.js";
import {
  buildTimelineScene, defaultTimelinePalette, fitTimelineFocus, parseTimelineMarkId, timelineSceneDepth,
} from "./timeline-scene.js";
import type { Bounds, TimelineScene, TimelineScenePalette, Vec3 } from "./timeline-scene.js";
import { mountSpatialView } from "./spatial-view.js";

export {
  buildTimelineScene, defaultTimelinePalette, fitTimelineFocus, parseTimelineMarkId, timelineMarkId, timelineSceneDepth,
  timelineScenePose, timelineSceneVertexLimit,
} from "./timeline-scene.js";
export type {
  TimelineScene, TimelineSceneEntry, TimelineSceneOptions, TimelineScenePalette, TimelineSceneRoute,
} from "./timeline-scene.js";

type Selection = NonNullable<TimelineView["selection"]>;

export interface Timeline3DOptions<N> {
  readonly name?: string;
  readonly nodeLabel: (node: N) => string;
  /** Optional visible lane names; lanes are unlabeled when omitted. */
  readonly laneLabel?: (lane: string) => string;
  /** Carries selection, orientation and the 2D time domain; the domain is framed, never rewritten. */
  readonly initialView?: TimelineView;
  readonly emptyDomain?: TimeDomain;
  readonly onViewChange?: (view: TimelineView) => void;
  /** Called once per failure when WebGL2 is unavailable, lost or the scene is unsupported. */
  readonly onFallback?: (error: Error) => void;
}

export interface Timeline3D<N extends GraphNode, E extends GraphEdge> {
  /** True while the WebGL2 view is drawing; false in the list-only fallback. */
  readonly available: boolean;
  getView(): TimelineView;
  setView(view: TimelineView): void;
  reveal(selection: Selection): boolean;
  /** Canvas-relative CSS pixels of a plotted record's mark at the current camera, if in view. */
  locate(selection: Selection): { readonly x: number; readonly y: number } | undefined;
  fit(): void;
  reset(): void;
  resize(): void;
  refreshTheme(): void;
  update(model: Timeline<N, E>): void;
  destroy(): void;
}

const labelWidth = 156;
const exitGap = 6;

function parseColor(text: string): Vec3 | undefined {
  const rgb = /rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(text);
  if (rgb) return [Number(rgb[1]) / 255, Number(rgb[2]) / 255, Number(rgb[3]) / 255];
  const srgb = /color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/.exec(text);
  if (srgb) return [Number(srgb[1]), Number(srgb[2]), Number(srgb[3])];
  return undefined;
}

const mix = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export function mountTimeline3D<N extends GraphNode, E extends GraphEdge>(
  host: HTMLElement, model: Timeline<N, E>, options: Timeline3DOptions<N>,
): Timeline3D<N, E> {
  const doc = host.ownerDocument;
  const win = doc.defaultView;
  if (!win) throw new TypeError("Mount the 3D timeline in a document with a window.");
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] => {
    const node = doc.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
  };
  const button = (text: string, label = text) => {
    const node = el("button", "", text);
    node.type = "button";
    node.setAttribute("aria-label", label);
    return node;
  };
  const abort = new AbortController();
  const { signal } = abort;
  const emptyDomain = options.emptyDomain ?? { start: 0, end: 1 };
  let timeline = model;
  let view: TimelineView = options.initialView
    ? updateTimelineView(parseTimelineView(options.initialView), timeline).view
    : resetTimelineView(timeline, emptyDomain);

  const root = el("div", "graphiti-timeline gt3d");
  root.setAttribute("role", "region");
  root.setAttribute("aria-label", options.name ?? "3D timeline");
  const toolbar = el("div", "gt-controls gt3d-controls");
  const help = el("p", "gt3d-help",
    "Drag to orbit, Shift+drag to pan, scroll or pinch to zoom. On touch, one finger orbits and two pan or pinch. "
    + "Select a mark, label or list entry for exact dates.");
  const depth = el("p", "gt3d-depth", `Time runs left to right at one constant scale. ${timelineSceneDepth} `
    + "Apparent lengths change with the viewpoint; read exact dates in the details.");
  const stage = el("div", "gt3d-stage");
  stage.tabIndex = 0;
  stage.setAttribute("role", "group");
  stage.setAttribute("aria-label", "3D timeline. Arrow keys orbit, Shift with arrow keys pans, plus and minus zoom, Home fits.");
  const canvas = el("canvas");
  canvas.setAttribute("aria-hidden", "true");
  const overlay = el("div", "gt3d-overlay");
  stage.append(canvas, overlay);
  const status = el("p", "gt3d-status");
  status.setAttribute("role", "status");
  status.hidden = true;
  const retry = button("Retry 3D");
  retry.hidden = true;
  const announce = el("p", "gt3d-announce");
  announce.setAttribute("aria-live", "polite");
  const inspector = el("div", "gt-inspector");
  inspector.hidden = true;
  const catalogue = el("details", "gt-catalogue");
  const summary = el("summary", "", "All entries and relationships");
  const catalogueBody = el("div", "gt-catalogue-body");
  catalogue.append(summary, catalogueBody);
  const measure = el("div", "gt-measure");
  measure.setAttribute("aria-hidden", "true");
  root.append(toolbar, help, depth, stage, status, retry, announce, inspector, catalogue, measure);

  const probe = el("span");
  probe.hidden = true;
  root.append(probe);
  const readPalette = (): TimelineScenePalette => {
    const read = (name: string) => {
      probe.style.color = `var(${name})`;
      return parseColor(win.getComputedStyle(probe).color);
    };
    const paper = read("--gt-paper");
    const panel = read("--gt-panel");
    const border = read("--gt-border");
    const accent = read("--gt-accent");
    const line = read("--gt-line");
    const muted = read("--gt-muted");
    const focus = read("--gt-focus");
    if (!paper || !panel || !border || !accent || !line || !muted || !focus) return defaultTimelinePalette;
    return {
      background: panel, floor: [paper, mix(paper, panel, 0.6)], grid: border, duration: accent, anchor: accent,
      window: line, route: line, reference: mix(muted, panel, 0.2), selected: focus,
    };
  };

  let palette = defaultTimelinePalette;
  let scene: TimelineScene;
  let spatial: ReturnType<typeof mountSpatialView> | undefined;
  let available = false;
  let destroyed = false;
  let detailOrigin: HTMLElement | undefined;
  let overlayFrame: number | null = null;
  const labels = new Map<string, HTMLButtonElement>();
  const chips = new Map<string, HTMLButtonElement>();
  const measured = new Map<string, { width: number; height: number }>();
  let clusterOf = new Map<string, string>();
  const tickNodes: HTMLElement[] = [];
  const laneNodes: HTMLElement[] = [];

  const active = () => {
    const tree = root.getRootNode();
    return tree instanceof ShadowRoot ? tree.activeElement : doc.activeElement;
  };
  const focusControl = (control: HTMLElement) => control.focus({ preventScroll: true });
  const clone = () => parseTimelineView(view);
  const notify = () => options.onViewChange?.(clone());
  const labelOf = (id: string) => {
    const node = timeline.graph.node(id);
    return node ? options.nodeLabel(node) : id;
  };
  const same = (a: TimelineView["selection"], b: TimelineView["selection"]) => a?.id === b?.id && a?.kind === b?.kind;
  const action = (kind: "node" | "edge" | "group", id: string, name: string, text = name) => {
    const node = button(text, name);
    node.dataset.gtAction = actionKey(kind, id);
    if (kind !== "group") node.setAttribute("aria-pressed", String(same({ kind, id }, view.selection)));
    return node;
  };
  const nodeName = (id: string) => {
    const node = timeline.nodes.find(({ record }) => record.id === id);
    return node ? `${options.nodeLabel(node.record)}. ${describePlacement(node.placement)}` : id;
  };
  const edgeButton = (edge: E) =>
    action("edge", edge.id, `${labelOf(edge.source)} \u2192 ${labelOf(edge.target)} (${edge.kind})`);
  const list = (controls: readonly HTMLElement[]) => {
    const items = el("ul");
    for (const control of controls) {
      const item = el("li");
      item.append(control);
      items.append(item);
    }
    return items;
  };

  const build = () => buildTimelineScene(timeline, { palette, selection: view.selection });
  const aspect = () => {
    const { width, height } = canvas.getBoundingClientRect();
    return width > 0 && height > 0 ? width / height : 2;
  };
  const frameDomain = (domain: TimeDomain | null) => spatial?.frame(fitTimelineFocus(scene, domain, aspect()));

  function fallback(error: Error) {
    const hadFocus = root.contains(active());
    available = false;
    stage.hidden = true;
    for (const control of toolbar.querySelectorAll("button")) control.disabled = true;
    status.hidden = false;
    status.textContent = `3D view unavailable: ${error.message.replace(/[^.!?]$/, "$&.")} Every entry stays in the list below; `
      + "switch to 2D for the plotted view.";
    catalogue.open = true;
    if (hadFocus) {
      const key = view.selection ? actionKey(view.selection.kind, view.selection.id) : undefined;
      const target = key ? [...catalogueBody.querySelectorAll<HTMLButtonElement>("button[data-gt-action]")]
        .find((node) => node.dataset.gtAction === key) : undefined;
      focusControl(target ?? summary);
    }
    options.onFallback?.(error);
  }

  const select = (selection: Selection | null, origin?: HTMLElement, focusDetails = false) => {
    const changed = !same(selection, view.selection);
    view = { ...view, selection };
    if (origin && !inspector.contains(origin)) detailOrigin = origin;
    for (const node of root.querySelectorAll<HTMLButtonElement>("button[aria-pressed][data-gt-action]")) {
      node.setAttribute("aria-pressed", String(selection !== null
        && node.dataset.gtAction === actionKey(selection.kind, selection.id)));
    }
    if (changed) {
      scene = build();
      if (spatial) {
        try { spatial.update(scene); } catch (error) { fallback(error instanceof Error ? error : new Error(String(error))); }
      }
      announce.textContent = selection ? `Selected ${selection.kind === "node" ? labelOf(selection.id) : `relationship ${selection.id}`}` : "";
    }
    showSelection(focusDetails);
    if (changed) notify();
  };

  const closeDetails = (returnFocus: boolean) => {
    inspector.replaceChildren();
    inspector.hidden = true;
    if (returnFocus) {
      const target = detailOrigin?.isConnected && !detailOrigin.hidden ? detailOrigin : undefined;
      focusControl(target ?? (available ? stage : summary));
    }
    detailOrigin = undefined;
  };
  const openDetails = (title: string, body: Node[], focus: boolean) => {
    const heading = el("h3", "", title);
    heading.tabIndex = -1;
    const close = button("Close details");
    close.dataset.gtControl = "close";
    inspector.replaceChildren(heading, ...body, close);
    inspector.hidden = false;
    if (focus) focusControl(heading);
  };
  const revealButton = () => {
    const node = button("Reveal in 3D");
    node.dataset.gtControl = "reveal";
    node.disabled = !available;
    return node;
  };
  function showSelection(focus: boolean) {
    const selection = view.selection;
    if (!selection) {
      closeDetails(focus);
      return;
    }
    if (selection.kind === "node") {
      const node = timeline.nodes.find(({ record }) => record.id === selection.id);
      if (!node) return;
      const links = timeline.graph.edges.filter(({ source, target }) => source === selection.id || target === selection.id);
      const qualifier = placementQualifier(node.placement);
      openDetails(options.nodeLabel(node.record), [
        el("p", "", describePlacement(node.placement)),
        ...(qualifier ? [el("p", "gt-qualifier", qualifier)] : []),
        ...(links.length ? [el("h4", "", "Related entries"), list(links.map(edgeButton))] : []),
        node.bounds ? revealButton() : el("p", "", "Not plotted: no date supplied."),
      ], focus);
    } else {
      const edge = timeline.edges.find(({ record }) => record.id === selection.id);
      if (!edge) return;
      const { record } = edge;
      const plotted = scene.routes.some(({ id }) => id === record.id);
      openDetails(`Relationship: ${record.kind}`, [
        el("p", "", `${labelOf(record.source)} \u2192 ${labelOf(record.target)}`),
        el("p", "", record.id),
        ...(edge.placement.kind === "unplaced" ? [] : [el("p", "", describePlacement(edge.placement))]),
        list([record.source, record.target].map((id) => action("node", id, labelOf(id)))),
        plotted ? revealButton() : el("p", "", "No plotted route: an endpoint is undated."),
      ], focus);
    }
  }

  const focusFor = (selection: Selection): Bounds | undefined => {
    if (selection.kind === "node") return scene.entries.find(({ id }) => id === selection.id)?.focus;
    const route = scene.routes.find(({ id }) => id === selection.id);
    if (!route) return undefined;
    const ends = [route.source, route.target].map((id) => scene.entries.find((entry) => entry.id === id)!.anchor);
    const [a, b] = ends as [Vec3, Vec3];
    return {
      center: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2],
      radius: Math.max(6, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / 2 + 2),
    };
  };
  const reveal = (selection: Selection) => {
    if (selection.kind === "node" ? !timeline.graph.node(selection.id) : !timeline.graph.edge(selection.id)) {
      throw new RangeError(`Unknown timeline ${selection.kind} ${JSON.stringify(selection.id)}.`);
    }
    if (!same(selection, view.selection)) select(selection);
    const focus = focusFor(selection);
    if (!focus || !available) return false;
    spatial?.frame(focus, true);
    return true;
  };

  function refreshCatalogue() {
    catalogueBody.replaceChildren(
      el("h3", "", "Entries"), list(timeline.nodes.map(({ record }) => action("node", record.id, nodeName(record.id)))),
      el("h3", "", "Relationships"), list(timeline.graph.edges.map(edgeButton)),
    );
  }

  function refreshLabels() {
    for (const node of [...labels.values(), ...chips.values(), ...tickNodes, ...laneNodes]) node.remove();
    labels.clear();
    chips.clear();
    clusterOf = new Map();
    tickNodes.length = 0;
    laneNodes.length = 0;
    for (const tick of scene.ticks) {
      const node = el("span", "gt3d-tick", tick.label);
      node.setAttribute("aria-hidden", "true");
      tickNodes.push(node);
    }
    if (options.laneLabel) {
      for (const lane of scene.lanes) {
        const node = el("span", "gt3d-lane", options.laneLabel(lane.id));
        node.setAttribute("aria-hidden", "true");
        laneNodes.push(node);
      }
    }
    for (const entry of scene.entries) {
      const node = timeline.nodes.find(({ record }) => record.id === entry.id)!;
      const text = options.nodeLabel(node.record);
      const control = action("node", entry.id, nodeName(entry.id), text);
      control.classList.add("gt-label", "gt-node-label");
      addQualifier(control, placementQualifier(node.placement));
      control.style.maxWidth = `${labelWidth}px`;
      control.hidden = true;
      labels.set(entry.id, control);
    }
    overlay.replaceChildren(...laneNodes, ...tickNodes, ...labels.values());
  }

  const sizeOf = (key: string, make: () => HTMLElement) => {
    const cached = measured.get(key);
    if (cached) return cached;
    const node = make();
    measure.append(node);
    const box = node.getBoundingClientRect();
    node.remove();
    const size = { width: Math.ceil(box.width), height: Math.ceil(box.height) };
    if (size.width && size.height) measured.set(key, size);
    return size;
  };
  const chipFor = (members: readonly string[]) => {
    const key = JSON.stringify(members);
    let chip = chips.get(key);
    if (!chip) {
      chip = action("group", key, `Group of ${members.length} overlapping entries: ${members.map(labelOf).join(", ")}`,
        `${members.length} entries`);
      chip.classList.add("gt-label", "gt-group-label");
      chips.set(key, chip);
      overlay.append(chip);
    }
    return chip;
  };

  function layoutOverlay() {
    if (!spatial || !available) return;
    const size = spatial.size();
    const focused = active();
    type Item = { id: string; lane: string; row: number; x: number; y: number; w: number; h: number; ax: number; ay: number };
    const items: Item[] = [];
    for (const entry of scene.entries) {
      const control = labels.get(entry.id)!;
      const p = spatial.project(entry.anchor);
      if (!p || p[0] < 0 || p[1] < 0 || p[0] > size.width || p[1] > size.height) continue;
      const { width, height } = sizeOf(`node:${control.textContent}`, () => {
        const copy = control.cloneNode(true) as HTMLButtonElement;
        copy.hidden = false;
        copy.style.position = "static";
        return copy;
      });
      items.push({ id: entry.id, lane: entry.lane, row: entry.row, x: p[0] - 6, y: p[1] - height - 4, w: width, h: height, ax: p[0], ay: p[1] });
    }
    const selectedId = view.selection?.kind === "node" ? view.selection.id : undefined;
    // Cluster same-lane labels whose measured boxes overlap; prior clusters persist until separated by exitGap.
    const parent = new Map(items.map(({ id }) => [id, id] as const));
    const find = (id: string): string => {
      let at = id;
      while (parent.get(at) !== at) at = parent.get(at)!;
      return at;
    };
    const sorted = items.filter(({ id }) => id !== selectedId).sort((a, b) => a.x - b.x);
    for (let i = 0; i < sorted.length; i++) {
      const a = sorted[i]!;
      for (let j = i + 1; j < sorted.length; j++) {
        const b = sorted[j]!;
        if (b.x > a.x + a.w + exitGap) break;
        if (a.lane !== b.lane) continue;
        const prior = clusterOf.get(a.id);
        const gap = prior !== undefined && prior === clusterOf.get(b.id) ? exitGap : 0;
        if (a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap) {
          parent.set(find(a.id), find(b.id));
        }
      }
    }
    const clusters = new Map<string, Item[]>();
    for (const item of sorted) {
      const key = find(item.id);
      const members = clusters.get(key);
      if (members) members.push(item);
      else clusters.set(key, [item]);
    }
    const nextCluster = new Map<string, string>();
    type Placed = { control: HTMLButtonElement; x: number; y: number; w: number; h: number; pinned: boolean; priority: number };
    const candidates: Placed[] = [];
    const selected = items.find(({ id }) => id === selectedId);
    const box = (item: Item) => ({ x: item.x, y: item.y, w: item.w, h: item.h });
    if (selected) candidates.push({ control: labels.get(selected.id)!, ...box(selected), pinned: true, priority: -1 });
    const usedChips = new Set<HTMLButtonElement>();
    for (const members of clusters.values()) {
      if (members.length === 1) {
        const [only] = members as [Item];
        candidates.push({ control: labels.get(only.id)!, ...box(only), pinned: false, priority: only.row });
        continue;
      }
      const ids = members.map(({ id }) => id).sort();
      const key = JSON.stringify(ids);
      for (const id of ids) nextCluster.set(id, key);
      const chip = chipFor(ids);
      usedChips.add(chip);
      const lead = members.reduce((a, b) => a.ax <= b.ax ? a : b);
      const { width, height } = sizeOf(`chip:${chip.textContent}`, () => {
        const copy = chip.cloneNode(true) as HTMLButtonElement;
        copy.style.position = "static";
        return copy;
      });
      candidates.push({ control: chip, x: lead.x, y: lead.y, w: width, h: height, pinned: false, priority: -0.5 });
    }
    clusterOf = nextCluster;
    candidates.sort((a, b) => a.priority - b.priority || a.x - b.x);
    const placed: Placed[] = [];
    const shown = new Set<HTMLElement>();
    for (const candidate of candidates) {
      const overlaps = (y: number) => placed.some((p) =>
        candidate.x < p.x + p.w && p.x < candidate.x + candidate.w && y < p.y + p.h && p.y < y + candidate.h);
      // A blocked group tries just above or below so its members stay represented.
      const shifts = candidate.priority === -0.5 ? [0, -(candidate.h + 2), candidate.h + 2] : [0];
      const shift = candidate.pinned ? 0 : shifts.find((dy) => !overlaps(candidate.y + dy));
      if (shift === undefined) continue;
      candidate.y += shift;
      placed.push(candidate);
      shown.add(candidate.control);
      candidate.control.style.left = `${Math.round(candidate.x)}px`;
      candidate.control.style.top = `${Math.round(candidate.y)}px`;
    }
    let lostFocus: HTMLElement | undefined;
    for (const control of [...labels.values(), ...chips.values()]) {
      const visible = shown.has(control);
      if (!visible && control === focused) lostFocus = control;
      control.hidden = !visible;
    }
    for (const [key, chip] of chips) {
      if (!usedChips.has(chip) && chip !== focused) {
        chip.remove();
        chips.delete(key);
      }
    }
    if (lostFocus) {
      const id = parseActionKey(lostFocus.dataset.gtAction)?.id;
      const key = id === undefined ? undefined : clusterOf.get(id);
      const chip = key ? chips.get(key) : undefined;
      focusControl(chip && !chip.hidden ? chip : stage);
    }
    const spread = (nodes: HTMLElement[], points: readonly Vec3[], dx: number) => {
      let right = -Infinity;
      nodes.forEach((node, i) => {
        const p = spatial!.project(points[i]!);
        const width = sizeOf(`tick:${node.textContent}`, () => node.cloneNode(true) as HTMLElement).width;
        const left = p ? p[0] + dx * width : NaN;
        const visible = p !== undefined && left > right + 4 && left >= 0 && left + width <= size.width && p[1] >= 0 && p[1] <= size.height;
        node.hidden = !visible;
        if (!visible || !p) return;
        right = left + width;
        node.style.left = `${Math.round(left)}px`;
        node.style.top = `${Math.round(p[1])}px`;
      });
    };
    spread(tickNodes, scene.ticks.map(({ position }) => position), -0.5);
    spread(laneNodes, scene.lanes.map(({ anchor }) => anchor), -1);
  }
  const queueOverlay = () => {
    if (destroyed || overlayFrame !== null) return;
    overlayFrame = win.requestAnimationFrame(() => {
      overlayFrame = null;
      layoutOverlay();
    });
  };

  const controls: [string, string, () => void][] = [
    ["\u21bb", "Orbit left", () => spatial?.orbit(-0.2, 0)],
    ["\u21ba", "Orbit right", () => spatial?.orbit(0.2, 0)],
    ["\u2b61", "Orbit up", () => spatial?.orbit(0, 0.12)],
    ["\u2b63", "Orbit down", () => spatial?.orbit(0, -0.12)],
    ["\u2190", "Pan left", () => spatial?.pan(60, 0)],
    ["\u2192", "Pan right", () => spatial?.pan(-60, 0)],
    ["\u2191", "Pan up", () => spatial?.pan(0, 60)],
    ["\u2193", "Pan down", () => spatial?.pan(0, -60)],
    ["+", "Zoom in", () => spatial?.zoom(0.8)],
    ["\u2212", "Zoom out", () => spatial?.zoom(1.25)],
    ["Fit", "Fit timeline", () => frameDomain(null)],
  ];
  const groups = [["Orbit", 0, 4], ["Pan", 4, 8], ["Zoom", 8, 10], ["", 10, 11]] as const;
  for (const [title, from, to] of groups) {
    const group = el("span", "gt3d-group");
    group.setAttribute("role", "group");
    if (title) {
      group.setAttribute("aria-label", title);
      const caption = el("span", "gt3d-caption", title);
      caption.setAttribute("aria-hidden", "true");
      group.append(caption);
    }
    for (const [text, name, run] of controls.slice(from, to)) {
      const control = button(text, name);
      control.title = name;
      control.addEventListener("click", run, { signal });
      group.append(control);
    }
    toolbar.append(group);
  }

  root.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const target = event.target.closest<HTMLButtonElement>("button");
    if (!target || !root.contains(target)) return;
    if (target === retry) {
      retry.hidden = true;
      status.hidden = true;
      status.textContent = "";
      stage.hidden = false;
      for (const control of toolbar.querySelectorAll("button")) control.disabled = false;
      available = true;
      spatial?.retry();
      if (available) {
        showSelection(false);
        queueOverlay();
        focusControl(stage);
      }
      return;
    }
    if (target.dataset.gtControl === "close") {
      const origin = detailOrigin;
      if (view.selection) select(null);
      detailOrigin = origin;
      closeDetails(true);
      return;
    }
    if (target.dataset.gtControl === "reveal" && view.selection) {
      reveal(view.selection);
      return;
    }
    const actionId = parseActionKey(target.dataset.gtAction);
    if (!actionId) return;
    const { kind, id } = actionId;
    if (kind === "group") {
      const { members } = actionId;
      const inside = new Set(members);
      const internal = timeline.graph.edges.filter(({ source, target: to }) => inside.has(source) && inside.has(to));
      if (view.selection) select(null);
      detailOrigin = target;
      openDetails(`${members.length} overlapping entries`, [
        el("p", "", "Labels overlap at this viewpoint. Zoom in or orbit to separate them; every entry stays available here."),
        list(members.map((member) => action("node", member, nodeName(member)))),
        ...(internal.length ? [el("h4", "", "Within this group"), list(internal.map(edgeButton))] : []),
      ], true);
      return;
    }
    if (kind !== "node" && kind !== "edge") return;
    if (kind === "node" ? !timeline.graph.node(id) : !timeline.graph.edge(id)) return;
    select({ kind, id }, target, true);
  }, { signal });
  stage.addEventListener("keydown", (event) => {
    if (event.target !== stage || event.altKey || event.ctrlKey || event.metaKey || !spatial) return;
    const shift = event.shiftKey;
    switch (event.key) {
      case "ArrowLeft": if (shift) spatial.pan(60, 0); else spatial.orbit(-0.15, 0); break;
      case "ArrowRight": if (shift) spatial.pan(-60, 0); else spatial.orbit(0.15, 0); break;
      case "ArrowUp": if (shift) spatial.pan(0, 60); else spatial.orbit(0, 0.1); break;
      case "ArrowDown": if (shift) spatial.pan(0, -60); else spatial.orbit(0, -0.1); break;
      case "+": case "=": spatial.zoom(0.8); break;
      case "-": spatial.zoom(1.25); break;
      case "Home": frameDomain(null); break;
      default: return;
    }
    event.preventDefault();
  }, { signal });
  root.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !inspector.hidden && inspector.contains(event.target as Node)) {
      inspector.querySelector<HTMLButtonElement>("button[data-gt-control='close']")?.click();
      event.preventDefault();
    }
  }, { signal });
  canvas.addEventListener("contextmenu", (event) => event.preventDefault(), { signal });

  host.append(root);
  palette = readPalette();
  try {
    scene = build();
  } catch (error) {
    scene = buildTimelineScene({ ...timeline, nodes: [], edges: [] });
    refreshCatalogue();
    fallback(error instanceof Error ? error : new Error(String(error)));
    return api();
  }
  refreshCatalogue();
  refreshLabels();
  available = true;
  try {
    spatial = mountSpatialView(canvas, scene, {
      onSelect(code) {
        const selection = parseTimelineMarkId(code);
        if (selection) select(selection);
      },
      onFallback: fallback,
      onRetryAvailable() { retry.hidden = false; },
      onFrame: queueOverlay,
    });
  } catch (error) {
    fallback(error instanceof Error ? error : new Error(String(error)));
  }
  if (available) frameDomain(view.domain);
  showSelection(false);
  doc.fonts.addEventListener("loadingdone", () => {
    measured.clear();
    queueOverlay();
  }, { signal });
  return api();

  function api(): Timeline3D<N, E> {
    return {
      get available() { return available; },
      getView: clone,
      setView(next) {
        const parsed = updateTimelineView(parseTimelineView(next), timeline).view;
        const domainChanged = parsed.domain.start !== view.domain.start || parsed.domain.end !== view.domain.end;
        view = { ...parsed, selection: view.selection };
        select(parsed.selection);
        if (domainChanged) {
          frameDomain(view.domain);
          notify();
        }
      },
      reveal,
      locate(selection) {
        if (!spatial || !available) return undefined;
        const point = selection.kind === "node"
          ? scene.entries.find(({ id }) => id === selection.id)?.pick
          : scene.routes.find(({ id }) => id === selection.id)?.midpoint;
        const p = point && spatial.project(point);
        const size = spatial.size();
        return p && p[0] >= 0 && p[1] >= 0 && p[0] <= size.width && p[1] <= size.height ? { x: p[0], y: p[1] } : undefined;
      },
      fit: () => frameDomain(null),
      reset() {
        const resumeFocus = inspector.contains(active());
        view = { ...resetTimelineView(timeline, emptyDomain, view.orientation), selection: view.selection };
        select(null);
        closeDetails(resumeFocus);
        frameDomain(null);
        notify();
      },
      resize() {
        measured.clear();
        queueOverlay();
      },
      refreshTheme() {
        palette = readPalette();
        scene = build();
        try { spatial?.update(scene); } catch (error) { fallback(error instanceof Error ? error : new Error(String(error))); }
      },
      update(replacement) {
        const previous = timeline;
        timeline = replacement;
        const result = updateTimelineView(view, replacement);
        let next: TimelineScene;
        try {
          next = buildTimelineScene(replacement, { palette, selection: result.view.selection });
        } catch (error) {
          timeline = previous;
          throw error;
        }
        const hadDetailFocus = inspector.contains(active());
        const prior = view;
        view = result.view;
        scene = next;
        if (spatial) {
          try { spatial.update(scene); } catch (error) { fallback(error instanceof Error ? error : new Error(String(error))); }
        }
        measured.clear();
        refreshCatalogue();
        refreshLabels();
        showSelection(hadDetailFocus);
        if (hadDetailFocus && inspector.hidden) focusControl(available ? stage : summary);
        queueOverlay();
        if (result.selectionInvalidated) announce.textContent = "The selected record was removed.";
        if (result.selectionInvalidated || view.domain.start !== prior.domain.start || view.domain.end !== prior.domain.end) notify();
      },
      destroy() {
        if (destroyed) return;
        destroyed = true;
        abort.abort();
        if (overlayFrame !== null) win!.cancelAnimationFrame(overlayFrame);
        spatial?.destroy();
        spatial = undefined;
        available = false;
        root.remove();
      },
    };
  }
}
