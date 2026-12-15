import type { GraphEdge, GraphNode } from "./index.js";
import {
  calendarTicks, clampDomain, formatCalendarRange, layoutTimeline, panDomain, parseTimelineView, resetTimelineView,
  revealDomain, revealTimelineSelection, updateTimelineView, zoomDomain,
} from "./timeline.js";
import type {
  CalendarTicks, LabelSize, TimeDomain, Timeline, TimelineDensity, TimelineNode, TimelineOrientation, TimelineRoute, TimelineView,
} from "./timeline.js";
import { bindTimelineGestures } from "./timeline-gestures.js";
import {
  addGroupContext, addQualifier, axisInset, describePlacement, groupContext, placementQualifier, renderTimelinePlot,
} from "./timeline-plot.js";

type Selection = NonNullable<TimelineView["selection"]>;
type Action = Selection["kind"] | "group" | "route";
type Layout<N extends GraphNode, E extends GraphEdge> = ReturnType<typeof layoutTimeline<N, E>>;

/** Height of the overlaid horizontal time axis, in CSS pixels. */
const axisBand = 20;

export interface TimelineBrowserOptions<N, E extends GraphEdge = GraphEdge> {
  readonly name?: string;
  readonly nodeLabel: (node: N) => string;
  /** Full recorded relationship title, used in details and contextual names. */
  readonly edgeLabel?: (edge: E) => string;
  /** Short relationship type for route badges. Defaults to the edge's kind. */
  readonly edgeTypeLabel?: (edge: E) => string | undefined;
  /** Name the measured group without changing membership. Count and date extent are added by the calendar. */
  readonly groupTitle?: (members: readonly TimelineNode<N>[]) => string | undefined;
  /** Opt into a switchable view. Omit to keep the existing calendar-only mount. */
  readonly initialPresentation?: "relationships" | "calendar";
  readonly initialView?: TimelineView;
  readonly emptyDomain?: TimeDomain;
  readonly onViewChange?: (view: TimelineView) => void;
  /**
   * Visible title for a lane ID, rendered as a level-3 heading before that lane's entries.
   * Return undefined (or omit the option) for an untitled lane. Titles are text, never HTML.
   */
  readonly laneTitle?: (lane: string) => string | undefined;
  /**
   * `compact` packs labels beside anchors to fit many lanes in one viewport. In vertical
   * orientation, compact labels and lane titles run along the time axis to save cross-axis width.
   * On coarse pointers, compact rows and targets keep at least 44px. Default `comfortable`.
   */
  readonly density?: TimelineDensity;
}

export interface TimelineBrowser {
  getView(): TimelineView;
  setView(view: TimelineView): void;
  setOrientation(orientation: TimelineOrientation): void;
  reveal(selection: Selection): boolean;
  fit(): void;
  reset(): void;
  resize(): void;
  destroy(): void;
}

export function mountTimeline<N extends GraphNode, E extends GraphEdge>(
  host: HTMLElement, model: Timeline<N, E>, options: TimelineBrowserOptions<N, E>,
): TimelineBrowser & { update(model: Timeline<N, E>): void } {
  const doc = host.ownerDocument;
  const win = doc.defaultView;
  if (!win) throw new TypeError("Mount the timeline in a document with a window.");
  const coarsePointer = win.matchMedia("(pointer: coarse)");
  const el = <K extends keyof HTMLElementTagNameMap>(
    tag: K, className = "", text = "",
  ): HTMLElementTagNameMap[K] => {
    const node = doc.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
  };
  const abort = new AbortController();
  const { signal } = abort;
  const emptyDomain = options.emptyDomain ?? { start: 0, end: 1 };
  let timeline = model;
  let view = options.initialView
    ? updateTimelineView(parseTimelineView(options.initialView), timeline).view
    : resetTimelineView(timeline, emptyDomain);
  const root = el("div", "graphiti-timeline");
  root.setAttribute("role", "region");
  root.setAttribute("aria-label", options.name ?? "Timeline");
  const density = options.density ?? "comfortable";
  if (density !== "comfortable" && density !== "compact") {
    throw new TypeError(`Unknown timeline density ${JSON.stringify(density)}.`);
  }
  root.dataset.density = density;
  const laneTitle = (lane: string) => {
    const title = options.laneTitle?.(lane);
    return typeof title === "string" && title.trim() ? title : undefined;
  };
  const toolbar = el("div", "gt-controls");
  const switchable = options.initialPresentation !== undefined;
  let presentation = options.initialPresentation ?? "calendar";
  let anchorId: string | undefined;
  const relationships = el("div", "gt-relationships");
  const picker = el("select");
  picker.setAttribute("aria-label", "Find an entry");
  const context = el("div", "gt-relationship-graph");
  const wires = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
  wires.setAttribute("class", "gt-relationship-wires");
  wires.setAttribute("aria-hidden", "true");
  let wireEnds: {
    readonly card: HTMLElement;
    readonly label: HTMLElement;
    readonly incoming: boolean;
    readonly structural: boolean;
  }[] = [];
  const pickerLabel = el("label", "", "Find an entry ");
  pickerLabel.append(picker);
  relationships.append(pickerLabel, context);
  const range = el("output", "gt-range");
  range.setAttribute("aria-live", "off");
  const viewport = el("div", "gt-viewport");
  viewport.tabIndex = 0;
  viewport.setAttribute("role", "group");
  viewport.setAttribute("aria-label", "Timeline plot. Arrow keys pan, plus and minus zoom, Home fits.");
  const surface = el("div", "gt-surface");
  const svg = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("aria-hidden", "true");
  const labels = el("div", "gt-labels");
  surface.append(svg, labels);
  viewport.append(surface);
  // The axis overlays the scrolling plot without scrolling with it, so dates stay visible across lanes.
  const axis = el("div", "gt-axis");
  axis.setAttribute("aria-hidden", "true");
  const plotFrame = el("div", "gt-frame");
  plotFrame.append(viewport, axis);
  const routeOverflow = el("details", "gt-route-overflow");
  const routeSummary = el("summary");
  const routeOverflowList = el("div");
  routeOverflow.append(routeSummary, routeOverflowList);
  routeOverflow.hidden = true;
  const calendarHelp = el("p", "gt-calendar-help",
    "Solid arrows: structural relationships. Dashed arrows: non-structural relationships. " +
    "Dots mark sources; double chevrons continue outside the visible dates or lanes. Gaps at crossings do not connect. " +
    "Thick bars show recorded durations; dashed bands show date uncertainty or precision. " +
    "Group spans cover overlapping entries, not a single duration; select a group to see its members.");
  const calendar = el("div", "gt-calendar");
  if (switchable) calendar.append(toolbar, range, plotFrame, routeOverflow, calendarHelp);
  const measure = el("div", "gt-measure");
  measure.setAttribute("aria-hidden", "true");
  const inspector = el("div", "gt-inspector");
  const catalogue = el("details", "gt-catalogue");
  const summary = el("summary", "", "All entries and relationships");
  const catalogueBody = el("div", "gt-catalogue-body");
  catalogue.append(summary, catalogueBody);
  const switchButton = el("button");
  switchButton.type = "button";
  if (switchable) root.append(switchButton, relationships, calendar);
  else root.append(toolbar, range, plotFrame, routeOverflow, calendarHelp);
  root.append(inspector, catalogue, measure);

  let layout: Layout<N, E> | undefined;
  let detailOrigin: HTMLButtonElement | undefined;
  let pendingReveal: { selection: Selection; focus: boolean } | undefined;
  let size: LabelSize = { width: 1, height: 1 };
  let paintLaneContinuations: ((scroll: number) => void) | undefined;
  let frame: number | null = null;
  let destroyed = false;
  const measured = new Map<string, LabelSize>();
  const active = () => {
    const tree = root.getRootNode();
    return tree instanceof ShadowRoot ? tree.activeElement : doc.activeElement;
  };
  const focusedKey = (scope: HTMLElement) => {
    const node = active();
    return node instanceof HTMLElement && scope.contains(node) ? node.dataset.gtAction : undefined;
  };
  const findButton = (scope: HTMLElement, key: string) =>
    [...scope.querySelectorAll<HTMLButtonElement>("button[data-gt-action]")]
      .find((button) => button.dataset.gtAction === key && button.tabIndex !== -1);
  const findPlotControl = (key: string) => {
    const control = findButton(labels, key);
    if (control) return control;
    const overflow = findButton(routeOverflowList, key);
    if (overflow) routeOverflow.open = true;
    return overflow;
  };
  const focusControl = (control: HTMLElement) => {
    control.focus({ preventScroll: true });
    control.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
  };
  const button = (text: string, label = text) => {
    const node = el("button", "", text);
    node.type = "button";
    node.setAttribute("aria-label", label);
    return node;
  };
  const extent = () => timeline.extent ?? view.domain;
  const span = () => view.domain.end - view.domain.start;
  const length = () => view.orientation === "vertical" ? size.height : size.width;
  const clone = () => parseTimelineView(view);
  const notify = () => options.onViewChange?.(clone());
  const labelOf = (id: string) => {
    const node = timeline.graph.node(id);
    return node ? options.nodeLabel(node) : id;
  };
  const sameSelection = (a: TimelineView["selection"], b: TimelineView["selection"]) =>
    a?.id === b?.id && a?.kind === b?.kind;
  const queue = () => {
    if (destroyed || frame !== null) return;
    frame = win.requestAnimationFrame(() => {
      frame = null;
      paint();
    });
  };
  const apply = (next: TimelineView, restoreFocus = false) => {
    if (next.orientation === view.orientation && next.domain.start === view.domain.start &&
        next.domain.end === view.domain.end && sameSelection(next.selection, view.selection)) return;
    const changedOrientation = next.orientation !== view.orientation;
    const changedSelection = !sameSelection(next.selection, view.selection);
    view = next;
    if (changedOrientation) {
      cancelPointers();
      viewport.scrollTo(0, 0);
      measured.clear();
    }
    if (changedSelection) showSelection(restoreFocus || inspector.contains(active()));
    queue();
    notify();
  };
  const action = (kind: Action, id: string, name: string, text = name) => {
    const node = button(text, name);
    node.dataset.gtAction = JSON.stringify([kind, id]);
    if (kind === "node" || kind === "edge") {
      node.setAttribute("aria-pressed", String(sameSelection({ kind, id }, view.selection)));
    }
    return node;
  };
  const setPressed = (scope: HTMLElement) => {
    const key = view.selection ? JSON.stringify([view.selection.kind, view.selection.id]) : null;
    for (const node of scope.querySelectorAll<HTMLButtonElement>("button[aria-pressed][data-gt-action]")) {
      node.setAttribute("aria-pressed", String(node.dataset.gtAction === key));
    }
  };
  const closeDetails = (returnFocus: boolean) => {
    inspector.replaceChildren();
    inspector.hidden = true;
    if (returnFocus) {
      const key = detailOrigin?.dataset.gtAction;
      const target = detailOrigin?.isConnected && detailOrigin.getClientRects().length ? detailOrigin :
        key ? (presentation === "relationships" ? findButton(context, key) : findPlotControl(key)) ??
          (catalogue.open ? findButton(catalogue, key) : undefined) : undefined;
      focusControl(target ?? (presentation === "relationships" ? picker : viewport));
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
  const kindLabel = (kind: string) => kind.replace(/[-_](?=\w)/g, " ");
  const edgeType = (edge: E) => options.edgeTypeLabel?.(edge)?.trim() || kindLabel(edge.kind);
  const edgeTitle = (edge: E) => options.edgeLabel?.(edge).trim() || edgeType(edge);
  const edgeName = (edge: E) => {
    const title = edgeTitle(edge);
    const type = edgeType(edge);
    return `${labelOf(edge.source)} \u2192 ${labelOf(edge.target)} (${options.edgeTypeLabel && type !== title
      ? `${type}: ${title}` : title})`;
  };
  const routeType = ({ edges, kind }: TimelineRoute<E>) => {
    const types = new Set(edges.map(({ record }) => edgeType(record)));
    return types.size === 1 ? edgeType(edges[0]!.record) : kindLabel(kind);
  };
  const routeName = (route: TimelineRoute<E>) => {
    const endpoint = (ref: TimelineRoute<E>["from"]) => {
      if (ref.kind === "node") return labelOf(ref.id);
      const entry = layout?.groups.find(({ mark }) => mark.entry.kind === "group" && mark.entry.id === ref.id)?.mark.entry;
      return entry?.kind === "group" ? entry.title : "Group";
    };
    const edge = route.edges[0]!;
    if (route.edges.length === 1) return `Relationship: ${edgeName(edge.record)}${
      edge.placement.kind === "unplaced" ? "" : `. ${describePlacement(edge.placement)}`}`;
    return `${route.edges.length} ${routeType(route)} relationships: ${endpoint(route.from)} \u2192 ${endpoint(route.to)}`;
  };
  const edgeButton = (edge: E) => {
    const label = edgeName(edge);
    return action("edge", edge.id, label);
  };
  const edgeBounds = (edge: E) => {
    const a = timeline.nodes.find(({ record }) => record.id === edge.source)?.bounds;
    const b = timeline.nodes.find(({ record }) => record.id === edge.target)?.bounds;
    return a && b ? { start: Math.min(a.start, b.start), end: Math.max(a.end, b.end) } : null;
  };
  const list = (buttons: readonly HTMLButtonElement[]) => {
    const items = el("ul");
    for (const control of buttons) {
      const item = el("li");
      item.append(control);
      items.append(item);
    }
    return items;
  };
  const showSelection = (focus: boolean) => {
    if (switchable) renderRelationships();
    setPressed(catalogue);
    const selection = view.selection;
    if (!selection) {
      closeDetails(focus);
      return;
    }
    if (selection.kind === "node") {
      const node = timeline.nodes.find(({ record }) => record.id === selection.id);
      if (!node) return;
      const links = timeline.graph.edges.filter(({ source, target }) => source === selection.id || target === selection.id);
      openDetails(options.nodeLabel(node.record), [
        el("p", "", describePlacement(node.placement)),
        ...(links.length && presentation === "calendar" ? [el("h4", "", "Related entries"), list(links.map(edgeButton))] : []),
        ...(node.bounds ? [revealButton()] : []),
      ], focus);
    } else {
      const edge = timeline.edges.find(({ record }) => record.id === selection.id);
      if (!edge) return;
      const { record } = edge;
      openDetails(`Relationship: ${edgeTitle(record)}`, [
        el("p", "", `${labelOf(record.source)} \u2192 ${labelOf(record.target)}`),
        ...(edgeType(record) !== edgeTitle(record) ? [el("p", "", edgeType(record))] : []),
        el("p", "", record.id),
        ...(edge.placement.kind === "unplaced" ? [] : [el("p", "", describePlacement(edge.placement))]),
        list([record.source, record.target].map((id) => action("node", id, labelOf(id)))),
        edgeBounds(record) ? revealButton() : el("p", "", "No plotted route: an endpoint is undated."),
      ], focus);
    }
  };
  const revealButton = () => {
    const node = button("Reveal on timeline");
    node.dataset.gtControl = "reveal";
    return node;
  };
  const fit = () => apply({ ...view, domain: resetTimelineView(timeline, emptyDomain, view.orientation).domain });
  const reveal = (selection: Selection, focus = false) => {
    let next: TimelineView;
    let revealed: boolean;
    if (selection.kind === "edge") {
      const edge = timeline.graph.edge(selection.id);
      if (!edge) throw new RangeError(`Unknown timeline edge ${JSON.stringify(selection.id)}.`);
      const bounds = edgeBounds(edge);
      revealed = bounds !== null;
      next = { ...view, selection, domain: bounds ? revealDomain(view.domain, bounds, extent()).domain : view.domain };
    } else {
      const result = revealTimelineSelection(timeline, view, selection);
      ({ view: next, revealed } = result);
    }
    if (revealed && (presentation === "calendar" || focus)) {
      pendingReveal = { selection, focus };
      queue();
    }
    apply(next);
    return revealed;
  };
  const zoom = (factor: number, anchor = 0.5) =>
    apply({ ...view, domain: zoomDomain(view.domain, factor, anchor, extent()).domain });
  const pan = (fraction: number) =>
    apply({ ...view, domain: panDomain(view.domain, span() * fraction, extent()).domain });
  function refreshCatalogue() {
    const key = focusedKey(catalogueBody);
    catalogueBody.replaceChildren(
      el("h3", "", "Entries"), list(timeline.nodes.map(({ record, placement }) =>
        action("node", record.id, `${options.nodeLabel(record)}. ${describePlacement(placement)}`))),
      el("h3", "", "Relationships"), list(timeline.graph.edges.map(edgeButton)),
    );
    if (key) focusControl(findButton(catalogueBody, key) ?? summary);
    if (switchable) {
      picker.replaceChildren(...timeline.nodes.map(({ record, placement }) => {
        const option = el("option", "", `${options.nodeLabel(record)} — ${describePlacement(placement)}`);
        option.value = record.id;
        return option;
      }));
      picker.disabled = !timeline.nodes.length;
    }
  }
  function renderRelationships() {
    if (presentation !== "relationships") return;
    const selection = view.selection;
    if (selection?.kind === "node") anchorId = selection.id;
    if (selection?.kind === "edge") {
      const edge = timeline.graph.edge(selection.id);
      if (edge && anchorId !== edge.source && anchorId !== edge.target) anchorId = edge.source;
    }
    if (anchorId === undefined || !timeline.graph.node(anchorId)) {
      anchorId = timeline.edges[0]?.record.source ?? timeline.nodes[0]?.record.id;
    }
    const nodes = new Map(timeline.nodes.map((node) => [node.record.id, node]));
    const entry = anchorId === undefined ? undefined : nodes.get(anchorId);
    if (!entry) {
      wireEnds = [];
      context.replaceChildren(el("p", "", "No entries to explore."));
      return;
    }
    picker.value = entry.record.id;
    const name = options.nodeLabel(entry.record);
    const title = el("h3", "", name);
    title.tabIndex = -1;
    const card = el("div", "gt-relationship-focus");
    card.append(title, el("p", "", describePlacement(entry.placement)));
    const columns = el("div", "gt-relationship-columns");
    wireEnds = [];
    for (const [heading, here, there] of [
      ["Incoming relationships", "target", "source"], ["Outgoing relationships", "source", "target"],
    ] as const) {
      const column = el("section");
      column.className = here === "target" ? "gt-incoming" : "gt-outgoing";
      column.append(el("h4", "", heading));
      const items = el("ul");
      for (const { record, placement, structural } of timeline.edges) {
        if (record[here] !== entry.record.id) continue;
        const other = nodes.get(record[there])!;
        const otherName = options.nodeLabel(other.record);
        const date = describePlacement(other.placement);
        const node = action("node", other.record.id, `Explore ${otherName}. ${date}`, otherName);
        addQualifier(node, date);
        const type = structural ? "Structural link" : "Non-structural link";
        const label = options.edgeTypeLabel ? edgeType(record) : edgeTitle(record);
        const link = action("edge", record.id, `${edgeName(record)}. ${type}`, label);
        const row = el("li");
        const caption = el("div", "gt-relationship-caption");
        caption.append(link, ...(options.edgeTypeLabel && label !== edgeTitle(record)
          ? [el("small", "", edgeTitle(record))] : []), el("small", "", placement.kind === "unplaced" ? type :
          `${type} · ${describePlacement(placement)}`));
        row.append(node, caption);
        wireEnds.push({ card: node, label: link, incoming: here === "target", structural });
        items.append(row);
      }
      column.append(items.childElementCount ? items : el("p", "", "None recorded."));
      columns.append(column);
    }
    context.replaceChildren(wires, card, columns);
    drawRelationshipWires();
  }
  function drawRelationshipWires() {
    if (!wires.isConnected || !wires.getClientRects().length) return;
    const focus = context.querySelector(".gt-relationship-focus");
    if (!focus) return;
    const bounds = wires.getBoundingClientRect();
    const center = focus.getBoundingClientRect();
    const paths = doc.createDocumentFragment();
    for (const incoming of [true, false]) {
      const side = wireEnds.filter((edge) => edge.incoming === incoming);
      for (const [index, { card, label, structural }] of side.entries()) {
        const other = card.getBoundingClientRect();
        const caption = label.getBoundingClientRect();
        const direction = center.left > other.left ? 1 : -1;
        const a = (direction > 0 ? other.right : other.left) - bounds.left;
        const b = (direction > 0 ? center.left : center.right) - bounds.left;
        const x = caption.left + caption.width / 2 - bounds.left;
        const y = Math.max(other.top + 6, Math.min(other.bottom - 6, caption.top + caption.height / 2)) - bounds.top;
        const port = center.top + center.height * (index + 1) / (side.length + 1) - bounds.top;
        const bend = (x + b) / 2;
        const line = incoming ? `M ${a} ${y} H ${x} C ${bend} ${y} ${bend} ${port} ${b} ${port}` :
          `M ${b} ${port} C ${bend} ${port} ${bend} ${y} ${x} ${y} H ${a}`;
        const tip = incoming ? b : a;
        const tipY = incoming ? port : y;
        const tail = tip - (incoming ? direction : -direction) * 7;
        const path = doc.createElementNS(wires.namespaceURI, "path");
        path.setAttribute("class", structural ? "gt-route" : "gt-route gt-dashed");
        path.setAttribute("d", line);
        const arrow = doc.createElementNS(wires.namespaceURI, "path");
        arrow.setAttribute("class", "gt-route");
        arrow.setAttribute("d", `M ${tail} ${tipY - 4} L ${tip} ${tipY} L ${tail} ${tipY + 4}`);
        paths.append(path, arrow);
      }
    }
    wires.replaceChildren(paths);
  }
  const changePresentation = (next: "relationships" | "calendar") => {
    presentation = next;
    relationships.hidden = next !== "relationships";
    calendar.hidden = next !== "calendar";
    switchButton.textContent = next === "relationships" ? "Show calendar timeline" : "Explore relationships";
  };
  changePresentation(presentation);
  switchButton.addEventListener("click", () => {
    cancelPointers();
    changePresentation(presentation === "calendar" ? "relationships" : "calendar");
    showSelection(false);
    queue();
  }, { signal });
  picker.addEventListener("change", () => {
    apply({ ...view, selection: { kind: "node", id: picker.value } });
  }, { signal });
  const controls = [
    ["Earlier", "Pan earlier", () => pan(-0.25)],
    ["Later", "Pan later", () => pan(0.25)],
    ["+", "Zoom in", () => zoom(2)],
    ["\u2212", "Zoom out", () => zoom(0.5)],
    ["Fit", "Fit timeline", fit],
    ["Vertical", "Switch timeline orientation", () =>
      apply({ ...view, orientation: view.orientation === "vertical" ? "horizontal" : "vertical" })],
  ] as const;
  const toolButtons = controls.map(([text, name, click]) => {
    const node = button(switchable && (text === "+" || text === "\u2212") ? name : text, name);
    node.addEventListener("click", click, { signal });
    toolbar.append(node);
    return node;
  });
  const orientationButton = toolButtons[5];
  function paint() {
    const vertical = view.orientation === "vertical";
    const key = focusedKey(labels) ?? focusedKey(routeOverflowList);
    const priorGroup = key && layout?.groups.find(({ mark }) =>
      mark.entry.kind === "group" && JSON.stringify(["group", mark.entry.id]) === key);
    const priorNode = key && layout?.marks.find(({ entry }) =>
      entry.kind === "node" && JSON.stringify(["node", entry.node.record.id]) === key);
    viewport.dataset.orientation = view.orientation;
    // Compact label and title styles, including those of measurement nodes, depend on orientation.
    root.dataset.orientation = view.orientation;
    axis.dataset.orientation = view.orientation;
    if (orientationButton) orientationButton.textContent = vertical ? "Horizontal" : "Vertical";
    const { clientWidth: width, clientHeight: height } = viewport;
    const sized = width > axisInset * 2 && height > axisInset * 2;
    const nextSize = vertical
      ? { width, height: height - axisInset * 2 }
      : { width: width - axisInset * 2, height };
    const axisLength = sized ? vertical ? nextSize.height : nextSize.width : length();
    const ticks: CalendarTicks | null = timeline.extent ? calendarTicks(view.domain, Math.max(1, axisLength)) : null;
    range.textContent = ticks
      ? formatCalendarRange(view.domain, ticks.unit)
      : "No dated entries";
    if (!sized) return;
    if (size.width !== nextSize.width || size.height !== nextSize.height) measured.clear();
    size = nextSize;
    const coarse = coarsePointer.matches;
    const maxWidth = Math.min(size.width, 156, vertical ? Math.max(coarse ? 44 : 24, Math.floor(width * 0.52)) : size.width);
    // Vertical compact titles run along the time axis; a long title only pushes early marks to one more narrow track,
    // so titles may use the whole axis (up to 240px) rather than truncating on short plots.
    const titleMax = density === "compact" && vertical ? Math.min(240, size.height) : maxWidth;
    const measureNode = (key: string, create: () => HTMLElement): LabelSize => {
      const cached = measured.get(key);
      if (cached) return cached;
      const node = create();
      measure.append(node);
      if (density === "compact" && vertical && node.matches(".gt-label, .gt-lane-title") &&
          doc.defaultView?.getComputedStyle(node).writingMode === "horizontal-tb") {
        // Hosts can keep vertical calendars upright; bound these labels by lane width, not time-axis height.
        node.style.maxInlineSize = `${Math.min(titleMax, 120, Math.max(44, width / 3))}px`;
      }
      const box = node.getBoundingClientRect();
      node.remove();
      const dimensions = { width: Math.ceil(box.width), height: Math.ceil(box.height) };
      measured.set(key, dimensions);
      return dimensions;
    };
    const measureLabel = (text: string, group: boolean, qualifier: string): LabelSize =>
      measureNode(JSON.stringify([text, group, qualifier]), () => {
        const node = button(text);
        node.className = `gt-label ${group ? "gt-group-label" : "gt-node-label"}`;
        node.style.maxInlineSize = `${maxWidth}px`;
        if (group) addGroupContext(node, qualifier);
        else addQualifier(node, qualifier);
        return node;
      });
    const measureTitle = (lane: string): LabelSize | undefined => {
      const title = laneTitle(lane);
      return title === undefined ? undefined : measureNode(JSON.stringify(["lane", title]), () => {
        const node = el("h3", "gt-lane-title", title);
        node.style.maxInlineSize = `${titleMax}px`;
        return node;
      });
    };
    // Vertical ticks overlay the start of the cross axis, so the first lane begins after the widest label.
    const axisCross = vertical
      ? Math.max(0, ...(ticks?.ticks ?? []).map(({ label }) => measureNode(JSON.stringify(["tick", label]), () => {
        const node = el("span", "gt-date", label);
        node.dataset.measure = "";
        return node;
      }).width)) + 10
      : axisBand;
    axis.style.top = `${viewport.clientTop}px`;
    axis.style.left = `${viewport.clientLeft}px`;
    axis.style.width = `${vertical ? axisCross : width}px`;
    axis.style.height = `${vertical ? height : axisCross}px`;
    viewport.style.scrollPaddingTop = vertical ? "" : `${axisCross}px`;
    viewport.style.scrollPaddingLeft = vertical ? `${axisCross}px` : "";
    layout = layoutTimeline(timeline, view, {
      size,
      measureNode: ({ record, placement }) => measureLabel(options.nodeLabel(record), false, placementQualifier(placement)),
      measureGroup: (title, members, bounds) =>
        measureLabel(title, true, options.groupTitle ? groupContext(members.length, bounds, title) : ""),
      ...(options.groupTitle ? { groupTitle: options.groupTitle } : {}),
      measureLaneTitle: measureTitle,
      density,
      ...(density === "compact" && coarse ? { minTarget: 44 } : {}),
      crossStart: axisCross,
      previousGroups: layout?.groups.flatMap(({ mark }) =>
        mark.entry.kind === "group" ? [mark.entry.members.map(({ record }) => record.id)] : []) ?? [],
    });
    const plot = renderTimelinePlot(svg, labels, axis, size, view, layout, options.nodeLabel, action, ticks, laneTitle, {
      axisCross,
      showGroupContext: Boolean(options.groupTitle),
      routeType,
      routeName,
      measureRoute: (text) => measureNode(JSON.stringify(["route", text]), () => {
        const node = button(text);
        node.className = "gt-edge-label";
        node.style.maxInlineSize = `${Math.max(1, Math.min(144, vertical ? width - axisCross : size.width))}px`;
        return node;
      }),
    });
    const { overflow } = plot;
    paintLaneContinuations = plot.paintLaneContinuations;
    paintLaneContinuations(viewport[scrollAxis()]);
    routeOverflow.hidden = overflow.length === 0;
    routeSummary.textContent = `More plotted relationships (${overflow.length})`;
    routeOverflowList.replaceChildren(...(overflow.length ? [list(overflow)] : []));
    const groupForNode = (id: string) => layout?.groups.find(({ mark }) => mark.entry.kind === "group" &&
      mark.entry.members.some(({ record }) => record.id === id))?.mark.entry;
    if (pendingReveal && !sameSelection(view.selection, pendingReveal.selection)) pendingReveal = undefined;
    const revealFocused = pendingReveal?.focus;
    if (pendingReveal) {
      const { selection, focus } = pendingReveal;
      pendingReveal = undefined;
      const { kind, id } = selection;
      const group = kind === "node" ? groupForNode(id) : layout.groups.find(({ internalEdges }) =>
        internalEdges.some(({ record }) => record.id === id))?.mark.entry;
      const aggregate = kind === "edge" ? layout.routes.find(({ edges }) =>
        edges.length > 1 && edges.some(({ record }) => record.id === id)) : undefined;
      const key = group?.kind === "group" ? ["group", group.id] : aggregate
        ? ["route", JSON.stringify(aggregate.edges.map(({ record }) => record.id))] : [kind, id];
      const target = focus ? findPlotControl(JSON.stringify(key)) : findButton(labels, JSON.stringify(key));
      if (focus) focusControl(target ?? viewport);
      else if (target) {
        const boundary = viewport.getBoundingClientRect();
        const rect = target.getBoundingClientRect();
        if (vertical) viewport.scrollLeft += rect.left < boundary.left + axisCross
          ? rect.left - boundary.left - axisCross
          : Math.max(0, rect.right - boundary.left - viewport.clientWidth);
        else viewport.scrollTop += rect.top < boundary.top + axisCross ? rect.top - boundary.top - axisCross :
          Math.max(0, rect.bottom - boundary.top - viewport.clientHeight);
      }
    }
    if (key && !revealFocused) {
      let replacement = findPlotControl(key);
      if (!replacement && priorGroup && priorGroup.mark.entry.kind === "group") {
        for (const { record } of priorGroup.mark.entry.members) {
          replacement = findButton(labels, JSON.stringify(["node", record.id]));
          if (replacement) break;
        }
      }
      if (!replacement && priorNode && priorNode.entry.kind === "node") {
        const id = priorNode.entry.node.record.id;
        const group = groupForNode(id);
        if (group?.kind === "group") replacement = findButton(labels, JSON.stringify(["group", group.id]));
      }
      focusControl(replacement ?? viewport);
    }
  }
  const moveDomain = (initial: TimeDomain, from: number, to: number, factor: number) => {
    const bounds = extent();
    const span = initial.end - initial.start;
    const anchor = Math.max(0, Math.min(1, from / length()));
    const destination = anchor + (to - from) / length();
    const width = Math.min(bounds.end - bounds.start, Math.max(1, span / factor));
    const start = initial.start + span * anchor - width * destination;
    apply({ ...view, domain: clampDomain({ start, end: start + width }, bounds).domain });
  };
  const scrollAxis = () => view.orientation === "vertical" ? "scrollLeft" : "scrollTop";
  viewport.addEventListener("scroll", () => paintLaneContinuations?.(viewport[scrollAxis()]), { signal });
  const cancelPointers = bindTimelineGestures(surface, {
    position(event) {
      const bounds = viewport.getBoundingClientRect();
      return view.orientation === "vertical"
        ? { along: event.clientY - bounds.top - viewport.clientTop - axisInset, cross: event.clientX - bounds.left }
        : { along: event.clientX - bounds.left - viewport.clientLeft - axisInset, cross: event.clientY - bounds.top };
    },
    move(from, to, factor, cross) {
      viewport[scrollAxis()] -= cross;
      moveDomain(view.domain, from, to, factor);
    },
    startPinch(at) {
      const domain = view.domain;
      const axis = scrollAxis();
      const crossOrigin = viewport[axis];
      return (to, factor, cross) => {
        viewport[axis] = crossOrigin - cross;
        moveDomain(domain, at, to, factor);
      };
    },
  }, signal);
  root.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const target = event.target.closest<HTMLButtonElement>("button");
    if (!target || !root.contains(target)) return;
    if (target.dataset.gtControl === "close") {
      if (view.selection) apply({ ...view, selection: null }, true);
      else closeDetails(true);
      return;
    }
    if (target.dataset.gtControl === "reveal" && view.selection) {
      if (presentation === "relationships") {
        changePresentation("calendar");
        showSelection(false);
      }
      reveal(view.selection, true);
      return;
    }
    const key = target.dataset.gtAction;
    if (!key) return;
    const [kind, id]: [Action, string] = JSON.parse(key);
    const origin = target.classList.contains("gt-hit") ? findButton(labels, key) : target;
    if (kind === "node" || kind === "edge") {
      if (!(kind === "node" ? timeline.graph.node(id) : timeline.graph.edge(id))) return;
      const selection = { kind, id };
      const changed = !sameSelection(selection, view.selection);
      if (!inspector.contains(target)) detailOrigin = origin;
      if (changed) {
        view = { ...view, selection };
        queue();
      }
      const navigate = kind === "node" && presentation === "relationships" && context.contains(target);
      showSelection(!navigate);
      if (navigate) {
        const title = context.querySelector("h3");
        if (title) focusControl(title);
      }
      if (changed) notify();
    } else {
      const group = kind === "group" ? layout?.groups.find(({ mark }) =>
        mark.entry.kind === "group" && mark.entry.id === id) : undefined;
      const route = kind === "route" ? layout?.routes.find(({ edges }) =>
        JSON.stringify(edges.map(({ record }) => record.id)) === id) : undefined;
      if (group?.mark.entry.kind !== "group" && !route) return;
      apply({ ...view, selection: null });
      if (destroyed) return;
      detailOrigin = origin;
      if (group?.mark.entry.kind === "group") {
        const { title, members, bounds } = group.mark.entry;
        openDetails(title, [
          el("p", "", groupContext(members.length, bounds)),
          el("p", "", "Entries with overlapping display bounds. Zoom in to separate nearby dates; same-date entries remain available here."),
          list(members.map(({ record, placement }) =>
            action("node", record.id, `${options.nodeLabel(record)}. ${describePlacement(placement)}`))),
          ...(group.internalEdges.length ? [el("h4", "", "Within this group"),
            list(group.internalEdges.map(({ record }) => edgeButton(record)))] : []),
        ], true);
      } else if (route) {
        openDetails(routeName(route), [
          list(route.edges.map(({ record }) => edgeButton(record))),
        ], true);
      }
    }
  }, { signal });
  root.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !inspector.hidden) {
      inspector.querySelector<HTMLButtonElement>("button[data-gt-control='close']")?.click();
      event.preventDefault();
      return;
    }
    if (!(event.target instanceof Node) || !viewport.contains(event.target) || event.altKey ||
        event.ctrlKey || event.metaKey || (event.shiftKey && event.key !== "+")) return;
    const vertical = view.orientation === "vertical";
    if (event.key === (vertical ? "ArrowUp" : "ArrowLeft")) pan(-0.15);
    else if (event.key === (vertical ? "ArrowDown" : "ArrowRight")) pan(0.15);
    else if (event.key === "+" || event.key === "=") zoom(2);
    else if (event.key === "-") zoom(0.5);
    else if (event.key === "Home") fit();
    else return;
    event.preventDefault();
  }, { signal });
  const resize = () => {
    measured.clear();
    queue();
  };
  const resizeObserver = new ResizeObserver(() => {
    drawRelationshipWires();
    queue();
  });
  host.append(root);
  resizeObserver.observe(viewport);
  if (switchable) resizeObserver.observe(context);
  doc.fonts.addEventListener("loadingdone", resize, { signal });
  refreshCatalogue();
  showSelection(false);
  paint();
  return {
    getView: clone,
    setView: (next) => apply(updateTimelineView(parseTimelineView(next), timeline).view),
    setOrientation: (orientation) => apply(parseTimelineView({ ...view, orientation })),
    reveal,
    fit,
    reset: () => {
      const resumeFocus = inspector.contains(active());
      pendingReveal = undefined;
      apply(resetTimelineView(timeline, emptyDomain));
      closeDetails(resumeFocus);
      viewport.scrollTo(0, 0);
    },
    resize,
    update(replacement) {
      const result = updateTimelineView(view, replacement);
      const hadDetailFocus = inspector.contains(active());
      const hadRelationshipFocus = context.contains(active());
      timeline = replacement;
      layout = undefined;
      pendingReveal = undefined;
      measured.clear();
      const previous = view;
      view = result.view;
      refreshCatalogue();
      showSelection(hadDetailFocus);
      if (hadRelationshipFocus || (hadDetailFocus && inspector.hidden)) {
        focusControl(presentation === "relationships" ? picker : viewport);
      }
      queue();
      if (result.selectionInvalidated || view.domain.start !== previous.domain.start ||
          view.domain.end !== previous.domain.end) notify();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      cancelPointers();
      abort.abort();
      resizeObserver.disconnect();
      if (frame !== null) win.cancelAnimationFrame(frame);
      root.remove();
    },
  };
}
