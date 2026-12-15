import type { GraphEdge, GraphNode } from "./index.js";
import type { NormalizedDate, NormalizedPlacement } from "./temporal.js";
import { timeScale } from "./timeline.js";
import type { CalendarTicks, LabelSize, Point, TimelineView, layoutTimeline } from "./timeline.js";
import { describePlacement } from "./timeline-annotations.js";

export { describePlacement, formatDay } from "./timeline-annotations.js";

export const axisInset = 16;
const svgNS = "http://www.w3.org/2000/svg";

export function placementQualifier(placement: NormalizedPlacement): string {
  const precision = (date: NormalizedDate) => [
    date.original.approximate ? "Approximate" : "",
    date.precision === "day" ? "" : `${date.precision} precision`,
  ].filter(Boolean).join(" · ");
  switch (placement.kind) {
    case "point": return precision(placement.date);
    case "uncertain": {
      const earliest = precision(placement.earliest);
      const latest = precision(placement.latest);
      return ["Uncertain window", earliest && `Earliest: ${earliest}`, latest && `Latest: ${latest}`]
        .filter(Boolean).join("; ");
    }
    case "unplaced": return "";
    case "interval": {
      const start = precision(placement.start);
      const end = placement.end.kind === "known" ? precision(placement.end.date) : "";
      return [
        start ? `Start: ${start}` : "",
        end ? `End: ${end}` : "",
        placement.end.kind === "ongoing" ? "Ongoing" : placement.end.kind === "unknown" ? "Unknown end" : "",
      ].filter(Boolean).join("; ");
    }
  }
}

export function addQualifier(button: HTMLButtonElement, qualifier: string): void {
  if (!qualifier) return;
  const indicator = button.ownerDocument.createElement("span");
  indicator.className = "gt-qualifier";
  indicator.textContent = qualifier;
  indicator.setAttribute("aria-hidden", "true");
  button.append(indicator);
}

export function renderTimelinePlot<N extends GraphNode, E extends GraphEdge>(
  svg: SVGSVGElement, labels: HTMLElement, axis: HTMLElement, size: LabelSize, view: TimelineView,
  layout: ReturnType<typeof layoutTimeline<N, E>>,
  nodeLabel: (node: N) => string,
  action: (kind: "node" | "edge" | "group" | "route", id: string, label: string, text?: string) => HTMLButtonElement,
  ticks: CalendarTicks | null,
  laneTitle: (lane: string) => string | undefined,
  edgeName: (edge: E) => string,
  labeledRoutes: boolean,
): void {
  const doc = svg.ownerDocument;
  const vertical = view.orientation === "vertical";
  const length = vertical ? size.height : size.width;
  const width = vertical ? layout.crossExtent : size.width + axisInset * 2;
  const height = vertical ? size.height + axisInset * 2 : layout.crossExtent;
  svg.setAttribute("width", String(width));
  svg.setAttribute("height", String(height));
  const graphics = doc.createDocumentFragment();
  const buttons = doc.createDocumentFragment();
  const element = <K extends keyof SVGElementTagNameMap>(
    tag: K, attrs: Record<string, string | number>, parent: Node = graphics,
  ): SVGElementTagNameMap[K] => {
    const el = doc.createElementNS(svgNS, tag);
    for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, String(value));
    parent.appendChild(el);
    return el;
  };
  const point = (along: number, cross: number): Point => vertical
    ? { x: cross, y: along } : { x: along, y: cross };
  const line = (a: Point, b: Point, name: string, parent?: Node) =>
    element("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: name }, parent);
  const translate = vertical ? `translate(0 ${axisInset})` : `translate(${axisInset} 0)`;
  const group = element("g", { transform: translate });
  const visible = (value: number) => value >= 0 && value <= length;
  const within = (value: number) => Math.max(0, Math.min(length, value));
  const band = (start: number, end: number, cross: number, type: string) => {
    if (Math.max(start, end) < 0 || Math.min(start, end) > length) return;
    line(point(within(start), cross), point(within(end), cross), type, group);
  };
  const fitLabel = (button: HTMLElement, x: number, y: number, label: LabelSize, parent: Node = buttons) => {
    button.style.left = `${x + (vertical ? 0 : axisInset)}px`;
    button.style.top = `${y + (vertical ? axisInset : 0)}px`;
    button.style.width = `${label.width}px`;
    button.style.height = `${label.height}px`;
    parent.appendChild(button);
  };
  const scale = timeScale(view.domain, length);
  const axisLabels = doc.createDocumentFragment();
  for (const { day, label } of ticks?.ticks ?? []) {
    const along = scale.project(day);
    if (along >= length) continue;
    line(point(along, 0), point(along, layout.crossExtent), "gt-grid", group);
    const tick = doc.createElement("span");
    tick.className = "gt-date";
    tick.textContent = label;
    if (vertical) tick.style.top = `${axisInset + along}px`;
    else {
      tick.style.left = `${axisInset + along}px`;
      if (along > length - 88) tick.dataset.end = "";
    }
    axisLabels.append(tick);
  }
  const lanes = new Map<string, HTMLElement>();
  for (const lane of layout.laneBands) {
    line(point(0, lane.cross[1]), point(length, lane.cross[1]), "gt-grid", group);
    const wrapper = doc.createElement("div");
    wrapper.className = "gt-lane";
    const title = laneTitle(lane.id);
    if (title && lane.title) {
      const heading = doc.createElement("h3");
      heading.className = "gt-lane-title";
      heading.textContent = title;
      fitLabel(heading, lane.title.x, lane.title.y, lane.title, wrapper);
    }
    lanes.set(lane.id, wrapper);
  }
  for (const route of layout.routes) {
    const path = route.points.map(({ x, y }) => `${x},${y}`).join(" ");
    if (labeledRoutes) element("polyline", { points: path, class: "gt-route-gap" }, group);
    element("polyline", { points: path, class: route.structural ? "gt-route" : "gt-route gt-dashed" }, group);
    const target = route.points.at(-1);
    const prev = route.points.slice(0, -1).reverse().find((p) => p.x !== target?.x || p.y !== target?.y);
    if (!target || !prev) continue;
    const angle = Math.atan2(target.y - prev.y, target.x - prev.x) * 180 / Math.PI;
    element("path", {
      d: "M -9,-4 L 0,0 L -9,4", transform: `translate(${target.x} ${target.y}) rotate(${angle})`,
      class: route.structural ? "gt-route" : "gt-route gt-dashed",
    }, group);
    const midpoint = route.points.slice(1).map((b, index) => {
      const a = route.points[index] ?? b;
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, span: Math.hypot(a.x - b.x, a.y - b.y) };
    }).filter((p) => visible(vertical ? p.y : p.x)).sort((a, b) => b.span - a.span)[0];
    const edge = route.edges[0];
    if (!midpoint || !edge) continue;
    const aggregated = route.edges.length > 1;
    const ids = route.edges.map(({ record }) => record.id);
    const label = aggregated
      ? `${labeledRoutes ? "Show " : ""}${ids.length} ${route.kind} relationships`
      : `Relationship: ${labeledRoutes ? edgeName(edge.record) : `${route.kind} (${edge.record.source} to ${edge.record.target})`}`;
    const text = labeledRoutes ? aggregated ? `${ids.length} links` : "Link" : aggregated ? String(ids.length) : "↗";
    const button = action(aggregated ? "route" : "edge", aggregated ? JSON.stringify(ids) : edge.record.id,
      label, text);
    button.classList.add("gt-edge-label");
    if (labeledRoutes) button.classList.add("gt-edge-label-text");
    const badgeWidth = labeledRoutes ? aggregated ? 62 : 42 : 24;
    const crossLimit = layout.crossExtent;
    const x = Math.max(0, Math.min((vertical ? crossLimit : length) - badgeWidth, midpoint.x - badgeWidth / 2));
    const y = Math.max(0, Math.min((vertical ? length : crossLimit) - 24, midpoint.y - 12));
    fitLabel(button, labeledRoutes ? x : midpoint.x - 12, labeledRoutes ? y : midpoint.y - 12, { width: badgeWidth, height: 24 });
  }
  for (const { entry, glyph, origin, label, hit } of layout.marks) {
    const cross = vertical ? origin.x : origin.y;
    const isGroup = entry.kind === "group";
    if (glyph.end !== null && (glyph.kind !== "point")) {
      band(glyph.start, glyph.end, cross, glyph.kind === "interval" ? "gt-duration" :
        glyph.kind === "uncertain" ? "gt-window gt-dashed" : "gt-window");
    }
    for (const range of [glyph.startPrecision, glyph.endPrecision]) {
      if (range) band(range[0], range[1], cross, "gt-window gt-dashed");
    }
    const startVisible = visible(glyph.start);
    const rangeVisible = glyph.start <= length &&
      Math.max(glyph.end ?? -Infinity, glyph.startPrecision?.[1] ?? -Infinity,
        glyph.endPrecision?.[1] ?? -Infinity) >= 0;
    if (!startVisible && !rangeVisible) continue;
    if (startVisible && !glyph.startPrecision && glyph.kind !== "uncertain" && !isGroup) {
      element("circle", { cx: origin.x, cy: origin.y, r: 4, class: "gt-anchor" }, group);
    }
    const text = entry.kind === "group" ? entry.title : nodeLabel(entry.node.record);
    const name = entry.kind === "group" ? `Group: ${text}` : `${text}. ${describePlacement(entry.node.placement)}`;
    const id = entry.kind === "group" ? entry.id : entry.node.record.id;
    const labelAlong = vertical ? label.y : label.x;
    const labelLength = vertical ? label.height : label.width;
    const displayAlong = Math.max(0, Math.min(length - labelLength, labelAlong));
    const x = vertical ? label.x : displayAlong;
    const y = vertical ? displayAlong : label.y;
    // Compact labels start beside their anchor; a leader is only needed when clamping moved the label.
    const adjacent = labelAlong > glyph.start && displayAlong === labelAlong;
    if (startVisible && !adjacent) line(origin, point(displayAlong + labelLength / 2, vertical ? x : y), "gt-leader", group);
    const button = action(entry.kind, id, name, text);
    button.classList.add("gt-label", isGroup ? "gt-group-label" : "gt-node-label");
    if (entry.kind === "node") addQualifier(button, placementQualifier(entry.node.placement));
    const parent = lanes.get(entry.kind === "group" ? entry.lane : entry.node.lane) ?? buttons;
    if (startVisible) {
      const target = action(entry.kind, id, name, "");
      target.classList.add("gt-hit");
      target.tabIndex = -1;
      target.setAttribute("aria-hidden", "true");
      fitLabel(target, hit.x, hit.y, hit, parent);
    }
    fitLabel(button, x, y, label, parent);
  }
  for (const lane of lanes.values()) if (lane.hasChildNodes()) buttons.appendChild(lane);
  svg.replaceChildren(graphics);
  labels.replaceChildren(buttons);
  axis.replaceChildren(axisLabels);
  // An end-aligned final tick reads leftward and can collide with its neighbor; keep the neighbor.
  const endTick = axis.querySelector(".gt-date[data-end]");
  const beforeEnd = endTick?.previousElementSibling;
  if (endTick && beforeEnd && beforeEnd.getBoundingClientRect().right > endTick.getBoundingClientRect().left) {
    endTick.remove();
  }
}
