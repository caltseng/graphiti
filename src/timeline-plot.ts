import { svgEl } from "./dom.js";
import type { GraphEdge, GraphNode } from "./index.js";
import { actionKey } from "./timeline-action.js";
import type { NormalizedPlacement } from "./temporal.js";
import type { CalendarTicks, LabelSize, Point, TimelineMark, TimelineView, layoutTimeline } from "./timeline.js";
import { describePlacement } from "./timeline-annotations.js";
import { renderTimelineRoutes } from "./timeline-route-plot.js";
import { renderDetailRelationships, type DetailRelationships } from "./timeline-detail-routes.js";
import type { RouteCaptions } from "./timeline-route-plot.js";
import type { PlotAction, PlotMarks } from "./timeline-plot-contract.js";
import { decorateDetailGroup, decorateGroupCard, groupCaption, groupContext, renderGroupMark } from "./timeline-groups.js";
import { decorateDetailCard, placementQualifier, renderDetailMark } from "./timeline-detail-cards.js";
import { drawOverviewLandmarks, overviewRouteOverflow, renderOverviewMark } from "./timeline-overview.js";
import { renderVerticalMark } from "./timeline-vertical.js";
import type { OverviewBands } from "./timeline-overview.js";
import type { TimelineLevel } from "./timeline-level.js";
import { mountAxisLabels, renderTimeAnnotations, renderTimeAxis } from "./timeline-months.js";
import type { AnnotationLayout } from "./timeline-months.js";
import type { TimelineKeyContribution } from "./timeline-key.js";

export { describePlacement, formatDay } from "./timeline-annotations.js";
export { addQualifier, placementQualifier } from "./timeline-detail-cards.js";

export const axisInset = 16;

export function renderTimelinePlot<N extends GraphNode, E extends GraphEdge>(
  svg: SVGSVGElement, labels: HTMLElement, axis: HTMLElement, size: LabelSize, view: TimelineView,
  layout: ReturnType<typeof layoutTimeline<N, E>> & { readonly overviewBands?: OverviewBands },
  nodeLabel: (node: N) => string,
  action: PlotAction,
  ticks: CalendarTicks | null,
  laneTitle: (lane: string) => string | undefined,
  captions: RouteCaptions<E> & {
    measureBatch?: <T>(reads: readonly (() => T)[]) => T[];
    level?: TimelineLevel;
    cardLabel?: (node: N) => string;
    anchoredDetail?: boolean;
    relationships?: DetailRelationships<N, E>;
    groupedDetail?: boolean;
    playback?: boolean;
    role?: (node: N) => string | undefined;
    showGroupContext: boolean;
    /** Marks come from `layoutVerticalColumns` and render as tracks with shared card columns. */
    columns?: boolean;
    reuseColumnControls?: boolean;
    nodeContext?: (placement: NormalizedPlacement) => string;
    annotations: AnnotationLayout;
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
  svg.setAttribute("width", String(width));
  svg.setAttribute("height", String(height));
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
  const visible = (value: number) => value >= 0 && value <= length;
  const within = (value: number) => Math.max(0, Math.min(length, value));
  const outside = (start: number, end: number) => {
    const low = Math.min(start, end), high = Math.max(start, end);
    const parts: (readonly [number, number])[] = [];
    if (low < 0 && high > -length) parts.push([Math.max(low, -length), Math.min(high, 0)]);
    if (high > length && low < 2 * length) parts.push([Math.max(low, length), Math.min(high, 2 * length)]);
    return parts;
  };
  const storyLayers = new Map<string, SVGGElement>();
  const overscanFor = (target: Node) => {
    const story = target instanceof Element ? target.getAttribute("data-story") : null;
    if (!story) return overscan;
    let layer = storyLayers.get(story);
    if (!layer) storyLayers.set(story, layer = element("g", { "data-story": story }, overscan));
    return layer;
  };
  const bandIn = (target: Node, key?: string) => (start: number, end: number, cross: number, type: string) => {
    for (const [a, b] of outside(start, end)) {
      const copy = line(point(a, cross), point(b, cross), type, overscanFor(target));
      if (key !== undefined) copy.setAttribute("data-gt-mark", key);
    }
    if (Math.max(start, end) < 0 || Math.min(start, end) > length) return;
    return line(point(within(start), cross), point(within(end), cross), type, target);
  };
  const band = bandIn(group);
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
    line(point(0, lane.cross[1]), point(length, lane.cross[1]), "gt-grid", group);
    for (const [a, b] of outside(-length, 2 * length)) {
      line(point(a, lane.cross[1]), point(b, lane.cross[1]), "gt-grid", overscan);
    }
    const wrapper = doc.createElement("div");
    wrapper.className = "gt-lane";
    const title = laneTitle(lane.id);
    if (title && lane.title) {
      const heading = doc.createElement("h3");
      heading.className = "gt-lane-title";
      heading.dataset.gtMotionLane = lane.id;
      heading.textContent = title;
      heading.title = title;
      if (captions.story && !captions.story.lane(lane.id)) heading.dataset.story = "quiet";
      fitLabel(heading, lane.title.x, lane.title.y, lane.title, wrapper);
      if (inset > axisInset && !vertical) {
        heading.style.left = "0px";
        heading.style.width = `${inset - 8}px`;
      } else occupied.push(lane.title);
    }
    lanes.set(lane.id, wrapper);
  }
  const wires = element("g", { class: "gt-calendar-wires" }, group);
  const containerOf = new Map<string, HTMLElement>();
  for (const { entry, heading, region } of layout.containers) {
    const motionKey = actionKey("group", entry.id);
    const background = element("rect", { ...region, rx: 8, class: "gt-group-region", "data-gt-group-shape": motionKey }, group);
    group.insertBefore(background, wires);
    const title = doc.createElement("h4");
    title.dataset.gtGroupShape = motionKey;
    title.textContent = entry.title;
    decorateDetailGroup(title, groupCaption(entry.members, entry.bounds, nodeLabel, false, view.domain), false);
    const section = doc.createElement("div");
    section.setAttribute("role", "group");
    section.setAttribute("aria-label", entry.title);
    lanes.get(entry.lane)?.append(section);
    fitLabel(title, heading.x, heading.y, heading, section);
    for (const { record } of entry.members) containerOf.set(record.id, section);
    occupied.push(heading);
    frame.noteEncoding({ id: "container", label: "Tinted region: group members" });
  }
  const placeHit = (target: HTMLButtonElement, hit: Point & LabelSize, parent: Node) => {
    target.classList.add("gt-hit");
    target.tabIndex = -1;
    target.setAttribute("aria-hidden", "true");
    fitLabel(target, hit.x, hit.y, hit, parent);
    hits.push(hit);
  };
  const renderFoundation = ({ entry, glyph, origin, label, hit }: TimelineMark<N>, { group: target, band }: PlotMarks) => {
    const cross = vertical ? origin.x : origin.y;
    const isGroup = entry.kind === "group";
    if (glyph.end !== null && (glyph.kind !== "point")) {
      band(glyph.start, glyph.end, cross, glyph.kind === "interval" ? "gt-duration" :
        glyph.kind === "uncertain" ? "gt-window gt-dashed" : "gt-window gt-group-window");
    }
    for (const range of [glyph.startPrecision, glyph.endPrecision]) {
      if (range) band(range[0], range[1], cross, "gt-window gt-dashed");
    }
    const startVisible = visible(glyph.start);
    const rangeVisible = glyph.start <= length &&
      Math.max(glyph.end ?? -Infinity, glyph.startPrecision?.[1] ?? -Infinity,
        glyph.endPrecision?.[1] ?? -Infinity) >= 0;
    if (!startVisible && !rangeVisible && !captions.nodeContext) return;
    if (startVisible && !glyph.startPrecision && glyph.kind !== "uncertain" && !isGroup) {
      element("circle", { cx: origin.x, cy: origin.y, r: 4, class: "gt-anchor" }, target);
    }
    const fullName = entry.kind === "group" ? entry.title : nodeLabel(entry.node.record);
    const text = entry.kind === "group" ? fullName : captions.cardLabel?.(entry.node.record) ?? fullName;
    const context = entry.kind === "group" ? groupContext(entry.members.length, entry.bounds) : "";
    const name = entry.kind === "group" ? `Group: ${text}. ${context}` :
      `${text === fullName ? text : `${text} (${fullName})`}. ${describePlacement(entry.node.placement)}`;
    const id = entry.kind === "group" ? entry.id : entry.node.record.id;
    const labelAlong = vertical ? label.y : label.x;
    const labelLength = vertical ? label.height : label.width;
    const adjacent = labelAlong > glyph.start;
    if (captions.nodeContext) {
      const edge = vertical ? label.x + label.width : label.y + label.height;
      line(point(within(glyph.start), cross), point(labelAlong + labelLength / 2, edge), "gt-leader", target);
    } else if (startVisible && !adjacent) line(origin,
      point(labelAlong + labelLength / 2, vertical ? label.x : label.y), "gt-leader", target);
    const button = action(entry.kind, id, name, text);
    button.title = name;
    if (entry.kind === "node") decorateDetailCard(button, captions.nodeContext?.(entry.node.placement) ??
      placementQualifier(entry.node.placement));
    else decorateGroupCard(button, entry.bounds, captions.showGroupContext);
    const parent = (entry.kind === "node" ? containerOf.get(id) : undefined) ??
      lanes.get(entry.kind === "group" ? entry.lane : entry.node.lane) ?? buttons;
    if (startVisible) placeHit(action(entry.kind, id, name, ""), hit, parent);
    fitLabel(button, label.x, label.y, label, parent);
    occupied.push(label);
  };
  const marks = captions.playback ? element("g", {}, group) : undefined;
  const markGroup = marks ?? group;
  const columnControls = captions.reuseColumnControls ? new Map<string, {
    card?: HTMLButtonElement; hit?: HTMLButtonElement;
  }>() : undefined;
  if (columnControls) {
    for (const control of labels.querySelectorAll<HTMLButtonElement>(
      `button[data-gt-action^='["node",']:is(.gt-dated-card, .gt-hit)`,
    )) {
      const key = control.dataset.gtAction!;
      let pair = columnControls.get(key);
      if (!pair) columnControls.set(key, pair = {});
      if (control.classList.contains("gt-hit")) pair.hit = control;
      else pair.card = control;
    }
  }
  for (const [index, mark] of layout.marks.entries()) {
    const { entry } = mark;
    const parent = (entry.kind === "node" ? containerOf.get(entry.node.record.id) : undefined) ??
      lanes.get(entry.kind === "node" ? entry.node.lane : entry.lane) ?? buttons;
    const record = entry.kind === "node" ? entry.node.record : undefined;
    const fullName = (captions.anchoredDetail || captions.columns) && record ? nodeLabel(record) : undefined;
    const id = entry.kind === "node" ? entry.node.record.id : entry.id;
    const key = actionKey(entry.kind, id);
    const emphasis = captions.story?.emphasis(entry.kind, id);
    const previousMark = markGroup.lastElementChild;
    const target = emphasis ? element("g", { "data-story": emphasis }, markGroup) : markGroup;
    const markFrame = { ...frame, group: target, band: bandIn(target, key),
      line: target === group ? line : (a: Point, b: Point, name: string, parent: Node = target) => line(a, b, name, parent) };
    const renderer = { level: captions.level ?? "decades", frame: markFrame, mark, action,      role: record ? captions.role?.(record) : undefined,
      ...(record && fullName !== undefined ? { detail: { domain: view.domain, fullName,
        text: captions.cardLabel?.(record) ?? fullName } } : {}),
      placeHit: (control: HTMLButtonElement) => placeHit(control, mark.hit, parent),
      placeCard(control: HTMLButtonElement, rect: Point & LabelSize) {
        fitLabel(control, rect.x, rect.y, rect, parent);
        occupied.push(rect);
      },
      renderFoundation: () => renderFoundation(mark, markFrame) } as const;
    if (captions.columns) {
      const prior = columnControls?.get(key);
      renderVerticalMark(renderer, entry.kind === "group"
        ? groupCaption(entry.members, entry.bounds, captions.cardLabel ?? nodeLabel, true, view.domain) : undefined,
      prior && { ...prior, pressed: view.selection?.kind === "node" && view.selection.id === id });
    } else if (layout.overviewBands) renderOverviewMark(renderer, layout.overviewBands.bands[index]);
    else if (entry.kind === "group") renderGroupMark(renderer, captions.groupedDetail
      ? groupCaption(entry.members, entry.bounds, captions.cardLabel ?? nodeLabel, true, view.domain) : undefined);
    else renderDetailMark(renderer);
    if (emphasis) target.setAttribute("data-gt-mark", key);
    else {
      for (let mark = previousMark ? previousMark.nextElementSibling : markGroup.firstElementChild;
        mark; mark = mark.nextElementSibling) mark.setAttribute("data-gt-mark", key);
    }
  }
  if (layout.overviewBands) drawOverviewLandmarks(frame, layout.overviewBands, action, fitLabel);
  if (captions.story && group.querySelector('[data-story="quiet"]')) {
    frame.noteEncoding({ id: "story-quiet", label: "Grey line: outside the selected story" });
  }
  const routeLabels = doc.createElement("div");
  if (captions.relationships) {
    buttons.append(routeLabels);
    group.append(wires);
  }
  const routes = captions.relationships
    ? renderDetailRelationships(frame, view, size, layout, wires, routeLabels, [...occupied, ...hits],
      action, fitLabel, captions.measureRoute, captions.relationships, captions.axisCross, captions.measureBatch)
    : renderTimelineRoutes(frame, view, size, layout.crossExtent, layout.overviewBands ? [] : layout.routes,
      wires, occupied, hits, action, fitLabel, captions);
  if (layout.overviewBands) {
    const drawn = new Set(layout.overviewBands.landmarks.map(l => l.id));
    routes.overflow.push(...overviewRouteOverflow(layout.routes, drawn, action, captions.routeName, captions.routeCaption));
  }
  for (const lane of lanes.values()) if (lane.hasChildNodes()) buttons.appendChild(lane);
  svg.replaceChildren(graphics);
  labels.replaceChildren(buttons);
  // The caller trims the end tick with its other layout reads.
  mountAxisLabels(axis, axisLabels, false);
  return { ...routes, key, marks };
}
