import { activeIn, button, el, svgEl } from "./dom.js";
import { appendCitations, citedControl, resolveCitations } from "./chart-citations.js";
import { bindLineageTrace, isTentativeLink } from "./lineage-trace.js";
import type { TraceMark } from "./lineage-trace.js";
import type { GraphEdge, GraphNode } from "./index.js";
import { actionKey, memberActionKey, parseActionKey } from "./timeline-action.js";
import {
  clampDomain, formatCalendarRange, layoutTimeline, panDomain, parseTimelineView, resetTimelineView,
  revealDomain, revealTimelineSelection, updateTimelineView, zoomDomain,
} from "./timeline.js";
import type {
  CalendarTicks, LabelSize, TimeDomain, Timeline, TimelineDensity, TimelineMark, TimelineNode, TimelineOrientation, TimelineRoute, TimelineView,
} from "./timeline.js";
import { bindTimelineGestures } from "./timeline-gestures.js";
import { clampTimeWindow } from "./timeline-viewport.js";
import { bindNamedLineage, namedMergerWording, type TimelineNamedLineageOptions } from "./timeline-named-lineage.js";
import { bindTimelineMotion, type MotionFrame, type ZoomInput } from "./timeline-motion.js";
import { bindTimelinePlayback, type TimelinePlaybackHandle } from "./timeline-playback.js";
import { bindListsPanel } from "./timeline-lists.js";
import {
  addQualifier, axisInset, describePlacement, renderTimelinePlot, type RelationshipRedraw,
} from "./timeline-plot.js";
import { plotVisibility, type PlotBounds } from "./timeline-visibility.js";
import { groupRange } from "./timeline-groups.js";
import { clusterNamer, milestoneIds } from "./timeline-names.js";
import { renderTimelineKey } from "./timeline-key.js";
import type { TimelineKeyEntry } from "./timeline-key.js";
import { timelineLevel } from "./timeline-level.js";
import type { TimelineLevel, TimelineLevelChange, TimelineTheme } from "./timeline-level.js";
import type { TimelinePresentationData } from "./timeline-presentation.js";
import { bindTimelinePreview } from "./timeline-preview.js";
import { chartEntrance, edgeFeedback, entranceSequence } from "./chart-appearance.js";
import { checkedMotion, createGlide, createMotion, glideTiming, motionEasing, motionEffect, motionTiming, type MotionHandle,
  type MotionOption } from "./motion.js";
import { snapCalendarDay, viewportCalendarTicks } from "./timeline-calendar.js";
import { bindStillGoing } from "./timeline-still-going.js";
import { bindDataFlip } from "./data-motion.js";
import { bindStory, type StoryHandle, type StoryStep } from "./story.js";
import { detailCardLabel } from "./timeline-detail-cards.js";
import { annotationBounds, decorateEventLabel, layoutTimeAnnotations, timeAnnotations, timelineAxis } from "./timeline-months.js";
import type { TimeAnnotations } from "./timeline-months.js";
import { detailCaptionTexts, horizontalRoutePorts, isDayRoute, planDetailRelationships, routeStubCrossReach,
  selectDetailEdges, yearSourceTracks, type DetailRelationships } from "./timeline-detail-routes.js";
import {
  anchoredLaneChrome, anchoredLaneGutter, anchoredLayout, anchoredTrackGap, clusterSpan, dressCard, laneZoomFactor,
  preferredVerticalCard, verticalCardGrowth, yearSourcePitch,
} from "./timeline-anchored.js";
import { columnLaneMinimum, narrowDetailOrientation } from "./timeline-vertical.js";
import { selectedStory, storyEmphasis, storySentences } from "./timeline-story.js";
import type { TimelineStory } from "./timeline-story.js";
import { bindTimelineSelection, kindLabel, sameSelection, timelineButton } from "./timeline-selection.js";
import type { TimelineSelectionOptions } from "./timeline-selection.js";
import { spokenPlacement, describeDateRange, describeExactDate, describeMonthDate, startDay } from "./timeline-annotations.js";
import type { NormalizedPlacement } from "./temporal.js";

export type { TimelineLevel, TimelineLevelChange, TimelineTheme } from "./timeline-level.js";
export type { TimelinePlaybackHandle } from "./timeline-playback.js";
export type {
  TimelineContextPeriod, TimelineCuratedGroup, TimelineEra, TimelineEvent, TimelineHeadlineRelationship, TimelinePresentationData,
} from "./timeline-presentation.js";

type Selection = NonNullable<TimelineView["selection"]>;

/** Camera for one story step: an explicit calendar window, or records framed by their dates. */
export type TimelineStoryView = { readonly domain: TimeDomain } | { readonly focus: readonly string[] };
/** One host-authored scroll story step. Highlights and focus name timeline node or edge IDs. */
export type TimelineStoryStep = StoryStep<TimelineStoryView, Selection>;
type Layout<N extends GraphNode, E extends GraphEdge> = ReturnType<typeof layoutTimeline<N, E>>;

/** Height of the overlaid horizontal time axis, in CSS pixels. */
const axisBand = 20;
const measureStyle = { position: "static", display: "inline-block" };

function styleMeasurement(node: HTMLElement, maxInline: number, maxContent = false) {
  Object.assign(node.style, measureStyle);
  if (maxContent) node.style.width = "max-content";
  node.style.maxInlineSize = `${maxInline}px`;
}

export type TimelinePresentation = "relationships" | "calendar";
export type { TimelineNamedLineageOptions } from "./timeline-named-lineage.js";

export interface TimelineBrowserOptions<N, E extends GraphEdge = GraphEdge> extends TimelineSelectionOptions<N, E>, MotionOption {
  readonly name?: string;
  /** Summary for a combined calendar route. Dates are added separately. */
  readonly edgeGroupTitle?: (edges: readonly E[]) => string | undefined;
  /** Limit content-sized compact plots in CSS pixels. Overrides --gt-height. */
  readonly maxPlotHeight?: number;
  /** Host element for the Key and lists panel, outside the chart's height budget. Otherwise the panel
   * floats from the header button (a bottom sheet below 600px). Only the mounted panel is removed on destroy. */
  readonly relationshipListHost?: HTMLElement;
  /**
   * Header buttons. `play: false` omits the Play toggle (playback stays scriptable through `playback`);
   * `lists: false` keeps Key and lists in the keyboard order but visually hidden until it has focus.
   */
  readonly headerButtons?: { readonly play?: boolean; readonly lists?: boolean };
  /** Set false when the host renders details from onViewChange. Default: true. */
  readonly inspector?: boolean;
  /** Opt into rotated compact vertical names for narrow fixed tracks. */
  readonly rotateLabels?: boolean;
  /** Name the measured group without changing membership. Count and date extent are added by the calendar. */
  readonly groupTitle?: (members: readonly TimelineNode<N>[]) => string | undefined;
  /** Opt into a switchable view. Omit to keep the existing calendar-only mount. */
  readonly initialPresentation?: TimelinePresentation;
  /** Called after the active panel changes, not on mount. */
  readonly onPresentationChange?: (presentation: TimelinePresentation) => void;
  readonly initialView?: TimelineView;
  /** Preserve the initial view's domain exactly, including padding outside the model extent. Mount only. */
  readonly initialViewDomain?: "exact";
  readonly emptyDomain?: TimeDomain;
  readonly theme?: TimelineTheme;
  readonly presentationData?: TimelinePresentationData<N, E>;
  readonly onLevelChange?: (change: TimelineLevelChange) => void;
  /**
   * Visible title for a lane ID, rendered before that lane's entries.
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
  /** @deprecated The lane picker is no longer rendered; this option is ignored. */
  readonly lanePickerLabel?: string;
  /** Set false to disable lane title controls and ignore focusedLane in restored views. */
  readonly laneFocus?: boolean;
  /** Use named tradition, era and record tracks in the calendar plot. */
  readonly namedLineage?: TimelineNamedLineageOptions;
}

export interface TimelineBrowser extends MotionHandle {
  readonly playback: TimelinePlaybackHandle;
  /** Scroll story steps (motion key `stories`); inert while that key is off. */
  readonly story: StoryHandle<TimelineStoryStep>;
  presentation(): TimelinePresentation;
  getView(): TimelineView;
  getLevel(): TimelineLevel;
  setView(view: TimelineView): void;
  setOrientation(orientation: TimelineOrientation): void;
  setNamedLineage(options: TimelineNamedLineageOptions): void;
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
  const motionSettings = createMotion(win, checkedMotion(options.motion));
  const coarsePointer = win.matchMedia("(pointer: coarse)");
  const shortViewport = win.matchMedia("(max-height: 500px)");
  const abort = new AbortController();
  const { signal } = abort;
  const emptyDomain = options.emptyDomain ?? { start: 0, end: 1 };
  let timeline = model;
  const normalizeLaneFocus = (next: TimelineView): TimelineView => {
    if (options.laneFocus !== false) return next;
    const { focusedLane: _ignored, ...rest } = next;
    return rest;
  };
  const initial = options.initialView && parseTimelineView(options.initialView);
  const exactDomain = options.initialViewDomain === "exact" ? initial?.domain : undefined;
  let restoreDomain = exactDomain ? undefined : initial?.domain;
  let view = initial
    ? normalizeLaneFocus({ ...updateTimelineView(initial, timeline).view, ...(exactDomain && { domain: exactDomain }) })
    : resetTimelineView(timeline, emptyDomain, options.namedLineage?.defaultOrientation);
  let level = timelineLevel(view.domain);
  // A host or reader orientation choice; otherwise narrow detail levels read top to bottom.
  let explicitOrientation = options.initialView?.orientation === "vertical";
  let chosenLanes: string[] = [...new Set(options.initialLanes ?? [])].filter((lane) => model.lanes.includes(lane));
  let shownLanes: readonly string[] = model.lanes;
  let showingColumns = false;
  const root = el(doc, "div", "graphiti-timeline gt-calendar-mount");
  root.toggleAttribute("data-lane-focus", options.laneFocus !== false);
  const entrance = chartEntrance(root, motionSettings);
  let pendingEntrance = entrance.enabled();
  motionSettings.observe("entrance", () => { if (!entrance.enabled()) pendingEntrance = false; });
  root.setAttribute("role", "region");
  root.setAttribute("aria-label", options.name ?? "Timeline");
  const theme = options.theme ?? "light";
  if (theme !== "light" && theme !== "dark") throw new TypeError(`Unknown timeline theme ${JSON.stringify(theme)}.`);
  root.dataset.theme = theme;
  if (root.dataset.level !== level) root.dataset.level = level;
  const density = options.density ?? "comfortable";
  const uprightCompact = density === "compact" && !options.rotateLabels;
  const allAnnotations = timeAnnotations(options.presentationData?.contextPeriods, options.presentationData?.events,
    options.presentationData?.eventHeading);
  let laneAnnotations: { lane: string; value: TimeAnnotations } | undefined;
  // Lane focus hides periods and events owned by other lanes; unowned ones stay shared context.
  const scopedAnnotations = (): TimeAnnotations => {
    const lane = view.focusedLane;
    if (lane === undefined) return allAnnotations;
    if (laneAnnotations?.lane !== lane) {
      const owned = ({ record }: { record: { lane?: string } }) => record.lane === undefined || record.lane === lane;
      laneAnnotations = { lane, value: { ...allAnnotations,
        periods: allAnnotations.periods.filter(owned), events: allAnnotations.events.filter(owned) } };
    }
    return laneAnnotations.value;
  };
  const cardLabel = (node: N) => detailCardLabel(options.nodeLabel(node), options.presentationData?.shortLabel?.(node));
  if (density !== "comfortable" && density !== "compact") {
    throw new TypeError(`Unknown timeline density ${JSON.stringify(density)}.`);
  }
  root.dataset.density = density;
  root.toggleAttribute("data-rotate", Boolean(options.rotateLabels));
  if (options.maxPlotHeight !== undefined && (!Number.isFinite(options.maxPlotHeight) || options.maxPlotHeight < 64)) {
    throw new RangeError("maxPlotHeight must be at least 64 CSS pixels.");
  }
  const nameCluster = clusterNamer<N>(options.presentationData, options.groupTitle);
  let milestoneCache: { nodes: unknown; ids: ReadonlySet<string> } | undefined;
  const milestones = () => {
    if (milestoneCache?.nodes !== timeline.nodes) {
      milestoneCache = { nodes: timeline.nodes, ids: milestoneIds(options.presentationData, timeline.nodes) };
    }
    return milestoneCache.ids;
  };
  const laneTitle = (lane: string) => {
    const title = options.laneTitle?.(lane);
    return typeof title === "string" && title.trim() ? title : undefined;
  };
  const toolbar = el(doc, "div", "gt-controls");
  const switchable = options.initialPresentation !== undefined;
  let presentation = options.initialPresentation ?? "calendar";
  let anchorId: string | undefined;
  const relationships = el(doc, "div", "gt-relationships");
  const picker = el(doc, "select");
  picker.setAttribute("aria-label", "Find an entry");
  const context = el(doc, "div", "gt-relationship-graph");
  const wires = svgEl(doc, "svg");
  wires.setAttribute("class", "gt-relationship-wires");
  wires.setAttribute("aria-hidden", "true");
  let wireEnds: {
    readonly card: HTMLElement;
    readonly label: HTMLElement;
    readonly incoming: boolean;
    readonly structural: boolean;
  }[] = [];
  const pickerLabel = el(doc, "label", "", "Find an entry ");
  pickerLabel.append(picker);
  relationships.append(pickerLabel, context);
  const range = el(doc, "output", "gt-range");
  range.setAttribute("aria-live", "off");
  const laneChip = timelineButton(doc, "", "Show all lanes");
  laneChip.classList.add("gt-lane-focus-chip");
  const laneChipLabel = el(doc, "span", "");
  const laneChipClose = el(doc, "span", "", "\u00d7");
  laneChipClose.setAttribute("aria-hidden", "true");
  laneChip.replaceChildren(laneChipLabel, laneChipClose);
  laneChip.hidden = true;
  const viewport = el(doc, "div", "gt-viewport");
  viewport.tabIndex = 0;
  viewport.setAttribute("role", "group");
  viewport.setAttribute("aria-label", "Timeline plot. Arrow keys pan, plus and minus zoom, Home fits.");
  const surface = el(doc, "div", "gt-surface");
  const svg = svgEl(doc, "svg");
  svg.setAttribute("aria-hidden", "true");
  const labels = el(doc, "div", "gt-labels");
  surface.append(svg, labels);
  viewport.append(surface);
  const motion = bindTimelineMotion(surface, win, motionSettings);
  const flipMarks = function* () {
    for (const mark of surface.querySelectorAll<HTMLElement>(
      ".gt-label[data-gt-action]:not(.gt-hit), .gt-phone-row[data-gt-action], [data-gt-motion-lane]",
    )) {
      yield [mark.dataset.gtAction ?? `lane:${mark.dataset.gtMotionLane}`, mark] as const;
    }
  };
  const changes = bindDataFlip(motionSettings, flipMarks, viewport, undefined, { deferStart: true });
  // M3 reuses the M4 keyed flip for the camera move between story steps, at orientation timing.
  const storyFlip = bindDataFlip(motionSettings, flipMarks, viewport, undefined,
    { deferStart: true, capability: "stories", duration: motionTiming.story });
  let storyStart: ReturnType<typeof storyFlip.capture>;
  let storyApplying = false;
  let storyFocus: readonly string[] | undefined;
  let storyHighlights: ReadonlySet<string> | undefined;
  let storyFades: Animation[] = [];
  const stopStory = () => {
    storyFlip.stop();
    for (const fade of storyFades) fade.cancel();
    storyFades = [];
  };
  let dataChanged = false;
  let levelChanged = false;
  let selectionChanged = false;
  let changeStart: ReturnType<typeof changes.capture>;
  // Sample the old marks before the change mutates the DOM, while layout is still clean.
  const markDataChange = () => {
    if (!dataChanged && presentation === "calendar") changeStart = changes.capture();
    dataChanged = true;
  };
  const stillGoing = bindStillGoing(svg, win, motionSettings);
  const glide = createGlide(win);
  const gliding = () => motionSettings.enabled("glide") && motionSettings.level() === "full";
  let dragDomain: TimeDomain | undefined;
  // The axis overlays the scrolling plot without scrolling with it, so dates stay visible across lanes.
  const axis = el(doc, "div", "gt-axis");
  axis.setAttribute("aria-hidden", "true");
  if (options.maxPlotHeight !== undefined) viewport.style.setProperty("--gt-named-max-height", `${options.maxPlotHeight}px`);
  let namedOptions = options.namedLineage;
  const named = bindNamedLineage<N, E>(viewport, surface, axis, signal, {
    read: () => view,
    visibleLanes: () => chosenLanes.length ? chosenLanes : timeline.lanes,
    focus: (lane, domain) => {
      if (options.laneFocus === false) return;
      returnLaneFocus = lane;
      const next = { ...view, focusedLane: lane, domain };
      named.reset();
      apply(next);
      viewport.scrollTo(0, 0);
    },
    zoomEra: domain => {
      apply({ ...view, domain });
      queue();
    },
    onPaint: () => {
      if (lists.isOpen()) refreshPaintedList();
    },
    select: (id, control) => {
      const selection = { kind: "node" as const, id };
      const key = actionKey("node", id);
      setOrigin(control, key);
      if (!sameSelection(view.selection, selection)) apply({ ...view, selection });
      else showSelection(false);
      if (!detailsEnabled && control.hasAttribute("data-gt-header-details")) {
        if (onScreenToggle.checked) {
          onScreenToggle.checked = false;
          markOnScreen();
        }
        lists.open();
        const entry = listControls.get(key);
        entry?.focus({ preventScroll: true });
        entry?.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
    },
    label: options.nodeLabel,
    shortLabel: node => options.presentationData?.shortLabel?.(node),
    laneTitle: lane => laneTitle(lane),
    phrase: edge => options.presentationData?.relationshipPhrase?.(edge),
    edgeName: edge => options.edgeLabel?.(edge),
    edgeType: edge => options.edgeTypeLabel?.(edge),
    eras: options.presentationData?.eras,
    landmarks: options.presentationData?.headlineRelationships,
  });
  if (namedOptions && presentation === "calendar") {
    named.configure(namedOptions);
    named.index(timeline);
  }
  const namedExtent = () => named.navigationExtent(
    (view.focusedLane === undefined ? undefined : named.extent(view.focusedLane)) ?? extent());
  const relationshipMarker = el(doc, "span", "gt-relationship-marker");
  relationshipMarker.setAttribute("aria-hidden", "true");
  relationshipMarker.hidden = true;
  const relationshipGuide = el(doc, "div", "gt-relationship-guide");
  relationshipGuide.setAttribute("aria-hidden", "true");
  const plotFrame = el(doc, "div", "gt-frame");
  plotFrame.append(viewport, axis, relationshipGuide, relationshipMarker);
  const calendarHelp = el(doc, "div", "gt-calendar-help");
  const stubs = el(doc, "div", "gt-stubs");
  const selectionStatus = el(doc, "span", "gt-selection-status");
  selectionStatus.dataset.gtSelectionStatus = "";
  selectionStatus.setAttribute("role", "status");
  selectionStatus.setAttribute("aria-live", "polite");
  const detailsEnabled = options.inspector !== false;
  let detailOrigin: HTMLElement | undefined;
  let detailOriginSelection: string | undefined;
  let revealedOrigin: HTMLElement | undefined;
  let aggregateKey: string | undefined;
  let listSelection: string | undefined;
  // One header row holds the view controls, header buttons and range; nothing renders below the frame.
  const header = el(doc, "div", "gt-header");
  const headerActions = el(doc, "div", "gt-header-actions");
  headerActions.append(laneChip);
  header.append(toolbar, headerActions, range);
  const calendar = el(doc, "div", "gt-calendar");
  calendar.append(header, plotFrame);
  const listRoot = options.relationshipListHost ? el(doc, "div", "graphiti-timeline gt-external-list") : undefined;
  if (listRoot) {
    listRoot.dataset.theme = theme;
    listRoot.hidden = true;
    options.relationshipListHost!.append(listRoot);
  }
  const lists = bindListsPanel(win, {
    root, header: headerActions, ...(listRoot ? { external: listRoot } : {}),
    visuallyHidden: options.headerButtons?.lists === false, signal,
    canEscape: () => inspector.hidden && preview.hidden,
    onToggle: (open) => {
      if (listRoot) listRoot.hidden = !open || calendar.hidden;
      if (open) refreshPaintedList();
      else renderRelationshipIndex();
      if (!inspector.hidden) {
        lists.position();
        positionDetails();
      }
    },
  });
  lists.key.append(calendarHelp, named.eraList);
  lists.index.append(stubs);
  const measure = el(doc, "div", "gt-measure");
  measure.setAttribute("aria-hidden", "true");
  const {
    inspector, active, focusedKey, findButton, focusControl, getView: clone,
    action, closeDetails, openDetails, setOrigin: rememberOrigin, labelOf, edgeType, phrase, mergerWording,
    edgeNarrative, edgeTitle, edgeName, edgeButton, node: nodeById, list, incident, setPressed, showSelection: renderSelection,
    replaceModel,
  } = bindTimelineSelection(root, model, options, () => view, {
    fallbackFocus: () => presentation === "relationships" ? picker : viewport,
    findOrigin: (key, origin): HTMLElement | undefined =>
      (origin.dataset.gtListKey ? listControl(origin.dataset.gtListKey) : undefined) ??
      (key ? presentation === "relationships" ? relationshipControl(key, origin) : findPlotControl(key) : undefined),
    detailsEnabled,
    positionDetails,
    mergerWording: (edge, supplied) => namedOptions && presentation === "calendar"
      ? namedMergerWording(edge, supplied || options.edgeTypeLabel?.(edge.record)?.trim() || "")
      : undefined,
    revealLabel: "Reveal on timeline",
    canRevealEdge: (edge): boolean => Boolean(edgeDateBounds(edge.id) ?? edgeBounds(edge)),
    beforeDetails: () => {
      if (switchable) renderRelationships();
      refreshStory();
    },
    related: ({ id }) => presentation === "calendar" && !story?.edges.has(id),
    story: (): readonly Node[] => storyPanel(),
  });
  const switchButton = button(doc);
  switchButton.className = "gt-presentation-switch";
  const switchIcon = svgEl(doc, "svg");
  switchIcon.setAttribute("viewBox", "0 0 24 24");
  switchIcon.setAttribute("aria-hidden", "true");
  switchIcon.setAttribute("fill", "none");
  switchIcon.setAttribute("stroke", "currentColor");
  switchIcon.setAttribute("stroke-width", "1.5");
  const switchPath = svgEl(doc, "path");
  switchIcon.append(switchPath);
  switchButton.append(switchIcon);
  if (switchable) root.append(switchButton, relationships);
  root.append(calendar);
  inspector.classList.add("gt-selection-card");
  if (typeof inspector.showPopover === "function") inspector.setAttribute("popover", "manual");
  inspector.setAttribute("role", "region");
  inspector.setAttribute("aria-label", "Timeline selection details");
  if (detailsEnabled) root.append(inspector);
  root.append(measure, selectionStatus);

  let revealedEdgeDate: string | undefined;
  function setOrigin(control: HTMLElement | undefined, selectionKey?: string) {
    detailOrigin = control;
    detailOriginSelection = selectionKey;
    revealedOrigin = undefined;
    revealedEdgeDate = undefined;
    relationshipMarker.hidden = true;
    rememberOrigin(control);
  }
  function positionDetails() {
    if (!win || inspector.hidden || !inspector.isConnected) return;
    if (inspector.hasAttribute("popover") && !inspector.matches(":popover-open")) inspector.showPopover();
    const key = detailOrigin?.dataset.gtAction ?? (view.selection && actionKey(view.selection.kind, view.selection.id));
    const chart = presentation === "relationships" ? context : surface;
    const trigger = presentation === "calendar" && revealedOrigin?.isConnected ? revealedOrigin :
      detailOrigin?.isConnected && chart.contains(detailOrigin) ? detailOrigin : key ?
        presentation === "relationships" ? relationshipControl(key, detailOrigin) : findButton(chart, key) : undefined;
    const frame = (presentation === "relationships" ? picker : viewport).getBoundingClientRect();
    const origin = detailOrigin?.isConnected ? detailOrigin :
      detailOrigin?.dataset.gtListKey ? listControl(detailOrigin.dataset.gtListKey) : undefined;
    const anchor = visibleTriggerBounds(trigger) ?? visibleTriggerBounds(origin);
    positionSelectionCard(inspector, anchor ?? frame, Boolean(anchor));
  }
  function visibleTriggerBounds(trigger?: HTMLElement) {
    if (!trigger?.isConnected) return undefined;
    const rect = trigger.getBoundingClientRect();
    const plot = surface.contains(trigger) ? visiblePlotBounds() : rect;
    return clippedBounds(trigger, {
      left: Math.max(rect.left, plot.left), top: Math.max(rect.top, plot.top),
      right: Math.min(rect.right, plot.right), bottom: Math.min(rect.bottom, plot.bottom),
    });
  }
  function clippedBounds(element: HTMLElement, bounds: Pick<DOMRect, "left" | "top" | "right" | "bottom">) {
    if (!win) return undefined;
    let left = Math.max(0, bounds.left), top = Math.max(0, bounds.top);
    let right = Math.min(doc.documentElement.clientWidth, bounds.right), bottom = Math.min(win.innerHeight, bounds.bottom);
    for (let node: HTMLElement | null = element; node && right > left && bottom > top;) {
      const tree = node.getRootNode();
      node = node.parentElement ?? (tree instanceof ShadowRoot && tree.host instanceof HTMLElement ? tree.host : null);
      if (!node || node === doc.documentElement || node === doc.body) continue;
      const { overflowX, overflowY } = win.getComputedStyle(node);
      if (overflowX === "visible" && overflowY === "visible") continue;
      const box = visualClientBox(node);
      if (overflowX !== "visible") {
        left = Math.max(left, box.left);
        right = Math.min(right, box.right);
      }
      if (overflowY !== "visible") {
        top = Math.max(top, box.top);
        bottom = Math.min(bottom, box.bottom);
      }
    }
    return right > left && bottom > top ? new DOMRect(left, top, right - left, bottom - top) : undefined;
  }
  function visibleAnchor(rect: DOMRect) {
    return !!win && rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < win.innerHeight &&
      rect.right > 0 && rect.left < doc.documentElement.clientWidth;
  }
  function positionSelectionCard(card: HTMLElement, anchor: DOMRect, anchored: boolean) {
    if (!win) return;
    const gap = 8;
    const minX = gap, minY = gap;
    const maxX = doc.documentElement.clientWidth - gap, maxY = win.innerHeight - gap;
    card.style.maxHeight = "";
    card.style.removeProperty("--gt-sheet-bottom");
    anchored &&= visibleAnchor(anchor);
    const above = anchor.top - minY - gap, below = maxY - anchor.bottom - gap;
    // The floating Key and lists panel stays usable beside the card: the card never covers its controls.
    const listsBox = !listRoot && lists.isOpen() ? lists.panel.getBoundingClientRect() : undefined;
    const obstacle = listsBox && listsBox.width > 0 && listsBox.height > 0 ? listsBox : undefined;
    if (win.innerWidth < 600) {
      if (obstacle) {
        // Both are bottom sheets here; the stylesheet shortens the lists sheet and the card stacks above it.
        card.style.setProperty("--gt-sheet-bottom", `${Math.max(0, win.innerHeight - obstacle.top) + gap}px`);
        card.style.maxHeight = `min(50dvh, ${Math.max(1, obstacle.top - 2 * gap)}px)`;
        return;
      }
      if (!anchored) return;
      const useAbove = below < 104 && above > below;
      if (useAbove) card.style.setProperty("--gt-sheet-bottom", `${win.innerHeight - anchor.top + gap}px`);
      card.style.maxHeight = `min(50dvh, ${Math.max(1, useAbove ? above : below)}px)`;
      return;
    }
    const width = card.offsetWidth;
    const fits = (x: number) => x >= minX && x + width <= maxX;
    const clampY = (y: number, height: number) => Math.max(minY, Math.min(maxY - height, y));
    const clear = (x: number, y: number, height: number) => !obstacle || x >= obstacle.right + gap ||
      x + width <= obstacle.left - gap || y >= obstacle.bottom + gap || y + height <= obstacle.top - gap;
    const besideObstacle = obstacle ? [obstacle.right + gap, obstacle.left - width - gap] : [];
    const natural = card.offsetHeight;
    const side = anchored ? [anchor.right + gap, anchor.left - width - gap, ...besideObstacle]
      .find((x) => fits(x) && clear(x, clampY(anchor.top, natural), natural)) : undefined;
    const useAbove = anchored && side === undefined && card.offsetHeight > below && above > below;
    if (anchored && side === undefined) {
      card.style.maxHeight = `min(50dvh, 28rem, ${Math.max(1, useAbove ? above : below)}px)`;
    }
    const height = card.offsetHeight;
    const y = clampY(side !== undefined ? anchor.top : useAbove ? anchor.top - height - gap : anchor.bottom + gap, height);
    let x = Math.max(minX, Math.min(maxX - width, side ?? anchor.left));
    if (!clear(x, y, height)) x = besideObstacle.find((candidate) => fits(candidate) && clear(candidate, y, height)) ?? x;
    card.style.left = `${x}px`;
    card.style.top = `${y}px`;
  }
  function showSelection(focus: boolean) {
    if (!detailsEnabled && inspector.isConnected) {
      closeDetails(false);
      inspector.remove();
    }
    clearAggregate();
    announceViewSelection();
    syncListSelection();
    renderSelection(focus);
  }
  function syncListSelection() {
    const { selection } = view;
    const listKey = selection && (selection.kind === "node" || selection.kind === "edge")
      ? actionKey(selection.kind, selection.id) : undefined;
    if (listSelection && listSelection !== listKey) listControls.get(listSelection)?.setAttribute("aria-pressed", "false");
    if (listKey) listControls.get(listKey)?.setAttribute("aria-pressed", "true");
    listSelection = listKey;
  }
  let announcedKey: string | null | undefined;
  function announceSelection(key: string | null, label: string) {
    const message = label ? `Selected: ${label}` : "";
    if (announcedKey !== key || selectionStatus.textContent !== message) {
      selectionStatus.textContent = message;
      announcedKey = key;
    }
  }
  function announceViewSelection() {
    const { selection } = view;
    const node = selection?.kind === "node" ? nodeById(selection.id) : undefined;
    const edge = selection?.kind === "edge" ? timeline.edges.find(({ record }) => record.id === selection.id) : undefined;
    announceSelection(selection ? actionKey(selection.kind, selection.id) : null,
      node ? `${labelOf(node.record.id)}. ${spokenPlacement(node.placement)}` :
      edge ? `${edgeName(edge.record)}. ${spokenPlacement(edge.placement)}` : "");
  }
  function clearAggregate() {
    if (!aggregateKey) return;
    const control = findButton(surface, aggregateKey);
    aggregateKey = undefined;
    syncLifespanFeedback();
    control?.removeAttribute("aria-pressed");
    if (control && isPhoneRow(control)) control.setAttribute("aria-keyshortcuts", "ArrowDown");
    else control?.removeAttribute("aria-keyshortcuts");
    announceViewSelection();
  }

  let layout: Layout<N, E> | undefined;
  // The layout of the drawn controls; a data update clears `layout` for regrouping, but these stay until replaced.
  let paintedLayout: Layout<N, E> | undefined;
  // The mounted plot's mark geometry and its relationship-only repaint, for selections that keep every mark.
  let paintedPlot: { signature: string; redraw: RelationshipRedraw<N, E> | undefined;
    highlightLifespan: (preview?: string, selected?: string) => void } | undefined;
  let paintLifespanPan: ((offset: number) => void) | undefined;
  const detailBundles = new Map<string, { edges: Timeline<N, E>["edges"]; type: string; title: string }>();
  type RevealIntent = { selection: Selection; focus: boolean; activation?: {
    focusDetails: boolean; previousLevel: TimelineLevel | undefined; suppressDetails?: boolean;
  } };
  let pendingReveal: RevealIntent | undefined;
  let wireEndpoint: string | undefined;
  // Derived from the selection: a selected node anchors its story; a selected story edge keeps it.
  let story: TimelineStory<E> | undefined;
  // The story of the painted plot; a selection can swap it under retained marks, so plot controls read it here.
  let plotStory: TimelineStory<E> | undefined;
  let size: LabelSize = { width: 1, height: 1 };
  let paintLaneContinuations: ((scroll: number, fromScroll?: boolean) => void) | undefined;
  let panVisibility: ((offset: number, moving: boolean, readWindow?: boolean) => void) | undefined;
  let refreshSelectedPlot: (() => void) | undefined;
  let updateEndpointVisibility: (() => void) | undefined;
  let frame: number | null = null;
  let paintedFrame: MotionFrame | undefined;
  let paintedViewport: LabelSize | undefined;
  const viewportSize = () => ({ width: viewport.clientWidth, height: viewport.clientHeight });
  let crossGutter: {
    outer: LabelSize; view: TimelineView; timeline: Timeline<N, E>; lanes: string[];
    short: number; full: number; pinned: boolean;
  } | undefined;
  let recheckCrossGutter = false;
  let crossScroll = 0;
  let zoomInput: ZoomInput = "step";
  type LaneAnchor = { lane: string; fraction: number };
  let laneZoomAnchor: { domain: TimeDomain; point: LaneAnchor; cross: number } | undefined;
  let zoomAnchor: { domain: TimeDomain; vertical: boolean; pixel: number; date: number;
    length: number; origin: number; input: ZoomInput } | undefined;
  const clientOrigin = (vertical: boolean) => {
    const box = viewport.getBoundingClientRect();
    return vertical ? box.top + viewport.clientTop : box.left + viewport.clientLeft;
  };
  let pinching = false;
  let foldedFocus: { key: string; control: HTMLElement } | undefined;
  let destroyed = false;
  const plotMarks = () => {
    const marks: TraceMark[] = [];
    for (const element of surface.querySelectorAll<HTMLElement | SVGElement>("[data-gt-mark], [data-gt-action], [data-route-ids]")) {
      const paths = element.dataset.routeIds === undefined ? undefined : element.matches("path")
        ? [element as SVGPathElement] : Array.from(element.querySelectorAll<SVGPathElement>("path.gt-route:not(.gt-route-arrow, .gt-route-continuation)"));
      const action = parseActionKey(element.dataset.gtMark ?? element.dataset.gtAction ??
        (element.dataset.routeIds === undefined ? undefined : `["route",${element.dataset.routeIds}]`));
      if (!action) continue;
      const ids = "members" in action ? action.members : [action.id];
      if (action.kind === "node" || action.kind === "group") marks.push({ element, kind: "node", ids });
      if (action.kind === "edge" || action.kind === "route") marks.push({ element, kind: "edge", ids, ...(paths && { paths }) });
    }
    return marks;
  };
  const trace = bindLineageTrace(root, motionSettings,
    () => presentation === "calendar" && view.selection?.kind === "node" ? view.selection.id : undefined,
    () => {
      const starts = new Map(timeline.nodes.map(({ record, bounds }) => [record.id, bounds?.start ?? Infinity]));
      return timeline.edges.flatMap(({ record, structural, placement }) => {
        const tentative = isTentativeLink(record.kind);
        const start = startDay(placement);
        return structural || tentative ? [{ ...record, tentative,
          order: start === Infinity ? starts.get(record.target) ?? Infinity : start }] : [];
      });
    }, plotMarks, win);
  const measured = new Map<string, LabelSize>();
  // Counts measurement cache resets; a retained layout is reusable only within one epoch.
  let measureEpoch = 0;
  const clearMeasured = () => {
    measured.clear();
    measureEpoch++;
  };
  const findPlotControl = (key: string) => findButton(surface, key);
  const extent = () => timeline.extent ?? view.domain;
  const playback = bindTimelinePlayback(win, root, {
    header: headerActions, before: lists.button, button: options.headerButtons?.play !== false,
    frame: plotFrame, viewport, steps: (section) => lists.steps(section), fallbackFocus: () => viewport,
  }, surface, svg, motionSettings,
    edgeName, options.nodeLabel, () => { motion.stop(); entrance.cancel(); });
  const span = () => view.domain.end - view.domain.start;
  const length = () => view.orientation === "vertical" ? size.height : size.width;
  let notificationRevision = 0;
  const notify = (settledFrom?: TimelineLevel) => {
    const revision = ++notificationRevision;
    const previousLevel = level;
    const snapshot = clone();
    level = timelineLevel(snapshot.domain, previousLevel);
    root.dataset.level = level;
    if (level !== previousLevel) levelChanged = true;
    const activation = pendingReveal?.activation;
    if (activation) {
      activation.previousLevel ??= previousLevel;
      return;
    }
    if (level !== (settledFrom ?? previousLevel)) {
      options.onLevelChange?.({ previousLevel: settledFrom ?? previousLevel, level, domain: { ...snapshot.domain } });
    }
    if (revision === notificationRevision) options.onViewChange?.(snapshot);
  };
  let paintVersion = 0;
  let prepared: BegunPaint | undefined;
  const early = new win.MessageChannel();
  let earlyPending = false;
  const postEarly = () => {
    earlyPending = true;
    early.port2.postMessage(null);
  };
  early.port1.onmessage = () => {
    earlyPending = false;
    prepareEarly();
  };
  // Prepare a step zoom while its input is handled; preparation only reads layout and plans the paint. Chromium
  // holds posted tasks for a frame after discrete input (a click, or releasing Ctrl after Ctrl+wheel), so a queued
  // preparation would leave only the render for the following frame. Later input before the frame keeps the
  // queued preparation, so a burst prepares once.
  const prepareStepZoom = () => {
    if (earlyPending && !prepared && frame !== null && verticalStepZoom()) prepareEarly();
  };
  const earlyRender = new win.MessageChannel();
  earlyRender.port1.onmessage = () => renderAhead();
  let renderPending = false;
  // Lane focus changes restore relationship stubs and scroll in the same paint; a selection restores its routes.
  let paintedLaneFocus: string | undefined;
  // A button step or a discrete Ctrl+wheel notch; a pinch keeps painting in its frame.
  const verticalStepZoom = () => presentation === "calendar" && view.orientation === "vertical" &&
    !namedOptions &&
    zoomInput !== "pinch" && paintedFrame !== undefined && !view.selection &&
    paintedFrame.orientation === view.orientation && view.focusedLane === paintedLaneFocus &&
    Math.abs(span() - (paintedFrame.domain.end - paintedFrame.domain.start)) > 0.01;
  const paintFrame = () => {
    // Wait only for work already posted; a step zoom with no queued preparation paints in this frame.
    if (renderPending || earlyPending && prepared?.version !== paintVersion && verticalStepZoom()) {
      frame = win.requestAnimationFrame(paintFrame);
      return;
    }
    frame = null;
    painting = true;
    try {
      paint();
    } finally {
      painting = false;
    }
  };
  const queue = () => {
    paintVersion++;
    if (destroyed) return;
    if (frame !== null) {
      // A step zoom before the frame (after any earlier request) prepares the latest view in its own task.
      if (!earlyPending && verticalStepZoom()) postEarly();
      return;
    }
    frame = win.requestAnimationFrame(paintFrame);
    if (!namedOptions || presentation !== "calendar") postEarly();
  };
  // Named lineage tracks are sized from the viewport, so its scroll extent depends on the cross size. A host can
  // restyle its container right after a synchronous paint, such as at mount; repaint before that task ends
  // rather than one ResizeObserver frame later, when readers may already have measured a stale extent.
  let namedSizeCheck = false;
  const settleNamedSize = () => {
    namedSizeCheck = false;
    if (destroyed || painting || !namedOptions || presentation !== "calendar") return;
    const size = viewportSize();
    if (size.width === paintedViewport?.width && size.height === paintedViewport.height) return;
    paintVersion++;
    if (frame !== null) win.cancelAnimationFrame(frame);
    // The correction itself queues no check, so a further change is left to the ResizeObserver.
    namedSizeCheck = true;
    try {
      paintFrame();
    } finally {
      namedSizeCheck = false;
    }
  };
  const settleListActivation = () => {
    // Let newer input in the same dispatch win, without making hosts wait for an animation frame.
    // An extra pass accounts for a scrollbar or wrapped legend changing the time-axis length.
    for (let pass = 0; pass < 2 && !destroyed && frame !== null && pendingReveal?.activation; pass++) {
      win.cancelAnimationFrame(frame);
      renderPending = false;
      paintFrame();
    }
  };
  const capturable = () => !panned && !pendingReveal?.activation && !playback.active() &&
    presentation === "calendar" && paintedFrame !== undefined &&
    (paintedFrame.domain.start !== view.domain.start || paintedFrame.domain.end !== view.domain.end);
  // Snapshot the painted frame when the change is requested, so the next paint task only writes.
  let pendingCapture: { frame: MotionFrame; to: TimelineLevel; source: ReturnType<typeof motion.capture> } | undefined;
  let painting = false;
  let laneScroll: { left: number; top: number } | undefined;
  let restoreLaneScroll = false;
  const fitAtMount = view.domain.start === (timeline.extent ?? emptyDomain).start &&
    view.domain.end === (timeline.extent ?? emptyDomain).end;
  let revealStartLanes = !view.selection && view.focusedLane === undefined &&
    (Boolean(options.initialView?.domain) || milestones().size > 0);
  let returnLaneFocus: string | undefined;
  const syncLaneChip = () => {
    const lane = view.focusedLane;
    laneChip.hidden = lane === undefined;
    if (lane !== undefined) {
      laneChipLabel.textContent = `Showing ${laneTitle(lane) ?? lane} only`;
      laneChip.setAttribute("aria-label", `${laneChipLabel.textContent}. Show all lanes`);
    }
  };
  const changeLaneFocus = (next: TimelineView) => {
    if (view.focusedLane === next.focusedLane) return;
    markDataChange();
    if (view.focusedLane === undefined && !restoreLaneScroll) {
      laneScroll = { left: viewport.scrollLeft, top: viewport.scrollTop };
    }
    restoreLaneScroll = next.focusedLane === undefined;
  };
  const apply = (next: TimelineView, restoreFocus = false, input: ZoomInput = "step",
    intent?: TimeDomain | RevealIntent) => {
    // A new range replaces a coasting pan instead of fighting it; a selection or orientation
    // change keeps the range the glide has reached.
    if (next.domain.start === view.domain.start && next.domain.end === view.domain.end && haltGlide()) {
      next = { ...next, domain: view.domain };
    } else dropGlide();
    const unchanged = next.orientation === view.orientation && next.domain.start === view.domain.start &&
        next.domain.end === view.domain.end && sameSelection(next.selection, view.selection) &&
        next.focusedLane === view.focusedLane;
    if (unchanged && !intent) return;
    restoreDomain = intent && "start" in intent ? intent : undefined;
    pendingReveal = intent && "selection" in intent ? intent : undefined;
    revealStartLanes = false;
    if (intent) queue();
    if (unchanged) return;
    const changedLane = view.focusedLane !== next.focusedLane;
    if (changedLane) changeLaneFocus(next);
    entrance.cancel();
    pendingEntrance = false;
    playback.handle.pause();
    const changedOrientation = next.orientation !== view.orientation;
    const changedSelection = !sameSelection(next.selection, view.selection);
    if (changedOrientation || changedSelection || panned || (timelineLevel(next.domain, level) === level && input !== "step")) {
      changes.stop();
    }
    if (!storyApplying) stopStory();
    trace.stop();
    if (next.domain.start !== view.domain.start || next.domain.end !== view.domain.end) zoomInput = input;
    if (next.selection?.kind !== "node" || next.selection.id !== wireEndpoint) wireEndpoint = undefined;
    view = next;
    if (changedLane) syncLaneChip();
    if (changedOrientation) {
      gestures.clear();
      viewport.scrollTo(0, 0);
      clearMeasured();
    }
    if (changedSelection) {
      selectionChanged = true;
      const focus = restoreFocus || inspector.contains(active());
      if (pendingReveal?.activation) {
        pendingReveal.activation.focusDetails = focus;
        refreshStory();
      } else showSelection(focus);
    }
    queue();
    notify();
    if (!storyStart && !pendingCapture && !painting && capturable()) {
      pendingCapture = { frame: paintedFrame!, to: level, source: motion.capture(paintedFrame!, level) };
    }
  };
  const toggleLaneFocus = (lane: string) => {
    const { focusedLane, ...rest } = view;
    returnLaneFocus = lane;
    if (namedOptions && presentation === "calendar") {
      if (focusedLane === lane) {
        named.reset();
        apply({ ...rest, domain: extent() });
      } else {
        named.reset();
        apply({ ...rest, focusedLane: lane, domain: named.extent(lane) ?? extent() });
      }
      return;
    }
    apply(focusedLane === lane ? rest : { ...rest, focusedLane: lane });
  };
  const exitLaneFocus = () => {
    if (view.focusedLane !== undefined) toggleLaneFocus(view.focusedLane);
  };
  laneChip.addEventListener("click", exitLaneFocus, { signal });
  syncLaneChip();
  const laneHeading = (lane: string, title: string, phone = false) => {
    const heading = options.laneFocus === false ? el(doc, "h3", "", title) :
      timelineButton(doc, title, `Show only ${title}`);
    heading.className = phone ? "gt-phone-title" : "gt-lane-title";
    if (heading instanceof HTMLButtonElement) {
      heading.dataset.gtLaneFocus = lane;
      heading.setAttribute("aria-pressed", String(view.focusedLane === lane));
      heading.addEventListener("click", () => toggleLaneFocus(lane));
    }
    return heading;
  };
  const routeType = ({ edges, kind }: TimelineRoute<E>) => {
    const types = new Set(edges.map(({ record }) => edgeType(record)));
    return types.size === 1 ? edgeType(edges[0]!.record) : kindLabel(kind);
  };
  const routeCaption = (route: TimelineRoute<E>) => {
    const records = route.edges.map(({ record }) => record);
    const first = records[0]!;
    if (records.length === 1) return edgeTitle(first);
    const types = [...new Set(records.map(edgeType))].join(", ");
    const summary = options.edgeGroupTitle?.(records)?.trim() ||
      `${labelOf(first.source)} → ${labelOf(first.target)} + ${records.length - 1} more · ${types}`;
    return `${summary} · ${describeDateRange(route.edges)}`;
  };
  const routeName = (route: TimelineRoute<E>) => {
    const endpoint = (ref: TimelineRoute<E>["from"]) => {
      if (ref.kind === "node") return labelOf(ref.id);
      const entry = layout?.groups.find(({ mark }) => mark.entry.kind === "group" && mark.entry.id === ref.id)?.mark.entry;
      return entry?.kind === "group" ? entry.title : "Group";
    };
    const edge = route.edges[0]!;
    if (route.edges.length === 1) return `Relationship: ${edgeName(edge.record)}${
      edge.placement.kind === "unplaced" ? "" : `. ${spokenPlacement(edge.placement)}`}`;
    return `${route.edges.length} ${routeType(route)} relationships: ${endpoint(route.from)} \u2192 ${endpoint(route.to)}`;
  };
  const edgeBounds = (edge: E) => {
    const a = nodeById(edge.source)?.bounds;
    const b = nodeById(edge.target)?.bounds;
    return a && b ? { start: Math.min(a.start, b.start), end: Math.max(a.end, b.end) } : null;
  };
  const edgeDateBounds = (id: string) => {
    const placement = timeline.edges.find(({ record }) => record.id === id)?.placement;
    if (placement?.kind === "uncertain") return {
      start: placement.window.firstDay, end: placement.window.afterLastDay,
    };
    const date = placement?.kind === "point" ? placement.date : placement?.kind === "interval" ? placement.start : undefined;
    return date && { start: date.firstDay, end: date.afterLastDay };
  };
  const memberButton = ({ record, placement }: TimelineNode<N>) =>
    action("node", record.id, `${options.nodeLabel(record)}. ${spokenPlacement(placement)}`,
      `${options.nodeLabel(record)}. ${describePlacement(placement)}`);
  const isPhoneRow = (trigger: HTMLButtonElement) => trigger.classList.contains("gt-phone-row");
  const syncLifespanFeedback = (preview?: string) => paintedPlot?.highlightLifespan(preview, aggregateKey ??
    (view.selection ? actionKey(view.selection.kind, view.selection.id) : undefined));
  const previewController = bindTimelinePreview(root, [surface], signal, motionSettings, {
    active, memberButton, edgeButton, nodeLabel: labelOf,
    citations: options,
    useNaturalTabOrder: isPhoneRow,
    previewOnHover: (trigger) => inspector.hidden || !isPhoneRow(trigger),
    endpointButton: (id) => action("node", id, labelOf(id)),
    edgePhrase: edgeTitle,
    positionSelection: (card, trigger) => {
      const anchor = visibleTriggerBounds(trigger);
      positionSelectionCard(card, anchor ?? trigger.getBoundingClientRect(), Boolean(anchor));
    },
    onSelectionDismiss: clearAggregate,
    onPreviewChange: syncLifespanFeedback,
    ...(detailsEnabled ? { openGroup: (trigger: HTMLButtonElement) => trigger.click() } : {}),
    zoomTo: (bounds) => apply({ ...view, domain: clampDomain(bounds, extent()).domain }),
    resolve(key, target) {
      const action = parseActionKey(key);
      if (!action) return undefined;
      const { kind, id } = action;
      if (kind === "group") {
        const group = paintedLayout?.groups.find(({ mark }) => mark.entry.kind === "group" && mark.entry.id === id)?.mark.entry;
        if (group?.kind === "group") return { kind, group };
      } else if (kind === "route") {
        const detail = detailBundles.get(id);
        if (detail) return { kind, ...detail };
        const route = paintedLayout?.routes.find(({ edges }) => JSON.stringify(edges.map(({ record }) => record.id)) === id);
        if (route) {
          const first = route.edges[0]!.record;
          const relation = phrase(first);
          const sameSourceAndPhrase = relation && route.edges.every(({ record }) =>
            record.source === first.source && phrase(record) === relation);
          return { kind, edges: route.edges, type: routeType(route), title: sameSourceAndPhrase ?
            `${labelOf(first.source)} ${relation} \u2026` : `${labelOf(first.source)} \u2192 ${labelOf(first.target)}${
              route.edges.length > 1 ? " \u2026" : ""}` };
        }
      } else if (kind === "node") {
        const member = nodeById(id);
        if (member && target.matches(".gt-dated-card, .gt-lifespan-name")) {
          return { kind: "lifespan", title: labelOf(id), member, edges: incident(id) };
        }
        return { kind, title: labelOf(id), edges: incident(id) };
      } else if (kind === "edge" && target.classList.contains("gt-edge-label")) {
        const edge = timeline.edges.find(({ record }) => record.id === id);
        if (edge) return { kind: "route", title: target.title, edges: [edge] };
      }
      return undefined;
    },
  });
  const { element: preview, dismiss, show: showPreview } = previewController;
  const feedback = edgeFeedback(root, motionSettings, (source) =>
    source instanceof Element && root.contains(source)
      ? source.closest<HTMLElement>("[data-gt-action]")?.dataset.gtAction : undefined,
  (key) => {
    const action = parseActionKey(key);
    if (!action || action.kind === "event") return [];
    const group = action.kind === "group" ? paintedLayout?.groups.find(({ mark }) =>
      mark.entry.kind === "group" && mark.entry.id === action.id)?.mark.entry : undefined;
    const members = action.kind === "group"
      ? action.members ?? (group?.kind === "group" ? group.members.map(({ record }) => record.id) : []) : [];
    const ids = new Set(action.kind === "node" ? incident(action.id).map(({ record }) => record.id)
      : action.kind === "edge" ? [action.id]
      : action.kind === "route" ? (action.members ?? detailBundles.get(action.id)?.edges.map(({ record }) => record.id) ?? [])
      : members.flatMap((id) => incident(id).map(({ record }) => record.id)));
    return [...surface.querySelectorAll<SVGElement>("[data-route-ids]")].map((wire) =>
      [wire, (JSON.parse(wire.dataset.routeIds!) as string[]).some((id) => ids.has(id))] as const);
  });
  root.insertBefore(preview, detailsEnabled ? inspector : measure);
  const storyPhrase = (edge: E) => mergerWording(edge)?.phrase ?? edgeTitle(edge);
  const refreshStory = () => {
    const selection = view.selection;
    if (!options.presentationData || presentation !== "calendar" || !selection) story = undefined;
    else if (selection.kind === "node") story = selectedStory(timeline, selection.id, storyPhrase);
    else if (story?.edges.has(selection.id)) story = selectedStory(timeline, story.anchor, storyPhrase);
    else story = undefined;
  };
  const storyPanel = () => story ? storySentences(story, {
    label: labelOf, element: (tag, className, text) => el(doc, tag, className, text),
    edgeCitations: options.edgeCitations,
    edgeControl: ({ record, placement }, text) =>
      action("edge", record.id, `${edgeName(record)} \u00b7 ${spokenPlacement(placement)}`, text),
  }) : [];
  const fit = () => {
    cancelCameraInput();
    if (namedOptions) {
      named.reset();
      apply({ ...view, domain: namedExtent() });
      queue();
      return;
    }
    apply({ ...view, domain: resetTimelineView(timeline, emptyDomain, view.orientation).domain });
  };
  const reveal = (selection: Selection, focus = false, preferDate = false, activateFromList = false) => {
    cancelCameraInput();
    let next: TimelineView;
    let revealed: boolean;
    if (selection.kind === "edge") {
      const edge = timeline.graph.edge(selection.id);
      if (!edge) throw new RangeError(`Unknown timeline edge ${JSON.stringify(selection.id)}.`);
      const date = preferDate ? edgeDateBounds(edge.id) : undefined;
      if (date) revealedEdgeDate = edge.id;
      const bounds = date ?? edgeBounds(edge);
      revealed = bounds !== null;
      next = { ...view, selection, domain: bounds ? revealDomain(view.domain, bounds, extent()).domain : view.domain };
    } else {
      const result = revealTimelineSelection(timeline, view, selection);
      ({ view: next, revealed } = result);
      if (revealed && presentation === "calendar" && paintedLayout && paintedFrame) {
        const domain = cardDomain(paintedLayout, selection.id, paintedFrame.length, view.orientation === "vertical");
        if (domain) next = { ...next, domain };
      }
    }
    const nodeId = selection.kind === "node" ? selection.id : timeline.graph.edge(selection.id)?.source;
    if (next.focusedLane !== undefined && nodeId !== undefined && nodeById(nodeId)?.lane !== next.focusedLane) {
      const { focusedLane: _hidden, ...rest } = next;
      next = rest;
    }
    const intent: RevealIntent | undefined = revealed && (presentation === "calendar" || focus) ? { selection, focus } : undefined;
    if (activateFromList && intent && presentation === "calendar") {
      intent.activation = { focusDetails: false, previousLevel: pendingReveal?.activation?.previousLevel };
      motion.stop();
    } else if (activateFromList && sameSelection(view.selection, selection)) showSelection(false);
    apply(next, false, "step", intent);
    if (intent?.activation) queueMicrotask(settleListActivation);
    return revealed;
  };
  // Relative steps start from where a running glide is now, not from where it began.
  const zoom = (factor: number) => {
    if (namedOptions && presentation === "calendar") {
      const previous = factor < 1 ? named.returnFromEra(view.domain) : undefined;
      if (previous) {
        apply({ ...view, domain: previous });
        queue();
        return;
      }
      zoomNamed(view.domain, .5, factor);
      return;
    }
    haltGlide();
    const along = length() / 2;
    const cross = (view.orientation === "vertical" ? viewport.clientWidth : viewport.clientHeight) / 2;
    moveDomain(view.domain, along, along, factor, length(), "step", laneAnchorAt(cross), cross);
    prepareStepZoom();
  };
  const pan = (fraction: number) => {
    if (namedOptions && presentation === "calendar") {
      apply({ ...view, domain: panDomain(view.domain, span() * fraction, namedExtent()).domain });
      return;
    }
    haltGlide();
    apply({ ...view, domain: panDomain(view.domain, span() * fraction, panExtent()).domain });
  };
  function refreshCatalogue() {
    if (switchable) {
      picker.replaceChildren(...timeline.nodes.map(({ record, placement }) => {
        const option = el(doc, "option", "", `${options.nodeLabel(record)} — ${describePlacement(placement)}`);
        option.value = record.id;
        return option;
      }));
      picker.disabled = !timeline.nodes.length;
    }
    chosenLanes = chosenLanes.filter((lane) => timeline.lanes.includes(lane));
  }
  function relationshipControl(key: string, origin?: HTMLElement) {
    const column = origin?.closest(".gt-incoming, .gt-outgoing");
    const side = column && context.querySelector<HTMLElement>(
      column.classList.contains("gt-incoming") ? ".gt-incoming" : ".gt-outgoing");
    return (side ? findButton(side, key) : undefined) ?? findButton(context, key);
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
      context.replaceChildren(el(doc, "p", "", "No entries to explore."));
      return;
    }
    picker.value = entry.record.id;
    const name = options.nodeLabel(entry.record);
    const title = el(doc, "h3", "", name);
    title.tabIndex = -1;
    const card = el(doc, "div", "gt-relationship-focus");
    card.append(title, el(doc, "p", "", describePlacement(entry.placement)));
    const columns = el(doc, "div", "gt-relationship-columns");
    wireEnds = [];
    for (const [heading, here, there] of [
      ["Incoming relationships", "target", "source"], ["Outgoing relationships", "source", "target"],
    ] as const) {
      const column = el(doc, "section");
      column.className = here === "target" ? "gt-incoming" : "gt-outgoing";
      column.append(el(doc, "h4", "", heading));
      const items = el(doc, "ul");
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
        if (detailsEnabled) link.setAttribute("aria-keyshortcuts", "F2");
        const row = el(doc, "li");
        const caption = el(doc, "div", "gt-relationship-caption");
        caption.append(link, ...(options.edgeTypeLabel && label !== edgeTitle(record)
          ? [el(doc, "small", "", edgeTitle(record))] : []), el(doc, "small", "", placement.kind === "unplaced" ? type :
          `${type} · ${describePlacement(placement)}`));
        row.append(node, caption);
        wireEnds.push({ card: node, label: link, incoming: here === "target", structural });
        items.append(row);
      }
      column.append(items.childElementCount ? items : el(doc, "p", "", "None recorded."));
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
        const path = svgEl(doc, "path");
        path.setAttribute("class", structural ? "gt-route" : "gt-route gt-dashed");
        path.setAttribute("d", line);
        const arrow = svgEl(doc, "path");
        arrow.setAttribute("class", "gt-route");
        arrow.setAttribute("d", `M ${tail} ${tipY - 4} L ${tip} ${tipY} L ${tail} ${tipY + 4}`);
        paths.append(path, arrow);
      }
    }
    wires.replaceChildren(paths);
  }
  const changePresentation = (next: TimelinePresentation) => {
    trace.clear();
    if (next !== "calendar") playback.handle.stop();
    if (next !== "calendar" && lists.isOpen()) {
      // The toggle hides with the calendar, so focus inside the panel moves to the visible switch.
      const focused = activeIn(lists.panel);
      const hadFocus = focused instanceof Node && lists.panel.contains(focused);
      lists.close(false);
      if (hadFocus && switchButton.isConnected) switchButton.focus({ preventScroll: true });
    }
    presentation = next;
    relationships.hidden = next !== "relationships";
    calendar.hidden = next !== "calendar";
    if (listRoot) listRoot.hidden = calendar.hidden || !lists.isOpen();
    const label = next === "relationships" ? "Show calendar timeline" : "Explore relationships";
    switchButton.title = label;
    switchButton.setAttribute("aria-label", label);
    switchPath.setAttribute("d", next === "relationships"
      ? "M4 5h16v15H4z M4 10h16 M8 3v4 M16 3v4 M8 14h2 M14 14h2"
      : "M8 12l8-6 M8 12l8 6 M8 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M20 5a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M20 19a2 2 0 1 1-4 0 2 2 0 1 1 4 0");
  };
  changePresentation(presentation);
  switchButton.addEventListener("click", () => {
    gestures.clear();
    changePresentation(presentation === "calendar" ? "relationships" : "calendar");
    showSelection(false);
    queue();
    options.onPresentationChange?.(presentation);
  }, { signal });
  picker.addEventListener("change", () => {
    setOrigin(undefined);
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
    const node = timelineButton(doc, switchable && (text === "+" || text === "\u2212") ? name : text, name);
    node.addEventListener("click", click, { signal });
    toolbar.append(node);
    return node;
  });
  const orientationButton = toolButtons[5];
  const listControl = (key: string) => [...stubs.querySelectorAll<HTMLButtonElement>("button[data-gt-list-key]")]
    .find(control => control.dataset.gtListKey === key && control.getClientRects().length);
  // List controls by action key: entries and relationships share one merged, date-ordered list.
  const listControls = new Map<string, HTMLButtonElement>();
  let indexedTimeline: Timeline<N, E> | undefined;
  let indexedLane: string | undefined;
  let indexedNamedCalendar = false;
  let endpointActions: { id: string; control: HTMLButtonElement }[] = [];
  let listRoutes = new Map<string, Element[]>();
  let listRows: { row: HTMLLIElement; kind: "node" | "edge"; id: string }[] = [];
  let listGroups: { heading: HTMLElement; items: HTMLElement }[] = [];
  const onScreenToggle = el(doc, "input");
  onScreenToggle.type = "checkbox";
  onScreenToggle.className = "gt-on-screen";
  const onScreenCount = el(doc, "span", "gt-on-screen-count");
  const onScreenLabel = el(doc, "label", "gt-on-screen-filter");
  onScreenLabel.append(onScreenToggle, " On screen now ", onScreenCount);
  lists.index.prepend(onScreenLabel);
  onScreenToggle.addEventListener("change", () => markOnScreen(), { signal });
  const placementDates = (placement: TimelineNode<N>["placement"]) => {
    const date = placement.kind === "point" ? placement.date :
      placement.kind === "interval" ? placement.start : placement.kind === "uncertain" ? placement.earliest : undefined;
    const verified = date && placement.kind !== "uncertain" && !date.original.approximate &&
      !(placement.kind === "interval" && placement.end.kind === "known" && placement.end.date.original.approximate);
    const end = placement.kind === "interval" && placement.end.kind === "known" ? placement.end.date : date;
    return { date, verified, end };
  };
  function renderRelationshipIndex() {
    if (!lists.isOpen()) {
      if (indexedTimeline) {
        indexedTimeline = undefined;
        stubs.replaceChildren();
        endpointActions = [];
        listRows = [];
        listGroups = [];
        listControls.clear();
      }
      return;
    }
    const namedCalendar = !!namedOptions && presentation === "calendar";
    if (indexedTimeline === timeline && indexedLane === view.focusedLane && indexedNamedCalendar === namedCalendar) return;
    indexedTimeline = timeline;
    indexedLane = view.focusedLane;
    indexedNamedCalendar = namedCalendar;
    const focusedLane = indexedLane;
    const inLane = (id: string) => focusedLane === undefined || nodeById(id)?.lane === focusedLane;
    // Surviving rows keep their elements across updates so focus and identity persist through filters.
    const previous = new Map(listRows.map(({ row, kind, id }) => [actionKey(kind, id), row]));
    listControls.clear();
    endpointActions = [];
    listRows = [];
    const dated = el(doc, "ol"), uncertain = el(doc, "ul");
    const rows = [
      ...timeline.nodes.filter(({ record }) => inLane(record.id))
        .map(({ record, placement }) => ({ kind: "node" as const, id: record.id, placement, edge: undefined, node: record })),
      ...timeline.edges.filter(({ record }) => inLane(record.source) || inLane(record.target))
        .map(({ record, placement }) => ({ kind: "edge" as const, id: record.id, placement, edge: record, node: undefined })),
    ].map((row) => ({ ...row, ...placementDates(row.placement) }))
      .sort((a, b) => (a.date?.firstDay ?? Infinity) - (b.date?.firstDay ?? Infinity) ||
        (a.kind === b.kind ? 0 : a.kind === "node" ? -1 : 1));
    let start = Infinity, end = -Infinity;
    const focused = activeIn(stubs);
    const refocus = focused instanceof HTMLElement && stubs.contains(focused) ? focused : undefined;
    const refocusRow = refocus?.closest("li");
    for (const { kind, id, edge: record, node, placement, date, verified, end: last } of rows) {
      const key = actionKey(kind, id);
      const reused = previous.get(key);
      const citations = record ? options.edgeCitations?.(record) : node ? options.nodeCitations?.(node) : undefined;
      const resolved = citations?.length ? resolveCitations(citations) : undefined;
      const endpointIds = record ? [...new Set([record.source, record.target])].filter((endpointId) => nodeById(endpointId)?.bounds) : [];
      const supplied = record ? phrase(record) : "";
      const merger = record && mergerWording(record, supplied);
      const narrative = record && merger && !supplied ? edgeNarrative(record) : "";
      const relation = record && (narrative || merger?.phrase || supplied || edgeTitle(record));
      const qualifier = narrative ? "" : merger?.qualifier ?? "";
      const content = JSON.stringify([describePlacement(placement), record
        ? [qualifier, labelOf(record.source), relation, labelOf(record.target)] : labelOf(id),
      resolved, endpointIds.map((endpointId) => labelOf(endpointId)), detailsEnabled]);
      const row = reused ?? el(doc, "li", kind === "edge" ? "gt-transition" : "gt-entry");
      const control = reused?.querySelector<HTMLButtonElement>("button[data-gt-action]") ?? action(kind, id, "", "");
      if (reused) control.setAttribute("aria-pressed", String(sameSelection({ kind, id }, view.selection)));
      listControls.set(key, control);
      // Unchanged rows stay intact, so a focused citation or endpoint keeps its element.
      const unchanged = reused?.dataset.gtContent === content;
      if (unchanged) {
        for (const endpoint of row.querySelectorAll<HTMLButtonElement>(".gt-show-endpoint")) {
          endpointActions.push({ id: (JSON.parse(endpoint.dataset.gtListKey!) as string[])[1]!, control: endpoint });
        }
      } else {
        row.dataset.gtContent = content;
        control.replaceChildren();
        row.replaceChildren();
        control.dataset.gtListKey = kind === "edge" ? id : key;
        if (detailsEnabled) control.setAttribute("aria-keyshortcuts", "F2");
        const time = date ? el(doc, "time", "", describePlacement(placement)) : el(doc, "span", "gt-undated", "Undated");
        if (date && time instanceof HTMLTimeElement) {
          if (placement.kind === "point" && !date.original.approximate) time.dateTime = date.original.value;
          if (verified) time.dataset.day = String(date.firstDay);
        }
        if (record) {
          control.append(time, ` \u00b7 ${qualifier}`, el(doc, "span", "gt-relationship-name", labelOf(record.source)),
            ` ${relation} `, el(doc, "span", "gt-relationship-name", labelOf(record.target)), ".");
        } else control.append(time, " \u00b7 ", el(doc, "span", "gt-entry-name", labelOf(id)), ".");
        row.append(citedControl(control, resolved));
        for (const endpointId of endpointIds) {
          const label = `Show ${labelOf(endpointId)} on chart`;
          const endpoint = timelineButton(doc, label);
          const direction = endpointId === record?.source ? "From" : "To";
          endpoint.title = `${direction} ${labelOf(endpointId)}`;
          const prefix = el(doc, "span", "", `${direction}: `);
          prefix.setAttribute("aria-hidden", "true");
          endpoint.prepend(prefix);
          endpoint.setAttribute("aria-description", endpoint.title);
          endpoint.className = "gt-show-endpoint";
          endpoint.hidden = true;
          endpoint.dataset.gtListKey = JSON.stringify([id, endpointId]);
          if (detailsEnabled) endpoint.setAttribute("aria-keyshortcuts", "F2");
          endpoint.addEventListener("click", () => {
            endpoint.focus({ preventScroll: true });
            const selection = { kind: "node" as const, id: endpointId };
            setOrigin(endpoint, actionKey(selection.kind, endpointId));
            reveal(selection, false, false, true);
          });
          endpointActions.push({ id: endpointId, control: endpoint });
          row.append(" ", endpoint);
        }
      }
      if (record && !reused) {
        const highlight = () => {
          for (const part of listRoutes.get(id) ?? []) {
            part.toggleAttribute("data-preview", row.matches(":hover, :focus-within"));
          }
        };
        for (const event of ["mouseenter", "mouseleave", "focusin", "focusout"]) row.addEventListener(event, highlight);
      }
      listRows.push({ row, kind, id });
      if (verified && date && last) {
        start = Math.min(start, date.firstDay);
        end = Math.max(end, last.afterLastDay);
        dated.append(row);
      } else uncertain.append(row);
    }
    const title = dated.childElementCount ? `Entries and relationships \u00b7 ${groupRange({ start, end })}`
      : "Entries and relationships \u00b7 no verified dates";
    const counts = focusedLane === undefined
      ? `${timeline.nodes.length} entries and ${timeline.edges.length} relationships across the full timeline. `
      : `${rows.filter(({ kind }) => kind === "node").length} entries and ` +
        `${rows.filter(({ kind }) => kind === "edge").length} relationships in ${laneTitle(focusedLane) ?? focusedLane}. `;
    stubs.replaceChildren(el(doc, "h3", "", title), el(doc, "p", "", `${counts}Zoom changes the chart, not this list.`));
    listGroups = [];
    for (const [name, items] of [["Dated", dated], ["Undated or unverified", uncertain]] as const) {
      if (!items.childElementCount) continue;
      const heading = el(doc, "h4", "", `${name} (${items.childElementCount})`);
      stubs.append(heading, items);
      listGroups.push({ heading, items });
    }
    // A removed citation or endpoint hands focus back to its retained row's control.
    const restore = refocus?.isConnected ? refocus : refocusRow?.isConnected
      ? refocusRow.querySelector<HTMLButtonElement>("button[data-gt-action]") : refocus ? onScreenToggle : undefined;
    if (restore && activeIn(stubs) !== restore) restore.focus({ preventScroll: true });
  }
  // "On screen now" counts list rows whose entry or relationship is drawn inside the visible plot.
  function markOnScreen() {
    if (!lists.isOpen()) return;
    const box = visiblePlotBounds();
    const nodes = new Set<string>(), edges = new Set<string>();
    const namedCalendar = viewport.hasAttribute("data-gt-named-lineage");
    const selector = namedCalendar ? "[data-gt-lineage-bar], [data-gt-lineage-edge]" : "[data-gt-action], [data-route-ids]";
    for (const element of surface.querySelectorAll<HTMLElement | SVGElement>(selector)) {
      if (element.closest(".gt-overscan")) continue;
      const rect = element.getBoundingClientRect();
      if (rect.right < box.left || rect.left > box.right || rect.bottom < box.top || rect.top > box.bottom ||
          (!rect.width && !rect.height)) continue;
      if (namedCalendar) {
        const { gtLineageBar, gtLineageEdge } = element.dataset;
        if (gtLineageBar !== undefined) nodes.add(gtLineageBar);
        if (gtLineageEdge !== undefined) edges.add(gtLineageEdge);
        continue;
      }
      const action = parseActionKey(element.dataset.gtAction ??
        (element.dataset.routeIds === undefined ? undefined : `["route",${element.dataset.routeIds}]`));
      if (!action || action.kind === "event") continue;
      const ids = "members" in action ? action.members : [action.id];
      for (const id of ids) (action.kind === "node" || action.kind === "group" ? nodes : edges).add(id);
    }
    const filter = onScreenToggle.checked;
    const focused = activeIn(stubs);
    let count = 0;
    for (const { row, kind, id } of listRows) {
      const shown = (kind === "node" ? nodes : edges).has(id);
      if (shown) count++;
      const hidden = filter && !shown && !row.contains(focused);
      if (row.hidden !== hidden) row.hidden = hidden;
    }
    for (const { heading, items } of listGroups) {
      const empty = filter && [...items.children].every((item) => (item as HTMLElement).hidden);
      heading.hidden = items.hidden = empty;
    }
    const text = `(${count})`;
    if (onScreenCount.textContent !== text) onScreenCount.textContent = text;
  }
  const paintEndpoints = () => {
    renderRelationshipIndex();
    const cards = new Map<string, HTMLButtonElement>();
    for (const card of surface.querySelectorAll<HTMLButtonElement>(".gt-node-label, .gt-phone-row[data-kind='node']")) {
      const action = parseActionKey(card.dataset.gtAction);
      if (action?.kind === "node") cards.set(action.id, card);
    }
    const routes = new Map<string, Element[]>();
    for (const wire of surface.querySelectorAll<SVGElement>("[data-route-ids]")) {
      for (const id of JSON.parse(wire.dataset.routeIds!)) {
        const parts = routes.get(id) ?? [];
        parts.push(wire);
        routes.set(id, parts);
      }
    }
    listRoutes = routes;
    return (restoringListKey?: string) => {
      if (!endpointActions.length) return;
      const visible = new Set<string>();
      for (const [id, card] of cards) {
        const shown = visibleTriggerBounds(card);
        if (!shown) continue;
        if (!card.classList.contains("gt-phone-row")) {
          const start = nodeById(id)?.bounds?.start;
          const leading = view.orientation === "vertical" ? "top" : "left";
          if (start === undefined || start < view.domain.start || start >= view.domain.end ||
            shown[leading] > card.getBoundingClientRect()[leading] + .5) continue;
        }
        visible.add(id);
      }
      const focused = activeIn(stubs);
      for (const { id, control } of endpointActions) {
        const key = control.dataset.gtListKey;
        const returning = key === restoringListKey || (!inspector.hidden && detailOrigin?.dataset.gtListKey === key);
        const hidden = visible.has(id) && focused !== control && !returning;
        if (control.hidden !== hidden) control.hidden = hidden;
        const tabIndex = returning && visible.has(id) && focused !== control ? -1 : 0;
        if (control.tabIndex !== tabIndex) control.tabIndex = tabIndex;
      }
    };
  };
  function refreshPaintedList() {
    updateEndpointVisibility = paintEndpoints();
    updateEndpointVisibility();
    markOnScreen();
  }
  stubs.addEventListener("focusout", ({ target }) => {
    if (target instanceof HTMLButtonElement && target.classList.contains("gt-show-endpoint")) {
      queueMicrotask(() => { if (!signal.aborted) updateEndpointVisibility?.(); });
    }
    if (!onScreenToggle.checked) return;
    // Native Tab may not have focused its destination when a focusout microtask runs.
    requestAnimationFrame(() => {
      if (!signal.aborted && onScreenToggle.checked) markOnScreen();
    });
  }, { signal });
  let panned = false;
  let headingInset = axisInset;
  const headingInsetFor = (nextLevel: TimelineLevel, width: number, flowing: boolean, vertical: boolean) => {
    let inset = axisInset;
    if (!vertical && flowing && nextLevel === "months" && width >= 900 && scopedAnnotations().events.length) {
      const headings = [el(doc, "span", "gt-event-heading", allAnnotations.eventHeading),
        ...timeline.lanes.flatMap((lane) => {
          const title = laneTitle(lane);
          return title ? [el(doc, "h3", "gt-lane-title", title)] : [];
        })];
      for (const heading of headings) {
        styleMeasurement(heading, 180);
      }
      measure.append(...headings);
      for (const heading of headings) {
        inset = Math.max(inset, Math.ceil(heading.getBoundingClientRect().width) + 8);
      }
      measure.replaceChildren();
    }
    return inset;
  };
  let laneRevealKey: string | undefined;
  let ancestorClips: { node: HTMLElement; x: boolean; y: boolean }[] = [];
  let paintedLandscapeRailFit = false;
  const plotLimit = () => options.maxPlotHeight ?? Math.max(800, win.innerHeight * 6);
  // Focus and preview state the paint restores; read again at render if layout was prepared in an earlier task.
  function paintFocus() {
    const previewState = previewController.snapshot();
    const remembered = foldedFocus?.control === active() ? foldedFocus.key : undefined;
    const key = previewState.focused ? previewState.key :
      focusedKey(surface) ?? remembered;
    const focusedAction = parseActionKey(key);
    const priorGroup = focusedAction?.kind === "group" ? layout?.groups.find(({ mark }) =>
      mark.entry.kind === "group" && mark.entry.id === focusedAction.id) : undefined;
    return { previewState, remembered, key, focusedAction, priorGroup };
  }
  function preparePaint(suppressTransition: boolean) {
    if (!win) return;
    const flowing = density === "compact" && !options.rotateLabels &&
      (options.maxPlotHeight !== undefined || !win.getComputedStyle(root).getPropertyValue("--gt-height").trim());
    const wideStory = Boolean(story) && root.clientWidth >= 1100;
    const preferred = flowing ? narrowDetailOrientation(level, viewport.offsetWidth - 2 * viewport.clientLeft, view.orientation, explicitOrientation)
      : view.orientation;
    const storyPlot = wideStory && flowing && preferred !== "vertical" ? story : undefined;
    const shownLevel = storyPlot && level === "overview" ? "decades" : level;
    // Read ancestor overflow while styles are clean; rendering never changes it.
    ancestorClips = [];
    for (let node: HTMLElement | null = viewport; node;) {
      const tree = node.getRootNode();
      node = node.parentElement ?? (tree instanceof ShadowRoot && tree.host instanceof HTMLElement ? tree.host : null);
      if (node && node !== doc.documentElement) {
        const style = win.getComputedStyle(node);
        ancestorClips.push({ node, x: style.overflowX !== "visible", y: style.overflowY !== "visible" });
      }
    }
    const pending = pendingCapture;
    pendingCapture = undefined;
    const source = suppressTransition || !capturable() ? undefined :
      pending && pending.frame === paintedFrame && pending.to === shownLevel ? pending.source : motion.capture(paintedFrame!, shownLevel);
    const rebaseGesture = preferred !== view.orientation;
    if (preferred !== view.orientation) {
      // Same domain, selection and window; only the reading direction changes.
      view = { ...view, orientation: preferred };
      viewport.scrollTo(0, 0);
      clearMeasured();
      laneRevealKey = undefined;
      notify();
    }
    const vertical = view.orientation === "vertical";
    const { previewState, remembered, key, focusedAction, priorGroup } = paintFocus();
    // Compact label and title styles, including those of measurement nodes, depend on orientation.
    if (root.dataset.orientation !== view.orientation || viewport.dataset.orientation !== view.orientation) {
      viewport.dataset.orientation = root.dataset.orientation = axis.dataset.orientation = view.orientation;
    }
    const orientationLabel = vertical ? "Horizontal" : "Vertical";
    if (orientationButton && orientationButton.textContent !== orientationLabel) orientationButton.textContent = orientationLabel;
    root.toggleAttribute("data-flow", flowing);
    const columns = vertical;
    showingColumns = columns;
    root.toggleAttribute("data-columns", columns);
    root.toggleAttribute("data-story", Boolean(storyPlot));
    const plotAction: typeof action = (kind, id, name, text) => {
      const control = action(kind, id, name, text);
      if (detailsEnabled && (kind === "node" || kind === "edge")) control.setAttribute("aria-keyshortcuts", "F2");
      if (plotStory) control.dataset.story = storyEmphasis(plotStory, kind, id);
      return control;
    };
    const anchoredDetail = !vertical;
    const visibleContext = (placement: NormalizedPlacement) =>
      shownLevel === "months" ? describePlacement(placement, describeMonthDate) : describePlacement(placement);
    const headlines = shownLevel === "overview" && view.focusedLane === undefined && options.presentationData?.headlineRelationships
      ? new Map(options.presentationData.headlineRelationships.map(h => [h.edgeId, h.name])) : undefined;
    const limit = plotLimit();
    if (vertical && flowing) viewport.style.height = `${Math.min(limit, Math.max(160, win.innerHeight - 130))}px`;
    else if (!flowing) viewport.style.removeProperty("height");
    const outer = vertical ? { width: viewport.offsetWidth, height: viewport.offsetHeight } : undefined;
    const changedGutter = crossGutter && (recheckCrossGutter ||
        outer?.width !== crossGutter.outer.width || outer?.height !== crossGutter.outer.height ||
        view !== crossGutter.view || timeline !== crossGutter.timeline || chosenLanes !== crossGutter.lanes);
    const trialGutter = Boolean(outer && changedGutter && crossGutter?.pinned);
    recheckCrossGutter = false;
    if (changedGutter) {
      if (trialGutter) viewport.setAttribute("data-gt-cross-gutter", "measure");
      else if (crossGutter?.pinned) viewport.removeAttribute("data-gt-cross-gutter");
      crossGutter = undefined;
    }
    const { width, height } = viewportSize();
    const phone = width < 600 || width <= 900 && shortViewport.matches;
    const routeEdges = selectDetailEdges(timeline, headlines, phone);
    const showDetailRoutes = routeEdges.length > 0;
    headingInset = headingInsetFor(level, width, flowing, vertical);
    const sized = width > headingInset + axisInset && (!vertical || height > axisInset * 2);
    const nextSize = vertical
      ? { width, height: height - axisInset * 2 }
      : { width: width - headingInset - axisInset, height: Math.max(1, height) };
    const axisLength = sized ? vertical ? nextSize.height : nextSize.width : length();
    const ticks: CalendarTicks | null = timeline.extent
      ? timelineAxis(view.domain, axisLength, shownLevel, options.presentationData?.contextPeriods) : null;
    const rangeText = ticks
      ? formatCalendarRange(view.domain, ticks.unit)
      : "No dated entries";
    if (range.textContent !== rangeText) {
      range.textContent = rangeText;
      range.title = rangeText;
    }
    range.dataset.gtStart = String(view.domain.start);
    range.dataset.gtEnd = String(view.domain.end);
    if (!sized) {
      if (trialGutter) viewport.removeAttribute("data-gt-cross-gutter");
      return;
    }
    size = nextSize;
    return { win, flowing, shownLevel, storyPlot, vertical, columns, plotAction, anchoredDetail, visibleContext,
      showDetailRoutes, headlines, phone, routeEdges, limit, width, height, outer, trialGutter, axisLength, ticks, focusedAction, priorGroup,
      carry: { previewState, key, remembered, rebaseGesture, source } };
  }
  type PaintFrame = NonNullable<ReturnType<typeof preparePaint>>;

  function measurePaint({ flowing, vertical, width, columns, ticks, axisLength }: PaintFrame, coarse: boolean) {
    const maxWidth = flowing ? Math.min(size.width - 2, 326) :
      Math.min(size.width, 240, vertical ? Math.max(coarse ? 44 : 24, Math.floor(width * 0.52)) : size.width);
    // Vertical compact titles run along the time axis; a long title only pushes early marks to one more narrow track,
    // so titles may use the whole axis (up to 240px) rather than truncating on short plots.
    const titleMax = vertical ? 120 :
      headingInset > axisInset ? headingInset - 8 : maxWidth;
    let batch: Map<string, HTMLElement> | undefined;
    let batchMisses = 0;
    const readSize = (node: HTMLElement): LabelSize => {
      const box = node.getBoundingClientRect();
      return { width: Math.ceil(box.width), height: Math.ceil(box.height) };
    };
    const measureNode = (key: string, create: () => HTMLElement, styleLevel: TimelineLevel | "cards" = level): LabelSize => {
      const cacheKey = `${vertical}:${columns}:${flowing}:${coarse}:${styleLevel}:${maxWidth}:${titleMax}:${key}`;
      const cached = measured.get(cacheKey);
      if (cached) return cached;
      if (batch?.has(cacheKey)) {
        batchMisses++;
        return { width: 0, height: 0 };
      }
      const node = create();
      if (batch) {
        batchMisses++;
        batch.set(cacheKey, node);
        return { width: 0, height: 0 };
      }
      measure.append(node);
      const dimensions = readSize(node);
      node.remove();
      measured.set(cacheKey, dimensions);
      return dimensions;
    };
    const measureBatch = <T>(reads: readonly (() => T)[]): T[] => {
      // A read can request a follow-up probe once its first size is known (a card's emergency wrap), so repeat
      // batched rounds rather than measuring those probes one at a time, each forcing its own style recalc.
      // Only reads that saw an unmeasured probe run again.
      const results = new Array<T>(reads.length);
      let todo = reads.map((_, i) => i);
      for (let round = 0; todo.length; round++) {
        // Past a few rounds, measure any further probes inline so a read cannot keep the loop alive.
        if (round === 4) {
          for (const i of todo) results[i] = reads[i]!();
          break;
        }
        const pending = new Map<string, HTMLElement>();
        const missed: number[] = [];
        batch = pending;
        try {
          for (const i of todo) {
            const misses = batchMisses;
            results[i] = reads[i]!();
            if (batchMisses !== misses) missed.push(i);
          }
        } finally {
          batch = undefined;
        }
        if (pending.size) {
          // Put all missing labels in the DOM before reading any geometry.
          measure.append(...pending.values());
          for (const [key, node] of pending) measured.set(key, readSize(node));
          measure.replaceChildren();
        }
        todo = missed;
      }
      return results;
    };
    const measureTitleText = (title: string, max = titleMax) =>
      measureNode(JSON.stringify(["lane", title, max]), () => {
        const node = el(doc, "h3", "gt-lane-title", title);
        node.style.maxInlineSize = `${max}px`;
        node.style.minInlineSize = "min-content";
        return node;
      });
    const measureTitle = (lane: string, max?: number): LabelSize | undefined => {
      const title = laneTitle(lane);
      return title === undefined ? undefined : measureTitleText(title, max);
    };
    // Vertical ticks overlay the start of the cross axis, so the first lane begins after the widest label.
    const axisCross = vertical
      ? (ticks?.unit === "day" ? 106 : ticks?.unit === "month" ? 86 : 62)
      : axisBand;
    // V columns keep one event label column beside at least one two-track lane column.
    const eventInline = Math.max(40, Math.min(200, width - axisCross - columnLaneMinimum - 20));
    const headingMaxWidth = Math.max(1, Math.min(300, vertical ? Math.max(44, width - axisCross - 74) :
      headingInset > axisInset ? headingInset - 8 : size.width));
    const measureHeading = (text: string, max = columns ? eventInline : headingMaxWidth) =>
      measureNode(JSON.stringify(["heading", text, max]), () => {
        const node = el(doc, "span", "gt-event-heading", text);
        styleMeasurement(node, max, true);
        return node;
      });
    const headingCross = vertical ? Math.max(65, measureHeading(allAnnotations.eventHeading, headingMaxWidth).width + 4) : 0;
    const measureAnnotation = (text: string, kind: "period" | "event" | "heading", date?: string): LabelSize => {
        if (kind === "heading") return measureHeading(text);
        const maxInline = columns && kind === "event" ? eventInline : Math.max(1, Math.min(300,
          vertical ? Math.min(200, Math.max(44, width - axisCross - (kind === "event" ? headingCross + 26 : 101))) : size.width));
        return measureNode(JSON.stringify([kind, text, date, maxInline, vertical]), () => {
          const node = kind !== "event" ? el(doc, "span", "", text) : (() => {
            const control = timelineButton(doc, text);
            if (date !== undefined) decorateEventLabel(control, text, date);
            return control;
          })();
          node.className = kind === "period" ? "gt-period-label" : "gt-event-label";
          if (kind === "period") styleMeasurement(node, maxInline, true);
          else node.style.maxInlineSize = `${maxInline}px`;
          return node;
        });
      };
    const arrangeAnnotations = () => measureBatch([() =>
      layoutTimeAnnotations(scopedAnnotations(), view.domain, axisLength, axisCross, level, vertical,
        measureAnnotation, headingInset > axisInset, columns, axisInset)])[0]!;
    return { axisCross, measureNode, measureBatch, measureTitle, arrangeAnnotations };
  }

  function laneClip(win: Window, vertical: boolean, axisCross: number, scroll: number) {
    const rect = viewport.getBoundingClientRect();
    const cross = vertical ? "x" : "y";
    const start = vertical ? rect.left + viewport.clientLeft : rect.top + viewport.clientTop;
    let near = Math.max(axisCross, -start);
    let far = Math.min(vertical ? viewport.clientWidth : viewport.clientHeight,
      (vertical ? win.innerWidth : win.innerHeight) - start);
    for (const clip of ancestorClips) {
      if (!clip[cross]) continue;
      const { node } = clip;
      const box = node.getBoundingClientRect();
      const edge = (vertical ? box.left + node.clientLeft : box.top + node.clientTop) - start;
      near = Math.max(near, edge);
      far = Math.min(far, edge + (vertical ? node.clientWidth : node.clientHeight));
    }
    return { near: near + scroll, far: far + scroll };
  }

  const denseRouteBranchCount = 64;
  // Bring back the target lane for a new selection or an explicit reveal, not for an ordinary repaint.
  function revealSelectedLane() {
    const selected = view.selection?.kind === "node" ? view.selection.id :
      view.selection ? timeline.graph.edge(view.selection.id)?.source : undefined;
    const selectedLane = selected === undefined ? undefined : nodeById(selected)?.lane;
    const selectionKey = view.selection ? actionKey(view.selection.kind, view.selection.id) : undefined;
    const current = chosenLanes.length ? timeline.lanes.filter((lane) => chosenLanes.includes(lane)) : timeline.lanes;
    if (view.focusedLane === undefined && selectedLane !== undefined && !current.includes(selectedLane) &&
        (selectionKey !== laneRevealKey || (pendingReveal && sameSelection(view.selection, pendingReveal.selection)))) {
      chosenLanes = [...current, selectedLane];
    }
    laneRevealKey = selectionKey;
  }

  function layoutPaint(frame: PaintFrame, prepareLevel = false) {
    const { win, shownLevel, vertical, columns, visibleContext, width, height, headlines, routeEdges } = frame;
    const coarse = coarsePointer.matches;
    const { axisCross, measureNode, measureBatch, measureTitle, arrangeAnnotations } =
      measurePaint(frame, coarse);
    const annotationLayout = arrangeAnnotations();
    {
      const { clientTop, clientLeft } = viewport;
      axis.style.top = `${clientTop}px`;
      axis.style.left = `${clientLeft}px`;
      axis.style.width = `${vertical ? axisCross : width}px`;
      axis.style.height = `${vertical ? height : axisCross}px`;
      viewport.style.scrollPaddingTop = vertical ? "" : `${axisCross}px`;
      viewport.style.scrollPaddingLeft = vertical ? `${axisCross}px` : "";
    }
    const focusedLane = view.focusedLane;
    const scoped = focusedLane === undefined ? timeline : { ...timeline, lanes: [focusedLane] };
    if (columns) revealSelectedLane();
    shownLanes = columns && focusedLane === undefined && chosenLanes.length
      ? timeline.lanes.filter(lane => chosenLanes.includes(lane)) : scoped.lanes;
    const sourceTracks = frame.phone && frame.showDetailRoutes
      ? yearSourceTracks({ ...timeline, edges: routeEdges }, shownLanes, view.domain, frame.axisLength) : undefined;
    let titles = measureBatch(shownLanes.map(lane => () => measureTitle(lane)));
    const laneBudget = width - annotationLayout.crossStart - 6;
    const lanesShown = Math.max(1, shownLanes.length);
    const laneWidth = Math.floor(laneBudget / lanesShown);
    const headingWidth = Math.max(0, ...titles.map(title => title?.width ?? 0));
    let inline = vertical ? Math.max(preferredVerticalCard, Math.min(230, laneWidth - headingWidth - 42))
      : Math.min(size.width, shownLevel === "overview" ? 158 : 184);
    const minCard = 72;
    const roomForTracks = (sized: typeof titles, extra = 0) => Math.floor(
      (laneBudget - anchoredLaneChrome * lanesShown - anchoredTrackGap * extra -
        sized.reduce((sum, title) => sum + (title ? title.width + 4 : 0), 0)) / (lanesShown + extra));
    const fitTitles = (extra = 0) => {
      let fit = roomForTracks(titles, extra);
      for (const max of [96, 72, 48]) {
        if (fit >= 120) break;
        const narrower = measureBatch(shownLanes.map(lane => () => measureTitle(lane, max)));
        const next = roomForTracks(narrower, extra);
        if (next > fit) [titles, fit] = [narrower, next];
      }
      return Math.max(minCard, Math.min(preferredVerticalCard, fit));
    };
    if (vertical && laneWidth - headingWidth - 42 < preferredVerticalCard) {
      inline = fitTitles();
    }
    if (vertical && focusedLane !== undefined) inline = Math.min(inline, preferredVerticalCard);
    const bounds = extent();
    const laneZoom = laneZoomFactor(bounds.end - bounds.start, span());
    let fitCardWidth = inline;
    // Unfocused desktop lanes spend zoom growth on separating tracks, not remeasuring every card.
    if (vertical && (width < 600 || focusedLane !== undefined)) {
      inline = fitCardWidth + Math.round((width < 600 ? 16 : verticalCardGrowth) * (laneZoom - 1));
    }
    const laneIndices = new Map(shownLanes.map((lane, i) => [lane, i] as const));
    const milestoneIds = milestones();
    const layoutCards = (sourcePitch = yearSourcePitch) => anchoredLayout({ ...scoped, lanes: shownLanes }, view, frame.axisLength,
      annotationLayout.crossStart, inline, members =>
        nameCluster(members, cardLabel, inline, laneTitle(members[0]!.lane)),
      (entries, cardWidthFor) => measureBatch(entries.map(entry => () => {
        const text = entry.kind === "node" ? cardLabel(entry.node.record) : entry.title;
        const laneWidth = cardWidthFor(entry.kind === "node" ? entry.node.lane : entry.lane);
        // A milestone cluster whose title exceeds two lines at the lane width widens instead of growing tall.
        const cardWidth = vertical && entry.kind === "group" && text.length > Math.floor((laneWidth - 16) / 7) * 2 &&
          milestoneIds.has(entry.members[0]!.record.id)
          ? Math.max(laneWidth, 120) : laneWidth;
        const role = entry.kind === "node" ? options.presentationData?.role?.(entry.node.record) : undefined;
        const dates = entry.kind === "node" ? visibleContext(entry.node.placement) :
          `${entry.members.length}:${clusterSpan(entry.members, shownLevel)}`;
        // The card uses the same styles at every level; the key includes its rendered date and role.
        const measureCard = (wholeWords: boolean) => measureNode(JSON.stringify([entry.kind, cardWidth, text, dates, role, wholeWords]), () => {
          const probe = timelineButton(doc, text);
          dressCard(probe, entry, shownLevel, role);
          probe.style.inlineSize = probe.style.maxInlineSize = `${cardWidth}px`;
          probe.style.minInlineSize = wholeWords ? "min-content" : "0";
          return probe;
        }, "cards");
        const measured = measureCard(true);
        // Only an unbreakable token wider than the plot needs the emergency wrap.
        return measured.width > Math.max(cardWidth, vertical ? laneBudget : frame.axisLength)
          ? measureCard(false) : measured;
      })), lane => titles[laneIndices.get(lane)!], milestoneIds, laneZoom, fitCardWidth, bounds.end,
      vertical && focusedLane !== undefined ? laneBudget : Infinity, vertical && width < 600 ? 16 : Infinity,
      vertical && width < 600 ? laneBudget : 0, vertical && focusedLane === undefined && width >= 600, sourceTracks, sourcePitch);
    let plotLayout = layoutCards();
    const dayRoutes = !vertical && sourceTracks?.size && headlines &&
      routeEdges.some(edge => !headlines.has(edge.record.id)) ? routeEdges.filter(isDayRoute) : [];
    if (sourceTracks && dayRoutes.length) {
      const { near, far } = laneClip(win, false, axisCross, viewport.scrollTop);
      const overflow = plotLayout.crossExtent - far;
      if (far > near && overflow > 0) {
        const slots = Array.from(sourceTracks.values()).reduce((sum, track) => sum + track.count, 0);
        const minimum = 16;
        const preferred = Math.max(minimum, yearSourcePitch - Math.ceil(overflow / slots));
        const packed = layoutCards(minimum);
        const regularPorts = horizontalRoutePorts(plotLayout, dayRoutes);
        const packedPorts = horizontalRoutePorts(packed, dayRoutes);
        const within = (y: number) => y >= near && y <= far;
        const stubDepth = (source: number, target: number) => {
          const from = within(source), to = within(target);
          return from === to ? 0 : Math.min(routeStubCrossReach, from ? far - source : target - near);
        };
        const routes = [...regularPorts].map(([id, regular]) => ({
          regular, packed: packedPorts.get(id)!, from: within(regular[0]), to: within(regular[1]),
          depth: stubDepth(...regular),
        }));
        let pitch = yearSourcePitch, bestCurves = -1, bestPorts = -1;
        // Only gutter depth changes with pitch. Interpolate the ports without packing the cards for every trial.
        for (let trial = minimum; trial <= yearSourcePitch; trial++) {
          const fraction = (yearSourcePitch - trial) / (yearSourcePitch - minimum);
          const interpolate = (a: number, b: number) => a + (b - a) * fraction;
          let curves = 0, ports = 0, preserves = true;
          for (const route of routes) {
            const source = interpolate(route.regular[0], route.packed[0]);
            const target = interpolate(route.regular[1], route.packed[1]);
            const from = within(source), to = within(target), complete = from && to;
            if (route.from && !from || route.to && !to ||
                !complete && stubDepth(source, target) < route.depth) {
              preserves = false;
              break;
            }
            if (complete) curves++;
            ports += Number(from) + Number(to);
          }
          if (preserves && (curves > bestCurves || curves === bestCurves && (ports > bestPorts ||
              ports === bestPorts && Math.abs(trial - preferred) <= Math.abs(pitch - preferred)))) {
            pitch = trial;
            bestCurves = curves;
            bestPorts = ports;
          }
        }
        if (pitch !== yearSourcePitch) plotLayout = pitch === minimum ? packed : layoutCards(pitch);
      }
    }
    if (vertical && focusedLane !== undefined && plotLayout.crossExtent > width && inline > minCard) {
      inline = Math.max(minCard, inline - Math.ceil(plotLayout.crossExtent - width));
      plotLayout = layoutCards();
    }
    while (laneZoom === 1 && vertical && plotLayout.crossExtent > width && plotLayout.extraTracks > 0) {
      // Share the remaining width across all tracks, including those in single-track lanes.
      const before = titles;
      const fit = fitTitles(plotLayout.extraTracks);
      if (fit >= inline && titles === before) break;
      fitCardWidth = inline = Math.min(fit, inline);
      plotLayout = layoutCards();
    }
    // Whole words can make a card wider than planned; narrow the cards that can still wrap to absorb the excess.
    for (let retry = 0; retry < 3 && laneZoom === 1 && vertical && focusedLane === undefined &&
        plotLayout.crossExtent > width && inline > minCard; retry++) {
      const narrower = Math.max(minCard, inline - Math.ceil((plotLayout.crossExtent - width) / lanesShown));
      const previous = inline;
      fitCardWidth = inline = narrower;
      const next = layoutCards();
      if (next.crossExtent >= plotLayout.crossExtent) {
        fitCardWidth = inline = previous;
        break;
      }
      plotLayout = next;
    }
    const plan = { plotLayout, scoped, axisCross, annotationLayout, inline, groupedDetail: true, measureNode, measureBatch };
    let relationshipPlan: ReturnType<typeof planDetailRelationships<N, E>> | undefined;
    if (prepareLevel && columns && frame.showDetailRoutes) {
      const { relationships, measureRoute } = detailCaptioning(frame, plan, height);
      relationshipPlan = planDetailRelationships(view, size.height, plotLayout, relationships);
      // Deferred routes measure their own captions; avoid probing every possible caption before a dense zoom can paint.
      if (relationshipPlan.branches.length <= denseRouteBranchCount || !canDeferStepRoutes(frame)) {
        const { badges, endpoints, origins } = detailCaptionTexts(relationshipPlan, relationships);
        measureBatch([...Array.from(badges, text => () => measureRoute(text)),
          ...Array.from(endpoints, text => () => measureRoute(text, true)),
          ...Array.from(origins, text => () => measureRoute(text, "origin")),
          ...Array.from(origins, text => () => measureRoute(text, "origin", true))]);
      }
    }
    const room = trailingRoom(plotLayout, annotationLayout, frame.axisLength, vertical);
    return { ...plan, relationshipPlan, room, landscapeRailFit: dayRoutes.length > 0 };
  }

  function detailCaptioning(frame: PaintFrame, plan: {
    scoped: typeof timeline; inline: number; measureNode: ReturnType<typeof measurePaint>["measureNode"];
  }, contentHeight: number) {
    const { flowing, shownLevel, storyPlot, vertical, columns, limit, width, height } = frame;
    const { scoped, measureNode } = plan;
    const source = columns ? { ...timeline, lanes: shownLanes } : scoped;
    const { headlines } = frame;
    const relationships: DetailRelationships<N, E> = {
      timeline: { ...source, edges: frame.routeEdges },
      phrase, title: edgeTitle, type: edgeType, label: labelOf,
      ...(options.presentationData?.shortLabel ? { shortLabel: options.presentationData.shortLabel } : {}),
      ...(headlines ? { headlines } : {}),
      viewportCross: vertical ? width : flowing ? Math.min(limit, contentHeight) : height,
      decades: shownLevel === "decades",
      overview: shownLevel === "overview",
      narrowOverview: shownLevel === "overview" && width < 600,
      narrowPlot: width < 600,
      traceContinuations: (!columns || motionSettings.enabled("trace")) && view.selection?.kind === "node",
      ...(shownLevel === "months" ? { displayDate: (placement) => describePlacement(placement, describeMonthDate) } : {}),
      anchoredCards: true,
      ...(columns ? { columns } : {}),
      ...(options.edgeGroupTitle ? { summary: options.edgeGroupTitle } : {}),
      register: (id, edges, title) => detailBundles.set(id, { edges, title, type: edgeType(edges[0]!.record) }),
      ...(storyPlot ? { story: (ids: readonly string[]) => ids.every((id) => storyPlot.edges.has(id)) ? "member" as const : "quiet" as const } : {}),
      reveal: (id) => {
        wireEndpoint = id;
        reveal({ kind: "node", id }, true);
      },
    };
    const measureRoute = (text: string, endpoint: boolean | "origin" = false, narrow: boolean | number = false,
      wrapPrefix = false) => {
      const originWrap = width < 600 ? 80 : 200;
      const compact = typeof narrow === "number";
      const max = compact ? narrow : narrow ? (endpoint === "origin" ? originWrap : 96) : endpoint === true && vertical && width < 600
        ? Math.max(96, width * .36) : undefined;
      return measureNode(JSON.stringify(["route", text, endpoint, max, narrow, wrapPrefix]), () => {
        if (endpoint === "origin") {
          const name = el(doc, "span", "gt-route-origin-name", text);
          if (compact) name.classList.add("gt-junction-compact");
          if (max !== undefined) styleMeasurement(name, max, true);
          return name;
        }
        const node = timelineButton(doc, text);
        node.setAttribute("aria-label", text);
        node.className = "gt-edge-label gt-edge-label-text";
        if (endpoint) node.classList.add("gt-wire-stub");
        if (compact) node.classList.add("gt-junction-compact");
        if (wrapPrefix) node.classList.add("gt-junction-prefix-wrap");
        if (max !== undefined) styleMeasurement(node, max, true);
        if (narrow === true) node.classList.add("gt-narrow-measure");
        if (narrow && !endpoint) node.classList.add("gt-edge-label-wrap");
        return node;
      });
    };
    return { relationships, measureRoute };
  }

  function plotCaptions(frame: PaintFrame, plan: ReturnType<typeof layoutPaint>, contentHeight: number, deferRoutes: boolean) {
    const { flowing, shownLevel, storyPlot, vertical, columns, anchoredDetail, visibleContext, showDetailRoutes } = frame;
    const { axisCross, annotationLayout, groupedDetail, measureNode, measureBatch, relationshipPlan } = plan;
    const { relationships, measureRoute } = detailCaptioning(frame, plan, contentHeight);
    const playbackEnabled = motionSettings.enabled("playback");
    return {
      axisCross,
      extentEnd: extent().end,
      annotations: annotationLayout,
      headingInset,
      level: shownLevel,
      ...(storyPlot ? { story: {
        emphasis: (kind: "node" | "group", id: string) => storyEmphasis(storyPlot, kind, id),
        lane: (lane: string) => storyPlot.lanes.has(lane),
      } } : {}),
      anchoredDetail,
      ...(showDetailRoutes ? { relationships } : {}),
      ...(showDetailRoutes && relationshipPlan ? { relationshipPlan } : {}),
      ...(showDetailRoutes && deferRoutes ? { deferRelationships: true } : {}),
      groupedDetail,
      playback: playbackEnabled,
      columns,
      cardLabel,
      ...(options.presentationData?.role ? { role: options.presentationData.role } : {}),
      showGroupContext: true,
      ...(flowing ? { nodeContext: visibleContext } : {}),
      routeType,
      routeCaption,
      routeName,
      measureBatch,
      measureRoute,
      measureLifespanName: (text: string, maxWidth: number, available: number) => {
        const read = (wholeWords: boolean) =>
          measureNode(JSON.stringify(["lifespan-name", text, maxWidth, wholeWords]), () => {
            const probe = timelineButton(doc, "", text);
            probe.className = "gt-lifespan-name";
            probe.append(el(doc, "span", "", text));
            styleMeasurement(probe, maxWidth, true);
            probe.style.minInlineSize = wholeWords ? "min-content" : "0";
            return probe;
          }, "cards");
        const size = read(true);
        return size.width <= available ? size : read(false);
      },
      restoreLifespanFocus: (card?: HTMLButtonElement) => (card ?? viewport).focus({ preventScroll: true }),
      ...(vertical && uprightCompact && !columns ? {
        measureRouteBatch: (texts: readonly string[]) => { measureBatch(texts.map((text) => () => measureRoute(text))); },
      } : {}),
    };
  }

  function renderPaint(frame: PaintFrame, plan: ReturnType<typeof layoutPaint>, data: boolean,
    deferRoutes = false, chunkRoutes = false, selectionPaint = false) {
    feedback.clear();
    plotStory = frame.storyPlot;
    const { win, flowing, shownLevel, vertical, plotAction, showDetailRoutes, limit, height, ticks } = frame;
    const { plotLayout, axisCross } = plan;
    layout = paintedLayout = plotLayout;
    // Painted route controls resolve their previews here until this render replaces them, even after an early layout.
    detailBundles.clear();
    const contentHeight = vertical ? height : Math.max(64, layout.crossExtent);
    const plotHeight = Math.min(limit, contentHeight, Math.max(160, win.innerHeight - 130));
    if (flowing && !vertical) viewport.style.height = `${plotHeight + 2 * viewport.clientTop}px`;
    const captions = plotCaptions(frame, plan, contentHeight, deferRoutes);
    const plottedRecords = plotLayout.marks.reduce((sum, { entry }) =>
      sum + (entry.kind === "group" ? entry.members.length : 1), 0);
    const windowed = vertical && shownLevel !== "years" && plottedRecords > 1_000;
    let plotWindow = windowed ? verticalPlotWindow(axisCross, win.innerHeight) : undefined;
    const visibility = plotWindow && plotVisibility(plotWindow);
    const retainedKeys = new Set([frame.carry.key, frame.carry.remembered, frame.carry.previewState.key,
      frame.carry.previewState.action]);
    // A lifespan name can leave the viewport; keep its matching card as the inspector's focus fallback.
    const inspectorPlotOrigin = () => !inspector.hidden && !detailOrigin?.dataset.gtListKey
      ? detailOrigin?.dataset.gtAction : undefined;
    let visibleOriginKey = visibility ? inspectorPlotOrigin() : undefined;
    const selectedPlotKey = () => {
      if (view.selection?.kind !== "node") return;
      const group = groupForNode(plotLayout, view.selection.id);
      return group?.kind === "group" ? actionKey("group", group.id) : actionKey("node", view.selection.id);
    };
    let selectedMarkKey = visibility ? selectedPlotKey() : undefined;
    if (visibility) {
      if (pendingReveal?.selection.kind === "edge" && sameSelection(view.selection, pendingReveal.selection)) {
        const group = groupForEdge(plotLayout, pendingReveal.selection.id);
        if (group?.kind === "group") retainedKeys.add(actionKey("group", group.id));
      }
      const focused = frame.focusedAction;
      const preview = parseActionKey(frame.carry.previewState.key);
      const member = parseActionKey(frame.carry.previewState.action);
      const prior = frame.priorGroup?.mark.entry;
      const ranks = new Map(prior?.kind === "group" ?
        prior.members.map(({ record }, index) => [record.id, index] as const) : []);
      const selected = view.selection?.kind === "node" ? view.selection.id : undefined;
      if (selected !== undefined && ranks.has(selected)) ranks.set(selected, -1);
      const previewMembers = preview?.kind === "group" ? new Set(preview.members) : undefined;
      let fallback: { key: string; rank: number } | undefined;
      let previewSuccessor: string | undefined;
      let previewMatches = 0;
      if (ranks.size || previewMembers || focused?.kind === "node" || member?.kind === "node") {
        for (const { entry } of plotLayout.marks) {
          const ids = entry.kind === "group" ? entry.members.map(({ record }) => record.id) : [entry.node.record.id];
          const key = () => entry.kind === "group" ? actionKey("group", entry.id) : actionKey("node", entry.node.record.id);
          if (entry.kind === "group" && ((focused?.kind === "node" && ids.includes(focused.id)) ||
              (member?.kind === "node" && ids.includes(member.id)))) retainedKeys.add(key());
          if (previewMembers && ids.some((id) => previewMembers.has(id))) {
            previewMatches++;
            if (entry.kind === "group") previewSuccessor = key();
          }
          for (const id of ids) {
            const rank = ranks.get(id);
            if (rank !== undefined && (!fallback || rank < fallback.rank)) fallback = { key: key(), rank };
          }
        }
      }
      if (fallback) retainedKeys.add(fallback.key);
      if (previewMatches === 1 && previewSuccessor) retainedKeys.add(previewSuccessor);
    }
    let visibleFocus: Element | null = active();
    previewController.beginPaint();
    // Story emphasis is not geometry: a retained redraw re-tags the marks for the new story.
    const signature = JSON.stringify([view.orientation, view.domain.start, view.domain.end, view.focusedLane ?? null,
      shownLevel, frame.width, frame.height, frame.axisLength, axisCross, plotLayout.crossExtent,
      motionSettings.enabled("playback"),
      plotLayout.marks.map(({ entry, label, origin }) => [entry.kind === "group" ? entry.id : entry.node.record.id,
        label.x, label.y, label.width, label.height, origin.x, origin.y]),
      plotLayout.laneBands.map(({ id, cross, title }) => [id, cross, title && [title.x, title.y, title.width, title.height]]),
      plotLayout.branchRails && [...plotLayout.branchRails]]);
    // A selection changes only aria-pressed and story emphasis on marks; redraw just its relationships when every mark stays put.
    const redrawn = !visibility && selectionPaint && !data && !deferRoutes && !chunkRoutes &&
      !motionSettings.enabled("trace") && captions.relationships && paintedPlot?.signature === signature
      ? paintedPlot.redraw?.({ view, layout: plotLayout, relationships: captions.relationships,
        ...(captions.relationshipPlan ? { relationshipPlan: captions.relationshipPlan } : {}),
        ...(captions.story ? { story: captions.story } : {}),
        measureRoute: captions.measureRoute, measureBatch: captions.measureBatch })
      : undefined;
    if (redrawn) {
      // Retained marks drop the state a freshly drawn control would not carry; painting restores the rest.
      for (const control of labels.querySelectorAll("[aria-expanded]")) control.removeAttribute("aria-expanded");
      setPressed(labels);
    }
    const plot = redrawn ?? renderTimelinePlot(svg, labels, axis, size, view, plotLayout, options.nodeLabel,
      plotAction, ticks, laneTitle, laneHeading, { ...captions, reuseMarks: data, chunkRelationships: chunkRoutes,
        ...(visibility ? { visibility, retainAction: (key: string) => key === visibleOriginKey || retainedKeys.has(key),
          retainSelectedMark: (key: string) => key === selectedMarkKey,
          retainControl: (node: Element) => node === visibleFocus || node === previewController.trigger ||
            (node === detailOrigin && !inspector.hidden) } : {}) });
    const laneAnchor = laneZoomAnchor;
    // Setting scroll flushes style and layout; defer it until the plot's DOM writes are done so the
    // continuation pass below reads the same flushed layout instead of forcing a second recalculation.
    const anchoredScroll = laneAnchor?.domain === view.domain ?
      laneAnchorScroll(plotLayout, laneAnchor.point, laneAnchor.cross) : undefined;
    paintedPlot = { signature, redraw: plot.redrawRelationships, highlightLifespan: plot.highlightLifespan };
    syncLifespanFeedback();
    if (redrawn) feedback.refresh();
    const drawn = new Set<TimelineKeyEntry>();
    const noteDrawn = () => {
      for (const [entry, selector] of [
        ["duration", ".gt-duration, .gt-hollow-duration"], ["start", ".gt-lifespan .gt-anchor"],
        ["group", ".gt-group-label:not(.gt-overview-label)"],
        ["uncertain", ".gt-window.gt-dashed"], ["leader", ".gt-leader"],
        ["structural", ".gt-route.gt-structural"], ["reference", ".gt-route.gt-reference"],
        ["crossings", ".gt-calendar-route"],
      ] as const) {
        if (surface.querySelector(`:is(${selector}):not(.gt-overscan *)`)) drawn.add(entry);
      }
    };
    noteDrawn();
    const contributions = plot.key;
    const focused = activeIn(stubs);
    const listKey = focused instanceof HTMLElement && stubs.contains(focused) ? focused.dataset.gtListKey : undefined;
    let restoringListKey = listKey;
    let endpoints = updateEndpointVisibility = paintEndpoints();
    // Trace decoration invalidates styles across the new plot. Apply it before the
    // continuation pass reads viewport geometry. Traceable continuation strokes already exist.
    trace.paint(true);
    let keyFlags: number | undefined;
    let visibilityDirty = false;
    const refreshVisible = (offset: number, moving: boolean, readWindow = false, syncSelection = false) => {
      if (visibility && readWindow) plotWindow = verticalPlotWindow(axisCross, win.innerHeight);
      if (!visibility || !plotWindow) return;
      visibleFocus = active();
      visibleOriginKey = inspectorPlotOrigin();
      const changed = visibility.update({ ...plotWindow, y: plotWindow.y - offset }, moving, syncSelection);
      if (changed) {
        stillGoing.painted();
        visibilityDirty = true;
      }
      if (moving) {
        if (changed) playback.refreshTargets();
        return;
      }
      if (!visibilityDirty) return;
      // Controls indexed by the host must follow the mounted cards rather than the retained geometry.
      visibilityDirty = false;
      endpoints = updateEndpointVisibility = paintEndpoints();
      trace.paint(true);
      noteDrawn();
      keyFlags = undefined;
    };
    panVisibility = visibility ? refreshVisible : undefined;
    refreshSelectedPlot = visibility && (shownLevel === "overview" || shownLevel === "decades") ? () => {
      selectedMarkKey = selectedPlotKey();
      refreshVisible(paintedPanOffset, false, false, true);
      syncCalendarTabStops();
      playback.refreshTargets();
    } : undefined;
    const lifespanTitles = labels.querySelectorAll<HTMLElement>(".gt-lane-title");
    let lifespanTitleBoxes: { x: number; y: number; width: number; height: number }[] | undefined;
    let lifespanClip: readonly [number, number, number, number] = [0, 0, 0, 0];
    const paintLifespanWindow = paintLifespanPan = (offset: number) => {
      const [near, far, crossNear, crossFar] = lifespanClip;
      // Titles counter-translate with pan; convert their fixed boxes back to rail coordinates.
      const titles = lifespanTitleBoxes?.map(box => vertical ? { ...box, y: box.y - offset } :
        { ...box, x: box.x - offset });
      plot.keepOriginNamesClear?.(offset);
      plot.paintLifespans(near - offset, far - offset, crossNear, crossFar, titles);
    };
    paintLaneContinuations = (scroll, fromScroll) => {
      const focus = active();
      const focusedRoute = focus?.matches(".gt-wire-stub, .gt-edge-label") ? focus : undefined;
      refreshVisible(committedOffset, false, true);
      const { near, far } = laneClip(win, vertical, axisCross, scroll);
      const box = visualClientBox(viewport);
      const plotBounds = visiblePlotBounds(box);
      const clip = clippedBounds(viewport, plotBounds);
      const timeOrigin = vertical ? box.top : box.left;
      const timeScale = vertical ? box.scaleY : box.scaleX;
      const timeInset = vertical ? axisInset : headingInset;
      const crossOrigin = vertical ? box.left : box.top;
      const crossScale = vertical ? box.scaleX : box.scaleY;
      lifespanClip = clip && timeScale > 0 && crossScale > 0 ? [
        Math.max(vertical ? -axisInset : 0, ((vertical ? clip.top : clip.left) - timeOrigin) / timeScale - timeInset),
        ((vertical ? clip.bottom : clip.right) - timeOrigin) / timeScale - timeInset,
        scroll + ((vertical ? clip.left : clip.top) - crossOrigin) / crossScale,
        scroll + ((vertical ? clip.right : clip.bottom) - crossOrigin) / crossScale,
      ] : [0, 0, 0, 0];
      // Layout offsets are relative to .gt-labels and ignore the title's temporary FLIP transform.
      // Outset by one pixel to cover rounding of the integer DOM offsets.
      lifespanTitleBoxes = Array.from(lifespanTitles, title => ({
        x: title.offsetLeft - (vertical ? 0 : headingInset) - 1,
        y: title.offsetTop - (vertical ? axisInset : 0) - 1,
        width: title.offsetWidth + 2,
        height: title.offsetHeight + 2,
      }));
      const offset = committedOffset + panOffset;
      plot.paintLaneContinuations(scroll, near, far, [lifespanClip[0] - offset, lifespanClip[1] - offset], offset);
      paintLifespanWindow(offset);
      if (fromScroll) {
        syncCalendarTabStops();
        playback.refreshTargets();
      }
      if (focus instanceof HTMLButtonElement && focus.tabIndex >= 0 && focus.isConnected && active() !== focus && surface.contains(focus)) {
        focus.focus({ preventScroll: true });
      }
      endpoints(restoringListKey);
      const currentFocus = active();
      if (focusedRoute && !focusedRoute.isConnected && (!currentFocus || currentFocus === doc.body)) {
        viewport.focus({ preventScroll: true });
      }
      restoringListKey = undefined;
      markOnScreen();
      // The initial paint positions details after focus and reveal have been restored.
      if (fromScroll) positionDetails();
      const continued = Boolean(surface.querySelector(".gt-route-continuation"));
      const flags = Number(continued);
      if (flags === keyFlags) return;
      keyFlags = flags;
      if (continued) drawn.add("continued");
      else drawn.delete("continued");
      renderTimelineKey(calendarHelp, shownLevel, drawn, contributions);
    };
    paintLaneContinuations(anchoredScroll === undefined ? viewport[scrollAxis()] :
      (viewport[scrollAxis()] = anchoredScroll, viewport[scrollAxis()]));
    if (listKey) (listControl(listKey) ?? lists.panel.querySelector<HTMLElement>(".gt-lists-title") ?? viewport)
      .focus({ preventScroll: true });
    const continuations = paintLaneContinuations;
    const relationships = "renderRelationships" in plot ? plot.renderRelationships : undefined;
    // A deferred relationship layer joins the key, endpoints, trace and continuations once it is drawn.
    const drawRoutes = relationships && function* () {
      yield* relationships();
      syncCalendarTabStops();
      playback.refreshTargets();
      if (storyHighlights) paintStoryHighlights();
      noteDrawn();
      endpoints = updateEndpointVisibility = paintEndpoints();
      trace.paint(true);
      keyFlags = undefined;
      continuations(viewport[scrollAxis()]);
    };
    return { plotLayout, marks: plot.marks, drawRoutes, setLifespanCutoff: plot.setLifespanCutoff };
  }

  function groupForNode(plotLayout: Layout<N, E>, id: string) {
    return plotLayout.groups.find(({ mark }) => mark.entry.kind === "group" &&
      mark.entry.members.some(({ record }) => record.id === id))?.mark.entry;
  }

  function groupForEdge(plotLayout: Layout<N, E>, id: string) {
    return plotLayout.groups.find(({ internalEdges }) =>
      internalEdges.some(({ record }) => record.id === id))?.mark.entry;
  }

  function restorePaintFocus(frame: PaintFrame, plotLayout: Layout<N, E>) {
    const { vertical, showDetailRoutes, focusedAction, priorGroup,
      carry: { previewState, key, remembered } } = frame;
    const groupControlForNode = (id: string, find: typeof findPlotControl) => {
      const group = groupForNode(plotLayout, id);
      return group?.kind === "group" ? find(actionKey("group", group.id)) : undefined;
    };
    const routeControlsFor = (ids: ReadonlySet<string>) => {
      const routes = showDetailRoutes ? [...detailBundles.values()] : plotLayout.routes;
      return routes.filter(({ edges }) => edges.some(({ record }) => ids.has(record.id)))
        .map(({ edges }) => edges.length < 2 ? undefined :
          memberActionKey("route", edges.map(({ record }) => record.id)));
    };
    const routeControlFor = (ids: readonly string[], firstMatchOnly = false) => {
      const keys = routeControlsFor(new Set(ids));
      // Preview-member restoration only tries the first match, even if it is an individual edge.
      const key = firstMatchOnly ? keys[0] : keys.find((candidate) => candidate !== undefined);
      return key ? findPlotControl(key) : undefined;
    };
    const successorPreview = (previewKey: string) => {
      const action = parseActionKey(previewKey);
      if (action?.kind !== "route" && action?.kind !== "group") return undefined;
      const ids = new Set(action.members);
      if (action.kind === "group") {
        const candidates = plotLayout.marks.filter(({ entry }) => entry.kind === "group"
          ? entry.members.some(({ record }) => ids.has(record.id)) : ids.has(entry.node.record.id));
        const entry = candidates.length === 1 ? candidates[0]?.entry : undefined;
        return entry?.kind === "group" ? findPlotControl(actionKey("group", entry.id)) : undefined;
      }
      const candidates = routeControlsFor(ids);
      return candidates.length === 1 && candidates[0] ? findPlotControl(candidates[0]) : undefined;
    };
    if (pendingReveal && !sameSelection(view.selection, pendingReveal.selection)) pendingReveal = undefined;
    const listEdge = view.selection?.kind === "edge" && revealedEdgeDate === view.selection.id
      ? view.selection.id : undefined;
    const date = listEdge && edgeDateBounds(listEdge);
    const along = date ? (date.start - view.domain.start) / span() : -1;
    // A route badge may be near either endpoint, not at the revealed relationship date.
    relationshipMarker.hidden = !date;
    markerDay = date ? date.start : undefined;
    syncMarker(view.domain);
    if (!relationshipMarker.hidden && listEdge) {
      const edge = timeline.graph.edge(listEdge);
      if (edge) relationshipMarker.textContent = `Selected relationship: ${edgeName(edge)}`;
      const pixel = (vertical ? axisInset : headingInset) + along * frame.axisLength;
      plotFrame.style.setProperty("--gt-marker-time", `${pixel}px`);
    }
    const revealFocused = pendingReveal?.focus;
    if (pendingReveal) {
      const { selection, focus } = pendingReveal;
      pendingReveal = undefined;
      const { kind, id } = selection;
      const group = kind === "node" ? groupForNode(plotLayout, id) : groupForEdge(plotLayout, id);
      const aggregate = kind === "edge" ? plotLayout.routes.find(({ edges }) =>
        edges.length > 1 && edges.some(({ record }) => record.id === id)) : undefined;
      const bundle = kind === "edge" && [...detailBundles].find(([, b]) =>
        b.edges.length > 1 && b.edges.some((e) => e.record.id === id));
      const key = group?.kind === "group" ? actionKey("group", group.id) : bundle ? actionKey("route", bundle[0]) :
        aggregate && !showDetailRoutes ? memberActionKey("route", aggregate.edges.map(({ record }) => record.id)) :
        actionKey(kind, id);
      const target = findButton(surface, actionKey(kind, id)) ??
        (focus ? findPlotControl(key) : findButton(surface, key));
      if (focus) {
        if (target && !inspector.hidden) previewController.suppress(target);
        // A relationship whose label is not drawn keeps focus on its list row while Key and lists is open.
        const origin = detailOrigin?.dataset.gtListKey && detailOrigin.isConnected && detailOrigin.getClientRects().length
          ? detailOrigin : undefined;
        focusControl(target ?? origin ?? viewport);
      }
      if (target) {
        const member = kind === "node" && group ? surface.querySelector<SVGGElement>(
          `[data-gt-mark="${CSS.escape(actionKey("node", id))}"]`) : null;
        revealInViewport(target, member);
      }
      if (target && detailOrigin?.dataset.gtListKey) revealedOrigin = target;
    }
    if (key && !revealFocused) {
      let replacement = (remembered ? findPlotControl(remembered) : undefined) ?? findPlotControl(key);
      let restoreMember = replacement && replacement.dataset.gtAction === previewState.key;
      if (!replacement && previewState.action) {
        replacement = findPlotControl(previewState.action);
        const action = parseActionKey(previewState.action);
        if (!replacement && action?.kind === "node") {
          replacement = groupControlForNode(action.id, findPlotControl);
          restoreMember = Boolean(replacement);
        } else if (!replacement && action?.kind === "edge") {
          replacement = routeControlFor([action.id], true);
          restoreMember = Boolean(replacement);
        }
      }
      if (!replacement && previewState.key === key) {
        replacement = successorPreview(key);
        restoreMember = Boolean(replacement);
      }
      if (!replacement && priorGroup && priorGroup.mark.entry.kind === "group") {
        const selected = view.selection;
        if (selected?.kind === "node" && priorGroup.mark.entry.members.some(m => m.record.id === selected.id)) {
          replacement = findButton(surface, actionKey("node", selected.id)) ??
            groupControlForNode(selected.id, findPlotControl);
        }
        for (const { record } of priorGroup.mark.entry.members) {
          if (replacement) break;
          replacement = findButton(surface, actionKey("node", record.id));
          replacement ??= groupControlForNode(record.id, findPlotControl);
        }
      }
      if (!replacement && focusedAction?.kind === "node") {
        replacement = groupControlForNode(focusedAction.id, (groupKey) => findButton(surface, groupKey));
      }
      if (!replacement && focusedAction?.kind === "edge") replacement = routeControlFor([focusedAction.id]);
      if (!replacement && focusedAction?.kind === "route") {
        const ids = focusedAction.members;
        for (const edge of ids) {
          replacement = findPlotControl(actionKey("edge", edge));
          if (replacement) break;
        }
        // A split has no unambiguous successor for a focused preview action such as Copy.
        if (!previewState.focused) replacement ??= routeControlFor(ids);
      }
      if (previewState.focused && replacement && restoreMember &&
          (!previewState.selected || replacement.dataset.gtAction === previewState.key)) {
        previewController.restore(replacement, previewState);
        foldedFocus = undefined;
      } else {
        if (replacement && (replacement.dataset.gtAction === previewState.dismissedKey ||
            (previewState.focused && focusedAction?.kind === "route" && !previewState.action))) {
          previewController.suppress(replacement);
        }
        const control = replacement ?? viewport;
        const identity = remembered ?? key;
        foldedFocus = replacement?.dataset.gtAction !== identity ? { key: identity, control } : undefined;
        if (zoomInput !== "step") control.focus({ preventScroll: true });
        else focusControl(control);
      }
    } else foldedFocus = undefined;
    if (!previewState.focused && previewState.key && !revealFocused) {
      const replacement = findPlotControl(previewState.key) ?? successorPreview(previewState.key);
      if (replacement && (!previewState.selected || replacement.dataset.gtAction === previewState.key)) {
        previewController.restore(replacement, previewState);
      }
    }
    if (aggregateKey) {
      const control = findButton(surface, aggregateKey);
      if (!control || (inspector.hidden && previewController.selectedTrigger !== control)) {
        clearAggregate();
        if (!inspector.hidden) closeDetails(inspector.contains(active()));
      } else {
        control.setAttribute("aria-pressed", "true");
        control.setAttribute("aria-keyshortcuts", isPhoneRow(control) ? "F2 ArrowDown" : "F2");
      }
    }
    positionDetails();
    previewController.endPaint();
  }

  function visualClientBox(element: HTMLElement) {
    const box = element.getBoundingClientRect();
    const scaleX = element.offsetWidth ? box.width / element.offsetWidth : 1;
    const scaleY = element.offsetHeight ? box.height / element.offsetHeight : 1;
    const left = box.left + element.clientLeft * scaleX;
    const top = box.top + element.clientTop * scaleY;
    return { left, top, right: left + element.clientWidth * scaleX,
      bottom: top + element.clientHeight * scaleY, scaleX, scaleY };
  }

  function visiblePlotBounds(box = visualClientBox(viewport)) {
    const pinned = axis.getBoundingClientRect();
    return {
      left: view.orientation === "vertical" ? Math.max(box.left, pinned.right) : box.left,
      top: view.orientation === "horizontal" ? Math.max(box.top, pinned.bottom) : box.top,
      right: box.right,
      bottom: box.bottom,
    };
  }

  function verticalPlotWindow(axisCross: number, pageHeight: number): PlotBounds {
    const box = visualClientBox(viewport);
    const scroll = viewport.scrollLeft;
    let left = Math.max(box.left + axisCross * box.scaleX, 0);
    let top = Math.max(box.top, 0);
    let right = Math.min(box.right, doc.documentElement.clientWidth);
    let bottom = Math.min(box.bottom, pageHeight);
    for (const { node, x, y } of ancestorClips) {
      if (!x && !y) continue;
      const clip = visualClientBox(node);
      if (x) {
        left = Math.max(left, clip.left);
        right = Math.min(right, clip.right);
      }
      if (y) {
        top = Math.max(top, clip.top);
        bottom = Math.min(bottom, clip.bottom);
      }
    }
    const scaleX = box.scaleX || 1, scaleY = box.scaleY || 1;
    return { x: scroll + (left - box.left) / scaleX, y: (top - box.top) / scaleY - axisInset,
      width: Math.max(0, right - left) / scaleX, height: Math.max(0, bottom - top) / scaleY };
  }

  function revealInViewport(target: HTMLElement, member?: SVGGElement | null) {
    const box = visualClientBox(viewport);
    const plot = visiblePlotBounds(box);
    const boundary = clippedBounds(viewport, plot) ?? plot;
    const card = target.getBoundingClientRect();
    const glyph = member?.getBoundingClientRect();
    const rect = glyph && (view.orientation === "vertical" ? card.right - glyph.left <= boundary.right - boundary.left
      : card.bottom - glyph.top <= boundary.bottom - boundary.top)
      ? { left: glyph.left, top: glyph.top, right: card.right, bottom: card.bottom } : glyph ?? card;
    if (view.orientation === "vertical" && box.scaleX > 0) {
      const delta = rect.left < boundary.left ? rect.left - boundary.left : Math.max(0, rect.right - boundary.right);
      viewport.scrollLeft += delta / box.scaleX;
    } else if (view.orientation === "horizontal" && box.scaleY > 0) {
      const delta = rect.top < boundary.top ? rect.top - boundary.top : Math.max(0, rect.bottom - boundary.bottom);
      viewport.scrollTop += delta / box.scaleY;
    }
  }

  type BegunPaint = { data: boolean; level: boolean; previous: ReturnType<typeof changes.capture>;
    story: typeof storyStart; frame?: PaintFrame; plan?: ReturnType<typeof layoutPaint>; version: number };
  // Card layout reads the selection only to reveal its lane; an edge selection or clearing one keeps every card,
  // so a paint between those selections reuses the last layout while its other inputs are unchanged.
  let laidOut: { inputs: string; timeline: typeof timeline; selection: TimelineView["selection"];
    plan: ReturnType<typeof layoutPaint> } | undefined;
  const layoutInputs = (frame: PaintFrame) => JSON.stringify([frame.shownLevel, frame.vertical, frame.columns,
    frame.flowing, frame.width, frame.height, frame.axisLength, frame.phone, frame.showDetailRoutes,
    view.orientation, view.domain.start, view.domain.end, view.focusedLane ?? null, chosenLanes, headingInset,
    size.width, size.height, coarsePointer.matches, viewport.clientTop, viewport.clientLeft, measureEpoch]);
  function layoutOnce(frame: PaintFrame, early: boolean, reusable: boolean) {
    const edgeOnly = reusable && !early && !frame.trialGutter && !frame.storyPlot && !(frame.phone && frame.showDetailRoutes) &&
      view.selection?.kind !== "node" && laidOut?.selection?.kind !== "node" &&
      laidOut?.timeline === timeline && !sameSelection(laidOut.selection, view.selection);
    if (edgeOnly && frame.columns) revealSelectedLane();
    if (edgeOnly && laidOut!.inputs === layoutInputs(frame)) {
      laidOut!.selection = view.selection;
      return laidOut!.plan;
    }
    const plan = layoutPaint(frame, early);
    laidOut = frame.trialGutter || !reusable || early ? undefined :
      { inputs: layoutInputs(frame), timeline, selection: view.selection, plan };
    return plan;
  }
  function prepareLayout(suppressTransition: boolean, early = false) {
    let frame = preparePaint(suppressTransition);
    let plan = frame && layoutOnce(frame, early, !suppressTransition);
    if (frame?.trialGutter && plan) {
      const { outer, width, height: full, carry: { source } } = frame;
      if (outer && plan.plotLayout.crossExtent > width) {
        // Choose the scrollbar size before rendering, so a temporary split cannot close a surviving group.
        viewport.setAttribute("data-gt-cross-gutter", "");
        const short = viewport.clientHeight;
        if (short < full) {
          crossGutter = { outer, view, timeline, lanes: chosenLanes, short, full, pinned: true };
          frame = preparePaint(true);
          if (frame) frame.carry.source = source;
          plan = frame && layoutOnce(frame, early, false);
          return { frame, plan };
        }
      }
      viewport.removeAttribute("data-gt-cross-gutter");
    }
    return { frame, plan };
  }
  function beginPaint(carry?: BegunPaint, early = false): BegunPaint {
    const data = dataChanged || Boolean(carry?.data), levelMoved = levelChanged || Boolean(carry?.level);
    const storyMove = carry?.story ?? (presentation === "calendar" ? storyStart : undefined);
    storyStart = undefined;
    const animateChange = !storyMove && presentation === "calendar" &&
      (data || levelMoved && !motionSettings.enabled("transitions"));
    const previous = carry?.previous ?? (!animateChange ? undefined : dataChanged ? changeStart : changes.capture());
    changeStart = undefined;
    if (animateChange || storyMove) {
      changes.stop();
      motion.stop();
    }
    dataChanged = levelChanged = false;
    let { frame, plan } = prepareLayout(data || Boolean(storyMove), early && levelMoved);
    const target = pendingReveal?.selection;
    // Initial cameras and restored lanes have no usable previous measurements.
    if (frame && plan) {
      const domain = target?.kind === "node" && sameSelection(view.selection, target)
        ? cardDomain(plan.plotLayout, target.id, frame.axisLength, frame.vertical, plan.room)
        : restoreDomain && restoredCamera(restoreDomain, plan.room);
      restoreDomain = undefined;
      if (domain && Math.abs(domain.start - view.domain.start) * frame.axisLength / span() > 0.01) {
        view = { ...view, domain };
        // Remeasure the destination without losing the pre-zoom animation snapshot.
        const { source } = frame.carry;
        ({ frame, plan } = prepareLayout(true));
        if (frame) frame.carry.source = source;
        notify();
      }
    }
    return { data, level: levelMoved, previous, story: storyMove, version: paintVersion,
      ...(frame && plan && { frame, plan }) };
  }
  // A level or data change's paint can exceed a frame. Its preparation and measurement (which only read layout
  // and write state for this paint) run in a task of their own after the request, and the frame renders.
  function prepareEarly() {
    const selectionOnly = selectionChanged && !levelChanged && !dataChanged && paintedFrame !== undefined &&
      paintedFrame.orientation === view.orientation &&
      paintedFrame.domain.start === view.domain.start && paintedFrame.domain.end === view.domain.end;
    const stepZoom = verticalStepZoom();
    const stale = stepZoom && prepared && prepared.version !== paintVersion ? prepared : undefined;
    if (destroyed || frame === null || painting || prepared && !stale ||
        !levelChanged && !dataChanged && !selectionOnly && !storyStart && !stepZoom) return;
    painting = true;
    try {
      prepared = beginPaint(stale, true);
      const source = prepared.frame?.carry.source;
      // A repaint before the frame (new input) reuses the snapshot of the still-painted frame.
      if (source && paintedFrame) pendingCapture = { frame: paintedFrame, to: prepared.frame!.shownLevel, source };
    } finally {
      painting = false;
    }
    // A level change keeps rendering in the frame so its FLIP hold starts from the painted snapshot.
    if (selectionOnly || stepZoom && !prepared.level) {
      renderPending = true;
      earlyRender.port2.postMessage(null);
    }
  }
  /** Renders prepared selection and vertical step zoom repaints before the frame that shows them. */
  function renderAhead() {
    renderPending = false;
    if (destroyed || frame === null || painting || !prepared) return;
    // Newer step zoom input is prepared again first; the queued preparation renders it.
    if (prepared.version !== paintVersion && verticalStepZoom()) return;
    win!.cancelAnimationFrame(frame);
    frame = null;
    painting = true;
    try {
      paint();
    } finally {
      painting = false;
    }
  }
  function yearsRevealOffset(marks: readonly TimelineMark<N>[], axisLength: number, axisCross: number,
    visible: number, maxScroll: number, fallback: number) {
    // Measure coverage of nearby time pans using the fixed card starts, not a second layout.
    const reach = 2 * axisLength;
    const nearby = marks.map(({ label }) => ({
      x: label.x, right: label.x + label.width, y: label.y, bottom: label.y + label.height,
    }))
      .filter(({ y, bottom }) => bottom > -reach && y < reach + axisLength)
      .sort((a, b) => a.y - b.y);
    const offsets = new Set<number>([Math.round(fallback)]);
    const inWindow: { min: number; max: number }[] = [];
    // Leave room for the viewport border and fractional card coordinates at a clipped edge.
    const edgeInset = 2;
    for (const { x, right, y } of nearby) {
      // Partial visibility changes at different offsets than a full fit.
      offsets.add(Math.max(0, Math.ceil(x - visible + edgeInset)));
      offsets.add(Math.min(maxScroll, Math.floor(right - axisCross - edgeInset)));
      const min = Math.max(0, Math.ceil(right - visible));
      const max = Math.min(maxScroll, Math.floor(x - axisCross));
      if (min <= max) {
        offsets.add(min);
        offsets.add(max);
        if (y >= 0 && y < axisLength) inWindow.push({ min, max });
      }
    }
    const coverage = (offset: number, fullyVisible: boolean) => {
      const leftEdge = offset + axisCross, rightEdge = offset + visible;
      let start = 0, end = -Infinity;
      for (const { x, right, y, bottom } of nearby) {
        if (fullyVisible ? x < leftEdge || right > rightEdge :
          right < leftEdge + edgeInset || x > rightEdge - edgeInset) continue;
        // Count the card until its trailing edge leaves the viewport.
        const from = y - axisLength;
        if (from > end) {
          if (end >= 0 || from >= 0) break;
          start = from;
        }
        end = Math.max(end, bottom);
      }
      return { earlier: end >= 0 ? Math.min(reach, -start) : 0, later: Math.max(0, Math.min(reach, end)) };
    };
    let best = fallback, bestNearestGap = -1, bestCoverage = -1, bestFullCoverage = -1;
    for (const offset of offsets) {
      if (!inWindow.some(({ min, max }) => offset >= min && offset <= max)) continue;
      const { earlier, later } = coverage(offset, false);
      const nearestGap = Math.min(earlier, later);
      const span = earlier + later;
      const fullCoverage = coverage(offset, true);
      const full = fullCoverage.earlier + fullCoverage.later;
      if (nearestGap > bestNearestGap || nearestGap === bestNearestGap && (span > bestCoverage ||
          span === bestCoverage && (full > bestFullCoverage ||
            full === bestFullCoverage && Math.abs(offset - fallback) < Math.abs(best - fallback)))) {
        best = offset;
        bestNearestGap = nearestGap;
        bestCoverage = span;
        bestFullCoverage = full;
      }
    }
    return best;
  }
  function revealLanesWithStarts(layout: ReturnType<typeof layoutPaint>["plotLayout"], axisCross: number,
    { vertical, axisLength, shownLevel }: PaintFrame) {
    const axis = scrollAxis();
    if (viewport[axis]) return;
    const visible = vertical ? viewport.clientWidth : viewport.clientHeight;
    const scrollExtent = vertical ? viewport.scrollWidth : viewport.scrollHeight;
    if (scrollExtent <= visible || visible <= axisCross) return;
    const plot = visiblePlotBounds();
    for (const annotation of labels.querySelectorAll(".gt-event-label, .gt-period-label")) {
      const rect = annotation.getBoundingClientRect();
      if (rect.left < plot.right && rect.right > plot.left && rect.top < plot.bottom && rect.bottom > plot.top) return;
    }
    const inWindow = layout.marks.filter(({ label }) => {
      const along = vertical ? label.y : label.x;
      return along >= 0 && along < axisLength;
    });
    const cross = (label: TimelineMark<N>["label"]) => vertical ? label.x : label.y;
    const far = (label: TimelineMark<N>["label"]) => cross(label) + (vertical ? label.width : label.height);
    const fittedMilestones = fitAtMount && vertical ? inWindow.filter(({ entry }) =>
      milestones().has(entry.kind === "group" ? entry.members[0]!.record.id : entry.node.record.id)) : [];
    if (fittedMilestones.length
      ? fittedMilestones.some(({ label }) => cross(label) >= axisCross && far(label) <= visible)
      : inWindow.some(({ label }) => cross(label) < visible && far(label) > axisCross)) return;
    const target = fittedMilestones[0] ?? (options.initialView?.domain ? inWindow[0] : undefined);
    if (!target) return;
    const lane = target.entry.kind === "group" ? target.entry.lane : target.entry.node.lane;
    const band = layout.laneBands.find(band => band.id === lane);
    const align = !fittedMilestones.length && band ? band.cross[0] - axisCross : 0;
    const offset = Math.max(0, Math.min(cross(target.label) - axisCross, Math.max(align, far(target.label) - visible)));
    viewport[axis] = !fitAtMount && vertical && shownLevel === "years" && visible < 600
      ? yearsRevealOffset(layout.marks, axisLength, axisCross, visible, scrollExtent - visible, offset)
      : offset;
  }
  function canDeferStepRoutes(frame: PaintFrame) {
    const { carry } = frame;
    return verticalStepZoom() && motionSettings.enabled("transitions") && !frame.storyPlot &&
      !motionSettings.enabled("playback") && !carry.key && !carry.previewState.key && !carry.previewState.focused;
  }
  function paint() {
    const showNamed = !!namedOptions && presentation === "calendar";
    named.show(showNamed);
    if (showNamed) {
      selectionChanged = renderPending = false;
      prepared = undefined;
      routeStart = paintLaneContinuations = panVisibility = refreshSelectedPlot = undefined;
      clearPan();
      root.dataset.orientation = viewport.dataset.orientation = axis.dataset.orientation = view.orientation;
      viewport.style.removeProperty("height");
      if (orientationButton) orientationButton.textContent = view.orientation === "vertical" ? "Horizontal" : "Vertical";
      svg.style.display = labels.style.display = "none";
      for (const property of ["top", "left", "width", "height"]) axis.style.removeProperty(property);
      viewport.style.removeProperty("scroll-padding-top");
      viewport.style.removeProperty("scroll-padding-left");
      viewport.removeAttribute("data-gt-cross-gutter");
      root.removeAttribute("data-graphiti-entrance-pending");
      const along = view.orientation === "vertical" ? viewport.clientHeight : viewport.clientWidth;
      paintedUnit = viewportCalendarTicks(view.domain, Math.max(1, along)).unit;
      showRange(view.domain);
      named.index(timeline);
      named.render();
      if (restoreLaneScroll) {
        if (laneScroll) viewport.scrollTo(laneScroll.left, laneScroll.top);
        restoreLaneScroll = false;
        laneScroll = undefined;
      }
      if (returnLaneFocus !== undefined) {
        const control = [...surface.querySelectorAll<HTMLButtonElement>(".gt-named-header")]
          .find(button => button.dataset.gtTrack === `lane:${returnLaneFocus}`);
        focusControl(view.focusedLane !== undefined ? laneChip : control ?? viewport);
        returnLaneFocus = undefined;
      }
      paintedViewport = viewportSize();
      if (!namedSizeCheck) {
        namedSizeCheck = true;
        queueMicrotask(settleNamedSize);
      }
      const reveal = pendingReveal;
      pendingReveal = undefined;
      finishListActivation(reveal);
      return;
    }
    svg.style.display = labels.style.display = "";
    const selectionPaint = selectionChanged;
    selectionChanged = renderPending = false;
    const early = prepared;
    prepared = undefined;
    const fresh = early?.version === paintVersion;
    if (fresh) pendingCapture = undefined;
    routeStart = undefined;
    panVisibility = undefined;
    refreshSelectedPlot = undefined;
    committedOffset = 0;
    clearPan();
    const { data, previous, story: storyMove, frame, plan } = fresh ? early : beginPaint(early);
    if (!frame || !plan) return;
    if (fresh) Object.assign(frame, (({ previewState, remembered, key, ...rest }) =>
      ({ ...rest, carry: { ...frame.carry, previewState, remembered, key } }))(paintFocus()));
    const focused = active();
    const titleFocus = returnLaneFocus ?? (focused instanceof HTMLElement ? focused.dataset.gtLaneFocus : undefined);
    returnLaneFocus = undefined;
    // Animated level, story camera and keyed data changes can defer their relationships;
    // a selection, focus or preview restores or decorates a relationship control during this paint.
    const { carry } = frame;
    const stepZoom = fresh && verticalStepZoom();
    const sameLevelStep = stepZoom && !early!.level;
    // The data FLIP holds its start values for two frames; drawing the relationship layer after that keeps its
    // script, style and layout out of the update frame and the animation-start frame.
    const changeRoutes = data && Boolean(previous) && !storyMove && changes.enabled();
    // A data change clears the painted frame; its captured FLIP start shows the marks were already painted.
    const routesLater = (changeRoutes || !!paintedFrame && (sameLevelStep || Boolean(storyMove) ||
      fresh && Boolean(early?.level) && motionSettings.enabled("transitions"))) && !frame.storyPlot &&
      (!motionSettings.enabled("playback") || sameLevelStep && !playback.active()) &&
      !view.selection && !carry.key && !carry.previewState.key &&
      !carry.previewState.focused;
    const denseLevelStep = stepZoom && Boolean(early?.level) &&
      (plan.relationshipPlan?.branches.length ?? 0) > denseRouteBranchCount;
    // An animated level change already spends its paint frame rebuilding the plot; drawing every route in one
    // task straight after it holds the main thread across the next vsync, so stage the layer one slice per frame.
    const levelRoutes = routesLater && fresh && Boolean(early?.level) && !changeRoutes && !denseLevelStep;
    const chunkRoutes = sameLevelStep || denseLevelStep || changeRoutes || levelRoutes;
    const { plotLayout, marks, drawRoutes, setLifespanCutoff } = renderPaint(frame, plan, data, routesLater, chunkRoutes,
      selectionPaint && !storyMove && !early?.level);
    // During the data FLIP, stage the layer in short slices, one per frame, so the marks keep their frame rate.
    if (drawRoutes && changeRoutes) deferRoutes(function* () {
      yield* drawRoutes();
      fadeInChangeRoutes();
    }, chunkRoutes, 2, 5);
    else if (drawRoutes && levelRoutes) deferRoutes(drawRoutes, chunkRoutes, 1, 5);
    else if (drawRoutes) deferRoutes(drawRoutes, chunkRoutes, denseLevelStep ? 1 : 0);
    paintedUnit = frame.ticks?.unit;
    stillGoing.painted();
    paintStoryHighlights();
    if (restoreLaneScroll) {
      if (laneScroll) viewport.scrollTo(laneScroll.left, laneScroll.top);
      laneScroll = undefined;
      restoreLaneScroll = false;
    }
    const laneAnchor = laneZoomAnchor;
    laneZoomAnchor = undefined;
    const { outer } = frame;
    if (outer && outer.width === viewport.offsetWidth && outer.height === viewport.offsetHeight) {
      const { width, height } = viewportSize();
      if (width === frame.width && height < frame.height && viewport.scrollWidth > width) {
        crossGutter = { outer, view, timeline, lanes: chosenLanes, short: height, full: frame.height, pinned: false };
      } else if (crossGutter && !crossGutter.pinned && frame.height === crossGutter.short && height === crossGutter.full) {
        // Removing the scrollbar restores the scale that required it. Keep its gutter for this layout.
        viewport.setAttribute("data-gt-cross-gutter", "");
        crossGutter.pinned = true;
      }
    }
    // A classic scrollbar can change the time-axis length and the milestone's track after the first paint.
    const mountSize = revealStartLanes ? viewportSize() : undefined;
    const mountResized = mountSize && (frame.width !== mountSize.width || frame.height !== mountSize.height);
    if (mountSize && !mountResized) {
      revealStartLanes = false;
      revealLanesWithStarts(plotLayout, plan.axisCross, frame);
    }
    const reveal = pendingReveal;
    restorePaintFocus(frame, plotLayout);
    if (titleFocus !== undefined) {
      const title = [...labels.querySelectorAll<HTMLButtonElement>("[data-gt-lane-focus]")]
        .find((button) => button.dataset.gtLaneFocus === titleFocus);
      focusControl(title ?? (view.focusedLane === undefined ? viewport : laneChip));
    }
    alignStoryFocus();
    paintedViewport = viewportSize();
    paintedLandscapeRailFit = plan.landscapeRailFit;
    crossScroll = viewport[scrollAxis()];
    // Read the plot origin while layout is clean; the motion overlay and playback strip below do not move it.
    const paintedOrigin = zoomAnchor ? clientOrigin(frame.vertical) : undefined;
    trailingDays = plan.room;
    finishPaint(frame, false);
    if (storyMove) storyFlip.play(storyMove);
    else if (previous && changes.play(previous)) {
      const wires = surface.querySelector(".gt-calendar-wires");
      if (wires?.childElementCount) changes.animate(wires, [{ opacity: 0 }, { opacity: 0, offset: 0.6 }, { opacity: 1 }]);
    }
    if (motionSettings.enabled("playback")) playback.refresh(timeline, view.domain, {
      vertical: frame.vertical, length: frame.axisLength, inset: frame.vertical ? axisInset : headingInset,
      marks, setLifespanCutoff,
    }, presentation === "calendar");
    const anchor = zoomAnchor;
    zoomAnchor = undefined;
    if (anchor && anchor.domain === view.domain && anchor.vertical === frame.vertical) {
      const inset = headingInsetFor(level, paintedViewport.width, frame.flowing, frame.vertical);
      const along = (frame.vertical ? paintedViewport.height : paintedViewport.width) - axisInset - inset;
      const origin = (paintedOrigin ?? clientOrigin(frame.vertical)) + inset;
      if (along > 0 && (anchor.length !== along || anchor.origin !== origin)) {
        // The lane picker can move the plot and a lane scrollbar can resize it during zoom.
        const start = anchor.date - span() * (anchor.pixel - origin) / along;
        const domain = clampTimeWindow(start, start + span(), span(), extent()).domain;
        if (laneAnchor) laneZoomAnchor = { ...laneAnchor, domain };
        apply({ ...view, domain }, false, anchor.input);
      }
    }
    // Legend wrapping and a newly needed lane scrollbar can change the available time span.
    const resized = mountResized || (frame.vertical ? frame.height !== paintedViewport.height : frame.width !== paintedViewport.width) ||
      plan.landscapeRailFit && frame.height !== paintedViewport.height;
    if (resized) {
      if (reveal?.activation && sameSelection(view.selection, reveal.selection)) pendingReveal = reveal;
      queue();
    } else if (pendingEntrance && presentation === "calendar") {
      pendingEntrance = false;
      entrance.play(() => {
        const dates = new Map(timeline.nodes.map(({ record, bounds }) => [record.id, bounds?.start ?? Infinity]));
        const date = (node: Element) => {
          const action = parseActionKey(node.getAttribute("data-gt-action") ?? undefined);
          return action?.kind === "node" ? dates.get(action.id) ?? Infinity : Infinity;
        };
        const cards = entranceSequence(labels, ".gt-node-label, .gt-group-label, .gt-phone-row",
          { translate: "0 6px", opacity: 0 }, 130, 260, 0)
          .map((card) => ({ card, at: date(card.node) })).sort((a, b) => a.at - b.at).map(({ card }) => card);
        const step = Math.min(motionTiming.stagger, 260 / Math.max(1, cards.length - 1));
        const scale = frame.vertical ? "1 0" : "0 1";
        // Fade each route layer once: a fade per route gave every route its own compositor layer, and
        // committing those layers blocked the main thread past the 50 ms task budget on slower runners.
        const routeLayers = ":is(.gt-calendar-wires, .gt-calendar-terminals, .gt-detail-terminals)";
        const layers = [...surface.querySelectorAll(routeLayers)].filter((layer) => layer.querySelector("[data-route-ids]"));
        return [
          { node: axis, from: { scale, opacity: 0 }, delay: 0, duration: 200 },
          ...entranceSequence(surface, ":is(.gt-lane-title, .gt-grid):not(.gt-overscan *)", { opacity: 0 }, 55, 190, 75),
          ...cards.map((card, i) => ({ ...card, delay: card.delay + step * i })),
          ...entranceSequence(svg, ".gt-duration:not(.gt-overscan *)", { scale, opacity: 0 }, 130, 260, 260),
          ...layers.map((node) => ({ node, from: { opacity: 0 }, delay: 430, duration: 200 })),
          ...entranceSequence(surface, `[data-route-ids]:not(${routeLayers} *)`, { opacity: 0 }, 430, 200, 80),
        ];
      }, true);
    }
    panned = false;
    if (!resized) finishListActivation(reveal);
  }

  function finishListActivation(reveal: RevealIntent | undefined) {
    if (reveal?.activation && sameSelection(view.selection, reveal.selection)) {
      // The DOM range and measured card are now committed; a host may open a modal synchronously.
      if (!reveal.activation.suppressDetails) showSelection(reveal.activation.focusDetails);
      else syncListSelection();
      if (reveal.activation.previousLevel !== undefined) notify(reveal.activation.previousLevel);
    }
  }

  let paintedUnit: CalendarTicks["unit"] | undefined;
  let trailingDays = 0;
  const panExtent = (extra = trailingDays) => ({ start: extent().start, end: extent().end + extra });
  // The retained world extends beyond the time viewport. Use the measured boxes
  // rather than forcing layout or changing tab order on every animation frame.
  function syncCalendarTabStops() {
    if (!paintedFrame || presentation !== "calendar") return;
    const vertical = paintedFrame.orientation === "vertical";
    const limit = paintedFrame.inset + paintedFrame.length + axisInset;
    const focused = active();
    for (const button of surface.querySelectorAll<HTMLButtonElement>("button[data-gt-action]:not(.gt-hit, .gt-lifespan-name)")) {
      const start = parseFloat(vertical ? button.style.top : button.style.left) + committedOffset;
      const extent = parseFloat(vertical ? button.style.height : button.style.width);
      const clipped = start >= limit || start + extent <= 0;
      const tabIndex = clipped ? -1 : 0;
      if (button.tabIndex !== tabIndex) button.tabIndex = tabIndex;
      if (clipped && button === focused) viewport.focus({ preventScroll: true });
    }
  }
  let routeStart: ((finish?: boolean) => void) | undefined;
  // Batched routes keep yielding during a drag; they draw in world coordinates under the pan transform.
  let routesBatched = false;
  let routeChannel: MessageChannel | undefined;
  let routeRevision = 0;
  function deferRoutes(draw: () => Generator<void, void>, batched: boolean, afterFrames: number, frameSlice?: number) {
    if (!routeChannel) {
      routeChannel = new win!.MessageChannel();
      routeChannel.port1.onmessage = ({ data }) => {
        if (data === routeRevision) routeStart?.();
      };
    }
    const revision = ++routeRevision;
    routesBatched = batched;
    const work = draw();
    routeStart = (finish = false) => {
      // Draw as many batches as fit a slice well under the 50 ms long-task budget (or the per-frame slice), then yield.
      const until = win!.performance.now() + (frameSlice ?? 20);
      let next = work.next();
      while (!next.done && (finish || win!.performance.now() < until)) next = work.next();
      if (next.done) routeStart = undefined;
      else if (frameSlice) wait(1);
      else routeChannel!.port2.postMessage(revision);
    };
    // Start after the browser has had a chance to paint the new marks and axis (and, for a data change, to
    // start its FLIP), so the relationship layer renders in a later frame.
    const wait = (frames: number) => {
      if (routeRevision !== revision || destroyed) return;
      if (frames) win!.requestAnimationFrame(() => wait(frames - 1));
      else if (routeStart) routeChannel!.port2.postMessage(revision);
    };
    wait(afterFrames);
  }
  function fadeInChangeRoutes() {
    // Relationships drawn after a data change join its FLIP late; they fade in as the immediate wires would.
    if (!changes.running()) return;
    for (const layer of surface.querySelectorAll(":is(.gt-calendar-wires, .gt-detail-terminals, .gt-route-labels)")) {
      if (layer.childElementCount) changes.animate(layer, [{ opacity: 0 }, { opacity: 0, offset: 0.6 }, { opacity: 1 }]);
    }
  }
  function restoredCamera(requested: TimeDomain, room: number) {
    const days = requested.end - requested.start;
    if (requested.end <= extent().end || requested.start >= extent().end || days > extent().end - extent().start) return;
    return clampDomain(requested, panExtent(room)).domain;
  }
  function cardDomain(layout: Layout<N, E>, id: string, axisLength: number, vertical: boolean, room = trailingDays) {
    const card = layout.marks.find(({ entry }) => entry.kind === "group"
      ? entry.members.some(m => m.record.id === id) : entry.node.record.id === id);
    if (!card) return;
    const { entry, label } = card;
    let start = entry.kind === "group" ? entry.bounds.start : entry.node.bounds.start;
    const daysPerPixel = span() / axisLength;
    let end = start + (vertical ? label.height : label.width) * daysPerPixel;
    const limit = panExtent(room);
    if (entry.kind === "group") {
      const anchor = entry.members.find(m => m.record.id === id)!.bounds.start;
      const right = Math.min(anchor + 4 * daysPerPixel, limit.end);
      // A transitive collision chain can span multiple screens. Prefer the member
      // over its summary when showing both would require a change of scale.
      if (right - start > span()) {
        start = anchor;
        end = right;
      } else {
        end = Math.max(end, right);
      }
    }
    // At an exact sub-day scale, the measured card can round to a single day value.
    // Keep the normal node reveal when its optional measured bounds are unrepresentable.
    const width = end - start;
    if (width > 0 && Number.isFinite(width) && Number.isFinite(1 / width)) {
      return revealDomain(view.domain, { start, end }, limit).domain;
    }
  }
  function trailingRoom(layout: Layout<N, E>, annotations: ReturnType<typeof layoutTimeAnnotations>,
    axisLength: number, vertical: boolean) {
    // Allow the last card to scroll fully into view without changing fit, the data
    // extent or the scale used to determine collisions.
    let room = 0;
    const { start: firstDay, end: lastDay } = extent();
    const isExactCamera = exactDomain?.start === view.domain.start && exactDomain.end === view.domain.end;
    const days = isExactCamera ? Math.min(span(), lastDay - firstDay) : span();
    for (const { event, size } of annotations.events) {
      const start = annotationBounds(event.placement)?.[0];
      if (start !== undefined && start <= lastDay) {
        room = Math.max(room, start - lastDay + (vertical ? size.height : size.width) / axisLength * days);
      }
    }
    for (const { entry, label } of layout.marks) {
      const start = entry.kind === "group" ? entry.bounds.start : entry.node.bounds.start;
      const footprint = vertical ? label.height : label.width;
      room = Math.max(room, start - lastDay + footprint / axisLength * days);
    }
    return room;
  }
  function finishPaint({ shownLevel, axisLength, vertical, carry: { source, rebaseGesture } }: PaintFrame, phone: boolean) {
    paintedFrame = { level: shownLevel, domain: view.domain, orientation: view.orientation, length: axisLength,
      inset: vertical ? axisInset : headingInset, phone };
    paintedLaneFocus = view.focusedLane;
    syncCalendarTabStops();
    if (presentation === "calendar" && !panned && !playback.active()) motion.paint(source, paintedFrame, zoomInput);
    else motion.stop();
    if (!pinching && zoomInput === "pinch") motion.finish();
    if (rebaseGesture) gestures.rebase();
    zoomInput = "step";
  }
  const laneAnchorAt = (cross: number): LaneAnchor | undefined => {
    const world = viewport[scrollAxis()] + cross;
    const band = paintedLayout?.laneBands.find(({ cross: [start, end] }) =>
      world >= start && world < end + anchoredLaneGutter);
    if (!band) return;
    const [start, end] = band.cross;
    return { lane: band.id, fraction: (world - start) / (end + anchoredLaneGutter - start) };
  };
  const laneAnchorScroll = (layout: Layout<N, E>, point: LaneAnchor, cross: number) => {
    const band = layout.laneBands.find(({ id }) => id === point.lane);
    if (!band) return;
    const [start, end] = band.cross;
    return start + (end + anchoredLaneGutter - start) * point.fraction - cross;
  };
  const placeLaneAnchor = (layout: Layout<N, E>, point: LaneAnchor, cross: number) => {
    const scroll = laneAnchorScroll(layout, point, cross);
    if (scroll !== undefined) viewport[scrollAxis()] = scroll;
  };
  const moveDomain = (initial: TimeDomain, from: number, to: number, factor: number,
    initialLength: number, input: ZoomInput, lanePoint: LaneAnchor | undefined, cross: number) => {
    const bounds = extent();
    const span = initial.end - initial.start;
    const width = Math.min(bounds.end - bounds.start, Math.max(1, span / factor));
    const nextLevel = timelineLevel({ start: 0, end: width }, level);
    const anchor = Math.max(0, Math.min(1, from / initialLength));
    const nextInset = headingInsetFor(nextLevel, viewport.clientWidth, root.hasAttribute("data-flow"), view.orientation === "vertical");
    const nextLength = view.orientation === "vertical" ? length() : viewport.clientWidth - nextInset - axisInset;
    const destination = anchor + (to + headingInset - nextInset) / nextLength - from / initialLength;
    const start = initial.start + span * anchor - width * destination;
    const candidate = clampTimeWindow(start, start + width, width, bounds).domain;
    const unchanged = candidate.start === view.domain.start && candidate.end === view.domain.end;
    const domain = unchanged ? view.domain : candidate;
    if (unchanged && frame === null && lanePoint && paintedLayout) {
      placeLaneAnchor(paintedLayout, lanePoint, cross);
      return;
    }
    const vertical = view.orientation === "vertical";
    const origin = clientOrigin(vertical);
    laneZoomAnchor = lanePoint && { domain, point: lanePoint, cross };
    zoomAnchor = { domain, vertical, pixel: origin + to + headingInset,
      date: initial.start + span * from / initialLength, length: nextLength, origin: origin + nextInset, input };
    apply({ ...view, domain }, false, input);
  };
  const scrollAxis = () => view.orientation === "vertical" ? "scrollLeft" : "scrollTop";
  // Glide pans by the painted offset in pixels, which may overshoot the extent while it bounces.
  let panOffset = 0;
  let plotDragFromOrigin = false;
  // A press during a glide holds the painted offset, even past the extent, until it drags or lifts.
  let caught = false;
  // Keep the same world under the camera at release. A later full paint rebases its origin.
  let committedOffset = 0;
  let paintedPanOffset = 0;
  let markerDay: number | undefined;
  function syncMarker(domain: TimeDomain) {
    if (markerDay === undefined) return;
    // Keep the guide in world coordinates even when its fixed caption is out of range.
    relationshipMarker.style.visibility = markerDay < domain.start || markerDay >= domain.end ? "hidden" : "";
  }
  const setPan = (offset: number) => {
    if (!routesBatched) routeStart?.(true);
    playback.translateCursor(offset);
    paintedPanOffset = committedOffset + offset;
    plotFrame.style.setProperty("--gt-pan", `${paintedPanOffset}px`);
    panVisibility?.(paintedPanOffset, true);
    paintLifespanPan?.(paintedPanOffset);
    if (!plotFrame.hasAttribute("data-gt-overscan")) plotFrame.setAttribute("data-gt-overscan", "");
    // The range and paused playback date follow the moving view; ticks move with the drawing.
    if (dragDomain) showRange(dragDomain);
  };
  const showRange = (domain: TimeDomain) => {
    syncMarker(domain);
    const text = paintedUnit === undefined ? range.textContent : formatCalendarRange(domain, paintedUnit);
    if (range.textContent !== text) {
      range.textContent = text;
      range.title = text ?? "";
    }
    range.dataset.gtStart = String(domain.start);
    range.dataset.gtEnd = String(domain.end);
    playback.previewStart(domain.start);
  };
  const clearPan = () => {
    paintedPanOffset = committedOffset;
    playback.translateCursor(0);
    if (committedOffset) plotFrame.style.setProperty("--gt-pan", `${committedOffset}px`);
    else plotFrame.style.removeProperty("--gt-pan");
    plotFrame.toggleAttribute("data-gt-overscan", committedOffset !== 0);
    panVisibility?.(committedOffset, false);
  };
  const settleDrag = (commit: boolean) => {
    glide.stop();
    caught = false;
    const domain = dragDomain;
    const moved = commit && domain && (domain.start !== view.domain.start || domain.end !== view.domain.end);
    const scaleChanged = moved && Math.abs(domain.end - domain.start - span()) > 1e-9 * span();
    surface.classList.remove("is-gliding");
    dragDomain = undefined;
    panOffset = 0;
    plotDragFromOrigin = false;
    if (moved) {
      restoreDomain = undefined;
      pendingReveal = undefined;
      if (!scaleChanged) committedOffset += (view.domain.start - domain.start) * length() / span();
      view = { ...view, domain };
      if (paintedFrame && !scaleChanged) paintedFrame = { ...paintedFrame, domain };
      if (!storyApplying) stopStory();
      playback.handle.pause();
      playback.commitPan(domain, committedOffset);
      trace.stop();
      showRange(domain);
      notify();
    } else showRange(view.domain);
    clearPan();
    if (moved && paintLaneContinuations) paintLaneContinuations(viewport[scrollAxis()]);
    else paintLifespanPan?.(committedOffset);
    syncCalendarTabStops();
    if (lists.isOpen()) updateEndpointVisibility?.();
    markOnScreen();
    if (scaleChanged || Math.abs(committedOffset) > 3 * length()) {
      panned = true;
      queue();
    }
  };
  const panLimits = () => {
    const bounds = panExtent();
    return { min: (view.domain.start - (bounds.end - span())) / span() * length(),
      max: (view.domain.start - bounds.start) / span() * length() };
  };
  const startAt = (offset: number) => view.domain.start - offset * span() / length();
  const panTo = (offset: number) => {
    const { min, max } = panLimits();
    const start = startAt(Math.min(max, Math.max(min, offset)));
    panOffset = offset;
    dragDomain = clampTimeWindow(start, start + span(), span(), panExtent()).domain;
    setPan(offset);
  };
  const snapStart = (start: number) => {
    const end = start + span();
    if (end === start) return start;
    const snapped = snapCalendarDay(start, { start, end }, length());
    return Number.isFinite(snapped) ? snapped : start;
  };
  const startGlide = () => {
    caught = false;
    const { min, max } = panLimits();
    const started = glide.release({ x: panOffset, y: 0 }, {
      bounds: { minX: min, maxX: max, minY: 0, maxY: 0 },
      settle: ({ x }) => ({ x: (view.domain.start - snapStart(startAt(x))) * length() / span(), y: 0 }),
      paint: ({ x }) => panTo(x),
      done: ({ x }) => {
        const start = startAt(x);
        const snapped = snapStart(start);
        // Rest exactly on the round unit rather than on its pixel approximation.
        if (Math.abs(snapped - start) * length() / span() < 0.5) {
          dragDomain = clampTimeWindow(snapped, snapped + span(), span(), panExtent()).domain;
        }
        commitGlide();
      },
    });
    if (started) surface.classList.add("is-gliding");
    return started;
  };
  function cancelCameraInput() {
    caught = false;
    gestures.clear();
    if (dragDomain || glide.active) {
      previewController.setPanning(false);
      settleDrag(false);
    }
    syncMarker(view.domain);
    zoomAnchor = undefined;
  }
  /** Discard a running glide when another source replaces the view. */
  function dropGlide() {
    if (!glide.active && !caught) return;
    caught = false;
    glide.stop();
    surface.classList.remove("is-gliding");
    dragDomain = undefined;
    panOffset = 0;
    clearPan();
    previewController.setPanning(false);
  }
  /** Commit a running glide where it is now, so the next input starts from the shown value. */
  function haltGlide() {
    if (!glide.active && !caught) return false;
    commitGlide();
    return true;
  }
  /** Stop a glide at its painted offset so a new drag continues from it, past the extent if need be. */
  const catchGlide = () => {
    if (!glide.active) return false;
    glide.stop();
    glide.reset();
    caught = true;
    return true;
  };
  const commitGlide = () => {
    previewController.setPanning(false);
    settleDrag(true);
    // Paint the committed view in this task so the released pan offset never flashes back.
    if (frame !== null) {
      win.cancelAnimationFrame(frame);
      frame = null;
      paint();
    }
  };
  viewport.addEventListener("scroll", () => {
    // Time moves by panning, never by scrolling: a programmatic scroll such as focus could otherwise
    // leave the plot's leading edge clipped behind a hidden overflow with no way to scroll it back.
    const time = view.orientation === "vertical" ? "scrollTop" : "scrollLeft";
    if (viewport[time]) viewport[time] = 0;
    const cross = viewport[scrollAxis()];
    const moved = cross !== crossScroll;
    if (moved) {
      crossScroll = cross;
    }
    if (!surface.classList.contains("is-panning")) paintLaneContinuations?.(cross, true);
    else if (moved) panVisibility?.(paintedPanOffset, true, true);
  }, { signal });
  const outerScroll = (event: Event) => {
    const target = event.target;
    if (target !== win && target !== doc && !(target instanceof Element && target !== viewport &&
        (target.contains(viewport) || target.contains(host)))) {
      if (target instanceof Element && target.contains(stubs)) positionDetails();
      return;
    }
    if (paintLaneContinuations && !surface.classList.contains("is-panning")) {
      paintLaneContinuations?.(viewport[scrollAxis()], true);
    } else {
      panVisibility?.(paintedPanOffset, true, true);
      updateEndpointVisibility?.();
      positionDetails();
    }
  };
  win.addEventListener("scroll", outerScroll, { signal, passive: true, capture: true });
  const tree = host.getRootNode();
  if (tree instanceof ShadowRoot) tree.addEventListener("scroll", outerScroll, { signal, passive: true, capture: true });
  const listTree = listRoot?.getRootNode();
  if (listTree instanceof ShadowRoot && listTree !== tree) {
    listTree.addEventListener("scroll", outerScroll, { signal, passive: true, capture: true });
  }
  const zoomNamed = (domain: TimeDomain, from: number, factor: number, toPixel?: number,
    anchorCross?: (next: TimelineView) => void) => {
    const bounds = namedExtent();
    let next = zoomDomain(domain, factor, from, bounds).domain;
    if (toPixel !== undefined) {
      const { inset, length } = named.nextGeometry({ ...view, domain: next });
      // A larger destination header can cover the pointer; anchor to the nearest plot edge then.
      const fraction = Math.max(0, Math.min(1, (toPixel - inset) / length));
      const anchor = domain.start + from * (domain.end - domain.start);
      const width = next.end - next.start;
      const start = anchor - fraction * width;
      next = clampTimeWindow(start, start + width, width, bounds).domain;
    }
    named.clearHighlight();
    const nextView = { ...view, domain: next };
    anchorCross?.(nextView);
    if (anchorCross && view.domain.start === next.start && view.domain.end === next.end) queue();
    apply(nextView, false, "wheel");
  };
  let namedDrag: TimeDomain | undefined;
  let namedDragRollback: TimeDomain | undefined;
  let namedDragLength = 0;
  let namedDragFraction = 0;
  let namedDragFromOrigin = false;
  const needsDragOrigin = (camera: TimeDomain, bounds: TimeDomain) =>
    camera.end - camera.start < 1 || (camera.start === exactDomain?.start && camera.end === exactDomain.end &&
      (camera.start < bounds.start || camera.end > bounds.end));
  const resetNamedDragOrigin = () => {
    namedDrag = undefined;
    namedDragFraction = 0;
  };
  const gestures = bindTimelineGestures(surface, {
    position(event) {
      const bounds = viewport.getBoundingClientRect();
      if (namedOptions && presentation === "calendar") {
        return view.orientation === "vertical"
          ? { along: event.clientY - bounds.top - viewport.clientTop, cross: event.clientX - bounds.left - viewport.clientLeft }
          : { along: event.clientX - bounds.left - viewport.clientLeft, cross: event.clientY - bounds.top - viewport.clientTop };
      }
      return view.orientation === "vertical"
        ? { along: event.clientY - bounds.top - viewport.clientTop - axisInset,
          cross: event.clientX - bounds.left - viewport.clientLeft }
        : { along: event.clientX - bounds.left - viewport.clientLeft - headingInset,
          cross: event.clientY - bounds.top - viewport.clientTop };
    },
    move(from, to, cross) {
      if (namedOptions && presentation === "calendar") {
        if (cross) viewport[scrollAxis()] -= cross;
        if (from === to) return;
        const bounds = namedExtent();
        if (!namedDrag) {
          namedDrag = view.domain;
          namedDragRollback ??= namedDrag;
          namedDragLength = named.geometry().length;
          namedDragFromOrigin = needsDragOrigin(namedDrag, bounds);
        }
        named.clearHighlight();
        const fraction = (from - to) / (namedDragFromOrigin ? namedDragLength : named.geometry().length);
        namedDragFraction += fraction;
        const camera = namedDragFromOrigin ? namedDrag : view.domain;
        const width = camera.end - camera.start;
        const shift = (namedDragFromOrigin ? namedDragFraction : fraction) * width;
        const domain = clampTimeWindow(camera.start + shift, camera.end + shift, width, bounds).domain;
        apply({ ...view, domain }, false, "wheel");
        return;
      }
      revealStartLanes = false;
      previewController.setPanning(true);
      // Reading the scroll offset would force a restyle of the whole plot just after the drag class changes it.
      if (cross) viewport[scrollAxis()] -= cross;
      const delta = to - from;
      if (!delta) return;
      const bounds = panExtent();
      if (needsDragOrigin(view.domain, bounds)) {
        plotDragFromOrigin = true;
        panOffset += delta;
        const width = span();
        const shift = -panOffset / length() * width;
        dragDomain = clampTimeWindow(view.domain.start + shift, view.domain.end + shift, width, bounds).domain;
        const previewOffset = (view.domain.start - dragDomain.start) / width * length();
        if (Math.abs(previewOffset) <= 3 * length() && dragDomain.end - dragDomain.start === width) setPan(previewOffset);
        else showRange(dragDomain);
        return;
      }
      if (gliding()) {
        if (!dragDomain) {
          panOffset = 0;
          glide.reset();
        }
        const { min, max } = panLimits();
        const next = panOffset + delta;
        panTo(next > max || next < min ? panOffset + delta * glideTiming.resistance : next);
        glide.track({ x: panOffset, y: 0 });
        return;
      }
      const start = (dragDomain ?? view.domain).start - delta / length() * span();
      dragDomain = clampTimeWindow(start, start + span(), span(), panExtent()).domain;
      setPan((view.domain.start - dragDomain.start) / span() * length());
    },
    endDrag(commit) {
      if (namedOptions && presentation === "calendar") {
        if (!commit && namedDragRollback) apply({ ...view, domain: namedDragRollback });
        namedDragRollback = undefined;
        resetNamedDragOrigin();
        return;
      }
      // A cancelled drag that began by catching a glide still springs back inside the extent.
      if (!plotDragFromOrigin && (commit || caught) && dragDomain && gliding() && startGlide()) return;
      previewController.setPanning(false);
      settleDrag(commit);
      if (!panned) win.requestAnimationFrame(() => {
        if (!destroyed && !surface.classList.contains("is-panning")) paintLaneContinuations?.(viewport[scrollAxis()], true);
      });
    },
    zoom(at, factor) {
      if (namedOptions && presentation === "calendar") {
        const { inset, length } = named.nextGeometry(view);
        const fraction = Math.max(0, Math.min(1, (at.along - inset) / length));
        const anchor = named.crossAnchor(at.cross);
        zoomNamed(view.domain, fraction, factor, at.along, next => anchor(next, at.cross));
        return;
      }
      haltGlide();
      settleDrag(true);
      moveDomain(view.domain, at.along, at.along, factor, length(), "wheel", laneAnchorAt(at.cross), at.cross);
      prepareStepZoom();
    },
    startPinch(at) {
      if (namedOptions && presentation === "calendar") {
        resetNamedDragOrigin();
        const domain = view.domain, { inset, length } = named.nextGeometry(view);
        const from = Math.max(0, Math.min(1, (at.along - inset) / length));
        const anchor = named.crossAnchor(at.cross);
        return (to, factor) => zoomNamed(domain, from, factor, to.along, next => anchor(next, to.cross));
      }
      previewController.setPanning(true);
      haltGlide();
      settleDrag(true);
      pinching = true;
      const domain = view.domain;
      const axis = scrollAxis();
      const crossOrigin = viewport[axis];
      const lanePoint = laneAnchorAt(at.cross);
      const initialLength = length();
      return (to, factor) => {
        if (!lanePoint) viewport[axis] = crossOrigin + at.cross - to.cross;
        moveDomain(domain, at.along, to.along, factor, initialLength, "pinch", lanePoint, to.cross);
      };
    },
    endPinch() {
      pinching = false;
      motion.finish();
    },
  }, signal);
  const glideInput = motionEffect(() => {
    const listeners = new win.AbortController();
    const capture = { capture: true, signal: listeners.signal };
    let stoppedByTap = false;
    // A press during a glide stops it where it is, like native momentum scrolling, and does not activate.
    surface.addEventListener("pointerdown", () => {
      stoppedByTap = catchGlide();
    }, capture);
    // A press that caught a glide and lifted without dragging settles from where it holds:
    // back inside the extent, then onto the round unit.
    const lift = () => {
      if (!caught || surface.classList.contains("is-panning")) return;
      if (!startGlide()) commitGlide();
    };
    surface.addEventListener("pointerup", lift, capture);
    surface.addEventListener("pointercancel", lift, capture);
    surface.addEventListener("click", (event) => {
      if (!stoppedByTap || !event.detail) return;
      stoppedByTap = false;
      event.preventDefault();
      event.stopImmediatePropagation();
    }, capture);
    viewport.addEventListener("keydown", haltGlide, capture);
    // Toolbar, picker and other controls outside the plot build their view from the committed range.
    const outside = (event: Event) => {
      if (!(event.target instanceof Node && surface.contains(event.target))) haltGlide();
    };
    root.addEventListener("pointerdown", outside, capture);
    root.addEventListener("keydown", outside, capture);
    return () => {
      listeners.abort();
      haltGlide();
    };
  });
  motionSettings.observe("glide", () => glideInput(!destroyed && gliding()));
  motionSettings.observe("trace", () => {
    if (showingColumns && motionSettings.enabled("trace") && view.selection?.kind === "node") queue();
  });
  const closeSelectionDetails = () => {
    if (!aggregateKey && inspector.dataset.eventDetail === undefined && view.selection) {
      apply({ ...view, selection: null }, true);
    } else {
      clearAggregate();
      closeDetails(true);
    }
    if (!detailsEnabled) inspector.remove();
    detailOrigin = undefined;
    revealedOrigin = undefined;
  };
  const handleClick = (event: PointerEvent) => {
    if (!(event.target instanceof Element)) return;
    const target = event.target.closest<HTMLButtonElement>("button");
    if (!target || !(root.contains(target) || listRoot?.contains(target))) return;
    if (target.dataset.gtControl === "close") {
      closeSelectionDetails();
      return;
    }
    if (target.dataset.gtControl === "reveal" && view.selection) {
      const switched = presentation === "relationships";
      if (switched) {
        changePresentation("calendar");
        showSelection(false);
      }
      reveal(view.selection, true, true);
      if (switched) options.onPresentationChange?.(presentation);
      return;
    }
    const key = target.dataset.gtAction;
    if (!key) return;
    const action = parseActionKey(key);
    if (!action) return;
    const { kind, id } = action;
    if (kind === "event") {
      const event = allAnnotations.events.find(({ record }) => record.id === id);
      if (!event) return;
      if (pendingReveal?.activation) pendingReveal.activation.suppressDetails = true;
      dismiss();
      clearAggregate();
      target.focus({ preventScroll: true });
      target.setAttribute("aria-keyshortcuts", "F2");
      setOrigin(target);
      const { source } = event.record;
      const line = el(doc, "p", "", describePlacement(event.placement, describeExactDate));
      if (source) line.append(` \u2014 ${source}`);
      appendCitations(line, allAnnotations.eventCitations.get(id));
      if (!detailsEnabled && !inspector.isConnected) {
        inspector.classList.remove("gt-inspector");
        inspector.classList.add("gt-event-details");
        inspector.setAttribute("aria-label", "Timeline event details");
        root.insertBefore(inspector, measure);
      }
      openDetails(event.record.label, [line], false);
      inspector.dataset.eventDetail = "";
      return;
    }
    const origin = preview.contains(target) ? previewController.trigger :
      target.classList.contains("gt-hit") ? findButton(surface, key) : target;
    if (target.classList.contains("gt-lifespan-name") && event.pointerType === "touch") {
      showPreview(target, false, false, true);
      return;
    }
    dismiss();
    if (origin && !inspector.contains(target)) {
      if (origin instanceof HTMLButtonElement && surface.contains(origin)) previewController.suppress(origin);
      focusControl(origin);
    }
    if (kind === "node" || kind === "edge") {
      if (!(kind === "node" ? timeline.graph.node(id) : timeline.graph.edge(id))) return;
      const selection = { kind, id };
      const changed = !sameSelection(selection, view.selection);
      if (!inspector.contains(target)) setOrigin(origin, key);
      if (target.dataset.gtListKey) {
        reveal(selection, false, true, true);
        return;
      }
      const activation = pendingReveal?.activation;
      if (activation && !changed) {
        delete activation.suppressDetails;
        return;
      }
      if (changed) pendingReveal = undefined;
      // A plotted node in a settled vertical column doesn't change layout. Edge selection
      // can reprioritize routes, and lineage tracing needs a paint to materialize hidden strokes.
      const updateInPlace = changed && kind === "node" && view.selection?.kind !== "edge" && origin?.dataset.gtAction === key &&
        surface.contains(origin) &&
        presentation === "calendar" && showingColumns && paintedFrame && frame === null && !painting &&
        wireEndpoint === undefined && (!panVisibility || refreshSelectedPlot) && !motionSettings.enabled("trace");
      if (changed) {
        // A plot click selects in the camera the reader actually clicked, not an unpainted reveal.
        const domain = activation && paintedFrame ? paintedFrame.domain : view.domain;
        view = { ...view, selection, domain };
        if (activation) showRange(domain);
        if (updateInPlace) {
          laneRevealKey = key;
          foldedFocus = undefined;
          setPressed(surface);
          syncLifespanFeedback();
          refreshSelectedPlot?.();
        } else {
          selectionChanged = true;
          queue();
        }
      }
      const inRelationshipPanel = presentation === "relationships" && context.contains(target);
      const navigate = kind === "node" && inRelationshipPanel;
      showSelection(inspector.contains(target));
      if (updateInPlace) updateEndpointVisibility?.();
      if (navigate) {
        const title = context.querySelector("h3");
        if (title) {
          focusControl(title);
          title.scrollIntoView({ behavior: "instant", block: "nearest", inline: "nearest" });
        }
      } else if (inRelationshipPanel && !target.isConnected) {
        focusControl(relationshipControl(key, target) ?? picker);
      }
      if (changed) notify(activation?.previousLevel);
    } else {
      const group = kind === "group" ? layout?.groups.find(({ mark }) =>
        mark.entry.kind === "group" && mark.entry.id === id) : undefined;
      const route = kind === "route" ? layout?.routes.find(({ edges }) =>
        JSON.stringify(edges.map(({ record }) => record.id)) === id) : undefined;
      const detail = kind === "route" ? detailBundles.get(id) : undefined;
      if (group?.mark.entry.kind !== "group" && !route && !detail) return;
      if (pendingReveal?.activation) pendingReveal.activation.suppressDetails = true;
      setOrigin(origin);
      if (aggregateKey !== key) clearAggregate();
      aggregateKey = key;
      syncLifespanFeedback();
      origin?.setAttribute("aria-pressed", "true");
      origin?.setAttribute("aria-keyshortcuts", origin instanceof HTMLButtonElement && isPhoneRow(origin) ? "F2 ArrowDown" : "F2");
      const title = group?.mark.entry.kind === "group" ? group.mark.entry.title : detail?.title ?? routeName(route!);
      announceSelection(key, title);
      if ((event.pointerType === "touch" || !detailsEnabled) && origin instanceof HTMLButtonElement) {
        closeDetails(false);
        setOrigin(origin);
        showPreview(origin, false, false, true);
        return;
      }
      if (group?.mark.entry.kind === "group") {
        const { members } = group.mark.entry;
        openDetails(title, [
          el(doc, "p", "", `${members.length} members · ${clusterSpan(members, level)}`),
          el(doc, "p", "", "Members keep their own dates and relationships."),
          list(members.map(memberButton)),
          ...(group.internalEdges.length ? [el(doc, "h4", "", "Within this group"),
            list(group.internalEdges.map(({ record }) => edgeButton(record)))] : []),
        ], false);
      } else if (detail || route) {
        openDetails(title, [
          list((detail?.edges ?? route!.edges).map(({ record }) => edgeButton(record))),
        ], false);
      }
    }
  };
  root.addEventListener("click", handleClick, { signal });
  listRoot?.addEventListener("click", handleClick, { signal });
  const focusInCard = (card: HTMLElement, target: HTMLElement | null) => {
    if (!target) return;
    target.focus({ preventScroll: true });
    const top = card.getBoundingClientRect().top + card.clientTop;
    const rect = target.getBoundingClientRect();
    card.scrollTop += rect.top < top ? rect.top - top : Math.max(0, rect.bottom - top - card.clientHeight);
  };
  const detailsKey = (event: KeyboardEvent) => {
    if (!(event.target instanceof HTMLElement)) return false;
    const target = event.target;
    if (event.key === "F2" && !event.altKey && !event.ctrlKey && !event.metaKey) {
      const current = detailsEnabled && view.selection ? actionKey(view.selection.kind, view.selection.id) : undefined;
      if (inspector.hidden && current !== undefined && target.dataset.gtAction === current) {
        setOrigin(target, current);
        showSelection(false);
      }
      if (inspector.hidden) return false;
      const selectionKey = !aggregateKey && inspector.dataset.eventDetail === undefined ? current : undefined;
      const matchesOrigin = target === detailOrigin || (detailOrigin?.dataset.gtListKey
        ? target.dataset.gtListKey === detailOrigin.dataset.gtListKey
        : !!detailOrigin?.dataset.gtAction && target.dataset.gtAction === detailOrigin.dataset.gtAction);
      const matchesSelection = selectionKey !== undefined && target.dataset.gtAction === selectionKey;
      if (!matchesSelection && !(matchesOrigin && detailOriginSelection === selectionKey)) return false;
      detailOrigin = target;
      detailOriginSelection = selectionKey;
      rememberOrigin(target);
      focusInCard(inspector, inspector.querySelector("h3"));
    } else if (event.key === "Escape" && !inspector.hidden) closeSelectionDetails();
    else return false;
    event.preventDefault();
    return true;
  };
  listRoot?.addEventListener("keydown", detailsKey, { signal });
  root.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && previewController.onKey(event)) return;
    if (detailsKey(event)) return;
    if (event.key === "F2" && !preview.hidden && previewController.trigger === event.target &&
        previewController.trigger.dataset.gtAction === aggregateKey) {
      focusInCard(preview, preview.querySelector("li button"));
      event.preventDefault();
      return;
    }
    if (event.key !== "Escape" && previewController.onKey(event)) return;
    if (!preview.hidden && inspector.hidden && event.key === "Escape") {
      dismiss(true);
      event.preventDefault();
      return;
    }
    if (event.key === "Escape" && view.focusedLane !== undefined && presentation === "calendar") {
      exitLaneFocus();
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
    recheckCrossGutter = true;
    clearMeasured();
    queue();
  };
  const resizeObserver = new ResizeObserver((entries) => {
    drawRelationshipWires();
    const size = viewportSize();
    if (entries.some(({ target }) => target !== viewport) ||
        size.width !== paintedViewport?.width || size.height !== paintedViewport.height) queue();
  });
  host.append(root);
  resizeObserver.observe(viewport);
  if (switchable) resizeObserver.observe(context);
  win.addEventListener("resize", () => {
    if (paintedLandscapeRailFit && presentation === "calendar") queue();
  }, { signal });
  shortViewport.addEventListener("change", resize, { signal });
  doc.fonts.addEventListener("loadingdone", resize, { signal });
  refreshCatalogue();
  showSelection(false);
  function storyBounds(ids: readonly string[]) {
    let start = Infinity, end = -Infinity;
    for (const id of ids) {
      const node = nodeById(id);
      const edge = node ? undefined : timeline.graph.edge(id);
      const bounds = node ? node.bounds : edge ? edgeDateBounds(edge.id) ?? edgeBounds(edge) : null;
      if (!bounds) continue;
      start = Math.min(start, bounds.start);
      end = Math.max(end, bounds.end);
    }
    return start <= end ? { start, end } : null;
  }
  // The camera frames the records' calendar bounds: layout coordinates, never transformed boxes.
  function storyDomain(step: TimelineStoryStep): TimeDomain {
    const target = step.view;
    if (!target) return view.domain;
    if ("domain" in target) return clampDomain({ ...target.domain }, extent()).domain;
    const bounds = storyBounds(target.focus);
    if (!bounds) return view.domain;
    const width = Math.max(bounds.end - bounds.start, 30);
    const middle = (bounds.start + bounds.end) / 2;
    const half = width * 0.62;
    return clampDomain({ start: middle - half, end: middle + half }, extent()).domain;
  }
  function paintStoryHighlights(animate = false) {
    const ids = storyHighlights;
    for (const fade of storyFades) fade.cancel();
    storyFades = [];
    const before = animate ? new Set(surface.querySelectorAll("[data-gt-story-step]")) : undefined;
    for (const element of surface.querySelectorAll("[data-gt-story-step]")) element.removeAttribute("data-gt-story-step");
    if (!ids || presentation !== "calendar") return;
    const member = (kind: "node" | "edge", marked: readonly string[]) => marked.some((id) => {
      if (ids.has(id)) return true;
      if (kind === "node") return false;
      const edge = timeline.graph.edge(id);
      return Boolean(edge && ids.has(edge.source) && ids.has(edge.target));
    });
    const quiet = new Set<Element>();
    for (const { element, kind, ids: marked } of plotMarks()) {
      if (!member(kind, marked)) quiet.add(element);
    }
    for (const element of quiet) element.setAttribute("data-gt-story-step", "quiet");
    if (!before) return;
    // Emphasis-only steps fade HTML marks through compositor opacity. SVG marks dim through paint
    // opacity (no compositing group per mark), which is not animated, so they change instantly.
    for (const element of new Set([...before, ...quiet])) {
      if (before.has(element) === quiet.has(element) || element instanceof SVGElement) continue;
      const [from, to] = quiet.has(element) ? [1, .35] : [.35, 1];
      storyFades.push(element.animate([{ opacity: from }, { opacity: to }],
        { duration: motionTiming.change, easing: motionEasing.move }));
    }
  }
  function alignStoryFocus() {
    const focus = storyFocus;
    storyFocus = undefined;
    if (!focus || presentation !== "calendar") return;
    const ids = new Set(focus);
    const vertical = view.orientation === "vertical";
    let low = Infinity, high = -Infinity;
    for (const label of labels.querySelectorAll<HTMLElement>(".gt-label[data-gt-action]:not(.gt-hit), .gt-phone-row[data-gt-action]")) {
      const action = parseActionKey(label.dataset.gtAction);
      if (!action || !("members" in action ? action.members : [action.id]).some((id) => ids.has(id))) continue;
      // Offsets ignore a running flip's translate, so the camera targets the resting plot.
      let at = 0;
      for (let node: HTMLElement | null = label; node && node !== surface; node = node.offsetParent as HTMLElement | null) {
        at += vertical ? node.offsetLeft : node.offsetTop;
      }
      low = Math.min(low, at);
      high = Math.max(high, at + (vertical ? label.offsetWidth : label.offsetHeight));
    }
    if (low > high) return;
    const axis = vertical ? "scrollLeft" : "scrollTop";
    const shown = vertical ? viewport.clientWidth : viewport.clientHeight;
    if (low >= viewport[axis] && high <= viewport[axis] + shown) return;
    viewport[axis] = Math.max(0, high - low > shown ? low - 8 : (low + high - shown) / 2);
  }
  const scrollStory = bindStory<TimelineStoryStep>(root, motionSettings, {
    check(step, field, reject) {
      const known = (id: unknown) => typeof id === "string" && Boolean(timeline.graph.node(id) ?? timeline.graph.edge(id));
      const target: unknown = step.view;
      if (target !== undefined) {
        const keys = target && typeof target === "object" ? Object.keys(target) : [];
        const { domain, focus } = (target ?? {}) as { domain?: TimeDomain; focus?: unknown };
        if (keys.length !== 1 || (keys[0] !== "domain" && keys[0] !== "focus")) {
          reject(`${field}.view`, "Expected { domain } or { focus }.");
        } else if (keys[0] === "domain" && !(domain && Number.isFinite(domain.start) && Number.isFinite(domain.end) &&
            domain.start < domain.end)) {
          reject(`${field}.view.domain`, "Expected finite UTC epoch days with start before end.");
        } else if (keys[0] === "focus") {
          if (!Array.isArray(focus) || !focus.length || !focus.every(known)) {
            reject(`${field}.view.focus`, "Expected timeline node or edge IDs.");
          } else if (!storyBounds(focus)) reject(`${field}.view.focus`, "These records have no plotted dates.");
        }
      }
      const selection: unknown = step.selection;
      if (selection !== undefined && selection !== null) {
        const { kind, id } = selection as { kind?: unknown; id?: unknown };
        if (!(kind === "node" ? typeof id === "string" && timeline.graph.node(id) :
            kind === "edge" ? typeof id === "string" && timeline.graph.edge(id) : false)) {
          reject(`${field}.selection`, "Expected a known { kind: \"node\" | \"edge\", id } or null.");
        }
      }
      if (Array.isArray(step.highlights) && !step.highlights.every(known)) {
        reject(`${field}.highlights`, "Expected timeline node or edge IDs.");
      }
    },
    show(step, animate) {
      const domain = storyDomain(step);
      const asked = step.selection;
      const selection = asked === undefined ? view.selection
        : asked && (asked.kind === "node" ? nodeById(asked.id) : timeline.graph.edge(asked.id)) ? { ...asked } : null;
      const changedHighlights = (step.highlights?.join("\u0000") ?? null) !==
        (storyHighlights ? [...storyHighlights].join("\u0000") : null);
      storyHighlights = step.highlights ? new Set(step.highlights) : undefined;
      storyFocus = step.view && "focus" in step.view ? step.view.focus : undefined;
      const next = { ...view, domain, selection };
      if (domain.start === view.domain.start && domain.end === view.domain.end && sameSelection(selection, view.selection)) {
        if (changedHighlights) paintStoryHighlights(animate);
        alignStoryFocus();
        return;
      }
      // Sample the resting or mid-flip marks now, so the next paint retargets from where they are.
      if (animate) storyStart = storyFlip.capture();
      if (!sameSelection(selection, view.selection)) setOrigin(undefined);
      storyApplying = true;
      try {
        apply(next);
      } finally {
        storyApplying = false;
      }
    },
    interrupt: stopStory,
    release() {
      storyHighlights = storyFocus = storyStart = undefined;
      for (const element of surface.querySelectorAll("[data-gt-story-step]")) element.removeAttribute("data-gt-story-step");
    },
  }, (panel) => header.after(panel), "gt");
  motionSettings.observe("playback", () => {
    const enabled = motionSettings.enabled("playback");
    if (playback.sync(enabled) && enabled && paintedFrame) queue();
  });
  paint();
  return {
    presentation: () => presentation,
    setMotion: motionSettings.setMotion,
    playback: playback.handle,
    story: scrollStory.handle,
    getView: clone,
    getLevel: () => level,
    setView: (next) => {
      const requested = parseTimelineView(next);
      cancelCameraInput();
      let parsed = normalizeLaneFocus(updateTimelineView(requested, timeline).view);
      // A camera saved after panning to the final label must round-trip.
      const sameScale = paintedFrame && requested.orientation === paintedFrame.orientation &&
        requested.domain.end - requested.domain.start === span() && requested.focusedLane === view.focusedLane;
      const restore = requested.domain.end > extent().end ? requested.domain : undefined;
      const domain = sameScale && restoredCamera(requested.domain, trailingDays);
      if (domain) parsed = { ...parsed, domain };
      if (parsed.orientation !== view.orientation) explicitOrientation = true;
      if (!sameSelection(parsed.selection, view.selection)) setOrigin(undefined);
      apply(parsed, false, "step", restore);
    },
    setOrientation: (orientation) => {
      explicitOrientation = true;
      apply(parseTimelineView({ ...view, orientation }));
    },
    setNamedLineage: (next) => {
      named.configure(next);
      named.index(timeline);
      const enteringNamedCalendar = !namedOptions && presentation === "calendar";
      const defaultChanged = next.defaultOrientation !== namedOptions?.defaultOrientation;
      namedOptions = next;
      if (defaultChanged && next.defaultOrientation) {
        apply(parseTimelineView({ ...view, orientation: next.defaultOrientation }));
      }
      if (enteringNamedCalendar) {
        renderRelationshipIndex();
        if (!inspector.hidden && !aggregateKey && inspector.dataset.eventDetail === undefined && view.selection) {
          showSelection(inspector.contains(active()));
        }
      }
      queue();
    },
    getVisibleLanes: () => view.focusedLane === undefined
      ? [...(namedOptions && presentation === "calendar" && chosenLanes.length
        ? chosenLanes : showingColumns ? shownLanes : timeline.lanes)] : [view.focusedLane],
    setVisibleLanes: (lanes) => {
      playback.handle.pause();
      markDataChange();
      chosenLanes = [...new Set(lanes)].filter((lane) => timeline.lanes.includes(lane));
      queue();
    },
    reveal,
    fit,
    reset: () => {
      cancelCameraInput();
      const resumeFocus = inspector.contains(active());
      pendingReveal = undefined;
      explicitOrientation = false;
      named.reset();
      apply(resetTimelineView(timeline, emptyDomain, namedOptions?.defaultOrientation));
      closeDetails(resumeFocus);
      viewport.scrollTo(0, 0);
    },
    resize,
    update(replacement) {
      cancelCameraInput();
      restoreDomain = undefined;
      playback.handle.stop();
      const result = updateTimelineView(view, replacement);
      const focused = active();
      const hadDetailFocus = inspector.contains(focused);
      const relationshipOrigin = focused instanceof HTMLElement && context.contains(focused) ? focused : undefined;
      const relationshipKey = relationshipOrigin?.dataset.gtAction;
      markDataChange();
      entrance.cancel();
      feedback.clear();
      pendingEntrance = entrance.enabled() && !changes.enabled();
      timeline = replacement;
      replaceModel(replacement);
      layout = undefined;
      paintedFrame = undefined;
      foldedFocus = undefined;
      motion.stop();
      stopStory();
      dropGlide();
      trace.stop();
      if (!pendingReveal?.activation || !sameSelection(result.view.selection, pendingReveal.selection)) {
        pendingReveal = undefined;
      }
      revealStartLanes = false;
      if (measured.size > 4096) clearMeasured();
      const previous = view;
      if (previous.focusedLane !== result.view.focusedLane) changeLaneFocus(result.view);
      view = result.view;
      syncLaneChip();
      refreshCatalogue();
      if (pendingReveal?.activation) refreshStory();
      else showSelection(hadDetailFocus);
      if (relationshipOrigin) {
        focusControl((relationshipKey && relationshipControl(relationshipKey, relationshipOrigin)) || picker);
      } else if (hadDetailFocus && inspector.hidden) {
        focusControl(presentation === "relationships" ? picker : viewport);
      }
      queue();
      if (result.selectionInvalidated || view.focusedLane !== previous.focusedLane || view.domain.start !== previous.domain.start ||
          view.domain.end !== previous.domain.end) notify();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      if (root.contains(active()) || listRoot?.contains(active())) {
        const temporaryTabStop = !host.hasAttribute("tabindex") && host.tabIndex < 0;
        if (temporaryTabStop) host.tabIndex = -1;
        focusControl(host);
        if (temporaryTabStop) host.removeAttribute("tabindex");
      }
      gestures.clear();
      abort.abort();
      motion.stop();
      changes.stop();
      scrollStory.destroy();
      stopStory();
      // Discard a held glide first so teardown never commits it and notifies the host.
      dropGlide();
      glideInput(false);
      stillGoing.destroy();
      entrance.cancel();
      feedback.destroy();
      trace.clear();
      playback.sync(false);
      motionSettings.destroy();
      resizeObserver.disconnect();
      if (frame !== null) win.cancelAnimationFrame(frame);
      early.port1.close();
    earlyRender.port1.close();
      routeChannel?.port1.close();
      root.remove();
      listRoot?.remove();
    },
  };
}
