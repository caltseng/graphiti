import { svgEl } from "./dom.js";
import type { GraphEdge } from "./index.js";
import type { LabelSize, Point, TimelineRoute, TimelineView } from "./timeline.js";
import type { PlotAction, PlotLabel, PlotMarks } from "./timeline-plot-contract.js";

type Rect = Point & LabelSize;
const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y;
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const between = (a: Point, b: Point, t: number): Point => ({
  x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t,
});
const coordinates = ({ x, y }: Point) => `${x} ${y}`;
const limit = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));
export const routeLabelOverlaps = (a: Rect, b: Rect, gap = 2) =>
  a.x < b.x + b.width + gap && a.x + a.width + gap > b.x &&
  a.y < b.y + b.height + gap && a.y + a.height + gap > b.y;

/** Clip on the time axis only. The cross axis is scrollable and retains the actual lane coordinates. */
export function visibleRoute(points: readonly Point[], axis: "x" | "y", length: number): Point[][] {
  const runs: Point[][] = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!, b = points[i]!;
    const start = a[axis], end = b[axis];
    if (Math.max(start, end) < 0 || Math.min(start, end) > length || same(a, b)) continue;
    const clampPoint = (p: Point) => p[axis] >= 0 && p[axis] <= length ? p : {
      ...between(a, b, (limit(p[axis], 0, length) - start) / (end - start)),
      [axis]: limit(p[axis], 0, length),
    };
    const from = clampPoint(a), to = clampPoint(b);
    if (same(from, to)) continue;
    const run = runs.at(-1), last = run?.at(-1);
    if (last && same(last, from)) run?.push(to);
    else runs.push([from, to]);
  }
  return runs;
}

export function routePath(points: readonly Point[], occupied: readonly Rect[], vertical: boolean): string {
  const first = points[0]!, last = points.at(-1)!;
  if (points.length === 2) {
    // Separate a same-track wire from the duration bar without moving either endpoint.
    const offset = Math.min(20, distance(first, last) / 4);
    const middle = between(first, last, .5);
    const bend = vertical ? { ...middle, x: middle.x + offset } : { ...middle, y: middle.y + offset };
    const bow = { x: Math.min(first.x, last.x, bend.x), y: Math.min(first.y, last.y, bend.y),
      width: Math.max(first.x, last.x, bend.x) - Math.min(first.x, last.x, bend.x),
      height: Math.max(first.y, last.y, bend.y) - Math.min(first.y, last.y, bend.y) };
    if (first[vertical ? "x" : "y"] === last[vertical ? "x" : "y"] &&
        offset >= 4 && !occupied.some((rect) => routeLabelOverlaps(bow, rect))) {
      return `M ${coordinates(first)} Q ${coordinates(bend)} ${coordinates(last)}`;
    }
  }
  let path = `M ${coordinates(first)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1]!, b = points[i]!, c = points[i + 1]!;
    const incoming = distance(a, b), outgoing = distance(b, c);
    const radius = Math.min(24, incoming / 3, outgoing / 3);
    const start = between(b, a, radius / incoming), end = between(b, c, radius / outgoing);
    const corner = { x: Math.min(start.x, b.x, end.x), y: Math.min(start.y, b.y, end.y),
      width: Math.max(start.x, b.x, end.x) - Math.min(start.x, b.x, end.x),
      height: Math.max(start.y, b.y, end.y) - Math.min(start.y, b.y, end.y) };
    path += occupied.some((rect) => routeLabelOverlaps(corner, rect))
      ? ` L ${coordinates(b)}` : ` L ${coordinates(start)} Q ${coordinates(b)} ${coordinates(end)}`;
  }
  return `${path} L ${coordinates(last)}`;
}

export function placeRouteLabel(
  path: Pick<SVGPathElement, "getTotalLength" | "getPointAtLength">,
  size: LabelSize, bounds: Rect, blocked: (rect: Rect) => boolean, viewport: LabelSize,
  pathLength?: number,
): Rect | undefined {
  if (size.width > bounds.width || size.height > bounds.height) return;
  const length = pathLength ?? path.getTotalLength();
  const steps = Math.max(2, Math.min(64, Math.ceil(length / 12)));
  let offscreen: Rect | undefined;
  // Nearest to the midpoint first; for equally near samples prefer the source side.
  let left = Math.floor(steps / 2), right = left + 1;
  while (left >= 0 || right <= steps) {
    const step = left >= 0 && (right > steps || steps - 2 * left <= 2 * right - steps) ? left-- : right++;
    const point = path.getPointAtLength(step / steps * length);
    const rect = {
      ...size,
      x: limit(point.x - size.width / 2, bounds.x, bounds.x + bounds.width - size.width),
      y: limit(point.y - size.height / 2, bounds.y, bounds.y + bounds.height - size.height),
    };
    // Keep the wire underneath the badge even at the plot boundary.
    if (point.x < rect.x || point.x > rect.x + rect.width || point.y < rect.y || point.y > rect.y + rect.height ||
        blocked(rect)) continue;
    if (rect.x + rect.width <= viewport.width && rect.y + rect.height <= viewport.height) return rect;
    offscreen ??= rect;
  }
  return offscreen;
}

export interface RouteCaptions<E> {
  readonly axisCross: number;
  readonly routeType: (route: TimelineRoute<E>) => string;
  readonly routeCaption?: (route: TimelineRoute<E>) => string;
  readonly routeName: (route: TimelineRoute<E>) => string;
  readonly measureRoute: (text: string) => LabelSize;
  readonly measureRouteBatch?: (texts: readonly string[]) => void;
}

export function renderTimelineRoutes<E extends GraphEdge>(
  marks: PlotMarks, view: TimelineView, size: LabelSize, crossExtent: number, routes: readonly TimelineRoute<E>[],
  wires: SVGGElement, occupied: Rect[], hits: readonly Rect[], action: PlotAction, fitLabel: PlotLabel, captions: RouteCaptions<E>,
): { overflow: HTMLButtonElement[]; paintLaneContinuations: (scroll: number) => void } {
  const { vertical, length, group, element, visible } = marks;
  const doc = group.ownerDocument;
  const terminals = element("g", {}, group);
  const cards = [...occupied];
  occupied.push(...hits);
  const dateAxis = vertical ? "y" : "x";
  const cross = captions.axisCross;
  const bounds = vertical ? { x: cross, y: 0, width: crossExtent - cross, height: length } :
    { x: 0, y: cross, width: length, height: crossExtent - cross };
  const overflow: HTMLButtonElement[] = [];
  const laneAxis = vertical ? "x" : "y";
  const laneClips = element("g", {}, group);
  const crossing: { stroke: SVGPathElement; first: Point; last: Point; distance: number }[] = [];
  const chevrons = "M -9,-4 L -4,0 L -9,4 M -4,-4 L 1,0 L -4,4";
  const orderedRoutes = [...routes].sort((a, b) =>
    Number(b.edges.some(({ record }) => view.selection?.kind === "edge" && record.id === view.selection.id)) -
    Number(a.edges.some(({ record }) => view.selection?.kind === "edge" && record.id === view.selection.id)));
  let selectedGraphics: { wire: SVGGElement; ends: SVGGElement } | undefined;
  const captionTexts = new Set<string>();
  const pendingCaptions: (() => void)[] = [];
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
    const stroke = element("path", { d, class: route.structural ? "gt-route gt-structural" : "gt-route gt-reference" }, wire);
    const at = (p: Point, angle: number, continues: boolean) => element("path", {
      d: continues ? chevrons : "M -9,-4 L 0,0 L -9,4",
      transform: `translate(${p.x} ${p.y}) rotate(${angle})`,
      class: continues ? "gt-route gt-route-continuation" : "gt-route gt-route-arrow",
    }, ends);
    const continuation = (p: Point) => at(p, vertical ? p.y === 0 ? -90 : 90 : p.x === 0 ? 180 : 0, true);
    for (const [i, run] of runs.entries()) {
      const entry = run[0]!, exit = run.at(-1)!;
      const piece = runs.length === 1 ? stroke : svgEl(doc, "path");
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
    const caption = captions.routeCaption?.(route) ?? type;
    const placeCaption = () => {
      let text = caption;
      const blocked = (rect: Rect) => occupied.some((other) => routeLabelOverlaps(rect, other));
      let label = placeRouteLabel(stroke, captions.measureRoute(text), bounds, blocked, size);
      if (!label && !aggregated && text !== type) {
        text = type;
        label = placeRouteLabel(stroke, captions.measureRoute(text), bounds, blocked, size);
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
    };
    if (captions.measureRouteBatch) {
      captionTexts.add(caption);
      if (!aggregated) captionTexts.add(type);
      pendingCaptions.push(placeCaption);
    } else placeCaption();
  }
  captions.measureRouteBatch?.([...captionTexts]);
  // Only sizing is independent. A label still claims its space before the next route is placed.
  for (const placeCaption of pendingCaptions) placeCaption();
  if (selectedGraphics) {
    wires.append(selectedGraphics.wire);
    terminals.append(selectedGraphics.ends);
  }
  group.append(terminals, laneClips);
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
