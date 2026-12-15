import type { GraphEdge, GraphNode } from "./index.js";
import {
  clampDomain, formatCalendarRange, layoutTimeline, panDomain, parseTimelineView, resetTimelineView,
  revealDomain, revealTimelineSelection, updateTimelineView, zoomDomain,
} from "./timeline.js";
import type {
  CalendarTicks, LabelSize, TimeDomain, Timeline, TimelineDensity, TimelineNode, TimelineOrientation, TimelineRoute, TimelineView,
} from "./timeline.js";
import { bindTimelineGestures } from "./timeline-gestures.js";
import { bindTimelineMotion, type MotionFrame, type ZoomInput } from "./timeline-motion.js";
import {
  addQualifier, axisInset, describePlacement, placementQualifier, renderTimelinePlot,
} from "./timeline-plot.js";
import { addGroupContext, curatedGroupTitle, decorateDetailGroup, detailMembership, groupCaption, groupContext, groupRange } from "./timeline-groups.js";
import { renderTimelineKey } from "./timeline-key.js";
import type { TimelineKeyEntry } from "./timeline-key.js";
import { timelineLevel } from "./timeline-level.js";
import type { TimelineLevel, TimelineLevelChange, TimelineTheme } from "./timeline-level.js";
import type { TimelinePresentationData } from "./timeline-presentation.js";
import { bindTimelinePreview } from "./timeline-preview.js";
import { decorateDatedCard, decorateDetailCard, detailCardContent, detailCardLabel, usesDetailCards } from "./timeline-detail-cards.js";
import { decorateEventLabel, layoutTimeAnnotations, timeAnnotations, timelineAxis } from "./timeline-months.js";
import type { DetailRelationships } from "./timeline-detail-routes.js";
import { layoutOverview, overviewLabel, overviewRouteOverflow } from "./timeline-overview.js";
import { allowsCalendarPageFlow, isPhoneOverview, renderPhoneOverview } from "./timeline-phone-overview.js";
import {
  chooseColumns, columnCapacity, columnLaneMinimum, columnTimeLength, layoutVerticalColumns, narrowDetailOrientation, narrowPlotWidth,
  toggleColumn, usesVerticalColumns, verticalPanelHeight, verticalPanelSize,
} from "./timeline-vertical.js";
import { edgeStory, nodeStory, selectedStory, storyEmphasis, storySentences } from "./timeline-story.js";
import type { TimelineStory } from "./timeline-story.js";
import { describeMonthDate } from "./timeline-annotations.js";
import type { NormalizedPlacement } from "./temporal.js";

export type { TimelineLevel, TimelineLevelChange, TimelineTheme } from "./timeline-level.js";
export type {
  TimelineContextPeriod, TimelineCuratedGroup, TimelineEvent, TimelineHeadlineRelationship, TimelinePresentationData,
} from "./timeline-presentation.js";

type Selection = NonNullable<TimelineView["selection"]>;
type Action = Selection["kind"] | "group" | "route";
type Layout<N extends GraphNode, E extends GraphEdge> = ReturnType<typeof layoutTimeline<N, E>>;

/** Height of the overlaid horizontal time axis, in CSS pixels. */
const axisBand = 20;
const meaninglessGroupTitle = /^\d+(?:\s+(?:entries|members|items|nodes|records))?$/i;
const measureStyle = { position: "static", display: "inline-block" };

function styleMeasurement(node: HTMLElement, maxInline: number, maxContent = false) {
  Object.assign(node.style, measureStyle);
  if (maxContent) node.style.width = "max-content";
  node.style.maxInlineSize = `${maxInline}px`;
}

export interface TimelineBrowserOptions<N, E extends GraphEdge = GraphEdge> {
  readonly name?: string;
  readonly nodeLabel: (node: N) => string;
  /** Full recorded relationship title, used in details and contextual names. */
  readonly edgeLabel?: (edge: E) => string;
  /** Short relationship type for route badges. Defaults to the edge's kind. */
  readonly edgeTypeLabel?: (edge: E) => string | undefined;
  /** Summary for a combined calendar route. Dates are added separately. */
  readonly edgeGroupTitle?: (edges: readonly E[]) => string | undefined;
  /** Limit content-sized compact plots in CSS pixels. Overrides --gt-height. */
  readonly maxPlotHeight?: number;
  /** Opt into rotated compact vertical names for narrow fixed tracks. */
  readonly rotateLabels?: boolean;
  /** Name the measured group without changing membership. Count and date extent are added by the calendar. */
  readonly groupTitle?: (members: readonly TimelineNode<N>[]) => string | undefined;
  /** Opt into a switchable view. Omit to keep the existing calendar-only mount. */
  readonly initialPresentation?: "relationships" | "calendar";
  readonly initialView?: TimelineView;
  readonly emptyDomain?: TimeDomain;
  readonly onViewChange?: (view: TimelineView) => void;
  readonly theme?: TimelineTheme;
  readonly presentationData?: TimelinePresentationData<N, E>;
  readonly onLevelChange?: (change: TimelineLevelChange) => void;
  /**
   * Visible title for a lane ID, rendered as a level-3 heading before that lane's entries.
   * Return undefined (or omit the option) for an untitled lane. Titles are text, never HTML.
   */
  readonly laneTitle?: (lane: string) => string | undefined;
  /**
   * `compact` packs labels beside anchors to fit many lanes in one viewport.
   * On coarse pointers, compact rows and targets keep at least 44px. Default `comfortable`.
   */
  readonly density?: TimelineDensity;
  /**
   * Lanes first shown as columns in vertical page-flow detail levels, in any order. Unknown IDs are ignored.
   * By default the first lanes with entries in view fill the columns that fit; narrow plots show one.
   */
  readonly initialLanes?: readonly string[];
  /** Visible label and accessible name of the vertical column picker. Default `Lanes`. */
  readonly lanePickerLabel?: string;
}

export interface TimelineBrowser {
  getView(): TimelineView;
  getLevel(): TimelineLevel;
  setView(view: TimelineView): void;
  setOrientation(orientation: TimelineOrientation): void;
  /** Lanes currently shown as vertical columns (all lanes in other presentations), in model order. */
  getVisibleLanes(): readonly string[];
  /** Choose the vertical columns. The plot keeps as many as fit; unknown IDs are ignored. */
  setVisibleLanes(lanes: readonly string[]): void;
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
  let level = timelineLevel(view.domain);
  // A host or reader orientation choice; otherwise narrow detail levels read top to bottom.
  let explicitOrientation = options.initialView?.orientation === "vertical";
  let chosenLanes: string[] = [...new Set(options.initialLanes ?? [])].filter((lane) => model.lanes.includes(lane));
  let shownLanes: readonly string[] = model.lanes;
  let showingColumns = false;
  let columnLimit = 1;
  const root = el("div", "graphiti-timeline");
  root.setAttribute("role", "region");
  root.setAttribute("aria-label", options.name ?? "Timeline");
  const theme = options.theme ?? "light";
  if (theme !== "light" && theme !== "dark") throw new TypeError(`Unknown timeline theme ${JSON.stringify(theme)}.`);
  root.dataset.theme = theme;
  root.dataset.level = level;
  const density = options.density ?? "comfortable";
  const annotations = timeAnnotations(options.presentationData?.contextPeriods, options.presentationData?.events,
    options.presentationData?.eventHeading);
  const cardLabel = (node: N) => detailCardLabel(options.nodeLabel(node), options.presentationData?.shortLabel?.(node));
  if (density !== "comfortable" && density !== "compact") {
    throw new TypeError(`Unknown timeline density ${JSON.stringify(density)}.`);
  }
  root.dataset.density = density;
  root.toggleAttribute("data-rotate", Boolean(options.rotateLabels));
  if (options.maxPlotHeight !== undefined && (!Number.isFinite(options.maxPlotHeight) || options.maxPlotHeight < 64)) {
    throw new RangeError("maxPlotHeight must be at least 64 CSS pixels.");
  }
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
  const lanePicker = el("div", "gt-lane-picker");
  lanePicker.setAttribute("role", "group");
  lanePicker.setAttribute("aria-label", options.lanePickerLabel ?? "Lanes");
  lanePicker.hidden = true;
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
  const motion = bindTimelineMotion(surface, win, signal);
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
  const calendarHelp = el("div", "gt-calendar-help");
  const stubs = el("div", "gt-stubs");
  const calendar = el("div", "gt-calendar");
  if (switchable) calendar.append(toolbar, lanePicker, range, plotFrame, routeOverflow, calendarHelp);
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
  else root.append(toolbar, lanePicker, range, plotFrame, routeOverflow, calendarHelp);
  plotFrame.after(calendarHelp, stubs);
  const timeScrollHint = el("small", "gt-time-scroll-hint", "Swipe or drag inside the plot to scroll through dates.");
  timeScrollHint.hidden = true;
  plotFrame.before(timeScrollHint);
  root.append(inspector, catalogue, measure);

  let layout: Layout<N, E> | undefined;
  const detailBundles = new Map<string, { edges: Timeline<N, E>["edges"]; type: string; title: string }>();
  let detailOrigin: HTMLButtonElement | undefined;
  let pendingReveal: { selection: Selection; focus: boolean } | undefined;
  let wireEndpoint: string | undefined;
  // Derived from the selection: a selected node anchors its story; a selected story edge keeps it.
  let story: TimelineStory<E> | undefined;
  let size: LabelSize = { width: 1, height: 1 };
  let scrollingTime = false;
  let pendingTimeScroll: { length: number; scroll: number } | undefined;
  let paintLaneContinuations: ((scroll: number) => void) | undefined;
  let frame: number | null = null;
  let paintedFrame: MotionFrame | undefined;
  let zoomInput: ZoomInput = "step";
  let pinching = false;
  let foldedFocus: { key: string; control: HTMLElement } | undefined;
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
    const control = findButton(surface, key);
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
  let notificationRevision = 0;
  const notify = () => {
    const revision = ++notificationRevision;
    const previousLevel = level;
    const snapshot = clone();
    level = timelineLevel(snapshot.domain, previousLevel);
    root.dataset.level = level;
    if (level !== previousLevel) options.onLevelChange?.({ previousLevel, level, domain: { ...snapshot.domain } });
    if (revision === notificationRevision) options.onViewChange?.(snapshot);
  };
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
  const apply = (next: TimelineView, restoreFocus = false, input: ZoomInput = "step") => {
    if (next.orientation === view.orientation && next.domain.start === view.domain.start &&
        next.domain.end === view.domain.end && sameSelection(next.selection, view.selection)) return;
    const changedOrientation = next.orientation !== view.orientation;
    const changedSelection = !sameSelection(next.selection, view.selection);
    if (next.domain.start !== view.domain.start || next.domain.end !== view.domain.end) zoomInput = input;
    if (next.selection?.kind !== "node" || next.selection.id !== wireEndpoint) wireEndpoint = undefined;
    view = next;
    if (changedOrientation) {
      gestures.clear();
      pendingTimeScroll = undefined;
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
    delete inspector.dataset.eventDetail;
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
    delete inspector.dataset.eventDetail;
    const heading = el("h3", "", title);
    heading.tabIndex = -1;
    const close = button("Close details");
    close.dataset.gtControl = "close";
    inspector.replaceChildren(heading, ...body, close);
    inspector.hidden = false;
    if (focus) focusControl(heading);
  };
  const kindLabel = (kind: string) => kind.replace(/[-_](?=\w)/g, " ");
  const meaningful = (text: string) => /^(?:links?|\d+(?: links?)?|[→↗])$/i.test(text) ? "" : text;
  const edgeType = (edge: E) => meaningful(options.edgeTypeLabel?.(edge)?.trim() || kindLabel(edge.kind)) || "Relationship";
  const phrase = (edge: E) => meaningful(options.presentationData?.relationshipPhrase?.(edge)?.trim() ?? "");
  const edgeTitle = (edge: E) => phrase(edge) || meaningful(options.edgeLabel?.(edge).trim() ?? "") || edgeType(edge);
  const edgeName = (edge: E) => {
    const supplied = phrase(edge);
    if (supplied) return `${labelOf(edge.source)} ${supplied} ${labelOf(edge.target)}`;
    const title = edgeTitle(edge);
    const type = edgeType(edge);
    return `${labelOf(edge.source)} \u2192 ${labelOf(edge.target)} (${options.edgeTypeLabel && type !== title
      ? `${type}: ${title}` : title})`;
  };
  const routeType = ({ edges, kind }: TimelineRoute<E>) => {
    const types = new Set(edges.map(({ record }) => edgeType(record)));
    return types.size === 1 ? edgeType(edges[0]!.record) : kindLabel(kind);
  };
  const routeCaption = (route: TimelineRoute<E>) => {
    const records = route.edges.map(({ record }) => record);
    const first = records[0]!;
    if (records.length === 1) return edgeTitle(first);
    const dates = [...new Set(route.edges.map(({ placement }) => describePlacement(placement)))].sort();
    const types = [...new Set(records.map(edgeType))].join(", ");
    const summary = options.edgeGroupTitle?.(records)?.trim() ||
      `${labelOf(first.source)} → ${labelOf(first.target)} + ${records.length - 1} more · ${types}`;
    return `${summary} · ${dates.length === 1 ? dates[0] : `${dates[0]} – ${dates.at(-1)}`}`;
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
  const edgeDates = new Map<string, string>();
  const edgeButton = (edge: E) => {
    const date = edgeDates.get(edge.id);
    const label = edgeName(edge);
    return action("edge", edge.id, date ? `${label} · ${date}` : label);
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
  const memberButton = ({ record, placement }: TimelineNode<N>) =>
    action("node", record.id, `${options.nodeLabel(record)}. ${describePlacement(placement)}`);
  const incident = (id: string) => timeline.edges.filter(({ record }) => record.source === id || record.target === id);
  const isPhoneRow = (trigger: HTMLButtonElement) => trigger.classList.contains("gt-phone-row");
  const previewController = bindTimelinePreview(root, [surface, routeOverflowList], signal, {
    active, memberButton, edgeButton, nodeLabel: labelOf,
    useNaturalTabOrder: isPhoneRow,
    previewOnHover: (trigger) => inspector.hidden || !isPhoneRow(trigger),
    endpointButton: (id) => action("node", id, labelOf(id)),
    edgePhrase: edgeTitle,
    openGroup: (trigger) => trigger.click(),
    zoomTo: (bounds) => apply({ ...view, domain: clampDomain(bounds, extent()).domain }),
    resolve(key) {
      const [kind, id]: [Action, string] = JSON.parse(key);
      if (kind === "group") {
        const group = layout?.groups.find(({ mark }) => mark.entry.kind === "group" && mark.entry.id === id)?.mark.entry;
        if (group?.kind === "group") return { kind, group };
      } else if (kind === "route") {
        const detail = detailBundles.get(id);
        if (detail) return { kind, ...detail };
        const route = layout?.routes.find(({ edges }) => JSON.stringify(edges.map(({ record }) => record.id)) === id);
        if (route) {
          const first = route.edges[0]!.record;
          const relation = phrase(first);
          const sameSourceAndPhrase = relation && route.edges.every(({ record }) =>
            record.source === first.source && phrase(record) === relation);
          return { kind, edges: route.edges, type: routeType(route), title: sameSourceAndPhrase ?
            `${labelOf(first.source)} ${relation} \u2026` : `${labelOf(first.source)} \u2192 ${labelOf(first.target)}${
              route.edges.length > 1 ? " \u2026" : ""}` };
        }
      } else if (kind === "node") return { kind, title: labelOf(id), edges: incident(id) };
      return undefined;
    },
  });
  const { element: preview, dismiss, show: showPreview } = previewController;
  root.insertBefore(preview, inspector);
  const storyText = <K extends "p" | "h4">(tag: K, text: string) => el(tag, "", text);
  const refreshStory = () => {
    const selection = view.selection;
    if (!options.presentationData || presentation !== "calendar" || !selection) story = undefined;
    else if (selection.kind === "node") story = selectedStory(timeline, selection.id, edgeTitle);
    else if (story?.edges.has(selection.id)) story = selectedStory(timeline, story.anchor, edgeTitle);
    else story = undefined;
  };
  const storyPanel = () => story ? storySentences(story, {
    label: labelOf, element: el,
    edgeControl: ({ record, placement }, text) =>
      action("edge", record.id, `${edgeName(record)} \u00b7 ${describePlacement(placement)}`, text),
  }) : [];
  const showSelection = (focus: boolean) => {
    if (switchable) renderRelationships();
    setPressed(catalogue);
    refreshStory();
    const selection = view.selection;
    if (!selection) {
      closeDetails(focus);
      return;
    }
    if (selection.kind === "node") {
      const node = timeline.nodes.find(({ record }) => record.id === selection.id);
      if (!node) return;
      const links = incident(selection.id).map(({ record }) => record).filter(({ id }) => !story?.edges.has(id));
      openDetails(options.nodeLabel(node.record), nodeStory(node,
        links.length && presentation === "calendar" ? list(links.map(edgeButton)) : undefined,
        node.bounds ? revealButton() : undefined, storyText, storyPanel()), focus);
    } else {
      const edge = timeline.edges.find(({ record }) => record.id === selection.id);
      if (!edge) return;
      const { record } = edge;
      const title = edgeTitle(record), type = edgeType(record);
      openDetails(`Relationship: ${title}`, edgeStory(edge, labelOf(record.source), labelOf(record.target),
        type === title ? undefined : type, list([record.source, record.target].map((id) => action("node", id, labelOf(id)))),
        edgeBounds(record) ? revealButton() : undefined, storyText, storyPanel()), focus);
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
  const zoom = (factor: number) => {
    if (scrollingTime || allowsTimeScroll(root.hasAttribute("data-flow"))) {
      const center = viewport.clientWidth / 2 - axisInset;
      moveDomain(view.domain, center, center, factor, timeProjection(), scrollingTime, blockOrigin(center), "zoom");
    } else apply({ ...view, domain: zoomDomain(view.domain, factor, 0.5, extent()).domain });
  };
  const pan = (fraction: number) =>
    apply({ ...view, domain: panDomain(view.domain, span() * fraction, extent()).domain });
  function refreshCatalogue() {
    edgeDates.clear();
    for (const { record, placement } of timeline.edges) edgeDates.set(record.id, describePlacement(placement));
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
    chosenLanes = chosenLanes.filter((lane) => timeline.lanes.includes(lane));
    lanePicker.replaceChildren(el("span", "gt-lane-picker-title", options.lanePickerLabel ?? "Lanes"),
      ...timeline.lanes.map((lane) => {
        const control = button(laneTitle(lane) ?? lane);
        control.dataset.lane = lane;
        control.setAttribute("aria-pressed", "false");
        control.addEventListener("click", () => {
          chosenLanes = toggleColumn(shownLanes, lane, columnLimit);
          queue();
        });
        return control;
      }));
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
    gestures.clear();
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
    ["Vertical", "Switch timeline orientation", () => {
      explicitOrientation = true;
      apply({ ...view, orientation: view.orientation === "vertical" ? "horizontal" : "vertical" });
    }],
  ] as const;
  const toolButtons = controls.map(([text, name, click]) => {
    const node = button(switchable && (text === "+" || text === "\u2212") ? name : text, name);
    node.addEventListener("click", click, { signal });
    toolbar.append(node);
    return node;
  });
  const orientationButton = toolButtons[5];
  const paintEndpoints = (flowing: boolean) => {
    const cards = new Map<string, HTMLButtonElement>();
    for (const card of surface.querySelectorAll<HTMLButtonElement>(".gt-node-label")) {
      cards.set(JSON.parse(card.dataset.gtAction!)[1], card);
    }
    const routes = new Map<string, Element[]>();
    for (const wire of surface.querySelectorAll<SVGElement>("[data-route-ids]")) {
      for (const id of JSON.parse(wire.dataset.routeIds!)) {
        const parts = routes.get(id) ?? [];
        parts.push(wire);
        routes.set(id, parts);
      }
    }
    const day = (edge: Timeline<N, E>["edges"][number]) =>
      edge.placement.kind === "point" ? edge.placement.date.firstDay : Infinity;
    const links = [...timeline.edges].sort((a, b) => day(a) - day(b)).flatMap((edge) => {
      const { record, placement } = edge;
      const dated = flowing && placement.kind === "point" && placement.date.firstDay < view.domain.end &&
        placement.date.afterLastDay > view.domain.start;
      const betweenPanels = panelHeight && !routes.has(record.id) &&
        (cards.has(record.source) || cards.has(record.target));
      if (!dated && !betweenPanels && !routes.has(record.id)) return [];
      const row = el("div", "gt-transition");
      const endpoint = (id: string, prefix: string) => {
        const control = button(labelOf(id), `${prefix} ${labelOf(id)}`);
        control.addEventListener("click", () => reveal({ kind: "node", id }, true));
        return control;
      };
      const from = endpoint(record.source, "From"), to = endpoint(record.target, "To");
      const phrase = action("edge", record.id, `${edgeName(record)}. ${describePlacement(placement)}`, edgeTitle(record));
      if (placement.kind !== "unplaced") row.append(el("time", "", describePlacement(placement)));
      row.append(from, " ", phrase, " ", to);
      const highlight = () => {
        for (const part of routes.get(record.id) ?? []) {
          part.toggleAttribute("data-preview", row.matches(":hover, :focus-within"));
        }
      };
      for (const event of ["mouseenter", "mouseleave", "focusin", "focusout"]) row.addEventListener(event, highlight);
      return [{ row, from, to, record, alwaysShow: dated || betweenPanels }];
    });
    stubs.replaceChildren(...links.map(({ row }) => row));
    return () => {
      const box = viewport.getBoundingClientRect();
      const visible = new Set<string>();
      for (const [id, card] of cards) {
        const rect = card.getBoundingClientRect();
        if (rect.right > box.left && rect.left < box.right && rect.bottom > box.top && rect.top < box.bottom) {
          visible.add(id);
        }
      }
      for (const { row, from, to, record, alwaysShow } of links) {
        const source = visible.has(record.source), target = visible.has(record.target);
        row.hidden = !alwaysShow && source && target;
        from.toggleAttribute("data-stub", !source);
        to.toggleAttribute("data-stub", !target);
      }
    };
  };
  let panelHeight = 0;
  /** Along-axis start of each stacked vertical column block (events above lanes); one block otherwise. */
  let blockStarts: readonly number[] = [0];
  // The block is semantic: narrow columns can insert or drop the events block as the level changes.
  let zoomAnchor: { day: number; block: "events" | "lanes"; screen: number } | undefined;
  let headingInset = axisInset;
  const headingInsetFor = (nextLevel: TimelineLevel, width: number, flowing: boolean, vertical: boolean) => {
    let inset = axisInset;
    if (!vertical && flowing && nextLevel === "months" && width >= 900 && annotations.events.length) {
      const headings = [el("span", "gt-event-heading", annotations.eventHeading),
        ...timeline.lanes.flatMap((lane) => {
          const title = laneTitle(lane);
          return title ? [el("h3", "gt-lane-title", title)] : [];
        })];
      for (const heading of headings) {
        styleMeasurement(heading, 180);
        measure.append(heading);
        inset = Math.max(inset, Math.ceil(heading.getBoundingClientRect().width) + 8);
        heading.remove();
      }
    }
    return inset;
  };
  let laneRevealKey: string | undefined;
  const allowsTimeScroll = (flowing: boolean) =>
    flowing && explicitOrientation && view.orientation === "horizontal" &&
    viewport.offsetWidth > 0 && viewport.offsetWidth - 2 * viewport.clientLeft < narrowPlotWidth;
  const usesTimeScroll = (candidate: TimelineLevel, flowing: boolean) =>
    candidate !== "overview" && allowsTimeScroll(flowing);
  const phoneTimeLength = (candidate: TimelineLevel, days: number, width: number) => {
    // Room for month/year ticks and cards, with a scrollable canvas even for very short domains.
    const pixelsPerYear = candidate === "months" ? 1440 : candidate === "years" ? 144 : 44;
    return Math.round(Math.max(2 * (width - 2 * axisInset), days / 365.2425 * pixelsPerYear));
  };
  const syncTimeAxis = () => { axis.scrollLeft = scrollingTime ? viewport.scrollLeft : 0; };
  type PaintCarry = {
    previewState: ReturnType<typeof previewController.snapshot>;
    key: string | undefined;
    remembered: string | undefined;
    rebaseGesture: boolean;
    source: ReturnType<typeof motion.capture> | undefined;
  };
  function preparePaint(panelHeightCap?: number, carry?: PaintCarry) {
    if (!win) return;
    const flowing = density === "compact" && !options.rotateLabels &&
      (options.maxPlotHeight !== undefined || !win.getComputedStyle(root).getPropertyValue("--gt-height").trim());
    // Measure the whole timeline before sizing the plot; the sidebar itself changes the plot width.
    const wideStory = Boolean(story) && root.clientWidth >= 1100;
    const preferred = flowing ? narrowDetailOrientation(level, viewport.clientWidth, view.orientation, explicitOrientation)
      : view.orientation;
    const storyPlot = wideStory && flowing && preferred !== "vertical" ? story : undefined;
    const shownLevel = storyPlot && level === "overview" ? "decades" : level;
    const source = carry ? carry.source : presentation === "calendar" && paintedFrame &&
      (paintedFrame.domain.start !== view.domain.start || paintedFrame.domain.end !== view.domain.end)
      ? motion.capture(paintedFrame, paintedFrame.level !== shownLevel) : undefined;
    const rebaseGesture = carry?.rebaseGesture || preferred !== view.orientation;
    root.toggleAttribute("data-story-wide", wideStory);
    if (preferred !== view.orientation) {
      // Same domain, selection and window; only the reading direction changes.
      view = { ...view, orientation: preferred };
      viewport.scrollTo(0, 0);
      measured.clear();
      laneRevealKey = undefined;
      notify();
    }
    const vertical = view.orientation === "vertical";
    const previewState = carry?.previewState ?? previewController.snapshot();
    const remembered = carry ? carry.remembered : foldedFocus?.control === active() ? foldedFocus.key : undefined;
    const key = carry ? carry.key : previewState.focused ? previewState.key :
      focusedKey(surface) ?? focusedKey(routeOverflowList) ?? remembered;
    const priorGroup = key ? layout?.groups.find(({ mark }) =>
      mark.entry.kind === "group" && JSON.stringify(["group", mark.entry.id]) === key) : undefined;
    viewport.dataset.orientation = view.orientation;
    // Compact label and title styles, including those of measurement nodes, depend on orientation.
    root.dataset.orientation = view.orientation;
    axis.dataset.orientation = view.orientation;
    if (orientationButton) orientationButton.textContent = vertical ? "Horizontal" : "Vertical";
    root.toggleAttribute("data-flow", flowing);
    const columns = usesVerticalColumns(level, vertical, flowing, Boolean(options.rotateLabels));
    showingColumns = columns;
    root.toggleAttribute("data-columns", columns);
    root.toggleAttribute("data-story", Boolean(story));
    const plotAction: typeof action = (kind, id, name, text) => {
      const control = action(kind, id, name, text);
      if (storyPlot) control.dataset.story = storyEmphasis(storyPlot, kind, id);
      return control;
    };
    const anchoredDetail = usesDetailCards(shownLevel, flowing && !vertical);
    const visibleContext = (placement: NormalizedPlacement) =>
      shownLevel === "months" ? describePlacement(placement, describeMonthDate) : describePlacement(placement);
    const showDetailRoutes = !options.rotateLabels && shownLevel !== "overview" && timeline.edges.length > 0;
    detailBundles.clear();
    const limit = options.maxPlotHeight ?? Math.max(800, win.innerHeight * 6);
    const zoomed = span() < (extent().end - extent().start) * .75;
    panelHeight = columns ? 0
      : Math.min(verticalPanelHeight(flowing, vertical, limit, win.innerHeight), panelHeightCap ?? Infinity);
    if (!flowing) viewport.style.removeProperty("height");
    const width = viewport.clientWidth;
    const height = columns
      ? columnTimeLength(level, span(), width < narrowPlotWidth, Math.max(64, limit - axisInset * 2),
        Math.max(640, win.innerHeight - 130)) + axisInset * 2
      : panelHeight || viewport.clientHeight;
    headingInset = headingInsetFor(level, width, flowing, vertical);
    const sized = width > headingInset + axisInset && height > axisInset * 2;
    const scrolledDetail = usesTimeScroll(shownLevel, flowing);
    const timeScroll = scrolledDetail ? pendingTimeScroll?.scroll : undefined;
    pendingTimeScroll = undefined;
    scrollingTime = scrolledDetail;
    viewport.toggleAttribute("data-time-scroll", scrollingTime);
    surface.toggleAttribute("data-time-scroll", scrollingTime);
    axis.toggleAttribute("data-time-scroll", scrollingTime);
    timeScrollHint.hidden = !scrollingTime;
    viewport.setAttribute("aria-label", scrollingTime
      ? "Timeline plot. Left and right scroll time, plus and minus zoom, Home fits."
      : "Timeline plot. Arrow keys pan, plus and minus zoom, Home fits.");
    const nextSize = vertical
      ? { width, height: height - axisInset * 2 }
      : { width: scrollingTime ? phoneTimeLength(shownLevel, span(), width) : width - headingInset - axisInset, height };
    const axisLength = sized ? vertical ? nextSize.height : nextSize.width : length();
    const ticks: CalendarTicks | null = timeline.extent
      ? timelineAxis(view.domain, axisLength, shownLevel, options.presentationData?.contextPeriods) : null;
    range.textContent = ticks
      ? formatCalendarRange(view.domain, ticks.unit)
      : "No dated entries";
    if (!sized) return;
    if (size.width !== nextSize.width || size.height !== nextSize.height) measured.clear();
    size = nextSize;
    return { win, flowing, shownLevel, storyPlot, vertical, columns, plotAction, anchoredDetail, visibleContext,
      showDetailRoutes, limit, zoomed, width, height, timeScroll, axisLength, ticks, priorGroup,
      carry: { previewState, key, remembered, rebaseGesture, source } };
  }
  type PaintFrame = NonNullable<ReturnType<typeof preparePaint>>;

  function measurePaint({ flowing, vertical, width, columns, ticks, axisLength }: PaintFrame, coarse: boolean) {
    const maxWidth = flowing ? Math.min((scrollingTime ? width - axisInset * 2 : size.width) - 2, 326) :
      Math.min(size.width, 240, vertical ? Math.max(coarse ? 44 : 24, Math.floor(width * 0.52)) : size.width);
    let column = 120;
    // Vertical compact titles run along the time axis; a long title only pushes early marks to one more narrow track,
    // so titles may use the whole axis (up to 240px) rather than truncating on short plots.
    const titleMax = density === "compact" && vertical ? Math.min(240, size.height) :
      headingInset > axisInset ? headingInset - 8 : maxWidth;
    const measureNode = (key: string, create: () => HTMLElement): LabelSize => {
      const cacheKey = `${column}:${key}`;
      const cached = measured.get(cacheKey);
      if (cached) return cached;
      const node = create();
      measure.append(node);
      if (!columns && density === "compact" && vertical && node.matches(".gt-label, .gt-lane-title") &&
          doc.defaultView?.getComputedStyle(node).writingMode === "horizontal-tb") {
        // Hosts can keep vertical calendars upright; bound these labels by lane width, not time-axis height.
        node.style.maxInlineSize = `${column}px`;
      }
      const box = node.getBoundingClientRect();
      node.remove();
      const dimensions = { width: Math.ceil(box.width), height: Math.ceil(box.height) };
      measured.set(cacheKey, dimensions);
      return dimensions;
    };
    const measureLabel = (text: string, group: boolean, qualifier: string): LabelSize =>
      measureNode(JSON.stringify([text, group, qualifier]), () => {
        const node = button(text);
        if (group) {
          node.className = "gt-label gt-group-label";
          addGroupContext(node, qualifier);
        } else decorateDetailCard(node, qualifier);
        const inline = group && !vertical && density === "compact" && !scrollingTime ? Math.min(size.width, 326) : maxWidth;
        node.style.maxInlineSize = `${inline}px`;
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
    // V columns keep one event label column beside at least one two-track lane column.
    let eventInline = Math.max(40, Math.min(200, width - axisCross - columnLaneMinimum - 20));
    const headingMaxWidth = Math.max(1, Math.min(300, vertical ? Math.max(44, width - axisCross - 74) :
      headingInset > axisInset ? headingInset - 8 : size.width));
    const measureHeading = (text: string, max = columns ? eventInline : headingMaxWidth) =>
      measureNode(JSON.stringify(["heading", text, max]), () => {
        const node = el("span", "gt-event-heading", text);
        styleMeasurement(node, max, true);
        return node;
      });
    const headingCross = vertical ? Math.max(65, measureHeading(annotations.eventHeading, headingMaxWidth).width + 4) : 0;
    const measureAnnotation = (text: string, kind: "period" | "event" | "heading", date?: string): LabelSize => {
        if (kind === "heading") return measureHeading(text);
        const maxInline = columns && kind === "event" ? eventInline : Math.max(1, Math.min(300,
          vertical ? Math.min(200, Math.max(44, width - axisCross - (kind === "event" ? headingCross + 26 : 101))) : size.width));
        return measureNode(JSON.stringify([kind, text, date, maxInline, vertical]), () => {
          const node = kind !== "event" ? el("span", "", text) : (() => {
            const control = button(text);
            if (date !== undefined) decorateEventLabel(control, text, date);
            return control;
          })();
          node.className = kind === "period" ? "gt-period-label" : "gt-event-label";
          if (kind === "period") styleMeasurement(node, maxInline, true);
          else node.style.maxInlineSize = `${maxInline}px`;
          return node;
        });
      };
    const arrangeAnnotations = (separate = false) => {
      if (separate) eventInline = Math.max(40, Math.min(200, width - axisCross - 20));
      return layoutTimeAnnotations(annotations, view.domain, axisLength, axisCross, level, vertical,
        measureAnnotation, !separate && headingInset > axisInset, columns);
    };
    return { axisCross, maxWidth, measureNode, measureLabel, measureTitle, arrangeAnnotations,
      setColumn(width: number) { column = width; } };
  }

  function layoutPaint(frame: PaintFrame) {
    const { win, flowing, shownLevel, storyPlot, vertical, columns, anchoredDetail, visibleContext,
      showDetailRoutes, limit, zoomed, width, height } = frame;
    const coarse = coarsePointer.matches;
    const { axisCross, maxWidth, measureNode, measureLabel, measureTitle, arrangeAnnotations, setColumn } =
      measurePaint(frame, coarse);
    let annotationLayout = arrangeAnnotations();
    axis.style.top = `${viewport.clientTop}px`;
    axis.style.left = `${viewport.clientLeft}px`;
    axis.style.width = `${vertical ? axisCross : width}px`;
    axis.style.height = `${vertical ? height : axisCross}px`;
    axis.style.setProperty("--gt-time-width", scrollingTime ? `${size.width + axisInset * 2}px` : "0px");
    viewport.style.scrollPaddingTop = vertical ? "" : `${axisCross}px`;
    viewport.style.scrollPaddingLeft = vertical ? `${axisCross}px` : "";
    const count = Math.max(1, timeline.lanes.length);
    const separateEvents = Boolean(panelHeight && annotationLayout.events.length && annotationLayout.crossStart + 100 > width);
    const bodyAnnotations = separateEvents
      ? { ...annotationLayout, events: [], eventHeadingCross: 0, crossStart: axisCross }
      : annotationLayout;
    // At closer zoom give upright dates room to wrap without consuming the
    // entire time axis; repeat the scale instead of hiding coincident names.
    const perPanel = verticalPanelSize(Boolean(panelHeight), width, bodyAnnotations.crossStart, count, zoomed);
    let column = Math.max(44, Math.min(210, Math.floor((width - bodyAnnotations.crossStart - 6) / perPanel) - 18));
    setColumn(column);
    const fitHeight = Math.min(limit, win.innerHeight - 100);
    const rows = vertical ? 1 : Math.max(1, Math.floor((fitHeight - axisCross) / count / (coarse ? 54 : 38)));
    const detailGroups = flowing && !vertical && !storyPlot && shownLevel !== "overview" ? {
      membership: detailMembership(timeline.nodes, options.presentationData?.curatedGroups, rows), open: shownLevel !== "decades",
      ...(wireEndpoint === undefined ? {} : { revealMember: wireEndpoint }),
    } : undefined;
    const groupedDetail = Boolean(detailGroups?.membership.size);
    const anchorCards = anchoredDetail || groupedDetail;
    const previousGroups = layout?.groups.flatMap(({ mark }) =>
      mark.entry.kind === "group" ? [mark.entry.members.map(({ record }) => record.id)] : []) ?? [];
    const phoneCandidate = !vertical && isPhoneOverview(shownLevel, viewport.offsetWidth - 2 * viewport.clientLeft);
    const overview = shownLevel === "overview" && !vertical && (phoneCandidate || !coarse)
      ? layoutOverview(timeline, view, size.width, bodyAnnotations.crossStart, options.presentationData, options.nodeLabel, cardLabel,
        (title, dates, inline) => measureNode(JSON.stringify(["overview", title, dates, inline]), () => {
          const control = button("");
          overviewLabel(control, title, dates, inline);
          control.style.maxWidth = `${size.width}px`;
          return control;
        }), measureTitle) : undefined;
    const phone = phoneCandidate && overview;
    const build = (model: Timeline<N, E>, budget: number, crossStart = bodyAnnotations.crossStart) => overview ?? layoutTimeline(model, view, {
      size: flowing && !vertical ? { width: size.width, height: 1 } : size,
      measureNode: ({ record, placement }) => {
        const text = cardLabel(record);
        if (!anchoredDetail) {
          return measureLabel(text, false, flowing ? visibleContext(placement) : placementQualifier(placement));
        }
        const content = detailCardContent(placement, view.domain, options.presentationData?.role?.(record), shownLevel);
        if (storyPlot && !storyPlot.members.has(record.id)) {
          // Outside the story only the lifespan line remains; its card collapses to a minimal row.
          return measureNode(JSON.stringify(["story-quiet"]), () => {
            const node = button("");
            node.className = "gt-label gt-node-label gt-dated-card";
            node.dataset.story = "quiet";
            return node;
          });
        }
        return measureNode(JSON.stringify(["detail-card", text, content]), () => {
          const node = button(text);
          decorateDatedCard(node, content);
          node.style.maxInlineSize = `${maxWidth}px`;
          return node;
        });
      },
      measureGroup: (title, members, bounds) => {
        if (!groupedDetail) return measureLabel(title, true, groupRange(bounds));
        const stacked = shownLevel === "decades";
        const caption = groupCaption(members, bounds, cardLabel, stacked, view.domain);
        return measureNode(JSON.stringify(["detail-group", stacked, title, caption]), () => {
          const node = stacked ? button(title) : el("h4", "", title);
          decorateDetailGroup(node, caption, stacked);
          node.style.maxInlineSize = `${maxWidth}px`;
          return node;
        });
      },
      groupTitle: (members) => {
        const curatedTitle = curatedGroupTitle(options.presentationData?.curatedGroups, members.map(({ record }) => record.id));
        if (curatedTitle && !meaninglessGroupTitle.test(curatedTitle)) return curatedTitle;
        const hostTitle = options.groupTitle?.(members)?.trim();
        if (hostTitle && !meaninglessGroupTitle.test(hostTitle)) return hostTitle;
        const names = members.map(({ record }) => options.nodeLabel(record));
        if (groupedDetail) return `${names[0]} + ${names.length - 1} more`;
        const all = names.join(" · ");
        return flowing && measureLabel(all, true, "").height <= (vertical ? 110 : 36)
          ? all : `${names[0]} + ${names.length - 1} more`;
      },
      measureLaneTitle: measureTitle,
      density,
      ...(showDetailRoutes && flowing && !vertical ? { relationshipGutter: 64 } : {}),
      ...(wireEndpoint !== undefined ? { partition: (node: TimelineNode<N>) => node.record.id === wireEndpoint ? "endpoint" : "" } : {}),
      anchorCards,
      expandGroups: anchorCards,
      ...(detailGroups ? { detailGroups } : {}),
      ...(flowing ? { compactRows: budget } : {}),
      ...(density === "compact" && coarse ? { minTarget: 44 } : {}),
      crossStart,
      previousGroups,
    });
    const panels: Layout<N, E>[] = [];
    const panelAnnotations: typeof annotationLayout[] = [];
    if (separateEvents) {
      const tracks = Math.max(1, Math.floor((width - axisCross - annotationLayout.eventHeadingCross - 6) /
        annotationLayout.eventRowCross));
      const trackCount = Math.max(...annotationLayout.events.map(({ row }) => row)) + 1;
      for (let first = 0; first < trackCount; first += tracks) {
        const events = annotationLayout.events.filter(({ row }) => row >= first && row < first + tracks)
          .map((event) => ({ ...event, row: event.row - first }));
        const crossStart = axisCross + annotationLayout.eventHeadingCross +
          Math.min(tracks, trackCount - first) * annotationLayout.eventRowCross;
        panelAnnotations.push({ ...annotationLayout, events, crossStart });
        panels.push(build({ ...timeline, lanes: [], nodes: [] }, rows, crossStart));
      }
    }
    const columnExtents: number[] = [];
    if (columns) {
      const inView = (node: TimelineNode<N>) => node.bounds !== null && node.bounds.start < view.domain.end &&
        (node.bounds.end > view.domain.start || (node.placement.kind === "interval" && node.placement.end.kind === "ongoing"));
      const occupied = (lane: string) => timeline.nodes.some((node) => node.lane === lane && inView(node));
      const selected = view.selection?.kind === "node" ? view.selection.id :
        view.selection ? timeline.graph.edge(view.selection.id)?.source : undefined;
      const selectedLane = selected === undefined ? undefined : timeline.nodes.find(({ record }) => record.id === selected)?.lane;
      const selectionKey = view.selection ? JSON.stringify([view.selection.kind, view.selection.id]) : undefined;
      columnLimit = columnCapacity(width, bodyAnnotations.crossStart);
      const current = chooseColumns(timeline.lanes, chosenLanes, columnLimit, occupied);
      if (selectedLane !== undefined && selectionKey !== laneRevealKey && !current.includes(selectedLane)) {
        // A new selection in a hidden lane brings that lane into view; the reader can hide it again.
        chosenLanes = [...current, selectedLane];
      }
      laneRevealKey = selectionKey;
      const membership = level === "decades"
        ? detailMembership(timeline.nodes, options.presentationData?.curatedGroups, Number.MAX_SAFE_INTEGER) : undefined;
      const narrow = width < narrowPlotWidth;
      const columnGroupTitle = (members: readonly TimelineNode<N>[]) => {
        const ids = members.map(({ record }) => record.id);
        const curated = curatedGroupTitle(options.presentationData?.curatedGroups, ids)?.trim();
        if (curated) return curated;
        const host = options.groupTitle?.(members)?.trim();
        if (host && !meaninglessGroupTitle.test(host)) return host;
        return `${options.nodeLabel(members[0]!.record)} + ${members.length - 1} more`;
      };
      const fixed = (node: HTMLElement, inline: number) => {
        node.style.inlineSize = `${inline}px`;
        node.style.maxInlineSize = `${inline}px`;
        return node;
      };
      const arrange = (lanes: readonly string[], crossStart: number) => layoutVerticalColumns(timeline, view, {
        lanes, length: size.height, crossStart, width, header: 0, narrow,
        ...(membership ? { membership } : {}),
        groupTitle: columnGroupTitle,
        measureCard: ({ record, placement }, inline) => {
          const text = cardLabel(record);
          const content = detailCardContent(placement, view.domain, options.presentationData?.role?.(record), shownLevel);
          return measureNode(JSON.stringify(["column-card", text, content, inline]), () => {
            const node = button(text);
            decorateDatedCard(node, content);
            return fixed(node, inline);
          });
        },
        measureGroup: (title, members, bounds, inline) => {
          const caption = groupCaption(members, bounds, cardLabel, true, view.domain);
          return measureNode(JSON.stringify(["column-group", title, caption, inline]), () => {
            const node = button(title);
            decorateDetailGroup(node, caption, true);
            return fixed(node, inline);
          });
        },
        measureLaneTitle: (lane, inline) => {
          const title = laneTitle(lane);
          return title === undefined ? undefined : measureNode(JSON.stringify(["column-lane", title, inline]), () =>
            fixed(el("h3", "gt-lane-title", title), inline));
        },
      });
      const fitLanes = (crossStart: number) => {
        let lanes = chooseColumns(timeline.lanes, chosenLanes, columnLimit, occupied);
        let panel = arrange(lanes, crossStart);
        while (!panel.fits && lanes.length > 1) {
          lanes = lanes.filter((lane) => lane !== (lanes.includes(selectedLane ?? "") && lanes.at(-1) === selectedLane
            ? lanes[0] : lanes.at(-1)));
          panel = arrange(lanes, crossStart);
        }
        return { lanes, panel };
      };
      let { lanes, panel } = fitLanes(bodyAnnotations.crossStart);
      let laneAnnotations = bodyAnnotations;
      if (!panel.fits && annotationLayout.events.length) {
        // Events and a lane column cannot share this width: the events take their own block above the
        // columns, on the same time scale, and the lanes keep the full width.
        annotationLayout = arrangeAnnotations(true);
        laneAnnotations = { ...annotationLayout, events: [], eventRowCross: 0, alongExtent: size.height,
          crossStart: axisCross + annotationLayout.periodCross };
        columnLimit = columnCapacity(width, laneAnnotations.crossStart);
        ({ lanes, panel } = fitLanes(laneAnnotations.crossStart));
        panels.push(Object.assign({}, arrange([], annotationLayout.crossStart), { alongExtent: annotationLayout.alongExtent }));
        panelAnnotations.push(annotationLayout);
        columnExtents.push(annotationLayout.alongExtent);
      }
      shownLanes = lanes;
      const alongExtent = Math.max(panel.alongExtent, laneAnnotations.alongExtent);
      panels.push(Object.assign({}, panel, { alongExtent }));
      panelAnnotations.push(laneAnnotations);
      columnExtents.push(alongExtent);
    }
    for (let i = 0; !columns && i < count; i += perPanel) {
      const lanes = timeline.lanes.slice(i, i + perPanel);
      const subset = perPanel === count ? timeline : { ...timeline, lanes,
        nodes: timeline.nodes.filter((node) => lanes.includes(node.lane)) };
      const pageFlow = allowsCalendarPageFlow(vertical, zoomed, width);
      let budget = pageFlow ? Math.max(rows, Math.floor(limit / count / (coarse ? 54 : 40))) : rows;
      let panel = build(subset, budget);
      if (!("overviewBands" in panel) && flowing && !anchoredDetail && !pageFlow && budget > 1 && panel.crossExtent > fitHeight) {
        budget = Math.max(1, Math.floor(budget * fitHeight / panel.crossExtent));
        panel = build(subset, budget);
      }
      // Overlapping intervals can need more rails than the nominal column gutter.
      while (panelHeight && panel.crossExtent > width && column > 44) {
        column = Math.max(44, column - Math.max(4, Math.ceil((panel.crossExtent - width) / lanes.length)));
        setColumn(column);
        panel = build(subset, budget);
      }
      panels.push(panel);
      panelAnnotations.push(bodyAnnotations);
    }
    return { panels, panelAnnotations, columnExtents, phone, axisCross, annotationLayout, anchorCards, groupedDetail, measureNode };
  }

  function renderPaint(frame: PaintFrame, plan: ReturnType<typeof layoutPaint>) {
    const { win, flowing, shownLevel, storyPlot, vertical, columns, plotAction, anchoredDetail, visibleContext,
      showDetailRoutes, limit, width, height, timeScroll, ticks } = frame;
    const { panels, panelAnnotations, columnExtents, phone, axisCross, annotationLayout, anchorCards, groupedDetail, measureNode } = plan;
    const plotLayout = panels.length === 1 ? panels[0]! : { ...panels[0]!,
      marks: panels.flatMap((panel) => panel.marks), groups: panels.flatMap((panel) => panel.groups),
      routes: panels.flatMap((panel) => panel.routes) };
    layout = plotLayout;
    blockStarts = columns ? columnExtents.map((_, index) =>
      columnExtents.slice(0, index).reduce((sum, extent) => sum + extent + axisInset * 2, 0)) : [0];
    const contentHeight = columns ? columnExtents.reduce((sum, extent) => sum + extent + axisInset * 2, 0) :
      panelHeight ? panelHeight * panels.length : Math.max(64, layout.crossExtent);
    if (phone) viewport.style.removeProperty("height");
    else if (columns) {
      viewport.style.height = `${contentHeight}px`;
      axis.style.height = `${columnExtents[0]! + axisInset * 2}px`;
    } else if (flowing) viewport.style.height = `${Math.min(limit, contentHeight)}px`;
    const pointerAnchor = zoomAnchor;
    zoomAnchor = undefined;
    if (columns && pointerAnchor) {
      // Column time axes and stacked blocks resize with the domain, so scroll the page until the
      // zoom's day is back under the pointer in the repainted geometry.
      const blockStart = blockStarts[pointerAnchor.block === "events" ? 0 : blockStarts.length - 1]!;
      const along = blockStart + (pointerAnchor.day - view.domain.start) / span() * size.height;
      const offset = viewportAlongOrigin() + along - pointerAnchor.screen;
      const scroller = scrollAncestor();
      if (scroller && Math.abs(offset) > .5) scroller.scrollTop += offset;
    }
    lanePicker.hidden = !columns || timeline.lanes.length < 2;
    for (const control of lanePicker.querySelectorAll<HTMLButtonElement>("button[data-lane]")) {
      control.setAttribute("aria-pressed", String(columns && shownLanes.includes(control.dataset.lane!)));
    }
    root.toggleAttribute("data-phone-overview", Boolean(phone));
    surface.toggleAttribute("data-phone-overview", Boolean(phone));
    surface.toggleAttribute("data-page-scroll", Boolean(phone) || flowing && contentHeight > win.innerHeight * .8);
    if (phone && calendarHelp.nextSibling !== plotFrame) plotFrame.before(calendarHelp);
    if (!phone && calendarHelp.nextSibling === plotFrame) plotFrame.after(calendarHelp);
    const relationships: DetailRelationships<N, E> = {
      timeline: columns ? { ...timeline, lanes: shownLanes } : timeline, phrase, title: edgeTitle, type: edgeType, label: labelOf,
      viewportCross: vertical ? width : flowing ? Math.min(limit, contentHeight) : height,
      decades: shownLevel === "decades",
      ...(shownLevel === "months" ? { displayDate: (placement) => describePlacement(placement, describeMonthDate) } : {}),
      anchoredCards: anchorCards || columns,
      ...(columns ? { columns } : {}),
      ...(options.edgeGroupTitle ? { summary: options.edgeGroupTitle } : {}),
      register: (id, edges, title) => detailBundles.set(id, { edges, title, type: edgeType(edges[0]!.record) }),
      ...(storyPlot ? { story: (ids: readonly string[]) => ids.every((id) => storyPlot.edges.has(id)) ? "member" as const : "quiet" as const } : {}),
      reveal: (id) => {
        wireEndpoint = id;
        reveal({ kind: "node", id }, true);
      },
    };
    const captions = {
      axisCross,
      annotations: annotationLayout,
      headingInset,
      level: shownLevel,
      ...(storyPlot ? { story: {
        emphasis: (kind: "node" | "group", id: string) => storyEmphasis(storyPlot, kind, id),
        lane: (lane: string) => storyPlot.lanes.has(lane),
      } } : {}),
      anchoredDetail,
      ...(showDetailRoutes ? { relationships } : {}),
      groupedDetail,
      ...(columns ? { columns } : {}),
      cardLabel,
      ...(options.presentationData?.role ? { role: options.presentationData.role } : {}),
      showGroupContext: true,
      ...(flowing ? { nodeContext: visibleContext } : {}),
      routeType,
      routeCaption,
      routeName,
      measureRoute: (text: string) => measureNode(JSON.stringify(["route", text]), () => {
        const node = button(text);
        node.className = "gt-edge-label gt-edge-label-text";
        node.style.maxInlineSize = `${Math.max(1, Math.min(240, vertical ? width - axisCross :
          scrollingTime ? width - 2 * axisInset : size.width))}px`;
        return node;
      }),
    };
    const panelScroll = viewport.scrollTop;
    previewController.beginPaint();
    surface.querySelectorAll(".gt-panel").forEach((node) => node.remove());
    const plots = panels.map((panel, index) => {
      if (phone) {
        svg.replaceChildren();
        const { key, drawn } = renderPhoneOverview(labels, axis, axisInset, size.width, timeline, view.domain,
          phone, options.presentationData, action, options.nodeLabel, laneTitle, edgeName, annotationLayout);
        return { key, overflow: overviewRouteOverflow(phone.routes, drawn, action, routeName, routeCaption),
          paintLaneContinuations() {} };
      }
      const panelCaptions = { ...captions, annotations: panelAnnotations[index]! };
      if (!index) return renderTimelinePlot(svg, labels, axis, size, view, panel, options.nodeLabel,
        plotAction, ticks, laneTitle, panelCaptions);
      const frame = el("div", "gt-panel");
      const drawing = doc.createElementNS("http://www.w3.org/2000/svg", "svg");
      drawing.setAttribute("aria-hidden", "true");
      const dates = axis.cloneNode(false) as HTMLElement;
      const cards = el("div", "gt-labels");
      frame.append(drawing, cards, dates);
      surface.append(frame);
      return renderTimelinePlot(drawing, cards, dates, size, view, panel, options.nodeLabel,
        plotAction, ticks, laneTitle, panelCaptions);
    });
    // Removing the repeated axes temporarily collapses the scroll range.
    if (panelHeight) viewport.scrollTop = panelScroll;
    if (scrollingTime) {
      // The lane-height cap applies to the plot, not to its border or native scrollbar.
      const chromeHeight = viewport.offsetHeight - viewport.clientHeight;
      viewport.style.height = `${Math.min(limit, contentHeight) + chromeHeight}px`;
      axis.style.width = `${viewport.clientWidth}px`;
    }
    if (timeScroll !== undefined) viewport.scrollLeft = timeScroll;
    syncTimeAxis();
    let lastOverflow: readonly HTMLButtonElement[] | undefined;
    const drawn = new Set<TimelineKeyEntry>();
    for (const [entry, selector] of [
      ["duration", ".gt-duration, .gt-anchor, .gt-hollow-duration"], ["group", ".gt-group-label:not(.gt-overview-label)"],
      ["uncertain", ".gt-window.gt-dashed"], ["leader", ".gt-leader"],
      ["structural", ".gt-route.gt-structural"], ["reference", ".gt-route.gt-reference"],
      ["crossings", ".gt-calendar-route"],
    ] as const) {
      if (surface.querySelector(selector)) drawn.add(entry);
    }
    const contributions = plots.flatMap((plot) => plot.key);
    if (phone) stubs.replaceChildren();
    const endpoints = phone ? undefined : paintEndpoints(flowing);
    let keyFlags: number | undefined;
    const clips: HTMLElement[] = [];
    if (showDetailRoutes) {
      for (let node: HTMLElement | null = viewport; node;) {
        const tree = node.getRootNode();
        node = node.parentElement ?? (tree instanceof ShadowRoot && tree.host instanceof HTMLElement ? tree.host : null);
        if (node && node !== doc.documentElement && win.getComputedStyle(node)[vertical ? "overflowX" : "overflowY"] !== "visible") clips.push(node);
      }
    }
    paintLaneContinuations = (scroll) => {
      const focus = active();
      const rect = viewport.getBoundingClientRect();
      const start = vertical ? rect.left + viewport.clientLeft : rect.top + viewport.clientTop;
      let near = scroll + Math.max(axisCross, -start);
      let far = scroll + Math.min(vertical ? viewport.clientWidth : viewport.clientHeight, (vertical ? win.innerWidth : win.innerHeight) - start);
      for (const clip of clips) {
        const box = clip.getBoundingClientRect();
        const edge = scroll - start + (vertical ? box.left + clip.clientLeft : box.top + clip.clientTop);
        near = Math.max(near, edge);
        far = Math.min(far, edge + (vertical ? clip.clientWidth : clip.clientHeight));
      }
      plots.forEach((plot) => plot.paintLaneContinuations(scroll, near, far));
      const overflow = plots.flatMap((plot) => plot.overflow);
      if (!lastOverflow || overflow.length !== lastOverflow.length || overflow.some((b, i) => b !== lastOverflow![i])) {
        routeOverflow.hidden = overflow.length === 0;
        routeSummary.textContent = `More plotted relationships (${overflow.length})`;
        routeOverflowList.replaceChildren(...(overflow.length ? [list(overflow)] : []));
        lastOverflow = overflow;
      }
      if (focus instanceof HTMLButtonElement && focus.isConnected && active() !== focus &&
          (surface.contains(focus) || routeOverflowList.contains(focus))) {
        (routeOverflowList.contains(focus) && !routeOverflow.open ? routeSummary : focus).focus({ preventScroll: true });
      }
      endpoints?.();
      const continued = Boolean(surface.querySelector(".gt-route-continuation"));
      const hiddenEndpoints = Boolean(stubs.querySelector(".gt-transition:not([hidden]) [data-stub]"));
      const flags = Number(continued) + 2 * Number(hiddenEndpoints);
      if (flags === keyFlags) return;
      keyFlags = flags;
      if (continued) drawn.add("continued");
      else drawn.delete("continued");
      if (hiddenEndpoints) drawn.add("endpoints");
      else drawn.delete("endpoints");
      renderTimelineKey(calendarHelp, shownLevel, drawn, contributions);
      if (phone && phone.groups.length) calendarHelp.append(el("small", "",
        "Tab follows the list. Down Arrow enters a preview; Escape returns."));
    };
    paintLaneContinuations(viewport[scrollAxis()]);
    return plotLayout;
  }

  function restorePaintFocus(frame: PaintFrame, { phone, axisCross }: ReturnType<typeof layoutPaint>, plotLayout: Layout<N, E>) {
    const { columns, vertical, timeScroll, showDetailRoutes, priorGroup,
      carry: { previewState, key, remembered } } = frame;
    const groupForNode = (id: string) => plotLayout.groups.find(({ mark }) => mark.entry.kind === "group" &&
      mark.entry.members.some(({ record }) => record.id === id))?.mark.entry;
    const groupControlForNode = (id: string, find: typeof findPlotControl) => {
      const group = groupForNode(id);
      return group?.kind === "group" ? find(JSON.stringify(["group", group.id])) : undefined;
    };
    const routeControlsFor = (ids: ReadonlySet<string>) => {
      const routes = showDetailRoutes ? [...detailBundles.values()] : plotLayout.routes;
      return routes.filter(({ edges }) => edges.some(({ record }) => ids.has(record.id)))
        .map(({ edges }) => edges.length < 2 ? undefined :
          JSON.stringify(["route", JSON.stringify(edges.map(({ record }) => record.id))]));
    };
    const routeControlFor = (ids: readonly string[], firstMatchOnly = false) => {
      const keys = routeControlsFor(new Set(ids));
      // Preview-member restoration only tries the first match, even if it is an individual edge.
      const key = firstMatchOnly ? keys[0] : keys.find((candidate) => candidate !== undefined);
      return key ? findPlotControl(key) : undefined;
    };
    const successorPreview = (previewKey: string) => {
      const [kind, value]: [Action, string] = JSON.parse(previewKey);
      if (kind !== "route" && kind !== "group") return undefined;
      const ids = new Set<string>(JSON.parse(value));
      if (kind === "group") {
        const candidates = plotLayout.marks.filter(({ entry }) => entry.kind === "group"
          ? entry.members.some(({ record }) => ids.has(record.id)) : ids.has(entry.node.record.id));
        const entry = candidates.length === 1 ? candidates[0]?.entry : undefined;
        return entry?.kind === "group" ? findPlotControl(JSON.stringify(["group", entry.id])) : undefined;
      }
      const candidates = routeControlsFor(ids);
      return candidates.length === 1 && candidates[0] ? findPlotControl(candidates[0]) : undefined;
    };
    if (pendingReveal && !sameSelection(view.selection, pendingReveal.selection)) pendingReveal = undefined;
    const revealFocused = pendingReveal?.focus;
    if (pendingReveal) {
      const { selection, focus } = pendingReveal;
      pendingReveal = undefined;
      const { kind, id } = selection;
      const group = kind === "node" ? groupForNode(id) : plotLayout.groups.find(({ internalEdges }) =>
        internalEdges.some(({ record }) => record.id === id))?.mark.entry;
      const aggregate = kind === "edge" ? plotLayout.routes.find(({ edges }) =>
        edges.length > 1 && edges.some(({ record }) => record.id === id)) : undefined;
      const bundle = kind === "edge" && [...detailBundles].find(([, b]) =>
        b.edges.length > 1 && b.edges.some((e) => e.record.id === id));
      const key = group?.kind === "group" ? ["group", group.id] : bundle ? ["route", bundle[0]] : aggregate && !showDetailRoutes
        ? ["route", JSON.stringify(aggregate.edges.map(({ record }) => record.id))] : [kind, id];
      const target = (phone ? findButton(surface, JSON.stringify([kind, id])) : undefined) ??
        (focus ? findPlotControl(JSON.stringify(key)) : findButton(surface, JSON.stringify(key)));
      if (focus) {
        if (target && !inspector.hidden) previewController.suppress(target);
        focusControl(target ?? viewport);
      } else if (target) {
        const boundary = viewport.getBoundingClientRect();
        const rect = target.getBoundingClientRect();
        if (phone || panelHeight || columns || scrollingTime) {
          target.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
        }
        else if (vertical) viewport.scrollLeft += rect.left < boundary.left + axisCross
          ? rect.left - boundary.left - axisCross
          : Math.max(0, rect.right - boundary.left - viewport.clientWidth);
        else viewport.scrollTop += rect.top < boundary.top + axisCross ? rect.top - boundary.top - axisCross :
          Math.max(0, rect.bottom - boundary.top - viewport.clientHeight);
      }
    }
    if (key && !revealFocused) {
      let replacement = (remembered ? findPlotControl(remembered) : undefined) ?? findPlotControl(key);
      let restoreMember = replacement && replacement.dataset.gtAction === previewState.key;
      if (!replacement && previewState.action) {
        replacement = findPlotControl(previewState.action);
        const [kind, id]: [Action, string] = JSON.parse(previewState.action);
        if (!replacement && kind === "node") {
          replacement = groupControlForNode(id, findPlotControl);
          restoreMember = Boolean(replacement);
        } else if (!replacement && kind === "edge") {
          replacement = routeControlFor([id], true);
          restoreMember = Boolean(replacement);
        }
      }
      if (!replacement && previewState.key === key) {
        replacement = successorPreview(key);
        restoreMember = Boolean(replacement);
      }
      if (!replacement && priorGroup && priorGroup.mark.entry.kind === "group") {
        for (const { record } of priorGroup.mark.entry.members) {
          replacement = findButton(surface, JSON.stringify(["node", record.id]));
          if (replacement) break;
        }
      }
      const [kind, id]: [Action | "event", string] = JSON.parse(key);
      if (!replacement && kind === "node") {
        replacement = groupControlForNode(id, (groupKey) => findButton(surface, groupKey));
      }
      if (!replacement && kind === "edge") replacement = routeControlFor([id]);
      if (!replacement && kind === "route") {
        const ids: string[] = JSON.parse(id);
        for (const edge of ids) {
          replacement = findPlotControl(JSON.stringify(["edge", edge]));
          if (replacement) break;
        }
        replacement ??= routeControlFor(ids);
      }
      if (previewState.focused && replacement && restoreMember) {
        previewController.restore(replacement, previewState);
        foldedFocus = undefined;
      } else {
        if (replacement && replacement.dataset.gtAction === previewState.dismissedKey) previewController.suppress(replacement);
        const control = replacement ?? viewport;
        const identity = remembered ?? key;
        foldedFocus = replacement?.dataset.gtAction !== identity ? { key: identity, control } : undefined;
        if (timeScroll !== undefined || zoomInput !== "step") control.focus({ preventScroll: true });
        else focusControl(control);
      }
    } else foldedFocus = undefined;
    if (!previewState.focused && previewState.key && !revealFocused) {
      const replacement = findPlotControl(previewState.key) ?? successorPreview(previewState.key);
      if (replacement) previewController.restore(replacement, previewState);
    }
    previewController.endPaint();
  }

  function paint() {
    let cap: number | undefined;
    let carry: PaintCarry | undefined;
    for (;;) {
      const frame = preparePaint(cap, carry);
      if (!frame) return;
      const plan = layoutPaint(frame);
      if (panelHeight && panelHeight * plan.panels.length > frame.limit) {
        const shorter = Math.floor(frame.limit / plan.panels.length);
        if (shorter >= 160 && shorter < panelHeight) {
          cap = shorter;
          carry = frame.carry;
          continue;
        }
      }
      const plotLayout = renderPaint(frame, plan);
      restorePaintFocus(frame, plan, plotLayout);
      finishPaint(frame, Boolean(plan.phone));
      return;
    }
  }

  function finishPaint({ shownLevel, axisLength, vertical, carry: { source, rebaseGesture } }: PaintFrame, phone: boolean) {
    paintedFrame = { level: shownLevel, domain: view.domain, orientation: view.orientation, length: axisLength,
      inset: vertical ? axisInset : headingInset, phone };
    if (presentation === "calendar") motion.paint(source, paintedFrame, zoomInput);
    else motion.stop();
    if (!pinching && zoomInput === "pinch") motion.finish();
    if (rebaseGesture) gestures.rebase();
    zoomInput = "step";
  }
  const timeProjection = () => pendingTimeScroll ??
    { length: length(), scroll: scrollingTime ? viewport.scrollLeft : 0 };
  // Client y of along-axis coordinate zero in vertical gesture coordinates.
  const viewportAlongOrigin = () =>
    viewport.getBoundingClientRect().top + viewport.clientTop - viewport.scrollTop + axisInset;
  const scrollAncestor = (): Element | null => {
    let node: Element | null = viewport.parentElement;
    while (node) {
      const overflow = win.getComputedStyle(node).overflowY;
      if ((overflow === "auto" || overflow === "scroll") && node.scrollHeight > node.clientHeight) return node;
      const tree = node.getRootNode();
      node = node.parentElement ?? (tree instanceof ShadowRoot ? tree.host : null);
    }
    return host.ownerDocument.scrollingElement;
  };
  // Along-axis origin of the repeated panel or stacked column block under a gesture coordinate.
  const blockOrigin = (along: number) => {
    if (panelHeight) return { start: Math.floor((along + axisInset) / panelHeight) * panelHeight, block: "lanes" as const };
    const index = blockStarts.reduce((found, start, at) => start <= along + axisInset ? at : found, 0);
    // Captured with the gesture: later repaints can add or drop the events block.
    return { start: blockStarts[index] ?? 0, block: blockStarts.length > 1 && index === 0 ? "events" as const : "lanes" as const };
  };
  const moveDomain = (initial: TimeDomain, from: number, to: number, factor: number,
    time = timeProjection(), sourceScrolls = scrollingTime, origin = blockOrigin(from), operation: "pan" | "zoom" = "pan",
    input: ZoomInput = "step") => {
    const bounds = extent();
    const span = initial.end - initial.start;
    const width = Math.min(bounds.end - bounds.start, Math.max(1, span / factor));
    const nextLevel = timelineLevel({ start: 0, end: width }, level);
    const nextScrolls = usesTimeScroll(nextLevel, root.hasAttribute("data-flow"));
    if (view.orientation === "horizontal" && (sourceScrolls || nextScrolls)) {
      const anchor = Math.max(0, Math.min(1, (from + time.scroll) / time.length));
      const client = viewport.clientWidth;
      const nextLength = nextScrolls ? phoneTimeLength(nextLevel, width, client) : client - 2 * axisInset;
      // Preserve the projected day at the pointer, even when a level change resizes the canvas.
      const maxScroll = Math.max(0, nextLength + 2 * axisInset - client);
      const scroll = Math.round(Math.max(0, Math.min(maxScroll, anchor * nextLength - from)));
      const start = initial.start + span * anchor - width * (to + scroll) / nextLength;
      const domain = clampDomain({ start, end: start + width }, bounds).domain;
      if (nextScrolls) {
        const anchorDay = initial.start + span * anchor;
        pendingTimeScroll = { length: nextLength, scroll: Math.round(Math.max(0, Math.min(maxScroll,
          (anchorDay - domain.start) / width * nextLength - to))) };
        queue();
      } else pendingTimeScroll = undefined;
      apply({ ...view, domain }, false, input);
      return;
    }
    // Only the anchor is panel-local. Drag and pinch deltas must stay
    // continuous even when a pointer crosses onto the next repeated axis.
    const anchor = Math.max(0, Math.min(1, (from - origin.start) / time.length));
    const nextInset = headingInsetFor(nextLevel, viewport.clientWidth, root.hasAttribute("data-flow"), view.orientation === "vertical");
    const nextLength = view.orientation === "vertical" ? length() : viewport.clientWidth - nextInset - axisInset;
    // The operation comes from the gesture kind, never from the scale value: a pinch can return to
    // factor 1. A column zoom (wheel or every pinch sample) keeps the day at its fraction of the
    // domain and paint scrolls it under the pointer, because later pinch positions are measured in
    // repainted geometry. A drag translates.
    const destination = showingColumns && operation === "zoom" ? anchor :
      anchor + (to + headingInset - nextInset) / nextLength - from / time.length;
    // Columns resize their time axis and stacked blocks with the domain; paint keeps this day under the pointer.
    zoomAnchor = showingColumns ? { day: initial.start + span * anchor,
      block: origin.block, screen: viewportAlongOrigin() + to } : undefined;
    const start = initial.start + span * anchor - width * destination;
    apply({ ...view, domain: clampDomain({ start, end: start + width }, bounds).domain }, false, input);
  };
  const scrollAxis = () => view.orientation === "vertical" ? "scrollLeft" : "scrollTop";
  viewport.addEventListener("scroll", () => {
    syncTimeAxis();
    paintLaneContinuations?.(viewport[scrollAxis()]);
  }, { signal });
  const outerScroll = (event: Event) => {
    if (event.target !== viewport && level !== "overview" && !options.rotateLabels) paintLaneContinuations?.(viewport[scrollAxis()]);
  };
  win.addEventListener("scroll", outerScroll, { signal, passive: true, capture: true });
  const tree = host.getRootNode();
  if (tree instanceof ShadowRoot) tree.addEventListener("scroll", outerScroll, { signal, passive: true, capture: true });
  const gestures = bindTimelineGestures(surface, {
    position(event) {
      const bounds = viewport.getBoundingClientRect();
      return view.orientation === "vertical"
        ? { along: event.clientY - bounds.top - viewport.clientTop + viewport.scrollTop - axisInset,
          cross: event.clientX - bounds.left }
        : { along: event.clientX - bounds.left - viewport.clientLeft - headingInset, cross: event.clientY - bounds.top };
    },
    move(from, to, cross) {
      viewport[scrollAxis()] -= cross;
      if (scrollingTime) {
        const before = viewport.scrollLeft;
        viewport.scrollLeft += from - to;
        const remaining = to - from + viewport.scrollLeft - before;
        if (remaining) moveDomain(view.domain, from, from + remaining, 1);
        return;
      }
      moveDomain(view.domain, from, to, 1);
    },
    zoom(at, factor) {
      moveDomain(view.domain, at, at, factor, timeProjection(), scrollingTime, blockOrigin(at), "zoom", "wheel");
    },
    startPinch(at) {
      pinching = true;
      const domain = view.domain;
      const axis = scrollAxis();
      const crossOrigin = viewport[axis];
      const time = timeProjection();
      const sourceScrolls = scrollingTime;
      const origin = blockOrigin(at);
      return (to, factor, cross) => {
        viewport[axis] = crossOrigin - cross;
        moveDomain(domain, at, to, factor, time, sourceScrolls, origin, "zoom", "pinch");
      };
    },
    endPinch() {
      pinching = false;
      motion.finish();
    },
  }, signal);
  root.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const target = event.target.closest<HTMLButtonElement>("button");
    if (!target || !root.contains(target)) return;
    if (target.dataset.gtControl === "close") {
      if (inspector.dataset.eventDetail !== undefined) closeDetails(true);
      else if (view.selection) apply({ ...view, selection: null }, true);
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
    const [actionKind, actionId] = JSON.parse(key) as [string, string];
    if (actionKind === "event") {
      const event = annotations.events.find(({ record }) => record.id === actionId);
      if (!event) return;
      dismiss();
      detailOrigin = target;
      const body = [el("p", "", describePlacement(event.placement))];
      if (event.record.source) body.push(el("p", "", `Source: ${event.record.source}`));
      openDetails(event.record.label, body, true);
      inspector.dataset.eventDetail = "";
      return;
    }
    const [kind, id]: [Action, string] = JSON.parse(key);
    const origin = preview.contains(target) ? previewController.trigger :
      target.classList.contains("gt-hit") ? findButton(surface, key) : target;
    if ((kind === "group" || kind === "route") && event.detail && origin) {
      showPreview(origin);
      if (event.pointerType === "touch") {
        focusControl(origin);
        return;
      }
    }
    dismiss();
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
      const detail = kind === "route" ? detailBundles.get(id) : undefined;
      if (group?.mark.entry.kind !== "group" && !route && !detail) return;
      detailOrigin = origin;
      if (group?.mark.entry.kind === "group") {
        const { title, members, bounds } = group.mark.entry;
        openDetails(title, [
          el("p", "", groupContext(members.length, bounds)),
          el("p", "", "Members keep their own dates and relationships."),
          list(members.map(memberButton)),
          ...(group.internalEdges.length ? [el("h4", "", "Within this group"),
            list(group.internalEdges.map(({ record }) => edgeButton(record)))] : []),
        ], true);
      } else if (detail || route) {
        openDetails(detail?.title ?? routeName(route!), [
          list((detail?.edges ?? route!.edges).map(({ record }) => edgeButton(record))),
        ], true);
      }
    }
  }, { signal });
  root.addEventListener("keydown", (event) => {
    if (previewController.onKey(event)) return;
    if (!preview.hidden && inspector.hidden && event.key === "Escape") {
      dismiss(true);
      event.preventDefault();
      return;
    }
    if (event.key === "Escape" && !inspector.hidden) {
      inspector.querySelector<HTMLButtonElement>("button[data-gt-control='close']")?.click();
      event.preventDefault();
      return;
    }
    if (!(event.target instanceof Node) || !viewport.contains(event.target) || event.altKey ||
        event.ctrlKey || event.metaKey || (event.shiftKey && event.key !== "+")) return;
    const vertical = view.orientation === "vertical";
    if (scrollingTime && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
      const previous = viewport.scrollLeft;
      const direction = event.key === "ArrowLeft" ? -1 : 1;
      viewport.scrollLeft += direction * Math.max(40, viewport.clientWidth * .15);
      if (viewport.scrollLeft === previous) pan(direction * .15);
    } else if (event.key === (vertical ? "ArrowUp" : "ArrowLeft")) pan(-0.15);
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
    getLevel: () => level,
    setView: (next) => {
      const parsed = updateTimelineView(parseTimelineView(next), timeline).view;
      if (parsed.orientation !== view.orientation) explicitOrientation = true;
      apply(parsed);
    },
    setOrientation: (orientation) => {
      explicitOrientation = true;
      apply(parseTimelineView({ ...view, orientation }));
    },
    getVisibleLanes: () => [...(showingColumns ? shownLanes : timeline.lanes)],
    setVisibleLanes: (lanes) => {
      chosenLanes = [...new Set(lanes)].filter((lane) => timeline.lanes.includes(lane));
      queue();
    },
    reveal,
    fit,
    reset: () => {
      const resumeFocus = inspector.contains(active());
      pendingReveal = undefined;
      explicitOrientation = false;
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
      paintedFrame = undefined;
      foldedFocus = undefined;
      motion.stop();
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
      if (root.contains(active())) {
        const temporaryTabStop = !host.hasAttribute("tabindex") && host.tabIndex < 0;
        if (temporaryTabStop) host.tabIndex = -1;
        focusControl(host);
        if (temporaryTabStop) host.removeAttribute("tabindex");
      }
      gestures.clear();
      abort.abort();
      resizeObserver.disconnect();
      if (frame !== null) win.cancelAnimationFrame(frame);
      root.remove();
    },
  };
}
