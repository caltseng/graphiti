import { el } from "./dom.js";
import type { GraphEdge, GraphNode } from "./index.js";
import { parseActionKey } from "./timeline-action.js";
import { parseTimelineView, resetTimelineView, updateTimelineView } from "./timeline.js";
import type { TimeDomain, Timeline, TimelineNode, TimelineView } from "./timeline.js";
import { clusterNamer } from "./timeline-names.js";
import type { TimelinePresentationData } from "./timeline-presentation.js";
import { addQualifier, placementQualifier } from "./timeline-plot.js";
import {
  buildTimelineScene, defaultTimelinePalette, fitTimelineFocus, parseTimelineMarkId, timelineSceneDepth,
} from "./timeline-scene.js";
import type { Bounds, TimelineScene, TimelineScenePalette } from "./timeline-scene.js";
import { bindSpatialControls, createSpatialRetry, createSpatialStatus, mountSpatialView } from "./spatial-view.js";
import { bindTimelineSelection, sameSelection } from "./timeline-selection.js";
import type { TimelineSelectionOptions } from "./timeline-selection.js";
import { mix, type Vec3 } from "./vec3.js";
import { checkedMotion, createMotion, type MotionHandle, type MotionOption } from "./motion.js";

export {
  buildTimelineScene, defaultTimelinePalette, fitTimelineFocus, parseTimelineMarkId, timelineMarkId, timelineSceneDepth,
  timelineScenePose, timelineSceneVertexLimit,
} from "./timeline-scene.js";
export type {
  TimelineScene, TimelineSceneEntry, TimelineSceneOptions, TimelineScenePalette, TimelineSceneRoute,
} from "./timeline-scene.js";

type Selection = NonNullable<TimelineView["selection"]>;

export interface Timeline3DOptions<N, E extends GraphEdge = GraphEdge> extends TimelineSelectionOptions<N, E>, MotionOption {
  readonly name?: string;
  /** Optional visible lane names; lanes are unlabeled when omitted. */
  readonly laneLabel?: (lane: string) => string;
  readonly presentationData?: Pick<TimelinePresentationData<N, E>, "eras" | "curatedGroups" | "relationshipPhrase">;
  readonly groupTitle?: (members: readonly TimelineNode<N>[]) => string | undefined;
  /** Carries selection, orientation and the 2D time domain; the domain is framed, never rewritten. */
  readonly initialView?: TimelineView;
  readonly emptyDomain?: TimeDomain;
  /** Called once per failure when WebGL2 is unavailable, lost or the scene is unsupported. */
  readonly onFallback?: (error: Error) => void;
}

export interface Timeline3D<N extends GraphNode, E extends GraphEdge> extends MotionHandle {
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

export function mountTimeline3D<N extends GraphNode, E extends GraphEdge>(
  host: HTMLElement, model: Timeline<N, E>, options: Timeline3DOptions<N, E>,
): Timeline3D<N, E> {
  const doc = host.ownerDocument;
  const win = doc.defaultView;
  if (!win) throw new TypeError("Mount the 3D timeline in a document with a window.");
  const motion = createMotion(win, checkedMotion(options.motion));
  const abort = new AbortController();
  const { signal } = abort;
  const emptyDomain = options.emptyDomain ?? { start: 0, end: 1 };
  let timeline = model;
  let view: TimelineView = options.initialView
    ? updateTimelineView(parseTimelineView(options.initialView), timeline).view
    : resetTimelineView(timeline, emptyDomain);
  let replacementBaseline: TimelineView | undefined;

  const root = el(doc, "div", "graphiti-timeline gt3d");
  root.setAttribute("role", "region");
  root.setAttribute("aria-label", options.name ?? "3D timeline");
  const toolbar = el(doc, "div", "gt-controls gt3d-controls");
  const help = el(doc, "p", "gt3d-help",
    "Drag to orbit, Shift+drag to pan, scroll or pinch to zoom. On touch, one finger orbits and two pan or pinch. "
    + "Select a mark, label or list entry for exact dates.");
  const depth = el(doc, "p", "gt3d-depth", `Time runs left to right at one constant scale. ${timelineSceneDepth} `
    + "Apparent lengths change with the viewpoint; read exact dates in the details.");
  const stage = el(doc, "div", "gt3d-stage");
  stage.tabIndex = 0;
  stage.setAttribute("role", "group");
  stage.setAttribute("aria-label", "3D timeline. Arrow keys orbit, Shift with arrow keys pans, plus and minus zoom, Home fits.");
  const canvas = el(doc, "canvas");
  canvas.setAttribute("aria-hidden", "true");
  const overlay = el(doc, "div", "gt3d-overlay");
  stage.append(canvas, overlay);
  const status = createSpatialStatus(doc, "gt3d-status");
  const retry = createSpatialRetry(doc, () => {
    if (!spatial) return;
    showStage();
    // The catalogue can change selection or theme while the renderer is lost.
    if (!refreshScene()) return;
    spatial.retry();
    if (available) {
      showSelection(false);
      queueOverlay();
      focusControl(stage);
    }
  }, signal);
  const announce = el(doc, "p", "gt3d-announce");
  announce.setAttribute("aria-live", "polite");
  const {
    inspector, catalogue, summary, active, focusControl, focusCatalogue, getView, notify,
    action, labelOf, nodeName, node: nodeById, edgeName, edgeButton, list, openDetails,
    showSelection, setOrigin, refreshCatalogue, replaceModel,
  } = bindTimelineSelection(root, model, options, () => view, {
    fallbackFocus: () => available ? stage : undefined,
    pressInRoot: true,
    revealLabel: "Reveal in 3D",
    revealDisabled: () => !available,
    describeUnplaced: true,
    canRevealEdge: ({ id }) => scene?.routes.some((route) => route.id === id) ?? false,
  });
  const measure = el(doc, "div", "gt-measure");
  measure.setAttribute("aria-hidden", "true");
  root.append(toolbar, help, depth, stage, status.element, retry, announce, inspector, catalogue, measure);

  const probe = el(doc, "span");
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
  let scene: TimelineScene | undefined;
  let spatial: ReturnType<typeof mountSpatialView> | undefined;
  let available = false;
  let destroyed = false;
  let overlayFrame: number | null = null;
  const labels = new Map<string, HTMLButtonElement>();
  const chips = new Map<string, HTMLButtonElement>();
  const measured = new Map<string, { width: number; height: number }>();
  let clusterOf = new Map<string, string>();
  const tickNodes: HTMLElement[] = [];
  const laneNodes: HTMLElement[] = [];

  const build = () => buildTimelineScene(timeline, { palette, selection: view.selection });
  const aspect = () => {
    const { width, height } = canvas.getBoundingClientRect();
    return width > 0 && height > 0 ? width / height : 2;
  };
  const frameDomain = (domain: TimeDomain | null) => {
    if (available && scene) spatial?.frame(fitTimelineFocus(scene, domain, aspect()));
  };

  function showStage() {
    retry.hidden = true;
    status.hide();
    stage.hidden = false;
    for (const control of toolbar.querySelectorAll("button")) control.disabled = false;
    available = true;
  }

  function fallback(error: Error) {
    const hadFocus = root.contains(active());
    available = false;
    stage.hidden = true;
    for (const control of toolbar.querySelectorAll("button")) control.disabled = true;
    status.show(`3D view unavailable: ${error.message.replace(/[^.!?]$/, "$&.")} Every entry stays in the list below; `
      + "switch to 2D for the plotted view.");
    catalogue.open = true;
    if (hadFocus) focusCatalogue();
    options.onFallback?.(error);
  }

  function refreshScene() {
    try {
      scene = build();
      spatial?.update(scene);
    } catch (error) {
      fallback(error instanceof Error ? error : new Error(String(error)));
    }
    return available;
  }

  const applySelection = (selection: Selection | null, focusDetails = false) => {
    const changed = !sameSelection(selection, view.selection);
    view = { ...view, selection };
    if (changed) {
      if (available) refreshScene();
      const edge = selection?.kind === "edge" ? timeline.graph.edge(selection.id) : undefined;
      announce.textContent = selection ? `Selected ${edge ? edgeName(edge) : labelOf(selection.id)}` : "";
    }
    showSelection(focusDetails);
    if (changed) notify();
  };


  const focusFor = (selection: Selection): Bounds | undefined => {
    if (!scene) return undefined;
    if (selection.kind === "node") return scene.entries.find(({ id }) => id === selection.id)?.focus;
    const route = scene.routes.find(({ id }) => id === selection.id);
    if (!route) return undefined;
    const entries = scene.entries;
    const ends = [route.source, route.target].map((id) => entries.find((entry) => entry.id === id)!.anchor);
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
    if (!sameSelection(selection, view.selection)) applySelection(selection);
    if (!available) return false;
    const focus = focusFor(selection);
    if (!focus) return false;
    spatial?.frame(focus, true);
    return true;
  };

  function refreshLabels(scene: TimelineScene) {
    for (const node of [...labels.values(), ...chips.values(), ...tickNodes, ...laneNodes]) node.remove();
    labels.clear();
    chips.clear();
    clusterOf = new Map();
    tickNodes.length = 0;
    laneNodes.length = 0;
    for (const tick of scene.ticks) {
      const node = el(doc, "span", "gt3d-tick", tick.label);
      node.setAttribute("aria-hidden", "true");
      tickNodes.push(node);
    }
    if (options.laneLabel) {
      for (const lane of scene.lanes) {
        const node = el(doc, "span", "gt3d-lane", options.laneLabel(lane.id));
        node.setAttribute("aria-hidden", "true");
        laneNodes.push(node);
      }
    }
    for (const entry of scene.entries) {
      const node = nodeById(entry.id)!;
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
  const nameCluster = clusterNamer<N>(options.presentationData, options.groupTitle);
  const chipFor = (members: readonly string[]) => {
    const key = JSON.stringify(members);
    let chip = chips.get(key);
    if (!chip) {
      const nodes = members.map(id => nodeById(id)!).sort((a, b) => a.bounds!.start - b.bounds!.start);
      const title = nameCluster(nodes, options.nodeLabel, labelWidth, options.laneLabel?.(nodes[0]!.lane));
      chip = action("group", key, `Group: ${title}. ${members.map(labelOf).join(", ")}`, title);
      chip.style.maxWidth = `${labelWidth}px`;
      chip.classList.add("gt-label", "gt-group-label");
      chips.set(key, chip);
      overlay.append(chip);
    }
    return chip;
  };

  function layoutOverlay() {
    if (!spatial || !available || !scene) return;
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

  bindSpatialControls(() => spatial, toolbar, stage, signal, {
    home: { label: "Fit timeline", text: "Fit", run: () => frameDomain(null) },
    // Keep the timeline's existing pan direction.
    reversePan: true,
    group(title) {
      const group = el(doc, "span", "gt3d-group");
      group.setAttribute("role", "group");
      if (title) {
        group.setAttribute("aria-label", title);
        const caption = el(doc, "span", "gt3d-caption", title);
        caption.setAttribute("aria-hidden", "true");
        group.append(caption);
      }
      toolbar.append(group);
      return group;
    },
  });

  root.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const target = event.target.closest<HTMLButtonElement>("button");
    if (!target || !root.contains(target)) return;
    if (target.dataset.gtControl === "close") {
      applySelection(null, true);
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
      if (view.selection) applySelection(null);
      setOrigin(target);
      openDetails(chipFor(members).textContent!, [
        el(doc, "p", "", "Labels overlap at this viewpoint. Zoom in or orbit to separate them; every entry stays available here."),
        list(members.map((member) => action("node", member, nodeName(member), nodeName(member, false)))),
        ...(internal.length ? [el(doc, "h4", "", "Within this group"), list(internal.map(edgeButton))] : []),
      ], true);
      return;
    }
    if (kind !== "node" && kind !== "edge") return;
    if (kind === "node" ? !timeline.graph.node(id) : !timeline.graph.edge(id)) return;
    if (!inspector.contains(target)) setOrigin(target);
    applySelection({ kind, id }, true);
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
  refreshCatalogue();
  try {
    scene = build();
  } catch (error) {
    fallback(error instanceof Error ? error : new Error(String(error)));
  }
  if (scene) startSpatial(scene);
  showSelection(false);
  doc.fonts.addEventListener("loadingdone", () => {
    measured.clear();
    queueOverlay();
  }, { signal });
  return api();

  function startSpatial(next: TimelineScene) {
    refreshLabels(next);
    showStage();
    let initializing = true;
    let initialError: Error | undefined;
    try {
      spatial = mountSpatialView(canvas, next, {
        onSelect(code) {
          const selection = parseTimelineMarkId(code);
          if (selection) applySelection(selection);
        },
        onFallback(error) {
          if (initializing) initialError = error;
          else fallback(error);
        },
        onRetryAvailable() { retry.hidden = false; },
        onFrame: queueOverlay,
      });
    } catch (error) {
      initialError = error instanceof Error ? error : new Error(String(error));
    } finally {
      initializing = false;
    }
    // The host can update or destroy the view from its fallback callback.
    if (initialError) {
      fallback(initialError);
      return;
    }
    frameDomain(view.domain);
  }

  function api(): Timeline3D<N, E> {
    return {
      get available() { return available; },
      setMotion: motion.setMotion,
      getView,
      setView(next) {
        const parsed = updateTimelineView(parseTimelineView(next), timeline).view;
        const domainChanged = parsed.domain.start !== view.domain.start || parsed.domain.end !== view.domain.end;
        view = { ...parsed, selection: view.selection };
        applySelection(parsed.selection);
        if (domainChanged) {
          frameDomain(view.domain);
          notify();
        }
      },
      reveal,
      locate(selection) {
        if (!spatial || !available || !scene) return undefined;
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
        applySelection(null, resumeFocus);
        frameDomain(null);
        notify();
      },
      resize() {
        measured.clear();
        queueOverlay();
      },
      refreshTheme() {
        palette = readPalette();
        if (available) refreshScene();
      },
      update(replacement) {
        if (destroyed) return;
        const result = updateTimelineView(view, replacement);
        const next = buildTimelineScene(replacement, { palette, selection: result.view.selection });
        const hadDetailFocus = inspector.contains(active());
        // Only the outermost replacement reports the final view to the host.
        const prior = replacementBaseline ? undefined : view;
        if (prior) replacementBaseline = prior;
        try {
          timeline = replacement;
          replaceModel(replacement);
          view = result.view;
          scene = next;
          measured.clear();
          refreshCatalogue();
          if (spatial) {
            if (available) {
              try { spatial.update(next); } catch (error) { fallback(error instanceof Error ? error : new Error(String(error))); }
            }
            // The fallback callback can replace the model or destroy the mount.
            if (destroyed || scene !== next) return;
            refreshLabels(next);
          } else {
            startSpatial(next);
          }
          if (destroyed || scene !== next) return;
          showSelection(hadDetailFocus);
          if (hadDetailFocus && inspector.hidden) focusControl(available ? stage : summary);
          queueOverlay();
        } finally {
          if (prior) {
            replacementBaseline = undefined;
            if (!destroyed) {
              const selectionChanged = !sameSelection(view.selection, prior.selection);
              if (selectionChanged && view.selection === null) announce.textContent = "The selected record was removed.";
              if (selectionChanged || view.domain.start !== prior.domain.start || view.domain.end !== prior.domain.end) notify();
            }
          }
        }
      },
      destroy() {
        if (destroyed) return;
        destroyed = true;
        motion.destroy();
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
