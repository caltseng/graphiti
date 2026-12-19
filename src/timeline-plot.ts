import { svgEl } from "./dom.js";
import type { GraphEdge, GraphNode } from "./index.js";
import { actionKey } from "./timeline-action.js";
import type { NormalizedPlacement } from "./temporal.js";
import type { CalendarTicks, LabelSize, Point, TimelineView, layoutTimeline } from "./timeline.js";
import { spokenPlacement } from "./timeline-annotations.js";
import { clusterSpan, dressCard, type anchoredLayout } from "./timeline-anchored.js";
import { glyphFor } from "./timeline-glyph.js";
import { timeScale } from "./timeline-viewport.js";
import { renderTimelineRoutes } from "./timeline-route-plot.js";
import { renderDetailRelationships, type DetailRelationships, type planDetailRelationships } from "./timeline-detail-routes.js";
import type { RouteCaptions } from "./timeline-route-plot.js";
import type { PlotAction, PlotMarks } from "./timeline-plot-contract.js";
import { noteDetailCardDates } from "./timeline-detail-cards.js";
import type { OverviewBands } from "./timeline-overview.js";
import type { TimelineLevel } from "./timeline-level.js";
import { mountAxisLabels, renderTimeAnnotations, renderTimeAxis } from "./timeline-months.js";
import type { AnnotationLayout } from "./timeline-months.js";
import type { TimelineKeyContribution } from "./timeline-key.js";
import type { PlotVisibility } from "./timeline-visibility.js";

export { describePlacement, formatDay } from "./timeline-annotations.js";
export { addQualifier, placementQualifier } from "./timeline-detail-cards.js";

export const axisInset = 16;

type PlotLayout<N extends GraphNode, E extends GraphEdge> =
  ReturnType<typeof layoutTimeline<N, E>> & { readonly overviewBands?: OverviewBands };

/** A relationship-only repaint of a mounted plot; undefined when the plot is no longer mounted as drawn. */
export type RelationshipRedraw<N extends GraphNode, E extends GraphEdge> = (next: {
  view: TimelineView;
  layout: PlotLayout<N, E>;
  relationships: DetailRelationships<N, E>;
  relationshipPlan?: ReturnType<typeof planDetailRelationships<N, E>>;
  measureRoute: (text: string) => LabelSize;
  measureBatch?: <T>(reads: readonly (() => T)[]) => T[];
}) => {
  overflow: HTMLButtonElement[];
  paintLaneContinuations(scroll: number, near?: number, far?: number): void;
  key: TimelineKeyContribution[];
  marks: SVGGElement | undefined;
  redrawRelationships: RelationshipRedraw<N, E>;
} | undefined;

export function renderTimelinePlot<N extends GraphNode, E extends GraphEdge>(
  svg: SVGSVGElement, labels: HTMLElement, axis: HTMLElement, size: LabelSize, view: TimelineView,
  layout: ReturnType<typeof layoutTimeline<N, E>> & { readonly overviewBands?: OverviewBands;
    readonly memberTracks: ReturnType<typeof anchoredLayout<N, E>>["memberTracks"] },
  nodeLabel: (node: N) => string,
  action: PlotAction,
  ticks: CalendarTicks | null,
  laneTitle: (lane: string) => string | undefined,
  laneHeading: (lane: string, title: string) => HTMLElement,
  captions: RouteCaptions<E> & {
    measureBatch?: <T>(reads: readonly (() => T)[]) => T[];
    level?: TimelineLevel;
    cardLabel?: (node: N) => string;
    anchoredDetail?: boolean;
    relationships?: DetailRelationships<N, E>;
    relationshipPlan?: ReturnType<typeof planDetailRelationships<N, E>>;
    /** Mount the relationship layer empty; the returned `renderRelationships` draws it later. */
    deferRelationships?: boolean;
    chunkRelationships?: boolean;
    groupedDetail?: boolean;
    playback?: boolean;
    role?: (node: N) => string | undefined;
    showGroupContext: boolean;
    /** Marks come from `layoutVerticalColumns` and render as tracks with shared card columns. */
    columns?: boolean;
    reuseMarks?: boolean;
    visibility?: PlotVisibility;
    retainAction?: (key: string) => boolean;
    retainControl?: (node: Element) => boolean;
    nodeContext?: (placement: NormalizedPlacement) => string;
    annotations: AnnotationLayout;
    extentEnd: number;
    headingInset?: number;
    /** Selected-story emphasis: marks keep their geometry and are tagged `data-story` member or quiet. */
    story?: { readonly emphasis: (kind: "node" | "group", id: string) => "member" | "quiet";
      readonly lane: (lane: string) => boolean };
  },
) {
  const doc = svg.ownerDocument;
  const vertical = view.orientation === "vertical";
  const inset = vertical ? axisInset : captions.headingInset ?? axisInset;
  const length = vertical ? size.height : size.width;
  const width = vertical ? layout.crossExtent : size.width + inset + axisInset;
  const height = vertical ? size.height + axisInset * 2 : layout.crossExtent;
  const graphics = doc.createDocumentFragment();
  const buttons = doc.createDocumentFragment();
  const element = <K extends keyof SVGElementTagNameMap>(
    tag: K, attrs: Record<string, string | number>, parent: Node = graphics,
  ): SVGElementTagNameMap[K] => {
    const el = svgEl(doc, tag, attrs);
    parent.appendChild(el);
    return el;
  };
  const point = (along: number, cross: number): Point => vertical
    ? { x: cross, y: along } : { x: along, y: cross };
  const line = (a: Point, b: Point, name: string, parent?: Node) =>
    element("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: name }, parent);
  const translate = vertical ? `translate(0 ${axisInset})` : `translate(${inset} 0)`;
  const group = element("g", { transform: translate });
  const overscan = element("g", { class: "gt-overscan", "aria-hidden": "true" }, group);
  const visible = (value: number) => Number.isFinite(value);
  const within = (value: number) => value;
  const outside = () => [];
  const band: PlotMarks["band"] = (start, end, cross, type) =>
    line(point(start, cross), point(end, cross), type, group);
  const fitLabel = (button: HTMLElement, x: number, y: number, label: LabelSize, parent: Node = buttons) => {
    button.style.left = `${x + (vertical ? 0 : inset)}px`;
    button.style.top = `${y + (vertical ? axisInset : 0)}px`;
    button.style.width = `${label.width}px`;
    button.style.height = `${label.height}px`;
    if (button.parentNode !== parent) parent.appendChild(button);
  };
  const key: TimelineKeyContribution[] = [];
  const frame = { vertical, length, group, element, point, line, visible, within, band, outside, overscan,
    noteEncoding: (entry: TimelineKeyContribution) => { key.push(entry); } };
  const annotationRects = renderTimeAnnotations(frame, view.domain, layout.crossExtent, captions.axisCross, inset,
    captions.annotations, buttons);
  const axisLabels = renderTimeAxis(frame, inset, view.domain, ticks, layout.crossExtent);
  const lanes = new Map<string, HTMLElement>();
  const occupied: (Point & LabelSize)[] = [...annotationRects];
  const hits: (Point & LabelSize)[] = [];
  for (const lane of layout.laneBands) {
    line(point(-length * 5, lane.cross[1]), point(length * 6, lane.cross[1]), "gt-grid", group);
    const wrapper = doc.createElement("div");
    wrapper.className = "gt-lane";
    wrapper.dataset.lane = lane.id;
    const title = laneTitle(lane.id);
    if (title && lane.title) {
      const heading = laneHeading(lane.id, title);
      heading.dataset.gtMotionLane = lane.id;
      heading.title = title;
      if (captions.story && !captions.story.lane(lane.id)) heading.dataset.story = "quiet";
      fitLabel(heading, lane.title.x, lane.title.y, lane.title, wrapper);
      if (inset > axisInset && !vertical) {
        heading.style.left = "0px";
        heading.style.width = `${inset - 8}px`;
      }
      // Headings stay fixed while badges pan through the entire lane.
      occupied.push(vertical ? { ...lane.title, y: Number.MIN_SAFE_INTEGER, height: 2 * Number.MAX_SAFE_INTEGER } :
        { ...lane.title, x: Number.MIN_SAFE_INTEGER, width: 2 * Number.MAX_SAFE_INTEGER });
    }
    lanes.set(lane.id, wrapper);
  }
  const wires = element("g", { class: "gt-calendar-wires" }, group);
  const marks = captions.playback ? element("g", {}, group) : undefined;
  const visibility = captions.visibility;
  const rails = marks ?? (visibility ? element("g", {}, group) : group);
  const scale = timeScale(view.domain, length);
  const level = captions.level ?? "overview";
  const cards = new Map<string, HTMLButtonElement>();
  const strokes = new Map<string, SVGLineElement>();
  if (captions.reuseMarks) {
    for (const card of labels.querySelectorAll<HTMLButtonElement>(".gt-node-label[data-gt-action]")) {
      cards.set(card.dataset.gtAction!, card);
    }
    for (const stroke of svg.querySelectorAll<SVGLineElement>("line[data-member]")) {
      strokes.set(stroke.dataset.member!, stroke);
    }
  }
  const memberOrigins = new Map<string, Point>();
  for (const { entry, label, origin } of layout.marks) {
    const isGroup = entry.kind === "group";
    const id = isGroup ? entry.id : entry.node.record.id;
    const lane = isGroup ? entry.lane : entry.node.lane;
    const parent = lanes.get(lane)!;
    const key = actionKey(entry.kind, id);
    const members = isGroup ? entry.members : [entry.node];
    const selectedMember = view.selection?.kind === "node" ? view.selection.id : undefined;
    const retained = visibility && (captions.retainAction?.(key) ||
      (selectedMember !== undefined && members.some(({ record }) => record.id === selectedMember)));
    const makeCard = () => {
      const text = isGroup ? entry.title : (captions.cardLabel ?? nodeLabel)(entry.node.record);
      const role = isGroup ? undefined : captions.role?.(entry.node.record);
      const name = isGroup ? `Group: ${text}. ${entry.members.length} members, ${clusterSpan(entry.members, level, true)}` :
        [nodeLabel(entry.node.record), spokenPlacement(entry.node.placement), role].filter(Boolean).join(". ");
      const prior = cards.get(key);
      const button = prior ?? action(entry.kind, id, name, text);
      if (prior) {
        button.textContent = text;
        button.removeAttribute("aria-expanded");
        button.setAttribute("aria-label", name);
        button.setAttribute("aria-pressed", String(view.selection?.kind === "node" && view.selection.id === id));
        delete button.dataset.story;
      }
      button.title = name;
      dressCard(button, entry, level, role);
      fitLabel(button, label.x, label.y, label, visibility ? buttons : parent);
      const emphasis = captions.story?.emphasis(entry.kind, id);
      if (emphasis) button.dataset.story = emphasis;
      return button;
    };
    if (visibility) visibility.mount(parent, label, makeCard,
      (node) => Boolean(retained || (node && captions.retainControl?.(node))));
    else makeCard();
    occupied.push(label);
    for (const node of members) {
      const { track, pitch } = layout.memberTracks.get(node.record.id)!;
      const glyph = glyphFor({ kind: "node", node }, scale.project);
      const cross = (vertical ? origin.x : origin.y) + track * pitch;
      const at = point(glyph.start, cross);
      memberOrigins.set(node.record.id, at);
      noteDetailCardDates(node.placement, frame.noteEncoding);
      const end = glyph.ending === "ongoing" ? scale.project(captions.extentEnd) :
        glyph.end ?? glyph.endPrecision?.[0];
      const definiteStart = glyph.startPrecision?.[1] ?? glyph.start;
      const duration = end !== undefined && end > definiteStart && glyph.kind !== "point";
      const parallel = duration ? captions.role?.(node.record) : undefined;
      if (parallel) frame.noteEncoding({ id: "parallel", label: "Hollow lifespan: parallel role" });
      const makeRail = () => {
        const target = element("g", { "data-gt-mark": actionKey("node", node.record.id) }, visibility ? graphics : rails);
        const story = captions.story?.emphasis("node", node.record.id);
        if (story) target.dataset.story = story;
        if (duration) {
          const from = point(definiteStart, cross);
          const type = glyph.kind === "uncertain" ? "gt-window gt-dashed" : parallel ?
            "gt-duration gt-column-track gt-parallel-track" : "gt-duration gt-column-track";
          const to = point(end, cross);
          const previous = strokes.get(node.record.id);
          const stroke = previous ?? line(from, to, type, target);
          if (previous) {
            previous.setAttribute("class", type);
            previous.setAttribute("x1", String(from.x));
            previous.setAttribute("y1", String(from.y));
            previous.setAttribute("x2", String(to.x));
            previous.setAttribute("y2", String(to.y));
            target.append(previous);
          }
          stroke.dataset.member = node.record.id;
          stroke.style.strokeWidth = pitch < 7 ? `${pitch * .8}px` : "";
          if (parallel) {
            const inset = line(from, to, "gt-hollow-duration gt-track-inset", target);
            if (pitch < 7) inset.style.strokeWidth = `${pitch * .3}px`;
          }
          if (glyph.ending === "ongoing") {
            element("path", { class: "gt-ongoing-tip", "data-gt-ongoing": node.record.id,
              d: vertical ? `M${to.x - 4} ${to.y - 6}l4 6 4 -6` : `M${to.x - 6} ${to.y - 4}l6 4 -6 4` }, target);
          }
        }
        for (const range of [glyph.startPrecision, glyph.endPrecision]) {
          if (range) line(point(range[0], cross), point(range[1], cross), "gt-window gt-dashed", target);
        }
        if (!glyph.startPrecision && glyph.kind !== "uncertain") {
          element("circle", { cx: at.x, cy: at.y, r: 3, class: "gt-anchor", "data-node": node.record.id }, target);
        }
        return target;
      };
      if (visibility) {
        const start = Math.min(glyph.start, glyph.startPrecision?.[0] ?? glyph.start);
        const stop = Math.max(glyph.start, end ?? glyph.start, glyph.startPrecision?.[1] ?? glyph.start,
          glyph.endPrecision?.[1] ?? glyph.start);
        visibility.mount(rails, { x: cross - 8, y: start - 8, width: 16, height: stop - start + 16 },
          makeRail, node.record.id === selectedMember ? () => true : undefined);
      } else makeRail();
    }
  }
  if (captions.story && group.querySelector('[data-story="quiet"]')) {
    frame.noteEncoding({ id: "story-quiet", label: "Grey line: outside the selected story" });
  }
  const routeLabelLayer = () => {
    const layer = doc.createElement("div");
    layer.className = "gt-route-labels";
    return layer;
  };
  const routeLabels = routeLabelLayer();
  if (captions.relationships) {
    buttons.append(routeLabels);
    group.append(wires);
  }
  const relationships = captions.relationships;
  const blocked = [...occupied, ...hits];
  // Contributions from the retained marks, axis and annotations; a relationship redraw adds its own.
  const markKey = [...key];
  let layer = { wires, labels: routeLabels, complete: false };
  const drawRelationships = relationships && function* (chunked: boolean) {
    // Keep an incomplete route layer offscreen and out of keyboard navigation.
    const stagedWires = chunked ? element("g", { class: "gt-calendar-wires" }, doc.createDocumentFragment()) : wires;
    const stagedLabels = chunked ? routeLabelLayer() : routeLabels;
    const stagedGroup = chunked ? svgEl(doc, "g") : group;
    const registrations: Parameters<typeof relationships.register>[] = [];
    const detail = chunked ? { ...relationships, register: (...args: Parameters<typeof relationships.register>) => {
      registrations.push(args);
    } } : relationships;
    const result = yield* renderDetailRelationships({ ...frame, group: stagedGroup }, view, size, layout, stagedWires,
      stagedLabels, [...blocked], action, fitLabel, captions.measureRoute, detail, captions.axisCross,
      memberOrigins, captions.measureBatch, captions.relationshipPlan, chunked, chunked && Boolean(captions.relationshipPlan),
      visibility, captions.retainAction, captions.retainControl);
    if (chunked) {
      wires.replaceWith(stagedWires);
      routeLabels.replaceWith(stagedLabels);
      group.append(...stagedGroup.childNodes);
      for (const args of registrations) relationships.register(...args);
    }
    layer = { wires: stagedWires, labels: stagedLabels, complete: true };
    return result;
  };
  /**
   * Redraws only the relationship layer over the mounted marks, for a repaint whose marks, lanes, axis and
   * annotations are unchanged (a selection). The layer is everything after the wires in the plot group plus
   * the route label container, as a full paint would draw it.
   */
  const redrawRelationships: RelationshipRedraw<N, E> | undefined = !visibility && relationships ? function redraw(next) {
    if (!layer.complete || group.parentNode !== svg || layer.labels.parentNode !== labels ||
        layer.wires.parentNode !== group) return undefined;
    const nextKey = [...markKey];
    const stagedWires = svgEl(doc, "g", { class: "gt-calendar-wires" });
    const stagedLabels = routeLabelLayer();
    const stagedGroup = svgEl(doc, "g");
    const result = renderDetailRelationships({ ...frame, group: stagedGroup, noteEncoding: (entry) => { nextKey.push(entry); } },
      next.view, size, next.layout, stagedWires, stagedLabels, [...blocked], action, fitLabel, next.measureRoute,
      next.relationships, captions.axisCross, memberOrigins, next.measureBatch, next.relationshipPlan).next();
    if (!result.done) throw new Error("Immediate timeline relationship paint yielded");
    while (layer.wires.nextSibling) layer.wires.nextSibling.remove();
    layer.wires.replaceWith(stagedWires);
    layer.labels.replaceWith(stagedLabels);
    group.append(...stagedGroup.childNodes);
    layer = { wires: stagedWires, labels: stagedLabels, complete: true };
    return { ...result.value, key: nextKey, marks, redrawRelationships: redraw };
  } : undefined;
  let drawn: { paintLaneContinuations(scroll: number, near?: number, far?: number): void } | undefined;
  const deferred = drawRelationships && captions.deferRelationships;
  const drawImmediately = () => {
    const result = drawRelationships!(false).next();
    if (!result.done) throw new Error("Immediate timeline relationship paint yielded");
    return result.value;
  };
  const routes = drawRelationships
    ? deferred ? { overflow: [] as HTMLButtonElement[], paintLaneContinuations: (scroll: number, near?: number,
      far?: number) => drawn?.paintLaneContinuations(scroll, near, far) } : drawImmediately()
    : renderTimelineRoutes(frame, view, size, layout.crossExtent, layout.overviewBands ? [] : layout.routes,
      wires, occupied, hits, action, fitLabel, captions);
  for (const lane of lanes.values()) if (visibility || lane.hasChildNodes()) buttons.appendChild(lane);
  // Removing the focused old label can flush layout. Do it before mounting
  // new graphics, and keep SVG size writes out of the route measurement pass.
  labels.replaceChildren(buttons);
  if (svg.getAttribute("width") !== String(width)) svg.setAttribute("width", String(width));
  if (svg.getAttribute("height") !== String(height)) svg.setAttribute("height", String(height));
  svg.replaceChildren(graphics);
  labels.style.setProperty("--gt-view-length", `${length}px`);
  // The caller trims the end tick with its other layout reads.
  mountAxisLabels(axis, axisLabels, false);
  return { ...routes, key, marks, redrawRelationships,
    ...(deferred ? { *renderRelationships() { drawn ??= yield* drawRelationships(Boolean(captions.chunkRelationships)); } } : {}) };
}
