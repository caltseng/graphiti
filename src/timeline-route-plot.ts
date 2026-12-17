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

/** The path measurements that label placement reads, satisfied by SVGPathElement and cubicCurve. */
export interface PathGeometry {
  getTotalLength(): number;
  getPointAtLength(distance: number): Point;
}

/**
 * Arc-length lookup for a single cubic Bezier, so route geometry never queries the SVG tree,
 * which would force style and layout while a level change is being painted.
 */
export function cubicCurve(p0: Point, p1: Point, p2: Point, p3: Point, segments = 64): PathGeometry {
  const samples: Point[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments, u = 1 - t;
    const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
    samples.push({ x: a * p0.x + b * p1.x + c * p2.x + d * p3.x, y: a * p0.y + b * p1.y + c * p2.y + d * p3.y });
  }
  return polylineGeometry([samples]);
}

/** Arc-length lookup over sampled runs. Like an SVG moveto, the jump between runs adds no length. */
export function polylineGeometry(runs: readonly (readonly Point[])[]): PathGeometry {
  const count = runs.reduce((sum, run) => sum + run.length, 0);
  const xs = new Float64Array(count), ys = new Float64Array(count), lengths = new Float64Array(count);
  let n = 0;
  for (const run of runs) {
    for (const [i, p] of run.entries()) {
      xs[n] = p.x;
      ys[n] = p.y;
      if (n) lengths[n] = lengths[n - 1]! + (i ? Math.hypot(p.x - xs[n - 1]!, p.y - ys[n - 1]!) : 0);
      n++;
    }
  }
  const segments = Math.max(0, count - 1);
  const total = count ? lengths[segments]! : 0;
  return {
    getTotalLength: () => total,
    getPointAtLength(distance) {
      if (!count) return { x: 0, y: 0 };
      const at = limit(distance, 0, total);
      let low = 0, high = segments;
      while (high - low > 1) {
        const middle = (low + high) >> 1;
        if (lengths[middle]! < at) low = middle; else high = middle;
      }
      const span = lengths[high]! - lengths[low]!;
      const t = span > 0 ? (at - lengths[low]!) / span : 0;
      return { x: xs[low]! + (xs[high]! - xs[low]!) * t, y: ys[low]! + (ys[high]! - ys[low]!) * t };
    },
  };
}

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

const quadratic = (samples: Point[], from: Point, control: Point, to: Point, segments = 16) => {
  for (let i = 1; i <= segments; i++) {
    const t = i / segments, u = 1 - t;
    samples.push({ x: u * u * from.x + 2 * u * t * control.x + t * t * to.x,
      y: u * u * from.y + 2 * u * t * control.y + t * t * to.y });
  }
};

/** The SVG path data for a route run, with samples along the same curve for geometry queries. */
export function routeShape(points: readonly Point[], occupied: readonly Rect[], vertical: boolean): { d: string; samples: Point[] } {
  const first = points[0]!, last = points.at(-1)!;
  const samples: Point[] = [first];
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
      quadratic(samples, first, bend, last);
      return { d: `M ${coordinates(first)} Q ${coordinates(bend)} ${coordinates(last)}`, samples };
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
    if (occupied.some((rect) => routeLabelOverlaps(corner, rect))) {
      path += ` L ${coordinates(b)}`;
      samples.push(b);
    } else {
      path += ` L ${coordinates(start)} Q ${coordinates(b)} ${coordinates(end)}`;
      samples.push(start);
      quadratic(samples, start, b, end);
    }
  }
  samples.push(last);
  return { d: `${path} L ${coordinates(last)}`, samples };
}

export function placeRouteLabel(
  path: PathGeometry, size: LabelSize, bounds: Rect, blocked: (rect: Rect) => boolean, viewport: LabelSize,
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
  /** A moving frame's routes, carried along from its previous frame where the layout only moves them. */
  readonly movingRoutes?: MovingRoutes;
}

interface MovingRoute {
  readonly signature: string;
  readonly wire: SVGGElement;
  readonly ends: SVGGElement;
  readonly label?: HTMLButtonElement | undefined;
}
/** Routes of a moving drawing, drawn in content coordinates (content = view + shift) into layers kept mounted. */
export interface MovingRoutes {
  readonly shift: number;
  readonly layer: { readonly wires: SVGGElement; readonly ends: SVGGElement; readonly labels: HTMLElement };
  routes: Map<string, MovingRoute>;
}

export function renderTimelineRoutes<E extends GraphEdge>(
  marks: PlotMarks, view: TimelineView, size: LabelSize, crossExtent: number, routes: readonly TimelineRoute<E>[],
  wires: SVGGElement, occupied: Rect[], hits: readonly Rect[], action: PlotAction, fitLabel: PlotLabel, captions: RouteCaptions<E>,
): { overflow: HTMLButtonElement[]; paintLaneContinuations: (scroll: number) => void } {
  const { vertical, length, group, element, visible } = marks;
  const doc = group.ownerDocument;
  const terminals = element("g", { class: "gt-calendar-terminals" }, group);
  const cards = [...occupied];
  occupied.push(...hits);
  const dateAxis = vertical ? "y" : "x";
  const cross = captions.axisCross;
  const bounds = vertical ? { x: cross, y: 0, width: crossExtent - cross, height: length } :
    { x: 0, y: cross, width: length, height: crossExtent - cross };
  const overflow: HTMLButtonElement[] = [];
  const laneAxis = vertical ? "x" : "y";
  const laneClips = element("g", {}, group);
  const crossing: { stroke: PathGeometry; first: Point; last: Point; distance: number }[] = [];
  const chevrons = "M -9,-4 L -4,0 L -9,4 M -4,-4 L 1,0 L -4,4";
  const orderedRoutes = [...routes].sort((a, b) =>
    Number(b.edges.some(({ record }) => view.selection?.kind === "edge" && record.id === view.selection.id)) -
    Number(a.edges.some(({ record }) => view.selection?.kind === "edge" && record.id === view.selection.id)));
  let selectedGraphics: { wire: SVGGElement; ends: SVGGElement } | undefined;
  const captionTexts = new Set<string>();
  const pendingCaptions: (() => void)[] = [];
  const moving = captions.movingRoutes;
  const movingCards = moving && cards.map((rect) =>
    ({ ...rect, [dateAxis]: Math.round((rect[dateAxis] + moving.shift) * 100) / 100 }));
  const nextRoutes = moving && new Map<string, MovingRoute>();
  for (const route of orderedRoutes) {
    const runs = visibleRoute(route.points, dateAxis, length);
    const edge = route.edges[0];
    if (!runs.length || !edge) continue;
    const source = route.points[0]!, target = route.points.at(-1)!;
    const sourceContinues = !visible(source[dateAxis]), targetContinues = !visible(target[dateAxis]);
    const ids = route.edges.map(({ record }) => record.id);
    const selected = view.selection?.kind === "edge" && ids.includes(view.selection.id);
    const shapes = runs.map((points) => routeShape(points, cards, vertical));
    const d = shapes.map((shape) => shape.d).join(" ");
    const geometry = polylineGeometry(shapes.map((shape) => shape.samples));
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (const { samples } of shapes) {
      for (const p of samples) {
        left = Math.min(left, p.x); top = Math.min(top, p.y); right = Math.max(right, p.x); bottom = Math.max(bottom, p.y);
      }
    }
    const extent = { x: left, y: top, width: right - left, height: bottom - top };
    const endMarks: { at: Point; angle?: number; continues?: boolean }[] = [];
    const at = (p: Point, angle: number, continues: boolean) => endMarks.push({ at: p, angle, continues });
    const continuation = (p: Point) => at(p, vertical ? p.y === 0 ? -90 : 90 : p.x === 0 ? 180 : 0, true);
    for (const [i, run] of runs.entries()) {
      const entry = run[0]!, exit = run.at(-1)!;
      const piece = runs.length === 1 ? geometry : polylineGeometry([shapes[i]!.samples]);
      const distance = piece.getTotalLength();
      if (entry[laneAxis] !== exit[laneAxis]) {
        crossing.push({ stroke: piece, first: entry, last: exit, distance });
      }
      if (i > 0 || sourceContinues) continuation(entry);
      else endMarks.push({ at: source });
      if (i < runs.length - 1 || targetContinues) continuation(exit);
      else {
        const prev = piece.getPointAtLength(Math.max(0, distance - 2));
        at(target, Math.atan2(target.y - prev.y, target.x - prev.x) * 180 / Math.PI, false);
      }
    }
    const draw = (path: string, marksAt: (p: Point) => Point, wireParent: Node, endsParent: Node) => {
      const wire = element("g", { class: "gt-calendar-route" }, wireParent);
      const ends = element("g", { class: "gt-calendar-route" }, endsParent);
      for (const part of [wire, ends]) part.dataset.routeIds = JSON.stringify(ids);
      element("path", { d: path, class: "gt-route-gap" }, wire);
      element("path", { d: path, class: route.structural ? "gt-route gt-structural" : "gt-route gt-reference" }, wire);
      for (const { at: p, angle, continues } of endMarks) {
        const { x, y } = marksAt(p);
        if (angle === undefined) element("circle", { cx: x, cy: y, r: 2.5, class: "gt-route-source" }, ends);
        else element("path", {
          d: continues ? chevrons : "M -9,-4 L 0,0 L -9,4",
          transform: `translate(${x} ${y}) rotate(${angle})`,
          class: continues ? "gt-route gt-route-continuation" : "gt-route gt-route-arrow",
        }, ends);
      }
      return { wire, ends };
    };
    // Drawn now unless a moving frame may carry an earlier frame's drawing of this route along.
    const drawn = moving ? undefined : draw(d, (p) => p, wires, terminals);
    const name = [
      captions.routeName(route),
      ...(sourceContinues ? [`Source ${source[dateAxis] < 0 ? "before" : "after"} this date range.`] : []),
      ...(targetContinues ? [`Target ${target[dateAxis] < 0 ? "before" : "after"} this date range.`] : []),
      ...(runs.length > 1 ? ["Part of this route continues outside the visible date range."] : []),
    ].join(" ");
    const type = captions.routeType(route);
    const aggregated = ids.length > 1;
    const caption = captions.routeCaption?.(route) ?? type;
    const attach = ({ wire, ends }: { wire: SVGGElement; ends: SVGGElement }, label: Rect | undefined, text: string,
      parent?: Node) => {
      const button = action(aggregated ? "route" : "edge", aggregated ? JSON.stringify(ids) : edge.record.id,
        name, label || aggregated ? text : name);
      button.title = name;
      const emphasize = (active: boolean) => {
        for (const g of [wire, ends]) g.toggleAttribute("data-active", active || selected);
      };
      const sync = () => emphasize(button.matches(":focus-visible, :hover"));
      for (const event of ["focus", "blur", "mouseenter", "mouseleave"]) button.addEventListener(event, sync);
      emphasize(false);
      if (label) {
        button.classList.add("gt-edge-label", "gt-edge-label-text");
        fitLabel(button, label.x, label.y, label, parent);
      } else overflow.push(button);
      return button;
    };
    const placeCaption = () => {
      let text = caption;
      const sizes = [captions.measureRoute(text), ...!aggregated && text !== type ? [captions.measureRoute(type)] : []];
      // A label is centred on a sample of the wire, so only rects within the largest label of it can block one.
      const reachX = Math.max(...sizes.map((s) => s.width)), reachY = Math.max(...sizes.map((s) => s.height));
      const near = { x: Math.max(bounds.x, extent.x - reachX), y: Math.max(bounds.y, extent.y - reachY) };
      const area = { ...near, width: Math.min(bounds.x + bounds.width, extent.x + extent.width + reachX) - near.x,
        height: Math.min(bounds.y + bounds.height, extent.y + extent.height + reachY) - near.y };
      const nearby = occupied.filter((other) => routeLabelOverlaps(area, other));
      const blocked = (rect: Rect) => nearby.some((other) => routeLabelOverlaps(rect, other));
      let label = placeRouteLabel(geometry, sizes[0]!, bounds, blocked, size);
      if (!label && !aggregated && text !== type) {
        text = type;
        label = placeRouteLabel(geometry, sizes[1]!, bounds, blocked, size);
      }
      if (label) occupied.push(label);
      if (!moving) {
        attach(drawn!, label, text);
        if (selected) selectedGraphics = drawn;
        return;
      }
      // A moving frame draws in content coordinates, in layers that move with the pan: a route the layout only
      // carries along keeps its nodes, so they are not restyled.
      const content = <P extends Point>(p: P): P => ({ ...p, [dateAxis]: Math.round((p[dateAxis] + moving.shift) * 100) / 100 });
      const path = runs.map((points) => routeShape(points.map(content), movingCards!, vertical).d).join(" ");
      const placed = label && content(label);
      const signature = JSON.stringify([route.structural, selected, path, text, name,
        endMarks.map((mark) => [content(mark.at), mark.angle, mark.continues]), placed]);
      const key = JSON.stringify(ids);
      const cached = moving.routes.get(key);
      let kept: MovingRoute;
      if (cached?.signature === signature) kept = cached;
      else {
        const graphics = draw(path, content, moving.layer.wires, moving.layer.ends);
        kept = { signature, ...graphics, label: placed && attach(graphics, placed, text, moving.layer.labels) };
      }
      if (!label) attach(kept, label, text);
      if (selected) {
        moving.layer.wires.append(kept.wire);
        moving.layer.ends.append(kept.ends);
      }
      nextRoutes!.set(key, kept);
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
  if (moving) {
    for (const [key, kept] of moving.routes) {
      if (nextRoutes!.get(key) === kept) continue;
      kept.wire.remove();
      kept.ends.remove();
      kept.label?.remove();
    }
    moving.routes = nextRoutes!;
  }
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
