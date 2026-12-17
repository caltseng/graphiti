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
  CalendarTicks, LabelSize, TimeDomain, Timeline, TimelineDensity, TimelineNode, TimelineOrientation, TimelineRoute, TimelineView,
} from "./timeline.js";
import { bindTimelineGestures } from "./timeline-gestures.js";
import { bindTimelineMotion, type MotionFrame, type ZoomInput } from "./timeline-motion.js";
import { bindTimelinePlayback, type TimelinePlaybackHandle } from "./timeline-playback.js";
import { bindListsPanel } from "./timeline-lists.js";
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
import { chartEntrance, edgeFeedback, entranceSequence } from "./chart-appearance.js";
import { checkedMotion, createGlide, createMotion, glideTiming, motionEasing, motionEffect, motionTiming, type MotionHandle,
  type MotionOption } from "./motion.js";
import { snapCalendarDay } from "./timeline-calendar.js";
import { bindStillGoing } from "./timeline-still-going.js";
import { bindDataFlip } from "./data-motion.js";
import { bindStory, type StoryHandle, type StoryStep } from "./story.js";
import { decorateDatedCard, decorateDetailCard, detailCardContent, detailCardLabel, usesDetailCards } from "./timeline-detail-cards.js";
import { decorateEventLabel, layoutTimeAnnotations, timeAnnotations, timelineAxis, trimAxisEnd } from "./timeline-months.js";
import type { TimeAnnotations } from "./timeline-months.js";
import { detailCaptionTexts, planDetailRelationships, type DetailRelationships } from "./timeline-detail-routes.js";
import { layoutOverview, overviewLabel, overviewRouteOverflow } from "./timeline-overview.js";
import { allowsCalendarPageFlow, isPhoneOverview, renderPhoneOverview } from "./timeline-phone-overview.js";
import {
  columnLaneMinimum, layoutVerticalColumns, narrowDetailOrientation, narrowPlotWidth,
  usesVerticalColumns,
} from "./timeline-vertical.js";
import { selectedStory, storyEmphasis, storySentences } from "./timeline-story.js";
import type { TimelineStory } from "./timeline-story.js";
import { bindTimelineSelection, kindLabel, sameSelection, timelineButton } from "./timeline-selection.js";
import type { TimelineSelectionOptions } from "./timeline-selection.js";
import { describeDateRange, describeMonthDate, startDay } from "./timeline-annotations.js";
import type { NormalizedPlacement } from "./temporal.js";

export type { TimelineLevel, TimelineLevelChange, TimelineTheme } from "./timeline-level.js";
export type { TimelinePlaybackHandle } from "./timeline-playback.js";
export type {
  TimelineContextPeriod, TimelineCuratedGroup, TimelineEvent, TimelineHeadlineRelationship, TimelinePresentationData,
} from "./timeline-presentation.js";

type Selection = NonNullable<TimelineView["selection"]>;

/** Camera for one story step: an explicit calendar window, or records framed by their dates. */
export type TimelineStoryView = { readonly domain: TimeDomain } | { readonly focus: readonly string[] };
/** One host-authored scroll story step. Highlights and focus name timeline node or edge IDs. */
export type TimelineStoryStep = StoryStep<TimelineStoryView, Selection>;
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

export type TimelinePresentation = "relationships" | "calendar";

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
  const abort = new AbortController();
  const { signal } = abort;
  const emptyDomain = options.emptyDomain ?? { start: 0, end: 1 };
  let timeline = model;
  const normalizeLaneFocus = (next: TimelineView): TimelineView => {
    if (options.laneFocus !== false) return next;
    const { focusedLane: _ignored, ...rest } = next;
    return rest;
  };
  let view = options.initialView
    ? normalizeLaneFocus(updateTimelineView(parseTimelineView(options.initialView), timeline).view)
    : resetTimelineView(timeline, emptyDomain);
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
  // Overscan tiles: inert drawings of the spans beside the view, shown only while a drag or glide moves the drawing.
  const tileLayer = el(doc, "div", "gt-tiles");
  tileLayer.setAttribute("aria-hidden", "true");
  tileLayer.inert = true;
  const tileTrack = el(doc, "div", "gt-tile-track");
  tileLayer.append(tileTrack);
  viewport.append(surface, tileLayer);
  const motion = bindTimelineMotion(surface, win, motionSettings, () => resumeTiles());
  // While a settled pan is captured, the overscan tiles' cards are where the moving drawing showed them.
  let flipTiles = false;
  // A straddling record's hidden copy (see the overscan tiles) is not where the reader sees it.
  const shownCopy = (mark: HTMLElement) => !mark.matches("[data-gt-straddle], [data-gt-straddle-tile], [data-gt-beyond]")
    || mark.ownerDocument.defaultView?.getComputedStyle(mark).visibility !== "hidden";
  const flipMarks = function* () {
    for (const mark of surface.querySelectorAll<HTMLElement>(
      ".gt-label[data-gt-action]:not(.gt-hit), .gt-phone-row[data-gt-action], [data-gt-motion-lane]",
    )) {
      if (shownCopy(mark)) yield [mark.dataset.gtAction ?? `lane:${mark.dataset.gtMotionLane}`, mark] as const;
    }
    if (flipTiles) {
      for (const mark of tileTrack.querySelectorAll<HTMLElement>(".gt-label[data-gt-tile-action]")) {
        if (shownCopy(mark)) yield [mark.dataset.gtTileAction!, mark] as const;
      }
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
  // Positions of the moving drawing's cards when a pan settles, so the settled layout eases in from them.
  let settleStart: ReturnType<typeof changes.capture>;
  // Sample the old marks before the change mutates the DOM, while layout is still clean.
  const markDataChange = () => {
    if (!dataChanged && presentation === "calendar") changeStart = changes.capture();
    dataChanged = true;
  };
  const stillGoing = bindStillGoing(svg, win, motionSettings);
  const glide = createGlide(win);
  const gliding = () => motionSettings.enabled("glide") && motionSettings.level() === "full";
  let dragDomain: TimeDomain | undefined;
  let snapTimer: number | undefined;
  const clearSnap = () => {
    if (snapTimer !== undefined) win.clearTimeout(snapTimer);
    snapTimer = undefined;
  };
  // The axis overlays the scrolling plot without scrolling with it, so dates stay visible across lanes.
  const axis = el(doc, "div", "gt-axis");
  axis.setAttribute("aria-hidden", "true");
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
      renderRelationshipIndex();
      if (!open) return;
      updateEndpointVisibility = paintEndpoints();
      updateEndpointVisibility();
      markOnScreen();
    },
  });
  lists.key.append(calendarHelp);
  lists.index.append(stubs);
  const measure = el(doc, "div", "gt-measure");
  measure.setAttribute("aria-hidden", "true");
  const {
    inspector, active, focusedKey, findButton, focusControl, getView: clone,
    action, closeDetails, openDetails, setOrigin: rememberOrigin, labelOf, edgeType, phrase,
    edgeTitle, edgeName, edgeButton, node: nodeById, list, incident, setPressed, showSelection: renderSelection,
    replaceModel,
  } = bindTimelineSelection(root, model, options, () => view, {
    fallbackFocus: () => presentation === "relationships" ? picker : viewport,
    findOrigin: (key, origin): HTMLElement | undefined =>
      (origin.dataset.gtListKey ? listControl(origin.dataset.gtListKey) : undefined) ??
      (key ? presentation === "relationships" ? relationshipControl(key, origin) : findPlotControl(key) : undefined),
    detailsEnabled,
    positionDetails,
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
    if (win.innerWidth < 600) {
      if (!anchored) return;
      const useAbove = below < 104 && above > below;
      if (useAbove) card.style.setProperty("--gt-sheet-bottom", `${win.innerHeight - anchor.top + gap}px`);
      card.style.maxHeight = `min(50dvh, ${Math.max(1, useAbove ? above : below)}px)`;
      return;
    }
    const width = card.offsetWidth;
    const left = anchor.left - width - gap, right = anchor.right + gap;
    const side = anchored ? (right + width <= maxX ? right : left >= minX ? left : undefined) : undefined;
    const useAbove = anchored && side === undefined && card.offsetHeight > below && above > below;
    if (anchored && side === undefined) {
      card.style.maxHeight = `min(50dvh, 28rem, ${Math.max(1, useAbove ? above : below)}px)`;
    }
    const height = card.offsetHeight;
    const x = side ?? anchor.left;
    const y = side !== undefined ? anchor.top : useAbove ? anchor.top - height - gap : anchor.bottom + gap;
    card.style.left = `${Math.max(minX, Math.min(maxX - width, x))}px`;
    card.style.top = `${Math.max(minY, Math.min(maxY - height, y))}px`;
  }
  function showSelection(focus: boolean) {
    if (!detailsEnabled && inspector.isConnected) {
      closeDetails(false);
      inspector.remove();
    }
    const { selection } = view;
    clearAggregate();
    announceViewSelection();
    const listKey = selection && (selection.kind === "node" || selection.kind === "edge")
      ? actionKey(selection.kind, selection.id) : undefined;
    if (listSelection && listSelection !== listKey) listControls.get(listSelection)?.setAttribute("aria-pressed", "false");
    if (listKey) listControls.get(listKey)?.setAttribute("aria-pressed", "true");
    listSelection = listKey;
    renderSelection(focus);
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
      node ? `${labelOf(node.record.id)}. ${describePlacement(node.placement)}` :
      edge ? `${edgeName(edge.record)}. ${describePlacement(edge.placement)}` : "");
  }
  function clearAggregate() {
    if (!aggregateKey) return;
    const control = findButton(surface, aggregateKey);
    aggregateKey = undefined;
    control?.removeAttribute("aria-pressed");
    if (control && isPhoneRow(control)) control.setAttribute("aria-keyshortcuts", "ArrowDown");
    else control?.removeAttribute("aria-keyshortcuts");
    announceViewSelection();
  }

  let layout: Layout<N, E> | undefined;
  // The layout of the drawn controls; a data update clears `layout` for regrouping, but these stay until replaced.
  let paintedLayout: Layout<N, E> | undefined;
  const detailBundles = new Map<string, { edges: Timeline<N, E>["edges"]; type: string; title: string }>();
  let pendingReveal: { selection: Selection; focus: boolean } | undefined;
  let wireEndpoint: string | undefined;
  // Derived from the selection: a selected node anchors its story; a selected story edge keeps it.
  let story: TimelineStory<E> | undefined;
  let size: LabelSize = { width: 1, height: 1 };
  let paintLaneContinuations: ((scroll: number, fromScroll?: boolean) => void) | undefined;
  let updateEndpointVisibility: (() => void) | undefined;
  let frame: number | null = null;
  let paintedFrame: MotionFrame | undefined;
  let paintedViewport: LabelSize | undefined;
  const viewportSize = () => ({ width: viewport.clientWidth, height: viewport.clientHeight });
  let crossScroll = 0;
  let paintedAxisCross = 0;
  let zoomInput: ZoomInput = "step";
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
  const notify = () => {
    const revision = ++notificationRevision;
    const previousLevel = level;
    const snapshot = clone();
    level = timelineLevel(snapshot.domain, previousLevel);
    root.dataset.level = level;
    if (level !== previousLevel) {
      levelChanged = true;
      options.onLevelChange?.({ previousLevel, level, domain: { ...snapshot.domain } });
    }
    if (revision === notificationRevision) options.onViewChange?.(snapshot);
  };
  let paintVersion = 0;
  let prepared: BegunPaint | undefined;
  const early = new win.MessageChannel();
  early.port1.onmessage = () => prepareEarly();
  // A glide settle's render runs in a task after its layout, before the frame that shows it.
  const settleRender = new win.MessageChannel();
  settleRender.port1.onmessage = () => flushSettle();
  // So does a selection repaint's, so the frame task only styles, lays out and paints the new plot (P0-11).
  // A frame that arrives before that render waits for the next one rather than rendering the plot itself.
  const selectionRender = new win.MessageChannel();
  selectionRender.port1.onmessage = () => renderAhead();
  let renderPending = false;
  const paintFrame = () => {
    if (renderPending) {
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
    if (destroyed || frame !== null) return;
    frame = win.requestAnimationFrame(paintFrame);
    early.port2.postMessage(null);
  };
  const capturable = () => !panned && !playback.active() && presentation === "calendar" && paintedFrame !== undefined &&
    (paintedFrame.domain.start !== view.domain.start || paintedFrame.domain.end !== view.domain.end);
  // Snapshot the painted frame when the change is requested, so the next paint task only writes.
  let pendingCapture: { frame: MotionFrame; to: TimelineLevel; source: ReturnType<typeof motion.capture> } | undefined;
  let painting = false;
  let laneScroll: { left: number; top: number } | undefined;
  let restoreLaneScroll = false;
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
  const apply = (next: TimelineView, restoreFocus = false, input: ZoomInput = "step") => {
    // A new range replaces a coasting pan instead of fighting it; a selection or orientation
    // change keeps the range the glide has reached.
    if (next.domain.start === view.domain.start && next.domain.end === view.domain.end && haltGlide()) {
      next = { ...next, domain: view.domain };
    } else dropGlide();
    if (next.orientation === view.orientation && next.domain.start === view.domain.start &&
        next.domain.end === view.domain.end && sameSelection(next.selection, view.selection) &&
        next.focusedLane === view.focusedLane) return;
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
      measured.clear();
    }
    if (changedSelection) {
      selectionChanged = true;
      showSelection(restoreFocus || inspector.contains(active()));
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
      edge.placement.kind === "unplaced" ? "" : `. ${describePlacement(edge.placement)}`}`;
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
    action("node", record.id, `${options.nodeLabel(record)}. ${describePlacement(placement)}`);
  const isPhoneRow = (trigger: HTMLButtonElement) => trigger.classList.contains("gt-phone-row");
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
    ...(detailsEnabled ? { openGroup: (trigger: HTMLButtonElement) => trigger.click() } : {}),
    zoomTo: (bounds) => apply({ ...view, domain: clampDomain(bounds, extent()).domain }),
    resolve(key) {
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
      } else if (kind === "node") return { kind, title: labelOf(id), edges: incident(id) };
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
  const refreshStory = () => {
    const selection = view.selection;
    if (!options.presentationData || presentation !== "calendar" || !selection) story = undefined;
    else if (selection.kind === "node") story = selectedStory(timeline, selection.id, edgeTitle);
    else if (story?.edges.has(selection.id)) story = selectedStory(timeline, story.anchor, edgeTitle);
    else story = undefined;
  };
  const storyPanel = () => story ? storySentences(story, {
    label: labelOf, element: (tag, className, text) => el(doc, tag, className, text),
    edgeCitations: options.edgeCitations,
    edgeControl: ({ record, placement }, text) =>
      action("edge", record.id, `${edgeName(record)} \u00b7 ${describePlacement(placement)}`, text),
  }) : [];
  const fit = () => apply({ ...view, domain: resetTimelineView(timeline, emptyDomain, view.orientation).domain });
  const reveal = (selection: Selection, focus = false, preferDate = false) => {
    haltGlide();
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
    }
    const nodeId = selection.kind === "node" ? selection.id : timeline.graph.edge(selection.id)?.source;
    if (next.focusedLane !== undefined && nodeId !== undefined && nodeById(nodeId)?.lane !== next.focusedLane) {
      const { focusedLane: _hidden, ...rest } = next;
      next = rest;
    }
    if (revealed && (presentation === "calendar" || focus)) {
      pendingReveal = { selection, focus };
      queue();
    }
    apply(next);
    return revealed;
  };
  // Relative steps start from where a running glide is now, not from where it began.
  const zoom = (factor: number) => {
    haltGlide();
    apply({ ...view, domain: zoomDomain(view.domain, factor, 0.5, extent()).domain });
  };
  const pan = (fraction: number) => {
    haltGlide();
    apply({ ...view, domain: panDomain(view.domain, span() * fraction, extent()).domain });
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
    if (indexedTimeline === timeline && indexedLane === view.focusedLane) return;
    indexedTimeline = timeline;
    indexedLane = view.focusedLane;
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
      const content = JSON.stringify([describePlacement(placement), record
        ? [labelOf(record.source), phrase(record) || edgeTitle(record), labelOf(record.target)] : labelOf(id),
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
          control.append(time, " \u00b7 ", el(doc, "span", "gt-relationship-name", labelOf(record.source)),
            ` ${phrase(record) || edgeTitle(record)} `, el(doc, "span", "gt-relationship-name", labelOf(record.target)), ".");
        } else control.append(time, " \u00b7 ", el(doc, "span", "gt-entry-name", labelOf(id)), ".");
        row.append(citedControl(control, resolved));
        for (const endpointId of endpointIds) {
          const label = `Show ${labelOf(endpointId)} on chart`;
          const endpoint = timelineButton(doc, label);
          endpoint.className = "gt-show-endpoint";
          endpoint.hidden = true;
          endpoint.dataset.gtListKey = JSON.stringify([id, endpointId]);
          if (detailsEnabled) endpoint.setAttribute("aria-keyshortcuts", "F2");
          endpoint.addEventListener("click", () => {
            endpoint.focus({ preventScroll: true });
            const selection = { kind: "node" as const, id: endpointId };
            setOrigin(endpoint, actionKey(selection.kind, endpointId));
            if (sameSelection(view.selection, selection)) showSelection(false);
            reveal(selection);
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
      ? refocusRow.querySelector<HTMLButtonElement>("button[data-gt-action]") : undefined;
    if (restore && activeIn(stubs) !== restore) restore.focus({ preventScroll: true });
  }
  // "On screen now" counts list rows whose entry or relationship is drawn inside the visible plot.
  function markOnScreen() {
    if (!lists.isOpen() || !listRows.length) return;
    const box = visiblePlotBounds();
    const nodes = new Set<string>(), edges = new Set<string>();
    for (const element of surface.querySelectorAll<HTMLElement | SVGElement>("[data-gt-action], [data-route-ids]")) {
      if (element.closest(".gt-overscan")) continue;
      const action = parseActionKey(element.dataset.gtAction ??
        (element.dataset.routeIds === undefined ? undefined : `["route",${element.dataset.routeIds}]`));
      if (!action || action.kind === "event") continue;
      const rect = element.getBoundingClientRect();
      if (rect.right < box.left || rect.left > box.right || rect.bottom < box.top || rect.top > box.bottom ||
          (!rect.width && !rect.height)) continue;
      const ids = "members" in action ? action.members : [action.id];
      for (const id of ids) (action.kind === "node" || action.kind === "group" ? nodes : edges).add(id);
    }
    const filter = onScreenToggle.checked;
    let count = 0;
    for (const { row, kind, id } of listRows) {
      const shown = (kind === "node" ? nodes : edges).has(id);
      if (shown) count++;
      const hidden = filter && !shown && !row.contains(activeIn(stubs));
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
        if (visibleTriggerBounds(card)) visible.add(id);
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
  stubs.addEventListener("focusout", ({ target }) => {
    if (target instanceof HTMLButtonElement && target.classList.contains("gt-show-endpoint")) {
      queueMicrotask(() => { if (!signal.aborted) updateEndpointVisibility?.(); });
    }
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
      measured.clear();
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
    const columns = usesVerticalColumns(level, vertical, flowing, Boolean(options.rotateLabels));
    showingColumns = columns;
    root.toggleAttribute("data-columns", columns);
    root.toggleAttribute("data-story", Boolean(storyPlot));
    const plotAction: typeof action = (kind, id, name, text) => {
      const control = action(kind, id, name, text);
      if (detailsEnabled && (kind === "node" || kind === "edge")) control.setAttribute("aria-keyshortcuts", "F2");
      if (storyPlot) control.dataset.story = storyEmphasis(storyPlot, kind, id);
      return control;
    };
    const anchoredDetail = usesDetailCards(shownLevel, flowing && !vertical);
    const visibleContext = (placement: NormalizedPlacement) =>
      shownLevel === "months" ? describePlacement(placement, describeMonthDate) : describePlacement(placement);
    const showDetailRoutes = timeline.edges.length > 0 && (view.focusedLane !== undefined ||
      !options.rotateLabels && shownLevel !== "overview");
    const limit = plotLimit();
    // Keep the last rendered height until layout confirms an eligible phone overview.
    if (vertical && flowing) viewport.style.height = `${Math.min(limit, Math.max(160, win.innerHeight - 130))}px`;
    else if (!flowing) viewport.style.removeProperty("height");
    const width = viewport.clientWidth;
    const height = viewport.clientHeight;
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
    if (!sized) return;
    size = nextSize;
    return { win, flowing, shownLevel, storyPlot, vertical, columns, plotAction, anchoredDetail, visibleContext,
      showDetailRoutes, limit, width, height, axisLength, ticks, focusedAction, priorGroup,
      carry: { previewState, key, remembered, rebaseGesture, source } };
  }
  type PaintFrame = NonNullable<ReturnType<typeof preparePaint>>;

  function measurePaint({ flowing, vertical, width, columns, ticks, axisLength }: PaintFrame, coarse: boolean) {
    const maxWidth = flowing ? Math.min(size.width - 2, 326) :
      Math.min(size.width, 240, vertical ? Math.max(coarse ? 44 : 24, Math.floor(width * 0.52)) : size.width);
    let column = 120;
    let wordLimit = 0;
    // Vertical compact titles run along the time axis; a long title only pushes early marks to one more narrow track,
    // so titles may use the whole axis (up to 240px) rather than truncating on short plots.
    const titleMax = density === "compact" && vertical ? Math.min(240, size.height) :
      headingInset > axisInset ? headingInset - 8 : maxWidth;
    let batch: Map<string, HTMLElement> | undefined;
    const readSize = (node: HTMLElement): LabelSize => {
      const box = node.getBoundingClientRect();
      return { width: Math.ceil(box.width), height: Math.ceil(box.height) };
    };
    const measureNode = (key: string, create: () => HTMLElement, titleMinimum = 0): LabelSize => {
      const cacheKey = `${vertical}:${columns}:${flowing}:${coarse}:${level}:${maxWidth}:${titleMax}:${column}:${titleMinimum}:${key}`;
      const cached = measured.get(cacheKey);
      if (cached) return cached;
      if (batch?.has(cacheKey)) return { width: 0, height: 0 };
      const node = create();
      if (!columns && density === "compact" && vertical && node.matches(".gt-label, .gt-lane-title") &&
          node.style.inlineSize !== "min-content" &&
          !options.rotateLabels) {
        // Hosts can keep vertical calendars upright; bound these labels by lane width, not time-axis height.
        node.style.maxInlineSize = `${Math.max(column, titleMinimum)}px`;
      }
      if (batch) {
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
      const pending = new Map<string, HTMLElement>();
      batch = pending;
      let results: T[];
      try {
        results = reads.map((read) => read());
      } finally {
        batch = undefined;
      }
      if (!pending.size) return results;
      // Put all missing labels in the DOM before reading any geometry.
      measure.append(...pending.values());
      for (const [key, node] of pending) measured.set(key, readSize(node));
      measure.replaceChildren();
      return reads.map((read) => read());
    };
    const measureTitleMinimum = (text: string, limit: number, style: string,
      create: (text: string) => HTMLElement, wholeOnly = false): number => {
      const measure = (value: string) => measureNode(JSON.stringify(["title-minimum", style, value]), () => {
        const node = create(value);
        node.style.inlineSize = "min-content";
        return node;
      }).width;
      const minimum = measure(text);
      if (wholeOnly || minimum <= limit) return minimum;
      let widest = 0;
      for (const word of text.match(/\S+/g) ?? []) {
        const width = measure(word);
        if (width <= limit) widest = Math.max(widest, width);
      }
      return widest;
    };
    const labelProbe = (text: string, group: boolean, qualifier: string) => {
      const node = timelineButton(doc, text);
      if (group) {
        node.className = "gt-label gt-group-label";
        addGroupContext(node, qualifier);
      } else decorateDetailCard(node, qualifier);
      return node;
    };
    const labelMinimum = (text: string, group: boolean, wholeOnly = false) => wordLimit > column
      ? measureTitleMinimum(text, wordLimit, group ? "group" : "node", (value) => labelProbe(value, group, ""), wholeOnly)
      : 0;
    const measureLabel = (text: string, group: boolean, qualifier: string): LabelSize => {
      const minimum = labelMinimum(text, group);
      return measureNode(JSON.stringify([text, group, qualifier]), () => {
        const node = labelProbe(text, group, qualifier);
        const inline = group && !vertical && density === "compact" ? Math.min(size.width, 326) : maxWidth;
        node.style.maxInlineSize = `${inline}px`;
        return node;
      }, minimum);
    };
    const measureTitleText = (title: string) =>
      measureNode(JSON.stringify(["lane", title]), () => {
        const node = el(doc, "h3", "gt-lane-title", title);
        node.style.maxInlineSize = `${titleMax}px`;
        return node;
      });
    const measureTitle = (lane: string): LabelSize | undefined => {
      const title = laneTitle(lane);
      return title === undefined ? undefined : measureTitleText(title);
    };
    const measureLabels = (labels: readonly { text: string; qualifier: string }[], titles: readonly string[]) => {
      if (wordLimit > column) {
        // The whole title determines whether word probes are needed, and those widths
        // determine the inline limit of the final label. Keep these reads in separate batches.
        measureBatch(labels.map(({ text }) => () => labelMinimum(text, false, true)));
        measureBatch(labels.map(({ text }) => () => labelMinimum(text, false)));
      }
      return measureBatch([
        ...labels.map(({ text, qualifier }) => () => measureLabel(text, false, qualifier)),
        ...titles.map((title) => () => measureTitleText(title)),
      ]);
    };
    const tickReads = (ticks?.ticks ?? []).map(({ label }) => () =>
      measureNode(JSON.stringify(["tick", label]), () => {
        const node = el(doc, "span", "gt-date", label);
        node.dataset.measure = "";
        return node;
      }).width);
    // Vertical ticks overlay the start of the cross axis, so the first lane begins after the widest label.
    const axisCross = vertical
      ? Math.max(0, ...measureBatch(tickReads)) + 10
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
    return { axisCross, maxWidth, measureNode, measureBatch, measureLabel, measureLabels, measureTitle, measureTitleMinimum, arrangeAnnotations,
      setColumn(width: number, titleLimit = 0) { column = width; wordLimit = titleLimit; } };
  }

  let fittedPool: { key: string; pool: number } | undefined;
  function layoutPaint(frame: PaintFrame, tile?: { fittedRowPool: number | undefined; clipWidth: number },
    prepareLevel = false) {
    const { win, flowing, shownLevel, storyPlot, vertical, columns, anchoredDetail, visibleContext,
      showDetailRoutes, limit, width, height } = frame;
    const coarse = coarsePointer.matches;
    const { axisCross, maxWidth, measureNode, measureBatch, measureLabel, measureLabels, measureTitle, measureTitleMinimum, arrangeAnnotations, setColumn } =
      measurePaint(frame, coarse);
    const annotationLayout = arrangeAnnotations();
    if (!tile) {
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
    const visible = focusedLane === undefined ? undefined : (node: TimelineNode<N>) => node.lane === focusedLane;
    const count = Math.max(1, scoped.lanes.length);
    if (vertical && flowing && !columns) setColumn(100, Math.min(maxWidth, width - annotationLayout.crossStart - 24));
    const fitHeight = Math.min(limit, win.innerHeight - 100);
    const rows = vertical ? 1 : Math.max(1, Math.floor((fitHeight - axisCross) / count / (coarse ? 54 : 38)));
    const zoomed = span() < (extent().end - extent().start) * .75;
    const pageFlow = allowsCalendarPageFlow(vertical, zoomed, width);
    const rowBudget = pageFlow ? Math.max(rows, Math.floor(limit / count / (coarse ? 54 : 40))) : rows;
    // Rows (tracks across a vertical plot) that fit the free cross-axis space; lanes share them by content.
    const rowPool = vertical
      ? Math.floor((width - annotationLayout.crossStart - 8 - count * 6) / 112)
      : Math.floor(((pageFlow ? limit : fitHeight) - axisCross -
        count * (6 + (showDetailRoutes ? 64 : 0))) / (coarse ? 54 : pageFlow ? 40 : 38));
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
      ? layoutOverview(scoped, view, size.width, annotationLayout.crossStart, options.presentationData, options.nodeLabel, cardLabel,
        (title, dates, inline) => measureNode(JSON.stringify(["overview", title, dates, inline]), () => {
          const control = timelineButton(doc, "");
          overviewLabel(control, title, dates, inline);
          control.style.maxWidth = `${size.width}px`;
          return control;
        }), measureTitle) : undefined;
    const phone = phoneCandidate && overview;
    const nodeQualifier = (placement: NormalizedPlacement) =>
      flowing ? visibleContext(placement) : placementQualifier(placement);
    const batchedNodes = new Map<string, LabelSize>();
    const batchedTitles = new Map<string, LabelSize>();
    if (vertical && uprightCompact && !columns) {
      const nodes = timeline.nodes.filter((node) => node.bounds !== null && (!visible || visible(node)));
      const titles = scoped.lanes.flatMap((lane) => {
        const title = laneTitle(lane);
        return title === undefined ? [] : [{ lane, title }];
      });
      const sizes = measureLabels(nodes.map(({ record, placement }) => ({
        text: cardLabel(record), qualifier: nodeQualifier(placement),
      })), titles.map(({ title }) => title));
      nodes.forEach(({ record }, i) => batchedNodes.set(record.id, sizes[i]!));
      titles.forEach(({ lane }, i) => batchedTitles.set(lane, sizes[nodes.length + i]!));
    }
    if (anchoredDetail) {
      const nodes = timeline.nodes.filter((node) => node.bounds !== null && (!visible || visible(node)));
      const sizes = measureBatch(nodes.map(({ record, placement }) => () => {
        const text = cardLabel(record);
        const content = detailCardContent(placement, view.domain, options.presentationData?.role?.(record), shownLevel);
        if (storyPlot && !storyPlot.members.has(record.id)) {
          // Outside the story only the lifespan line remains; its card collapses to a minimal row.
          return measureNode(JSON.stringify(["story-quiet"]), () => {
            const node = timelineButton(doc, "");
            node.className = "gt-label gt-node-label gt-dated-card";
            node.dataset.story = "quiet";
            return node;
          });
        }
        return measureNode(JSON.stringify(["detail-card", text, content]), () => {
          const node = timelineButton(doc, text);
          decorateDatedCard(node, content);
          node.style.maxInlineSize = `${maxWidth}px`;
          return node;
        });
      }));
      nodes.forEach(({ record }, i) => batchedNodes.set(record.id, sizes[i]!));
    }
    const fitVertical = vertical && flowing && !columns;
    // Measure the occupied cross extent before padding the rendered drawing to the viewport.
    const layoutSize = flowing && !vertical ? { width: size.width, height: 1 } :
      fitVertical ? { width: 1, height: size.height } : size;
    const build = (pool = rowPool) => overview ?? layoutTimeline(scoped, view, {
      ...(visible ? { visible } : {}),
      size: layoutSize,
      measureNode: ({ record, placement }) =>
        batchedNodes.get(record.id) ?? measureLabel(cardLabel(record), false, nodeQualifier(placement)),
      measureGroup: (title, members, bounds) => {
        if (!groupedDetail) return measureLabel(title, true, groupRange(bounds));
        const stacked = shownLevel === "decades";
        const caption = groupCaption(members, bounds, cardLabel, stacked, view.domain);
        return measureNode(JSON.stringify(["detail-group", stacked, title, caption]), () => {
          const node = stacked ? timelineButton(doc, title) : el(doc, "h4", "", title);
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
      measureLaneTitle: vertical && uprightCompact && !columns ? (lane) => batchedTitles.get(lane) : measureTitle,
      density,
      ...(showDetailRoutes && (flowing || focusedLane !== undefined) && !vertical ? { relationshipGutter: 64 } : {}),
      ...(wireEndpoint !== undefined ? { partition: (node: TimelineNode<N>) => node.record.id === wireEndpoint ? "endpoint" : "" } : {}),
      anchorCards,
      expandGroups: anchorCards,
      ...(detailGroups ? { detailGroups } : {}),
      ...(flowing ? { compactRows: rowBudget, compactRowPool: Math.max(0, pool) } : {}),
      ...(density === "compact" && coarse ? { minTarget: 44 } : {}),
      crossStart: annotationLayout.crossStart,
      previousGroups,
    });
    let plotLayout: Layout<N, E>;
    let fittedRowPool: number | undefined;
    if (columns) {
      const selected = view.selection?.kind === "node" ? view.selection.id :
        view.selection ? timeline.graph.edge(view.selection.id)?.source : undefined;
      const selectedLane = selected === undefined ? undefined : nodeById(selected)?.lane;
      const selectionKey = view.selection ? actionKey(view.selection.kind, view.selection.id) : undefined;
      const current = chosenLanes.length ? timeline.lanes.filter((lane) => chosenLanes.includes(lane)) : timeline.lanes;
      if (!tile && focusedLane === undefined && selectedLane !== undefined && !current.includes(selectedLane) &&
          (selectionKey !== laneRevealKey || (pendingReveal && sameSelection(view.selection, pendingReveal.selection)))) {
        // Bring back the target lane for a new selection or an explicit reveal, not for an ordinary repaint.
        chosenLanes = [...current, selectedLane];
      }
      if (!tile) laneRevealKey = selectionKey;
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
      shownLanes = focusedLane !== undefined ? scoped.lanes :
        chosenLanes.length ? timeline.lanes.filter((lane) => chosenLanes.includes(lane)) : timeline.lanes;
      const crossStart = annotationLayout.crossStart;
      const plotWidth = Math.max(width, crossStart + 4 + shownLanes.length * columnLaneMinimum);
      plotLayout = layoutVerticalColumns(timeline, view, {
        lanes: shownLanes, length: size.height, inset: axisInset, crossStart, width: plotWidth, header: 0, narrow,
        measureBatch,
        ...(membership ? { membership } : {}),
        groupTitle: columnGroupTitle,
        measureTitleMinimum: (entry, available) => {
          const text = entry.kind === "group" ? entry.title : cardLabel(entry.node.record);
          const context = entry.kind === "node" && detailCardContent(entry.node.placement, view.domain).context;
          return measureTitleMinimum(text, available, `${entry.kind}:${context}`, (value) => {
            const node = timelineButton(doc, value);
            if (entry.kind === "group") decorateDetailGroup(node, "", true);
            else decorateDatedCard(node, { context, dates: "", role: undefined });
            return node;
          });
        },
        measureCard: ({ record, placement }, inline) => {
          const text = cardLabel(record);
          const content = detailCardContent(placement, view.domain, options.presentationData?.role?.(record), shownLevel);
          return measureNode(JSON.stringify(["column-card", text, content, inline]), () => {
            const node = timelineButton(doc, text);
            decorateDatedCard(node, content);
            return fixed(node, inline);
          });
        },
        measureGroup: (title, members, bounds, inline) => {
          const caption = groupCaption(members, bounds, cardLabel, true, view.domain);
          return measureNode(JSON.stringify(["column-group", title, caption, inline]), () => {
            const node = timelineButton(doc, title);
            decorateDetailGroup(node, caption, true);
            return fixed(node, inline);
          });
        },
        measureLaneTitle: (lane, inline) => {
          const title = laneTitle(lane);
          return title === undefined ? undefined : measureNode(JSON.stringify(["column-lane", title, inline]), () =>
            fixed(el(doc, "h3", "gt-lane-title", title), inline));
        },
      });
    } else {
      // Vertical tracks vary in width with their rails. The last fit is a starting point, not a ceiling.
      const poolKey = `${width}|${count}|${shownLevel}`;
      let pool = tile ? tile.fittedRowPool ?? rowPool :
        fitVertical && fittedPool?.key === poolKey ? Math.min(rowPool, fittedPool.pool) : rowPool;
      plotLayout = build(pool);
      const trackPitch = 104;
      if (fitVertical && tile && plotLayout.crossExtent > tile.clipWidth && pool > count) {
        const estimated = pool - Math.ceil((plotLayout.crossExtent - tile.clipWidth) / trackPitch);
        // The minimum can make groups wider. Sample the neighboring pool before falling back to it.
        const smaller = new Set([Math.min(pool - 1, Math.max(count + 1, estimated)), count + 1, count]);
        for (const next of smaller) {
          if (next >= pool) continue;
          const reduced = build(next);
          if (reduced.crossExtent < plotLayout.crossExtent) plotLayout = reduced;
          if (reduced.crossExtent <= tile.clipWidth) break;
        }
      } else if (fitVertical && !tile) {
        let ceiling = rowPool;
        for (let tries = 0; tries < 3; tries++) {
          const spare = width - plotLayout.crossExtent;
          if (spare < 0 && pool > count) {
            ceiling = pool - 1;
            pool = Math.max(count, pool - Math.ceil(-spare / trackPitch));
            plotLayout = build(pool);
          } else {
            if (pool >= ceiling) break;
            // Ungrouping can narrow even an overflowing minimum. The last probe always tries just one track.
            const next = tries === 2 ? pool + 1 : Math.min(ceiling, pool + Math.max(1, Math.floor(spare / trackPitch)));
            const grown = build(next);
            if (grown.crossExtent > width) {
              ceiling = next - 1;
            } else {
              pool = next;
              plotLayout = grown;
            }
          }
        }
        fittedPool = { key: poolKey, pool };
        fittedRowPool = pool;
      }
      if (fitVertical && plotLayout.crossExtent < width) plotLayout = { ...plotLayout, crossExtent: width };
    }
    let relationshipPlan: ReturnType<typeof planDetailRelationships<N, E>> | undefined;
    if (prepareLevel && !tile && columns && showDetailRoutes) {
      // Columns are vertical, so the content height is the frame height. Plan the relationship bundles and
      // measure their captions against the new level's styles here, without mounting its plot.
      const { relationships, measureRoute } = detailCaptioning(frame, scoped, axisCross, anchorCards, measureNode, height, false);
      relationshipPlan = planDetailRelationships(view, size.height, plotLayout, relationships);
      measureBatch(Array.from(detailCaptionTexts(relationshipPlan, relationships), (text) => () => measureRoute(text)));
    }
    return { plotLayout, phone, scoped, axisCross, annotationLayout, anchorCards, groupedDetail, measureNode, measureBatch,
      fittedRowPool, relationshipPlan };
  }

  function detailCaptioning(frame: PaintFrame, scoped: typeof timeline, axisCross: number, anchorCards: boolean,
    measureNode: ReturnType<typeof measurePaint>["measureNode"], contentHeight: number, tile: boolean) {
    const { flowing, shownLevel, storyPlot, vertical, columns, limit, width, height } = frame;
    const relationships: DetailRelationships<N, E> = {
      timeline: columns ? { ...timeline, lanes: shownLanes } : scoped, phrase, title: edgeTitle, type: edgeType, label: labelOf,
      viewportCross: vertical ? width : flowing ? Math.min(limit, contentHeight) : height,
      decades: shownLevel === "decades",
      ...(shownLevel === "months" ? { displayDate: (placement) => describePlacement(placement, describeMonthDate) } : {}),
      anchoredCards: anchorCards || columns,
      ...(columns ? { columns } : {}),
      ...(options.edgeGroupTitle ? { summary: options.edgeGroupTitle } : {}),
      // Overscan tiles are inert: their bundles and reveals never reach the selection state.
      register: tile ? () => {} : (id, edges, title) => detailBundles.set(id, { edges, title, type: edgeType(edges[0]!.record) }),
      ...(storyPlot ? { story: (ids: readonly string[]) => ids.every((id) => storyPlot.edges.has(id)) ? "member" as const : "quiet" as const } : {}),
      reveal: (id) => {
        if (tile) return;
        wireEndpoint = id;
        reveal({ kind: "node", id }, true);
      },
    };
    const measureRoute = (text: string) => {
      const inline = Math.max(1, Math.min(240, vertical ? width - axisCross : size.width));
      return measureNode(JSON.stringify(["route", text, inline]), () => {
        const node = timelineButton(doc, text);
        node.className = "gt-edge-label gt-edge-label-text";
        node.style.maxInlineSize = `${inline}px`;
        return node;
      });
    };
    return { relationships, measureRoute };
  }

  let paintedColumns = false;
  let paintedGraphics: { level: TimelineLevel; vertical: boolean } | undefined;
  function plotCaptions(frame: PaintFrame, plan: ReturnType<typeof layoutPaint>, contentHeight: number, tile = false,
    data = false, deferRoutes = false) {
    const { flowing, shownLevel, storyPlot, vertical, columns, anchoredDetail, visibleContext, showDetailRoutes } = frame;
    const { phone, scoped, axisCross, annotationLayout, anchorCards, groupedDetail, measureNode, measureBatch,
      relationshipPlan } = plan;
    const { relationships, measureRoute } =
      detailCaptioning(frame, scoped, axisCross, anchorCards, measureNode, contentHeight, tile);
    const playbackEnabled = motionSettings.enabled("playback");
    const plainPlot = !phone && !storyPlot && !playbackEnabled && shownLevel !== "overview";
    // Tiles draw into their own layers, so they never reuse the painted view's marks.
    const reuseMarkGraphics = !tile && data && plainPlot && paintedGraphics?.level === shownLevel &&
      paintedGraphics.vertical === vertical;
    return {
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
      ...(showDetailRoutes && !tile && relationshipPlan ? { relationshipPlan } : {}),
      ...(showDetailRoutes && !tile && deferRoutes ? { deferRelationships: true } : {}),
      groupedDetail,
      playback: playbackEnabled,
      ...(columns ? { columns, reuseColumnControls: !tile && data && paintedColumns && !playbackEnabled } : {}),
      reuseMarkGraphics,
      cardLabel,
      ...(options.presentationData?.role ? { role: options.presentationData.role } : {}),
      showGroupContext: true,
      ...(flowing ? { nodeContext: visibleContext } : {}),
      routeType,
      routeCaption,
      routeName,
      measureBatch,
      measureRoute,
      ...(vertical && uprightCompact && !columns ? {
        measureRouteBatch: (texts: readonly string[]) => { measureBatch(texts.map((text) => () => measureRoute(text))); },
      } : {}),
    };
  }

  function renderPaint(frame: PaintFrame, plan: ReturnType<typeof layoutPaint>, data: boolean, deferRoutes = false) {
    feedback.clear();
    const { win, flowing, shownLevel, storyPlot, vertical, columns, plotAction, anchoredDetail, visibleContext,
      showDetailRoutes, limit, width, height, ticks } = frame;
    const { plotLayout, phone, scoped, axisCross, annotationLayout, anchorCards, groupedDetail, measureNode, measureBatch } = plan;
    layout = paintedLayout = plotLayout;
    // Painted route controls resolve their previews here until this render replaces them, even after an early layout.
    detailBundles.clear();
    const contentHeight = vertical ? height : Math.max(64, layout.crossExtent);
    const plotHeight = Math.min(limit, contentHeight, Math.max(160, win.innerHeight - 130));
    if (phone) viewport.style.removeProperty("height");
    else if (flowing && !vertical) viewport.style.height = `${plotHeight + 2 * viewport.clientTop}px`;
    root.toggleAttribute("data-phone-overview", Boolean(phone));
    surface.toggleAttribute("data-phone-overview", Boolean(phone));
    surface.toggleAttribute("data-page-scroll", Boolean(phone));
    const captions = plotCaptions(frame, plan, contentHeight, false, data, deferRoutes);
    const playbackEnabled = captions.playback;
    const plainPlot = !phone && !storyPlot && !playbackEnabled && shownLevel !== "overview";
    previewController.beginPaint();
    const plot = (() => {
      if (phone) {
        svg.replaceChildren();
        const { key, drawn } = renderPhoneOverview(labels, axis, axisInset, size.width, scoped, view,
          phone, options.presentationData, action, options.nodeLabel, laneTitle, laneHeading, edgeName, annotationLayout);
        return { key, marks: undefined, overflow: overviewRouteOverflow(phone.routes, drawn, action, routeName, routeCaption),
          paintLaneContinuations() {} };
      }
      return renderTimelinePlot(svg, labels, axis, size, view, plotLayout, options.nodeLabel,
        plotAction, ticks, laneTitle, laneHeading, captions);
    })();
    paintedColumns = columns && !playbackEnabled;
    paintedGraphics = plainPlot ? { level: shownLevel, vertical } : undefined;
    const drawn = new Set<TimelineKeyEntry>();
    const noteDrawn = () => {
      for (const [entry, selector] of [
        ["duration", ".gt-duration, .gt-anchor, .gt-hollow-duration"], ["group", ".gt-group-label:not(.gt-overview-label)"],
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
    const clips = showDetailRoutes ? ancestorClips.filter((clip) => vertical ? clip.x : clip.y).map(({ node }) => node) : [];
    paintLaneContinuations = (scroll, fromScroll) => {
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
      plot.paintLaneContinuations(scroll, near, far);
      if (fromScroll) playback.refreshTargets();
      if (focus instanceof HTMLButtonElement && focus.isConnected && active() !== focus && surface.contains(focus)) {
        focus.focus({ preventScroll: true });
      }
      endpoints(restoringListKey);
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
      if (phone && phone.groups.length) calendarHelp.append(el(doc, "small", "",
        "Tab follows the list. Down Arrow enters a preview; Escape returns."));
    };
    paintLaneContinuations(viewport[scrollAxis()]);
    if (!phone) trimAxisEnd(axis);
    if (listKey) (listControl(listKey) ?? lists.panel.querySelector<HTMLElement>(".gt-lists-title") ?? viewport)
      .focus({ preventScroll: true });
    const continuations = paintLaneContinuations;
    const relationships = "renderRelationships" in plot ? plot.renderRelationships : undefined;
    // A deferred relationship layer joins the key, endpoints, trace and continuations once it is drawn.
    const drawRoutes = relationships && (() => {
      relationships();
      noteDrawn();
      endpoints = updateEndpointVisibility = paintEndpoints();
      trace.paint(true);
      keyFlags = undefined;
      continuations(viewport[scrollAxis()]);
    });
    return { plotLayout, marks: plot.marks, drawRoutes };
  }

  function restorePaintFocus(frame: PaintFrame, { phone }: ReturnType<typeof layoutPaint>, plotLayout: Layout<N, E>) {
    const { columns, vertical, showDetailRoutes, focusedAction, priorGroup,
      carry: { previewState, key, remembered } } = frame;
    const groupForNode = (id: string) => plotLayout.groups.find(({ mark }) => mark.entry.kind === "group" &&
      mark.entry.members.some(({ record }) => record.id === id))?.mark.entry;
    const groupControlForNode = (id: string, find: typeof findPlotControl) => {
      const group = groupForNode(id);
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
    const along = date ? (Math.max(date.start, view.domain.start) - view.domain.start) / span() : -1;
    const hasPlottedControl = listEdge && findButton(surface, actionKey("edge", listEdge));
    relationshipMarker.hidden = !date || date.end <= view.domain.start || along >= 1 || !!hasPlottedControl;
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
      const group = kind === "node" ? groupForNode(id) : plotLayout.groups.find(({ internalEdges }) =>
        internalEdges.some(({ record }) => record.id === id))?.mark.entry;
      const aggregate = kind === "edge" ? plotLayout.routes.find(({ edges }) =>
        edges.length > 1 && edges.some(({ record }) => record.id === id)) : undefined;
      const bundle = kind === "edge" && [...detailBundles].find(([, b]) =>
        b.edges.length > 1 && b.edges.some((e) => e.record.id === id));
      const key = group?.kind === "group" ? actionKey("group", group.id) : bundle ? actionKey("route", bundle[0]) :
        aggregate && !showDetailRoutes ? memberActionKey("route", aggregate.edges.map(({ record }) => record.id)) :
        actionKey(kind, id);
      const target = (phone ? findButton(surface, actionKey(kind, id)) : undefined) ??
        (focus ? findPlotControl(key) : findButton(surface, key));
      if (focus) {
        if (target && !inspector.hidden) previewController.suppress(target);
        // A relationship whose label is not drawn keeps focus on its list row while Key and lists is open.
        const origin = detailOrigin?.dataset.gtListKey && detailOrigin.isConnected && detailOrigin.getClientRects().length
          ? detailOrigin : undefined;
        focusControl(target ?? origin ?? viewport);
      }
      if (target) revealInViewport(target);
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
        for (const { record } of priorGroup.mark.entry.members) {
          replacement = findButton(surface, actionKey("node", record.id));
          if (replacement) break;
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
        replacement ??= routeControlFor(ids);
      }
      if (previewState.focused && replacement && restoreMember &&
          (!previewState.selected || replacement.dataset.gtAction === previewState.key)) {
        previewController.restore(replacement, previewState);
        foldedFocus = undefined;
      } else {
        if (replacement && replacement.dataset.gtAction === previewState.dismissedKey) previewController.suppress(replacement);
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

  function revealInViewport(target: HTMLElement) {
    const box = visualClientBox(viewport);
    const plot = visiblePlotBounds(box);
    const boundary = clippedBounds(viewport, plot) ?? plot;
    const rect = target.getBoundingClientRect();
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
  function beginPaint(carry?: BegunPaint, early = false): BegunPaint {
    const data = dataChanged || Boolean(carry?.data), levelMoved = levelChanged || Boolean(carry?.level);
    const storyMove = carry?.story ?? (presentation === "calendar" ? storyStart : undefined);
    storyStart = undefined;
    const settled = settleStart;
    settleStart = undefined;
    const animateChange = !storyMove && presentation === "calendar" &&
      (data || levelMoved && !motionSettings.enabled("transitions") || settled !== undefined);
    const previous = carry?.previous ?? (!animateChange ? undefined : dataChanged ? changeStart : settled ?? changes.capture());
    changeStart = undefined;
    if (animateChange || storyMove) {
      changes.stop();
      motion.stop();
    }
    dataChanged = levelChanged = false;
    const frame = preparePaint(data || Boolean(storyMove));
    return { data, level: levelMoved, previous, story: storyMove, version: paintVersion,
      ...(frame && { frame, plan: layoutPaint(frame, undefined, early && levelMoved) }) };
  }
  // A level or data change's paint can exceed a frame. Its preparation and measurement (which only read layout
  // and write state for this paint) run in a task of their own after the request, and the frame renders.
  function prepareEarly() {
    const selectionOnly = selectionChanged && !levelChanged && !dataChanged && !settling && paintedFrame !== undefined &&
      paintedFrame.orientation === view.orientation &&
      paintedFrame.domain.start === view.domain.start && paintedFrame.domain.end === view.domain.end;
    if (destroyed || frame === null || painting || prepared || !levelChanged && !dataChanged && !settling && !selectionOnly) return;
    painting = true;
    try {
      prepared = beginPaint(undefined, true);
      const source = prepared.frame?.carry.source;
      // A repaint before the frame (new input) reuses the snapshot of the still-painted frame.
      if (source && paintedFrame) pendingCapture = { frame: paintedFrame, to: prepared.frame!.shownLevel, source };
    } finally {
      painting = false;
    }
    if (settling) settleRender.port2.postMessage(null);
    else if (selectionOnly) {
      renderPending = true;
      selectionRender.port2.postMessage(null);
    }
  }
  /** Renders a prepared selection repaint in its own task; the frame that follows only shows it. */
  function renderAhead() {
    renderPending = false;
    if (destroyed || frame === null || painting || !prepared) return;
    win!.cancelAnimationFrame(frame);
    frame = null;
    painting = true;
    try {
      paint();
    } finally {
      painting = false;
    }
  }
  function paint() {
    selectionChanged = renderPending = false;
    const early = prepared;
    prepared = undefined;
    const fresh = early?.version === paintVersion;
    if (fresh) pendingCapture = undefined;
    const paintStart = win!.performance.now();
    if (settling) finishSettle();
    routeStart = undefined;
    clearTiles();
    const { data, previous, story: storyMove, frame, plan } = fresh ? early : beginPaint(early);
    if (!frame || !plan) return;
    if (fresh) Object.assign(frame, (({ previewState, remembered, key, ...rest }) =>
      ({ ...rest, carry: { ...frame.carry, previewState, remembered, key } }))(paintFocus()));
    const focused = active();
    const titleFocus = returnLaneFocus ?? (focused instanceof HTMLElement ? focused.dataset.gtLaneFocus : undefined);
    returnLaneFocus = undefined;
    // Only an animated level change with nothing selected, focused or previewed in the plot defers its relationships;
    // a selection, focus or preview restores or decorates a relationship control during this paint.
    const { carry } = frame;
    const routesLater = fresh && Boolean(early?.level) && mounted && motionSettings.enabled("transitions") &&
      !plan.phone && !storyMove && !frame.storyPlot &&
      !motionSettings.enabled("playback") && !view.selection && !carry.key && !carry.previewState.key &&
      !carry.previewState.focused;
    const { plotLayout, marks, drawRoutes } = renderPaint(frame, plan, data, routesLater);
    if (drawRoutes) deferRoutes(drawRoutes);
    paintedUnit = frame.ticks?.unit;
    stillGoing.painted();
    paintStoryHighlights();
    if (restoreLaneScroll) {
      if (laneScroll) viewport.scrollTo(laneScroll.left, laneScroll.top);
      laneScroll = undefined;
      restoreLaneScroll = false;
    }
    restorePaintFocus(frame, plan, plotLayout);
    if (titleFocus !== undefined) {
      const title = [...labels.querySelectorAll<HTMLButtonElement>("[data-gt-lane-focus]")]
        .find((button) => button.dataset.gtLaneFocus === titleFocus);
      focusControl(title ?? (view.focusedLane === undefined ? viewport : laneChip));
    }
    alignStoryFocus();
    paintedViewport = viewportSize();
    crossScroll = viewport[scrollAxis()];
    paintedAxisCross = plan.axisCross;
    finishPaint(frame, Boolean(plan.phone));
    if (!plan.phone && presentation === "calendar" && win!.performance.now() - paintStart < tilePaintLimit) {
      const contentHeight = frame.vertical ? frame.height : Math.max(64, plotLayout.crossExtent);
      if (mounted) deferTiles(frame, contentHeight, plotLayout, plan.fittedRowPool);
      else startTiles(frame, contentHeight, plotLayout, plan.fittedRowPool, view.domain, length());
    }
    if (storyMove) storyFlip.play(storyMove);
    else if (previous && changes.play(previous)) {
      const wires = surface.querySelector(".gt-calendar-wires");
      if (wires?.childElementCount) changes.animate(wires, [{ opacity: 0 }, { opacity: 0, offset: 0.6 }, { opacity: 1 }]);
    }
    if (motionSettings.enabled("playback")) playback.refresh(timeline, view.domain, {
      vertical: frame.vertical, length: frame.axisLength, inset: frame.vertical ? axisInset : headingInset, marks,
    }, presentation === "calendar");
    const anchor = zoomAnchor;
    zoomAnchor = undefined;
    if (anchor && anchor.domain === view.domain && anchor.vertical === frame.vertical) {
      const inset = headingInsetFor(level, paintedViewport.width, frame.flowing, frame.vertical);
      const along = (frame.vertical ? paintedViewport.height : paintedViewport.width) - axisInset - inset;
      const origin = clientOrigin(frame.vertical) + inset;
      if (along > 0 && (anchor.length !== along || anchor.origin !== origin)) {
        // The lane picker can move the plot and a lane scrollbar can resize it during zoom.
        const start = anchor.date - span() * (anchor.pixel - origin) / along;
        apply({ ...view, domain: clampDomain({ start, end: start + span() }, extent()).domain }, false, anchor.input);
      }
    }
    // Legend wrapping and a newly needed lane scrollbar can change the available time span.
    if (frame.vertical ? frame.height !== paintedViewport.height : frame.width !== paintedViewport.width) queue();
    else if (pendingEntrance && presentation === "calendar") {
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
  }

  // Overscan tiles. A drag or glide translates the painted drawing and only relays out when it settles, so the spans
  // beside the view are laid out and drawn ahead of time, in frame-sized steps: tile k holds the layout of the span k
  // view lengths along from the painted one, without the records the painted drawing or a nearer tile already shows.
  type TileState = { domain: TimeDomain; frame: PaintFrame; plan: ReturnType<typeof layoutPaint>;
    model: Timeline<N, E>; view: TimelineView };
  type TileBase = { frame: PaintFrame; domain: TimeDomain; length: number; contentHeight: number;
    fittedRowPool: number | undefined; clipWidth: number;
    claimed: Set<string>; straddle: Map<number, Set<string>>; states: Map<number, TileState | "drawn"> };
  let tileBase: TileBase | undefined;
  let tileTask: { urgent: boolean; cancel: () => void } | undefined;
  let tileAxes: HTMLElement[] = [];
  let paintedUnit: CalendarTicks["unit"] | undefined;
  // A paint slower than this (the 1k and 10k tiers) skips tiles: their steps would exceed the pan's task budget.
  const tilePaintLimit = 150;
  const keyIds = (value: string | null) => {
    const key = parseActionKey(value ?? undefined);
    return key?.kind === "node" ? [key.id] : key?.kind === "group" ? [...key.members] : [];
  };
  const claimTiles = (scope: ParentNode, attribute: string, into: Set<string>) => {
    for (const node of scope.querySelectorAll(`[${attribute}]`)) for (const id of keyIds(node.getAttribute(attribute))) into.add(id);
  };
  /** Marks each drawn copy of a straddling record with the side (1 later, -1 earlier) whose tile also draws it. */
  const markStraddlers = (scope: ParentNode, attributes: readonly string[], straddle: Map<number, Set<string>>, name: string) => {
    for (const attribute of attributes) {
      for (const node of scope.querySelectorAll(`[${attribute}]`)) {
        const ids = keyIds(node.getAttribute(attribute));
        const sides = [...straddle.keys()].filter((side) => ids.some((id) => straddle.get(side)!.has(id)));
        if (sides.length) {
          // Chromium adds a CSSOM-written style attribute to the markup lazily, on first read. Read it first, so the
          // serialized attribute order doesn't depend on whether something read the attributes before this task.
          node.getAttribute("style");
          node.setAttribute(name, sides.join(" "));
        }
      }
    }
  };
  // Tile set-up marks every painted card and mark. After the mount paint, which completes its markup before
  // returning, it runs in its own task rather than the paint's: in a level change, glide commit, story step or
  // selection repaint it pushed the paint task past the 50 ms budget on slower runners. A pan that begins first
  // sets the tiles up before its first frame. A message, unlike a timer, adds no timer resource.
  // Neither set-up nor idle tile steps run during a zoom transition or before a queued paint, which clears them: each
  // step is a whole tile layout or render, so on slower runners one landing between transition frames delayed the
  // next frame. They resume after the frame that paints the settled transition.
  let mounted = false;
  let tileStart: (() => void) | undefined;
  let tileChannel: MessageChannel | undefined;
  let tileResume: number | null = null;
  const tilesWait = () => frame !== null || motion.active();
  function deferTiles(frame: PaintFrame, contentHeight: number, plotLayout: Layout<N, E>,
    fittedRowPool: number | undefined) {
    // The tiles continue the painted span, even if the view changes before they are set up.
    const domain = view.domain, along = length();
    tileStart = () => {
      tileStart = undefined;
      startTiles(frame, contentHeight, plotLayout, fittedRowPool, domain, along);
    };
    postTileStart();
  }
  function postTileStart() {
    if (!tileChannel) {
      tileChannel = new win!.MessageChannel();
      tileChannel.port1.onmessage = () => {
        if (!tilesWait()) tileStart?.();
      };
    }
    tileChannel.port2.postMessage(undefined);
  }
  function resumeTiles() {
    if (destroyed || tileResume !== null) return;
    tileResume = win!.requestAnimationFrame(() => {
      tileResume = null;
      if (tileStart) postTileStart();
      else scheduleTiles();
    });
  }
  // A press may start a pan: tiles not yet drawn get their own urgent tasks before its first frame, which would
  // otherwise draw the tile it shows in the frame's task.
  let tileRush = false;
  function rushTiles() {
    if (destroyed) return;
    tileRush = true;
    if (tileStart) postTileStart();
    else scheduleTiles(true);
  }
  // A level change prepared early draws its relationship wires and captions in a task after its first frame, so the
  // paint task renders, lays out and animates only the cards. Tile set-up or a pan draws them first; a newer paint,
  // which redraws the plot, drops them.
  let routeStart: (() => void) | undefined;
  let routeChannel: MessageChannel | undefined;
  function deferRoutes(draw: () => void) {
    routeStart = () => {
      routeStart = undefined;
      draw();
    };
    if (!routeChannel) {
      routeChannel = new win!.MessageChannel();
      routeChannel.port1.onmessage = () => routeStart?.();
    }
    routeChannel.port2.postMessage(undefined);
  }
  function clearTiles() {
    tileStart = undefined;
    tileRush = false;
    if (tileResume !== null) win!.cancelAnimationFrame(tileResume);
    tileResume = null;
    releasePins();
    tileTask?.cancel();
    tileTask = undefined;
    tileBase = undefined;
    tileTrack.replaceChildren();
    // A paint without tiles (phone rows, or a slow paint) must not keep an earlier, larger layer's scroll overflow.
    tileLayer.style.removeProperty("width");
    tileLayer.style.removeProperty("height");
    for (const tileAxis of tileAxes) tileAxis.remove();
    tileAxes = [];
    // Paints reuse marks and cards, so hand-over markings from an earlier paint must not outlive its tiles.
    for (const node of surface.querySelectorAll("[data-gt-straddle], [data-gt-beyond]")) {
      node.removeAttribute("data-gt-straddle");
      node.removeAttribute("data-gt-beyond");
    }
  }
  function startTiles(frame: PaintFrame, contentHeight: number, plotLayout: Layout<N, E>, fittedRowPool: number | undefined,
    domain: TimeDomain, along: number) {
    routeStart?.();
    // A press that came before set-up keeps its tile steps urgent.
    const rush = tileRush;
    clearTiles();
    tileRush = rush;
    const claimed = new Set<string>();
    claimTiles(labels, "data-gt-action", claimed);
    // Near its edges the painted layout places and groups records for its own span. A record whose time runs past
    // an edge may sit elsewhere, or in another group, in the layout beside it, so that tile draws it too, and a pan
    // shows one copy: the painted one until the view has moved half a length toward the tile, then the tile's.
    const straddle = new Map<number, Set<string>>([[-1, new Set()], [1, new Set()]]);
    const beyond = new Set<string>();
    for (const { entry, glyph } of plotLayout.marks) {
      const ids = entry.kind === "node" ? [entry.node.record.id] : entry.kind === "group" ? entry.members.map(({ record }) => record.id) : [];
      const low = Math.min(glyph.start, glyph.startPrecision?.[0] ?? glyph.start);
      const high = glyph.endPrecision?.[1] ?? glyph.end ?? (glyph.kind === "point" ? glyph.start : Infinity);
      for (const id of ids) {
        // A record wholly outside the painted span is only overscan here: the tile beside it draws it instead.
        if (high <= 0 || low >= along) beyond.add(id);
        else {
          if (low < 0) straddle.get(-1)!.add(id);
          if (high > along) straddle.get(1)!.add(id);
        }
      }
    }
    for (const id of beyond) claimed.delete(id);
    markStraddlers(labels, ["data-gt-action"], straddle, "data-gt-straddle");
    markStraddlers(svg, ["data-gt-mark"], straddle, "data-gt-straddle");
    const away = new Map([[0, beyond]]);
    markStraddlers(labels, ["data-gt-action"], away, "data-gt-beyond");
    markStraddlers(svg, ["data-gt-mark"], away, "data-gt-beyond");
    tileLayer.style.width = `${svg.getAttribute("width") ?? 0}px`;
    tileLayer.style.height = `${svg.getAttribute("height") ?? 0}px`;
    tileBase = { frame, domain, length: along, contentHeight, fittedRowPool, clipWidth: plotLayout.crossExtent,
      claimed, straddle, states: new Map() };
    scheduleTiles();
  }
  /** Tiles a drag at this offset needs: the view and at least one view length beyond each edge. */
  const tilesFor = (offset: number) => {
    const along = tileBase?.length ?? 1;
    const first = Math.floor((-offset - along) / along);
    const last = Math.ceil((-offset + 2 * along) / along) - 1;
    const needed: number[] = [];
    for (let k = first; k <= last; k++) if (k) needed.push(k);
    return needed.sort((a, b) => Math.abs(a) - Math.abs(b));
  };
  let tileOffset = 0;
  /**
   * Only tiles between the painted span and the moving view are painted; the others keep their layout without drawing.
   * A tile the view has passed still draws the long records it claims, pinned at the view's leading edge. The tiles
   * beside the view stay rendered (though invisible) at rest, so a pan's first frame does not lay them out.
   */
  function showTiles() {
    const along = tileBase?.length;
    if (!along) return;
    const low = Math.min(0, -tileOffset), high = Math.max(along, along - tileOffset);
    for (const tile of tileTrack.children as HTMLCollectionOf<HTMLElement>) {
      const k = Number(tile.dataset.gtTile);
      const meets = Math.abs(k) === 1 || tileOffset !== 0 && k * along < high && (k + 1) * along > low;
      if (meets !== tile.hasAttribute("data-gt-shown")) tile.toggleAttribute("data-gt-shown", meets);
    }
  }
  /**
   * Pinned marks move in script while the drawing pans: a style rule per mark would restyle every card each frame.
   * A view pin (a record running past the leading edge) holds at the edge until its own dates arrive or end; a
   * trail pin (a card placed inside the trailing edge) stays inside it until its start slides out.
   */
  type Pin = { node: HTMLElement | SVGElement; off: number; lead?: [number, number, number];
    trail?: [number, number, number, number]; shown: number;
    card?: { ids: string[]; at: number; size: number; cross: number; crossSize: number;
      tile: HTMLElement | undefined; handover: boolean }; kept?: boolean };
  let pins: Pin[] | undefined;
  const mainCardPins: Pin[] = [];
  function collectPins(root: Element, off: number, into: Pin[], tile?: HTMLElement) {
    const num = (node: HTMLElement | SVGElement, name: string, fallback = 0) => {
      const value = parseFloat(node.style.getPropertyValue(name));
      return Number.isFinite(value) ? value : fallback;
    };
    for (const node of root.querySelectorAll<HTMLElement | SVGElement>(".gt-view-pin, .gt-trail-pin")) {
      const pin: Pin = { node, off, shown: 0 };
      if (node.classList.contains("gt-view-pin")) pin.lead = [num(node, "--gt-pin-from"), num(node, "--gt-pin-until"), num(node, "--gt-pin-at")];
      if (node.classList.contains("gt-trail-pin")) {
        const host = node.closest<HTMLElement>(".gt-labels, .gt-tile-labels");
        const along = host ? parseFloat(host.style.getPropertyValue("--gt-view-length")) : NaN;
        pin.trail = [num(node, "--gt-trail-at"), num(node, "--gt-trail-size"), num(node, "--gt-trail-start"),
          Number.isFinite(along) ? along : 1e6];
        const later = node.matches('[data-gt-straddle~="1"]');
        const beyond = node.hasAttribute("data-gt-beyond");
        if (tile ? off > 0 && !node.closest(".gt-overscan") : later || beyond) {
          const ids = keyIds(node.getAttribute(tile ? "data-gt-tile-action" : "data-gt-action"));
          if (ids.length) {
            const vertical = view.orientation === "vertical";
            pin.card = { ids, at: num(node, vertical ? "top" : "left"), size: num(node, vertical ? "height" : "width"),
              cross: num(node, vertical ? "left" : "top"), crossSize: num(node, vertical ? "width" : "height"),
              tile, handover: tile ? node.hasAttribute("data-gt-straddle-tile") : later && !beyond };
            if (!tile) mainCardPins.push(pin);
          }
        }
      }
      into.push(pin);
    }
  }
  function placePins(offset: number) {
    if (!pins) {
      pins = [];
      collectPins(surface, 0, pins);
      for (const tile of tileTrack.children as HTMLCollectionOf<HTMLElement>) {
        collectPins(tile, Number(tile.dataset.gtTile) * (tileBase?.length ?? 0), pins, tile);
      }
    }
    const vertical = view.orientation === "vertical";
    const handover = plotFrame.dataset.gtPanSide === "1";
    const limit = (vertical ? paintedViewport?.height : paintedViewport?.width) ?? 0;
    const crossStart = crossScroll + paintedAxisCross;
    const crossEnd = crossScroll + ((vertical ? paintedViewport?.width : paintedViewport?.height) ?? 0);
    let visibleTileIds: Set<string> | undefined;
    for (const pin of pins) {
      const moved = offset + pin.off;
      const lead = pin.lead ? Math.max(pin.lead[0], Math.min(-moved - pin.lead[2], pin.lead[1])) : 0;
      let shift = lead;
      if (pin.trail) {
        const [at, size, start, along] = pin.trail;
        shift -= Math.max(0, at + size - Math.max(along, start + moved) + moved + lead);
      }
      const card = pin.card;
      if (card && offset < 0 && (!card.handover || handover)) {
        const start = card.at + moved + shift;
        const overlap = Math.min(start + card.size, limit) - Math.max(start, 0);
        if (!card.tile && overlap > 0) {
          // Main pins are visited before tile pins, so frames without a candidate skip tile coverage.
          visibleTileIds ??= new Set();
        } else if (visibleTileIds && overlap >= 1 && card.tile?.hasAttribute("data-gt-shown") &&
            card.cross < crossEnd && card.cross + card.crossSize > crossStart) {
          for (const id of card.ids) visibleTileIds.add(id);
        }
      }
      if (Math.abs(shift - pin.shown) < 0.01) continue;
      pin.shown = shift;
      // An eased translate would make a pinned card trail the pan.
      pin.node.style.transition = "none";
      pin.node.style.translate = vertical ? `0 ${shift}px` : `${shift}px 0`;
    }
    // A tile can omit a card, regroup it, or put it outside the moving view. Use the same
    // projected positions as pinning rather than reading layout after the transform writes.
    for (const pin of mainCardPins) {
      const card = pin.card!;
      const start = card.at + offset + pin.shown;
      const keep = Boolean(visibleTileIds && (!card.handover || handover) &&
        start < limit && start + card.size > 0 &&
        !card.ids.every((id) => visibleTileIds.has(id)));
      if (keep === Boolean(pin.kept)) continue;
      pin.kept = keep;
      pin.node.toggleAttribute("data-gt-pin-keep", keep);
    }
  }
  function releasePins() {
    for (const pin of pins ?? []) {
      if (pin.kept) pin.node.removeAttribute("data-gt-pin-keep");
      if (!pin.node.style.translate) continue;
      pin.node.style.removeProperty("translate");
      pin.node.style.removeProperty("transition");
    }
    pins = undefined;
    mainCardPins.length = 0;
  }
  function nextTile(): number | undefined {
    const base = tileBase;
    if (!base) return undefined;
    // At rest, prepare the spans one and two view lengths away; while moving, those around the moving view first.
    const wanted = dragDomain ? [...tilesFor(tileOffset), ...tilesFor(0)] : [1, -1, 2, -2];
    return wanted.find((k) => base.states.get(k) !== "drawn");
  }
  function scheduleTiles(urgent = false) {
    urgent ||= tileRush;
    if (!tileBase || destroyed || tileTask && (tileTask.urgent || !urgent)) return;
    tileTask?.cancel();
    const run = () => {
      tileTask = undefined;
      // Outside a drag, tile steps wait for a zoom transition or queued paint (see resumeTiles).
      if (!dragDomain && tilesWait()) return;
      if (tileStep()) scheduleTiles(Boolean(dragDomain));
    };
    if (urgent || !("requestIdleCallback" in win!)) {
      const timer = win!.setTimeout(run, urgent ? 0 : 16);
      tileTask = { urgent, cancel: () => win!.clearTimeout(timer) };
    } else {
      const idle = win.requestIdleCallback(run);
      tileTask = { urgent, cancel: () => win.cancelIdleCallback(idle) };
    }
  }
  /** Runs one layout or render step of the next tile; returns whether more remain. */
  function tileStep(): boolean {
    const base = tileBase;
    const k = nextTile();
    if (!base || k === undefined) return false;
    const state = base.states.get(k);
    const saved = { model: timeline, shown: view };
    try {
      if (state === undefined) {
        const span = base.domain.end - base.domain.start;
        const domain = { start: base.domain.start + k * span, end: base.domain.start + (k + 1) * span };
        const bounds = extent();
        if (domain.end <= bounds.start || domain.start >= bounds.end) {
          base.states.set(k, "drawn");
          return nextTile() !== undefined;
        }
        // Records the painted drawing or a nearer tile shows are not drawn again further out, except those whose time
        // runs past the painted span toward this tile.
        const claimed = new Set([...base.claimed].filter((id) => !base.straddle.get(Math.sign(k))!.has(id)));
        for (const [other, drawn] of base.states) {
          if (drawn === "drawn" && Math.abs(other) < Math.abs(k)) {
            claimTiles(tileTrack.querySelector(`[data-gt-tile="${other}"]`) ?? tileTrack, "data-gt-tile-action", claimed);
          }
        }
        const model: Timeline<N, E> = { ...timeline,
          nodes: timeline.nodes.filter(({ record }) => !claimed.has(record.id)),
          edges: timeline.edges.filter(({ record }) => !claimed.has(record.source) && !claimed.has(record.target)) };
        const ticks = timeline.extent
          ? timelineAxis(domain, base.frame.axisLength, base.frame.shownLevel, options.presentationData?.contextPeriods) : null;
        const frame = { ...base.frame, ticks };
        const shown = { ...view, domain };
        timeline = model;
        view = shown;
        base.states.set(k, { domain, frame, plan: layoutPaint(frame, base), model, view: shown });
        return true;
      }
      if (state === "drawn") return nextTile() !== undefined;
      const tile = el(doc, "div", "gt-tile");
      tile.dataset.gtTile = String(k);
      tile.style.setProperty("--gt-tile-offset", `${k * base.length}px`);
      const tileSvg = svgEl(doc, "svg");
      const tileLabels = el(doc, "div", "gt-tile-labels");
      const tileAxis = el(doc, "div", "gt-tile-axis");
      tile.append(tileSvg, tileLabels);
      tileTrack.append(tile);
      showTiles();
      timeline = state.model;
      view = state.view;
      renderTimelinePlot(tileSvg, tileLabels, tileAxis, size, state.view, state.plan.plotLayout, options.nodeLabel,
        base.frame.plotAction, state.frame.ticks, laneTitle, laneHeading, plotCaptions(state.frame, state.plan, base.contentHeight, true));
      for (const [from, to] of [["data-gt-action", "data-gt-tile-action"], ["data-gt-mark", "data-gt-tile-mark"],
        ["data-route-ids", "data-gt-tile-route-ids"]] as const) {
        for (const node of tile.querySelectorAll(`[${from}]`)) {
          node.setAttribute(to, node.getAttribute(from)!);
          node.removeAttribute(from);
        }
      }
      // Lane titles stay pinned beside the drawing; the tile's own copies would only duplicate them.
      for (const node of tile.querySelectorAll(".gt-hit, .gt-lane-title, .gt-event-heading, [id]")) {
        if (node.matches(".gt-hit, .gt-lane-title, .gt-event-heading")) node.remove();
        else node.removeAttribute("id");
      }
      if (Math.abs(k) === 1) {
        const own = new Map([[Math.sign(k), base.straddle.get(Math.sign(k))!]]);
        markStraddlers(tile, ["data-gt-tile-action", "data-gt-tile-mark"], own, "data-gt-straddle-tile");
      }
      // The painted axis already draws one view length of dates beyond each edge.
      if (Math.abs(k) > 1) {
        tileAxis.style.setProperty("--gt-tile-offset", `${k * base.length}px`);
        axis.append(tileAxis);
        tileAxes.push(tileAxis);
      }
      // A tile drawn mid-pan takes the moving view's pins at once.
      if (pins) {
        collectPins(tile, k * base.length, pins, tile);
        placePins(tileOffset);
      }
      base.states.set(k, "drawn");
      return nextTile() !== undefined;
    } finally {
      timeline = saved.model;
      view = saved.shown;
    }
  }

  function finishPaint({ shownLevel, axisLength, vertical, carry: { source, rebaseGesture } }: PaintFrame, phone: boolean) {
    paintedFrame = { level: shownLevel, domain: view.domain, orientation: view.orientation, length: axisLength,
      inset: vertical ? axisInset : headingInset, phone };
    if (presentation === "calendar" && !panned && !playback.active()) motion.paint(source, paintedFrame, zoomInput);
    else motion.stop();
    if (!pinching && zoomInput === "pinch") motion.finish();
    if (rebaseGesture) gestures.rebase();
    zoomInput = "step";
  }
  const moveDomain = (initial: TimeDomain, from: number, to: number, factor: number,
    initialLength: number, input: ZoomInput) => {
    const bounds = extent();
    const span = initial.end - initial.start;
    const width = Math.min(bounds.end - bounds.start, Math.max(1, span / factor));
    const nextLevel = timelineLevel({ start: 0, end: width }, level);
    const anchor = Math.max(0, Math.min(1, from / initialLength));
    const nextInset = headingInsetFor(nextLevel, viewport.clientWidth, root.hasAttribute("data-flow"), view.orientation === "vertical");
    const nextLength = view.orientation === "vertical" ? length() : viewport.clientWidth - nextInset - axisInset;
    const destination = anchor + (to + headingInset - nextInset) / nextLength - from / initialLength;
    const start = initial.start + span * anchor - width * destination;
    const domain = clampDomain({ start, end: start + width }, bounds).domain;
    const vertical = view.orientation === "vertical";
    const origin = clientOrigin(vertical);
    zoomAnchor = { domain, vertical, pixel: origin + to + headingInset,
      date: initial.start + span * from / initialLength, length: nextLength, origin: origin + nextInset, input };
    apply({ ...view, domain }, false, input);
  };
  const scrollAxis = () => view.orientation === "vertical" ? "scrollLeft" : "scrollTop";
  // Glide pans by the painted offset in pixels, which may overshoot the extent while it bounces.
  let panOffset = 0;
  // A press during a glide holds the painted offset, even past the extent, until it drags or lifts.
  let caught = false;
  // A glide that came to rest has committed its range; its moving drawing shows until the settled paint replaces it.
  let settling = false;
  const setPan = (offset: number) => {
    routeStart?.();
    tileStart?.();
    plotFrame.style.setProperty("--gt-pan", `${offset}px`);
    if (!plotFrame.hasAttribute("data-gt-overscan")) plotFrame.setAttribute("data-gt-overscan", "");
    tileOffset = offset;
    showTiles();
    const half = (tileBase?.length ?? Infinity) / 2;
    const shown = plotFrame.dataset.gtPanSide ?? "";
    // Straddling records hand over to the nearer tile's copy past half a view; a copy keeps showing until the
    // drawing moves well back, so a glide that settles near the midpoint never swaps copies in its last frame.
    const keep = shown === "1" ? offset < -half * 0.75 : shown === "-1" ? offset > half * 0.75 : false;
    const side = keep ? shown : offset < -half ? "1" : offset > half ? "-1" : "";
    if (shown !== side) {
      if (side) plotFrame.dataset.gtPanSide = side;
      else delete plotFrame.dataset.gtPanSide;
    }
    // A tile the moving view already shows is drawn before this frame: tiles wait out zoom transitions, so a pan
    // that starts just after one can reach a span no tile has drawn yet.
    const along = tileBase?.length ?? 1;
    const shows = (k: number) => k * along < along - offset && (k + 1) * along > -offset;
    while (tileBase && tilesFor(offset).some((k) => shows(k) && tileBase!.states.get(k) !== "drawn") && tileStep());
    placePins(offset);
    if (tileBase && tilesFor(offset).some((k) => tileBase!.states.get(k) !== "drawn")) scheduleTiles(true);
    // The range and paused playback date follow the moving view; ticks move with the drawing.
    if (dragDomain) showRange(dragDomain);
  };
  const showRange = (domain: TimeDomain) => {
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
    plotFrame.style.removeProperty("--gt-pan");
    plotFrame.removeAttribute("data-gt-overscan");
    delete plotFrame.dataset.gtPanSide;
    tileOffset = 0;
    showTiles();
    releasePins();
  };
  const settleDrag = (commit: boolean) => {
    glide.stop();
    caught = false;
    const domain = dragDomain;
    const moved = commit && domain && domain.start !== view.domain.start;
    if (moved && presentation === "calendar") {
      flipTiles = true;
      try {
        settleStart = changes.capture();
      } finally {
        flipTiles = false;
      }
    }
    surface.classList.remove("is-gliding");
    dragDomain = undefined;
    panOffset = 0;
    clearPan();
    if (moved) {
      panned = true;
      apply({ ...view, domain });
    } else showRange(view.domain);
  };
  const panLimits = () => {
    const bounds = extent();
    const pixels = length() / span();
    return { min: (view.domain.start - (bounds.end - span())) * pixels, max: (view.domain.start - bounds.start) * pixels };
  };
  const startAt = (offset: number) => view.domain.start - offset * span() / length();
  const panTo = (offset: number) => {
    const { min, max } = panLimits();
    const start = startAt(Math.min(max, Math.max(min, offset)));
    panOffset = offset;
    dragDomain = clampDomain({ start, end: start + span() }, extent()).domain;
    setPan(offset);
  };
  const snapStart = (start: number) => {
    const snapped = snapCalendarDay(start, { start, end: start + span() }, length());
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
          dragDomain = clampDomain({ start: snapped, end: snapped + span() }, extent()).domain;
        }
        settleGlide();
      },
    });
    if (started) surface.classList.add("is-gliding");
    return started;
  };
  /** Discard a running glide or pending snap when another source replaces the view. */
  function dropGlide() {
    clearSnap();
    if (!glide.active && !caught) return;
    caught = false;
    glide.stop();
    surface.classList.remove("is-gliding");
    dragDomain = undefined;
    panOffset = 0;
    clearPan();
    previewController.setPanning(false);
  }
  // After a wheel or pinch zoom comes to rest, settle the leading edge on the axis's round unit.
  const scheduleSnap = () => {
    clearSnap();
    if (!gliding()) return;
    snapTimer = win.setTimeout(() => {
      snapTimer = undefined;
      if (destroyed || dragDomain || pinching || surface.classList.contains("is-panning") || !gliding()) return;
      motion.finish();
      startGlide();
    }, glideTiming.wheelIdle);
  };
  /** Commit a running glide where it is now, so the next input starts from the shown value. */
  function haltGlide() {
    clearSnap();
    flushSettle();
    if (!glide.active && !caught) return false;
    commitGlide();
    return true;
  }
  /** Stop a glide at its painted offset so a new drag continues from it, past the extent if need be. */
  const catchGlide = () => {
    clearSnap();
    flushSettle();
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
  /**
   * A glide that comes to rest commits its range now but keeps the moving drawing in place until the settled one
   * replaces it: the settled layout and then its render run in tasks of their own before the next frame, so no single
   * task snapshots, lays out and renders the whole plot (P0-11). Input in between paints the committed view at once.
   */
  const settleGlide = () => {
    const domain = dragDomain;
    if (presentation !== "calendar" || !domain || domain.start === view.domain.start || destroyed) {
      commitGlide();
      return;
    }
    glide.stop();
    caught = false;
    flipTiles = true;
    try {
      settleStart = changes.capture();
    } finally {
      flipTiles = false;
    }
    // Tiles of the outgoing drawing are discarded when the committed view paints.
    tileTask?.cancel();
    tileTask = undefined;
    dragDomain = undefined;
    panOffset = 0;
    panned = true;
    apply({ ...view, domain });
    settling = frame !== null;
    if (!settling) finishSettle();
  };
  /** Ends the moving drawing a deferred glide commit kept on screen; the committed paint follows in this task. */
  function finishSettle() {
    settling = false;
    surface.classList.remove("is-gliding");
    clearPan();
    previewController.setPanning(false);
  }
  function flushSettle() {
    if (destroyed || !settling || frame === null) return;
    win!.cancelAnimationFrame(frame);
    frame = null;
    painting = true;
    try {
      paint();
    } finally {
      painting = false;
    }
  }
  viewport.addEventListener("scroll", () => {
    // Time moves by panning, never by scrolling: a programmatic scroll such as focus could otherwise
    // leave the plot's leading edge clipped behind a hidden overflow with no way to scroll it back.
    const time = view.orientation === "vertical" ? "scrollTop" : "scrollLeft";
    if (viewport[time]) viewport[time] = 0;
    const cross = viewport[scrollAxis()];
    if (cross !== crossScroll) {
      crossScroll = cross;
      if (pins && tileOffset < 0) placePins(tileOffset);
    }
    if (!surface.classList.contains("is-panning")) paintLaneContinuations?.(cross, true);
  }, { signal });
  const outerScroll = (event: Event) => {
    const target = event.target;
    if (target !== win && target !== doc && !(target instanceof Element && target !== viewport &&
        (target.contains(viewport) || target.contains(host)))) {
      if (target instanceof Element && target.contains(stubs)) positionDetails();
      return;
    }
    if (level !== "overview" && !options.rotateLabels && !surface.classList.contains("is-panning")) {
      paintLaneContinuations?.(viewport[scrollAxis()], true);
    } else {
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
  surface.addEventListener("pointerdown", rushTiles, { capture: true, passive: true, signal });
  const gestures = bindTimelineGestures(surface, {
    position(event) {
      const bounds = viewport.getBoundingClientRect();
      return view.orientation === "vertical"
        ? { along: event.clientY - bounds.top - viewport.clientTop - axisInset,
          cross: event.clientX - bounds.left }
        : { along: event.clientX - bounds.left - viewport.clientLeft - headingInset, cross: event.clientY - bounds.top };
    },
    move(from, to, cross) {
      previewController.setPanning(true);
      // Reading the scroll offset would force a restyle of the whole plot just after the drag class changes it.
      if (cross) viewport[scrollAxis()] -= cross;
      const delta = to - from;
      if (!delta) return;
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
      const start = (dragDomain ?? view.domain).start - delta * span() / length();
      dragDomain = clampDomain({ start, end: start + span() }, extent()).domain;
      setPan((view.domain.start - dragDomain.start) / span() * length());
    },
    endDrag(commit) {
      // A cancelled drag that began by catching a glide still springs back inside the extent.
      if ((commit || caught) && dragDomain && gliding() && startGlide()) return;
      previewController.setPanning(false);
      settleDrag(commit);
      if (!panned) win.requestAnimationFrame(() => {
        if (!destroyed && !surface.classList.contains("is-panning")) paintLaneContinuations?.(viewport[scrollAxis()], true);
      });
    },
    zoom(at, factor) {
      haltGlide();
      settleDrag(true);
      moveDomain(view.domain, at, at, factor, length(), "wheel");
      scheduleSnap();
    },
    startPinch(at) {
      previewController.setPanning(true);
      haltGlide();
      settleDrag(true);
      pinching = true;
      const domain = view.domain;
      const axis = scrollAxis();
      const crossOrigin = viewport[axis];
      const initialLength = length();
      return (to, factor, cross) => {
        viewport[axis] = crossOrigin - cross;
        moveDomain(domain, at, to, factor, initialLength, "pinch");
      };
    },
    endPinch() {
      pinching = false;
      motion.finish();
      scheduleSnap();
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
      dismiss();
      clearAggregate();
      target.focus({ preventScroll: true });
      target.setAttribute("aria-keyshortcuts", "F2");
      setOrigin(target);
      const { source } = event.record;
      const line = el(doc, "p", "", describePlacement(event.placement));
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
        if (!changed) showSelection(false);
        reveal(selection, false, true);
        return;
      }
      // A plotted node in a settled vertical column doesn't change layout. Edge selection
      // can reprioritize routes, and lineage tracing needs a paint to materialize hidden strokes.
      const updateInPlace = changed && kind === "node" && view.selection?.kind !== "edge" && origin?.dataset.gtAction === key &&
        surface.contains(origin) &&
        presentation === "calendar" && showingColumns && paintedFrame && frame === null && !painting &&
        wireEndpoint === undefined && !motionSettings.enabled("trace");
      if (changed) {
        view = { ...view, selection };
        if (updateInPlace) {
          laneRevealKey = key;
          foldedFocus = undefined;
          setPressed(surface);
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
      if (changed) notify();
    } else {
      const group = kind === "group" ? layout?.groups.find(({ mark }) =>
        mark.entry.kind === "group" && mark.entry.id === id) : undefined;
      const route = kind === "route" ? layout?.routes.find(({ edges }) =>
        JSON.stringify(edges.map(({ record }) => record.id)) === id) : undefined;
      const detail = kind === "route" ? detailBundles.get(id) : undefined;
      if (group?.mark.entry.kind !== "group" && !route && !detail) return;
      setOrigin(origin);
      if (aggregateKey !== key) clearAggregate();
      aggregateKey = key;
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
        const { members, bounds } = group.mark.entry;
        openDetails(title, [
          el(doc, "p", "", groupContext(members.length, bounds)),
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
    measured.clear();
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
  mounted = true;
  return {
    presentation: () => presentation,
    setMotion: motionSettings.setMotion,
    playback: playback.handle,
    story: scrollStory.handle,
    getView: clone,
    getLevel: () => level,
    setView: (next) => {
      const parsed = normalizeLaneFocus(updateTimelineView(parseTimelineView(next), timeline).view);
      if (parsed.orientation !== view.orientation) explicitOrientation = true;
      if (!sameSelection(parsed.selection, view.selection)) setOrigin(undefined);
      apply(parsed);
    },
    setOrientation: (orientation) => {
      explicitOrientation = true;
      apply(parseTimelineView({ ...view, orientation }));
    },
    getVisibleLanes: () => view.focusedLane === undefined
      ? [...(showingColumns ? shownLanes : timeline.lanes)] : [view.focusedLane],
    setVisibleLanes: (lanes) => {
      playback.handle.pause();
      markDataChange();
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
      pendingReveal = undefined;
      if (measured.size > 4096) measured.clear();
      const previous = view;
      if (previous.focusedLane !== result.view.focusedLane) changeLaneFocus(result.view);
      view = result.view;
      syncLaneChip();
      refreshCatalogue();
      showSelection(hadDetailFocus);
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
      clearTiles();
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
      settleRender.port1.close();
    selectionRender.port1.close();
      tileChannel?.port1.close();
      routeChannel?.port1.close();
      root.remove();
      listRoot?.remove();
    },
  };
}
