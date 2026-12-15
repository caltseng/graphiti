import type { GraphEdge, GraphNode } from "./index.js";
import type { NormalizedDate, NormalizedPlacement } from "./temporal.js";
import { formatCalendarDay, timeScale } from "./timeline.js";
import type { CalendarTicks, LabelSize, Point, TimeDomain, TimelineRoute, TimelineView, layoutTimeline } from "./timeline.js";
import { describePlacement } from "./timeline-annotations.js";
import { placeRouteLabel, routePath, visibleRoute } from "./timeline-route-plot.js";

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

export function groupRange(bounds: TimeDomain): string {
  const start = formatCalendarDay(bounds.start, "year");
  const end = formatCalendarDay(bounds.end - 1, "year");
  return start === end ? start : `${start} \u2013 ${end}`;
}

export function groupContext(count: number, bounds: TimeDomain): string {
  return `${count} entries \u00b7 ${groupRange(bounds)}`;
}

export function addGroupContext(button: HTMLButtonElement, context: string): void {
  if (!context) return;
  const sub = button.ownerDocument.createElement("span");
  sub.className = "gt-group-context";
  sub.textContent = context;
  sub.setAttribute("aria-hidden", "true");
  button.append(sub);
}

export function renderTimelinePlot<N extends GraphNode, E extends GraphEdge>(
  svg: SVGSVGElement, labels: HTMLElement, axis: HTMLElement, size: LabelSize, view: TimelineView,
  layout: ReturnType<typeof layoutTimeline<N, E>>,
  nodeLabel: (node: N) => string,
  action: (kind: "node" | "edge" | "group" | "route", id: string, label: string, text?: string) => HTMLButtonElement,
  ticks: CalendarTicks | null,
  laneTitle: (lane: string) => string | undefined,
  captions: {
    axisCross: number;
    showGroupContext: boolean;
    routeType: (route: TimelineRoute<E>) => string;
    routeCaption?: (route: TimelineRoute<E>) => string;
    nodeContext?: (placement: NormalizedPlacement) => string;
    routeName: (route: TimelineRoute<E>) => string;
    measureRoute: (text: string) => LabelSize;
  },
): { overflow: HTMLButtonElement[]; paintLaneContinuations: (scroll: number) => void } {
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
  const occupied: (Point & LabelSize)[] = [];
  const hits: (Point & LabelSize)[] = [];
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
      occupied.push(lane.title);
    }
    lanes.set(lane.id, wrapper);
  }
  const wires = element("g", {}, group);
  const terminals = element("g", {}, group);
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
    if (!startVisible && !rangeVisible && !captions.nodeContext) continue;
    if (startVisible && !glyph.startPrecision && glyph.kind !== "uncertain" && !isGroup) {
      element("circle", { cx: origin.x, cy: origin.y, r: 4, class: "gt-anchor" }, group);
    }
    const text = entry.kind === "group" ? entry.title : nodeLabel(entry.node.record);
    const context = entry.kind === "group" ? groupContext(entry.members.length, entry.bounds) : "";
    const name = entry.kind === "group" ? `Group: ${text}. ${context}` : `${text}. ${describePlacement(entry.node.placement)}`;
    const id = entry.kind === "group" ? entry.id : entry.node.record.id;
    const labelAlong = vertical ? label.y : label.x;
    const labelLength = vertical ? label.height : label.width;
    const adjacent = labelAlong > glyph.start;
    if (captions.nodeContext) {
      const edge = vertical ? label.x + label.width : label.y + label.height;
      line(point(within(glyph.start), cross), point(labelAlong + labelLength / 2, edge), "gt-leader", group);
    } else if (startVisible && !adjacent) line(origin,
      point(labelAlong + labelLength / 2, vertical ? label.x : label.y), "gt-leader", group);
    const button = action(entry.kind, id, name, text);
    button.classList.add("gt-label", isGroup ? "gt-group-label" : "gt-node-label");
    button.title = name;
    if (entry.kind === "node") addQualifier(button, captions.nodeContext?.(entry.node.placement) ??
      placementQualifier(entry.node.placement));
    else if (captions.showGroupContext) addGroupContext(button, groupRange(entry.bounds));
    const parent = lanes.get(entry.kind === "group" ? entry.lane : entry.node.lane) ?? buttons;
    if (startVisible) {
      const target = action(entry.kind, id, name, "");
      target.classList.add("gt-hit");
      target.tabIndex = -1;
      target.setAttribute("aria-hidden", "true");
      fitLabel(target, hit.x, hit.y, hit, parent);
      hits.push(hit);
    }
    fitLabel(button, label.x, label.y, label, parent);
    occupied.push(label);
  }
  const cards = [...occupied];
  occupied.push(...hits);
  const dateAxis = vertical ? "y" : "x";
  const cross = captions.axisCross;
  const bounds = vertical ? { x: cross, y: 0, width: layout.crossExtent - cross, height: length } :
    { x: 0, y: cross, width: length, height: layout.crossExtent - cross };
  const overflow: HTMLButtonElement[] = [];
  const laneAxis = vertical ? "x" : "y";
  const laneClips = element("g", {}, group);
  const crossing: { stroke: SVGPathElement; first: Point; last: Point; distance: number }[] = [];
  const chevrons = "M -9,-4 L -4,0 L -9,4 M -4,-4 L 1,0 L -4,4";
  const orderedRoutes = [...layout.routes].sort((a, b) =>
    Number(b.edges.some(({ record }) => view.selection?.kind === "edge" && record.id === view.selection.id)) -
    Number(a.edges.some(({ record }) => view.selection?.kind === "edge" && record.id === view.selection.id)));
  let selectedGraphics: { wire: SVGGElement; ends: SVGGElement } | undefined;
  for (const route of orderedRoutes) {
    const runs = visibleRoute(route.points, dateAxis, length);
    const edge = route.edges[0];
    if (!runs.length || !edge) continue;
    const source = route.points[0]!, target = route.points.at(-1)!;
    const sourceContinues = !visible(source[dateAxis]), targetContinues = !visible(target[dateAxis]);
    const ids = route.edges.map(({ record }) => record.id);
    const selected = view.selection?.kind === "edge" && ids.includes(view.selection.id);
    const wire = element("g", { class: "gt-calendar-route" }, wires);
    const ends = element("g", { class: "gt-calendar-route" }, terminals);
    for (const part of [wire, ends]) part.dataset.routeIds = JSON.stringify(ids);
    const paths = runs.map((points) => routePath(points, cards, vertical));
    const d = paths.join(" ");
    element("path", { d, class: "gt-route-gap" }, wire);
    const stroke = element("path", { d, class: route.structural ? "gt-route" : "gt-route gt-dashed" }, wire);
    const at = (p: Point, angle: number, continues: boolean) => element("path", {
      d: continues ? chevrons : "M -9,-4 L 0,0 L -9,4",
      transform: `translate(${p.x} ${p.y}) rotate(${angle})`,
      class: continues ? "gt-route gt-route-continuation" : "gt-route gt-route-arrow",
    }, ends);
    const continuation = (p: Point) => at(p, vertical ? p.y === 0 ? -90 : 90 : p.x === 0 ? 180 : 0, true);
    for (const [i, run] of runs.entries()) {
      const entry = run[0]!, exit = run.at(-1)!;
      const piece = runs.length === 1 ? stroke : doc.createElementNS(svgNS, "path");
      if (piece !== stroke) piece.setAttribute("d", paths[i]!);
      const distance = piece.getTotalLength();
      if (entry[laneAxis] !== exit[laneAxis]) {
        crossing.push({ stroke: piece, first: entry, last: exit, distance });
      }
      if (i > 0 || sourceContinues) continuation(entry);
      else element("circle", { cx: source.x, cy: source.y, r: 2.5, class: "gt-route-source" }, ends);
      if (i < runs.length - 1 || targetContinues) continuation(exit);
      else {
        const prev = piece.getPointAtLength(Math.max(0, distance - 2));
        at(target, Math.atan2(target.y - prev.y, target.x - prev.x) * 180 / Math.PI, false);
      }
    }
    const name = [
      captions.routeName(route),
      ...(sourceContinues ? [`Source ${source[dateAxis] < 0 ? "before" : "after"} this date range.`] : []),
      ...(targetContinues ? [`Target ${target[dateAxis] < 0 ? "before" : "after"} this date range.`] : []),
      ...(runs.length > 1 ? ["Part of this route continues outside the visible date range."] : []),
    ].join(" ");
    const type = captions.routeType(route);
    const aggregated = ids.length > 1;
    let text = captions.routeCaption?.(route) ?? type;
    let label = placeRouteLabel(stroke, captions.measureRoute(text), bounds, occupied, size);
    if (!label && !aggregated && text !== type) {
      text = type;
      label = placeRouteLabel(stroke, captions.measureRoute(text), bounds, occupied, size);
    }
    const button = action(aggregated ? "route" : "edge", aggregated ? JSON.stringify(ids) : edge.record.id,
      name, label || aggregated ? text : name);
    button.title = name;
    const emphasize = (active: boolean) => {
      for (const g of [wire, ends]) g.toggleAttribute("data-active", active || selected);
    };
    const sync = () => emphasize(button.matches(":focus-visible, :hover"));
    for (const event of ["focus", "blur", "mouseenter", "mouseleave"]) button.addEventListener(event, sync);
    emphasize(false);
    if (selected) selectedGraphics = { wire, ends };
    if (label) {
      button.classList.add("gt-edge-label", "gt-edge-label-text");
      fitLabel(button, label.x, label.y, label);
      occupied.push(label);
    } else overflow.push(button);
  }
  if (selectedGraphics) {
    wires.append(selectedGraphics.wire);
    terminals.append(selectedGraphics.ends);
  }
  group.append(terminals, laneClips);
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
  const paintLaneContinuations = (scroll: number) => {
    const near = scroll + cross;
    const far = scroll + (vertical ? size.width : size.height);
    const hints = doc.createDocumentFragment();
    for (const { stroke, first, last, distance } of crossing) {
      const a = first[laneAxis], b = last[laneAxis];
      const low = Math.min(a, b), high = Math.max(a, b);
      for (const [cut, direction] of [[near, -1], [far, 1]] as const) {
        if (cut <= low || cut >= high) continue;
        // Cross-lane routes change lanes monotonically. Find their actual curved crossing,
        // so the marker stays attached to the wire while lanes scroll behind the axis.
        let start = 0, end = distance;
        for (let i = 0; i < 12; i++) {
          const middle = (start + end) / 2;
          if ((stroke.getPointAtLength(middle)[laneAxis] < cut) === (a < b)) start = middle;
          else end = middle;
        }
        const p = stroke.getPointAtLength((start + end) / 2);
        const angle = vertical ? direction < 0 ? 180 : 0 : direction * 90;
        element("path", {
          d: chevrons, class: "gt-route gt-route-continuation gt-lane-continuation",
          transform: `translate(${p.x} ${p.y}) rotate(${angle})`,
        }, hints);
      }
    }
    laneClips.replaceChildren(hints);
  };
  return { overflow, paintLaneContinuations };
}
