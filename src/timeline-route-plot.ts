import type { LabelSize, Point } from "./timeline.js";

type Rect = Point & LabelSize;
const same = (a: Point, b: Point) => a.x === b.x && a.y === b.y;
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const between = (a: Point, b: Point, t: number): Point => ({
  x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t,
});
const coordinates = ({ x, y }: Point) => `${x} ${y}`;
const limit = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));
const overlaps = (a: Rect, b: Rect, gap = 2) =>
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

export function routePath(runs: readonly Point[][], occupied: readonly Rect[], vertical: boolean): string {
  return runs.map((points) => {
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
          offset >= 4 && !occupied.some((rect) => overlaps(bow, rect))) {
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
      path += occupied.some((rect) => overlaps(corner, rect))
        ? ` L ${coordinates(b)}` : ` L ${coordinates(start)} Q ${coordinates(b)} ${coordinates(end)}`;
    }
    return `${path} L ${coordinates(last)}`;
  }).join(" ");
}

export function placeRouteLabel(
  path: SVGPathElement, size: LabelSize, bounds: Rect, occupied: readonly Rect[], viewport: LabelSize,
): Rect | undefined {
  if (size.width > bounds.width || size.height > bounds.height) return;
  const length = path.getTotalLength();
  const steps = Math.max(2, Math.min(64, Math.ceil(length / 12)));
  let best: { rect: Rect; score: number } | undefined;
  for (let step = 0; step <= steps; step++) {
    const at = step / steps;
    const point = path.getPointAtLength(at * length);
    const rect = {
      ...size,
      x: limit(point.x - size.width / 2, bounds.x, bounds.x + bounds.width - size.width),
      y: limit(point.y - size.height / 2, bounds.y, bounds.y + bounds.height - size.height),
    };
    // Keep the wire underneath the badge even at the plot boundary.
    if (point.x < rect.x || point.x > rect.x + rect.width || point.y < rect.y || point.y > rect.y + rect.height ||
        occupied.some((other) => overlaps(rect, other))) continue;
    const offscreen = rect.x + rect.width > viewport.width || rect.y + rect.height > viewport.height;
    const score = (offscreen ? 1 : 0) + Math.abs(at - .5);
    if (!best || score < best.score) best = { rect, score };
  }
  return best?.rect;
}
