import type { GraphEdge, GraphNode } from "./index.js";
import type { NormalizedDate } from "./temporal.js";
import type { TimeDomain, Timeline, TimelineNode, TimelineView } from "./timeline.js";
import type { Bounds, Pose, Vec3 } from "./spatial-camera.js";
import { fitCamera, project } from "./spatial-camera.js";
import type { Mesh } from "./spatial-renderer.js";

export type { Bounds, Mesh, Pose, Vec3 };

/** Linear RGB components in 0–1 used for the 3D marks. */
export interface TimelineScenePalette {
  readonly background: Vec3;
  readonly floor: readonly [Vec3, Vec3];
  readonly grid: Vec3;
  readonly duration: Vec3;
  readonly anchor: Vec3;
  readonly window: Vec3;
  readonly route: Vec3;
  readonly reference: Vec3;
  readonly selected: Vec3;
}

export const defaultTimelinePalette: TimelineScenePalette = {
  background: [0.94, 0.96, 0.96],
  floor: [[0.99, 0.99, 0.97], [0.9, 0.94, 0.93]],
  grid: [0.67, 0.73, 0.73],
  duration: [0, 0.39, 0.35],
  anchor: [0, 0.39, 0.35],
  window: [0.28, 0.42, 0.51],
  route: [0.28, 0.42, 0.51],
  reference: [0.47, 0.56, 0.6],
  selected: [0.72, 0.35, 0.22],
};

export interface TimelineSceneOptions {
  readonly palette?: TimelineScenePalette;
  readonly selection?: TimelineView["selection"];
}

export interface TimelineSceneEntry {
  readonly id: string;
  readonly lane: string;
  readonly row: number;
  /** First and last drawn days; equal for an instant. Never extended for visibility. */
  readonly start: number;
  readonly end: number;
  readonly anchor: Vec3;
  /** A point inside the entry's own geometry, for picking or callouts. */
  readonly pick: Vec3;
  readonly focus: Bounds;
}

export interface TimelineSceneRoute {
  readonly id: string;
  readonly source: string;
  readonly target: string;
  readonly kind: string;
  readonly structural: boolean;
  readonly midpoint: Vec3;
}

export interface TimelineScene {
  /** Day plotted at x = 0 and the constant world units per elapsed day. */
  readonly origin: number;
  readonly unitsPerDay: number;
  readonly bounds: Bounds;
  readonly box: { readonly min: Vec3; readonly max: Vec3 };
  readonly pose: Pose;
  readonly background: Vec3;
  readonly meshes: readonly Mesh[];
  readonly entries: readonly TimelineSceneEntry[];
  readonly unplaced: readonly string[];
  readonly routes: readonly TimelineSceneRoute[];
  readonly omitted: readonly string[];
  readonly lanes: readonly { readonly id: string; readonly rows: number; readonly anchor: Vec3 }[];
  readonly ticks: readonly { readonly day: number; readonly label: string; readonly position: Vec3 }[];
  readonly vertices: number;
}

export const timelineSceneDepth = "Depth rows hold the host's lanes from front to back, with extra rows only "
  + "where entries would overlap. Height, thickness and row distance carry no time, value or ancestry.";

export const timelineScenePose: Pose = { yaw: 0.32, pitch: 0.62 };
export const timelineSceneVertexLimit = 300_000;

const width = 100;
const rowGap = 4.5;
const laneGap = 2.5;
const postHalf = 0.26;
const postHeight = 2.4;
const endHeight = 1.5;
const barHeight = 0.8;
const barHalf = 0.6;
const windowHeight = 0.36;
const windowHalf = 0.45;
const capLength = 0.8;
const routeHalf = 0.09;
const routeLift = 3.2;
const plateMargin = 2;

type Box = { min: [number, number, number]; max: [number, number, number] };

export function timelineMarkId(kind: "node" | "edge", id: string): string {
  return JSON.stringify([kind, id]);
}

export function parseTimelineMarkId(code: string): NonNullable<TimelineView["selection"]> | undefined {
  try {
    const value: unknown = JSON.parse(code);
    if (Array.isArray(value) && value.length === 2 && (value[0] === "node" || value[0] === "edge")
      && typeof value[1] === "string") return { kind: value[0], id: value[1] };
  } catch { /* Decorative or foreign IDs are not selections. */ }
  return undefined;
}

const shade = (c: Vec3, f: number): Vec3 => [c[0] * f, c[1] * f, c[2] * f];

function yearStart(year: number): number {
  const date = new Date(0);
  date.setUTCFullYear(year, 0, 1);
  return date.getTime() / 86_400_000;
}

function ticksFor(domain: TimeDomain): { day: number; label: string }[] {
  const first = new Date(domain.start * 86_400_000).getUTCFullYear();
  const last = new Date(domain.end * 86_400_000).getUTCFullYear();
  const years = last - first;
  if (!Number.isFinite(years)) return [];
  if (years >= 2) {
    const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10000]
      .find((n) => years / n <= 8) ?? Math.ceil(years / 8);
    const ticks: { day: number; label: string }[] = [];
    for (let year = Math.ceil(first / step) * step; year <= last; year += step) {
      const day = yearStart(year);
      if (day >= domain.start && day <= domain.end) ticks.push({ day, label: String(year) });
    }
    return ticks;
  }
  const span = domain.end - domain.start;
  const unit = 10 ** Math.floor(Math.log10(Math.max(1, span / 8)));
  const step = ([1, 2, 5, 10].find((n) => n * unit >= span / 8) ?? 10) * unit;
  const ticks: { day: number; label: string }[] = [];
  for (let day = Math.ceil(domain.start / step) * step; day <= domain.end && ticks.length < 12; day += step) {
    ticks.push({ day, label: new Date(day * 86_400_000).toISOString().slice(0, 10) });
  }
  return ticks;
}

/**
 * Builds world-space geometry for a validated timeline. X is linear elapsed time,
 * Z holds lane/overlap rows (front lane nearest) and Y is presentation height.
 */
export function buildTimelineScene<N extends GraphNode, E extends GraphEdge>(
  timeline: Timeline<N, E>, options: TimelineSceneOptions = {},
): TimelineScene {
  const palette = options.palette ?? defaultTimelinePalette;
  const selected = options.selection ? timelineMarkId(options.selection.kind, options.selection.id) : null;
  const extent = timeline.extent;
  const origin = extent ? (extent.start + extent.end) / 2 : 0;
  const unitsPerDay = extent ? width / (extent.end - extent.start) : 1;
  const x = (day: number) => (day - origin) * unitsPerDay;
  const meshes: Mesh[] = [];
  const all: Box = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  let vertices = 0;
  const grow = (p: Vec3) => {
    for (let i = 0; i < 3; i++) {
      all.min[i] = Math.min(all.min[i]!, p[i]!);
      all.max[i] = Math.max(all.max[i]!, p[i]!);
    }
  };
  const push = (mesh: Mesh) => {
    mesh.positions.forEach(grow);
    vertices += mesh.indices.length;
    meshes.push(mesh);
  };
  const tint = (id: string | null, color: Vec3) => id !== null && id === selected ? palette.selected : color;
  const box = (id: string | null, color: Vec3, [x0, y0, z0]: Vec3, [x1, y1, z1]: Vec3) => {
    const c = tint(id, color);
    const p: Vec3[] = [
      [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0],
      [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1],
    ];
    push({ id, color: c, positions: p, indices: [3, 2, 6, 3, 6, 7] });
    push({ id, color: shade(c, 0.86), positions: p, indices: [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7] });
    push({ id, color: shade(c, 0.72), positions: p, indices: [0, 4, 7, 0, 7, 3, 1, 5, 6, 1, 6, 2] });
    push({ id, color: shade(c, 0.6), positions: p, indices: [0, 1, 5, 0, 5, 4] });
  };
  const dash = (length: number) => length / (2 * Math.min(24, Math.max(1, Math.floor(length / 1.2))) - 1);
  const dashed = (id: string, color: Vec3, from: number, to: number, height: number, half: number, z: number) => {
    const length = to - from;
    if (!(length > 0)) return;
    const piece = dash(length);
    const segments = Math.round((length / piece + 1) / 2);
    for (let i = 0; i < segments; i++) {
      const a = from + 2 * i * piece;
      box(id, color, [a, 0, z - half], [Math.min(to, a + piece), height, z + half]);
    }
  };

  // Rows: first-fit by world footprint inside each lane, in lane order.
  type Placed = { node: TimelineNode<N>; from: number; to: number; id: string };
  const byLane = new Map<string, Placed[]>();
  const unplaced: string[] = [];
  for (const node of timeline.nodes) {
    const { placement } = node;
    const id = node.record.id;
    if (placement.kind === "unplaced" || !node.bounds) {
      unplaced.push(id);
      continue;
    }
    const startDay = placement.kind === "point" ? placement.date.anchorDay ?? placement.date.firstDay
      : placement.kind === "interval" ? placement.start.anchorDay ?? placement.start.firstDay : node.bounds.start;
    const capped = placement.kind === "interval" && placement.end.kind !== "known";
    const from = x(startDay) - postHalf - 0.3;
    const to = Math.max(x(node.bounds.end), x(startDay) + postHalf + (capped ? capLength : 0)) + 0.3;
    const list = byLane.get(node.lane);
    const item = { node, from, to, id };
    if (list) list.push(item);
    else byLane.set(node.lane, [item]);
  }
  const entries: TimelineSceneEntry[] = [];
  const ends = new Map<string, { x: number; durationEnd: number | null; z: number }>();
  const lanes: { id: string; rows: number; anchor: Vec3 }[] = [];
  const plates: { from: number; to: number; lane: number }[] = [];
  let z = 0;
  timeline.lanes.forEach((lane, laneIndex) => {
    const items = (byLane.get(lane) ?? []).sort((a, b) => a.from - b.from || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const rows: number[] = [];
    const laneFront = z;
    for (const item of items) {
      let row = rows.findIndex((end) => end < item.from);
      if (row < 0) {
        row = rows.length;
        rows.push(item.to);
      } else rows[row] = item.to;
      const rowZ = laneFront - row * rowGap;
      const { node, id } = item;
      const mark = timelineMarkId("node", id);
      const { placement } = node;
      const window = (date: NormalizedDate) =>
        dashed(mark, palette.window, x(date.firstDay), x(date.afterLastDay), windowHeight, windowHalf, rowZ);
      const post = (day: number, height: number) =>
        box(mark, palette.anchor, [x(day) - postHalf, 0, rowZ - postHalf], [x(day) + postHalf, height, rowZ + postHalf]);
      let start: number;
      let end: number;
      let top = windowHeight;
      let durationEnd: number | null = null;
      if (placement.kind === "point") {
        const { date } = placement;
        start = date.anchorDay ?? date.firstDay;
        end = date.anchorDay ?? date.afterLastDay;
        if (date.anchorDay === null) window(date);
        else {
          post(date.anchorDay, postHeight);
          top = postHeight;
        }
      } else if (placement.kind === "uncertain") {
        start = placement.window.firstDay;
        end = placement.window.afterLastDay;
        dashed(mark, palette.window, x(start), x(end), windowHeight, windowHalf, rowZ);
      } else if (placement.kind === "interval") {
        const s = placement.start;
        start = s.anchorDay ?? s.firstDay;
        end = start;
        if (s.anchorDay === null) window(s);
        else {
          post(s.anchorDay, postHeight);
          top = postHeight;
        }
        if (placement.end.kind === "known") {
          const e = placement.end.date;
          if (e.anchorDay === null) {
            window(e);
            end = e.afterLastDay;
          } else {
            end = e.anchorDay;
            if (s.anchorDay !== null && e.anchorDay > s.anchorDay) {
              box(mark, palette.duration, [x(s.anchorDay), 0, rowZ - barHalf], [x(e.anchorDay), barHeight, rowZ + barHalf]);
              durationEnd = x(e.anchorDay);
            }
            post(e.anchorDay, endHeight);
          }
        } else {
          // A fixed-size cap marks an open end; it encodes no elapsed time.
          const cx = x(start);
          const h = top + 0.1;
          if (placement.end.kind === "ongoing") {
            push({ id: mark, color: tint(mark, palette.anchor), indices: [0, 1, 2, 0, 1, 3, 0, 2, 3, 1, 2, 3], positions: [
              [cx + postHalf + capLength, h + 0.35, rowZ], [cx + postHalf, h, rowZ - 0.4],
              [cx + postHalf, h + 0.7, rowZ], [cx + postHalf, h, rowZ + 0.4],
            ] });
          } else {
            box(mark, palette.window, [cx - 0.42, h, rowZ - 0.42], [cx + 0.42, h + 0.84, rowZ + 0.42]);
          }
          top = h + 0.84;
        }
      } else continue;
      const anchor: Vec3 = [x(start), top + 0.25, rowZ];
      const exact = placement.kind === "point" ? placement.date.anchorDay !== null
        : placement.kind === "interval" && placement.start.anchorDay !== null;
      const windowEnd = placement.kind === "uncertain" ? x(end) : placement.kind === "point"
        ? x(placement.date.afterLastDay) : placement.kind === "interval" ? x(placement.start.afterLastDay) : x(start);
      const pick: Vec3 = exact ? [x(start), postHeight / 2, rowZ]
        : [x(start) + dash(windowEnd - x(start)) / 2, windowHeight / 2, rowZ];
      const span = Math.max(x(end) - x(start), 0);
      entries.push({
        id, lane, row, start, end, anchor, pick,
        focus: { center: [x(start) + span / 2, top / 2, rowZ], radius: Math.max(6, Math.hypot(span / 2, top / 2)) },
      });
      ends.set(id, { x: x(start), durationEnd, z: rowZ });
    }
    const count = Math.max(1, rows.length);
    plates.push({ from: laneFront + rowGap / 2, to: laneFront - (count - 1) * rowGap - rowGap / 2, lane: laneIndex });
    lanes.push({ id: lane, rows: count, anchor: [-width / 2 - plateMargin, 0, laneFront - (count - 1) * rowGap / 2] });
    z = laneFront - count * rowGap - laneGap;
  });

  // Routes: one ribbon per original edge identity; parallel edges stack higher.
  const routes: TimelineSceneRoute[] = [];
  const omitted: string[] = [];
  const parallel = new Map<string, number>();
  for (const edge of [...timeline.edges].sort((a, b) => a.record.id < b.record.id ? -1 : a.record.id > b.record.id ? 1 : 0)) {
    const { id, source, target, kind } = edge.record;
    const from = ends.get(source);
    const to = ends.get(target);
    if (!from || !to) {
      omitted.push(id);
      continue;
    }
    const pair = JSON.stringify([source, target].sort());
    const index = parallel.get(pair) ?? 0;
    parallel.set(pair, index + 1);
    const mark = timelineMarkId("edge", id);
    const color = edge.structural ? palette.route : palette.reference;
    const ax = edge.structural && from.durationEnd !== null
      ? Math.max(from.x, Math.min(from.durationEnd, to.x)) : from.x;
    const lift = routeLift + index * 0.9;
    const p0: Vec3 = [ax, 0.6, from.z];
    const p3: Vec3 = [to.x, 0.6, to.z];
    const p1: Vec3 = [ax + (to.x - ax) * 0.3, lift, from.z];
    const p2: Vec3 = [to.x - (to.x - ax) * 0.3, lift, to.z];
    const at = (t: number): Vec3 => {
      const u = 1 - t;
      const w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t] as const;
      return [0, 1, 2].map((i) => w[0] * p0[i]! + w[1] * p1[i]! + w[2] * p2[i]! + w[3] * p3[i]!) as unknown as Vec3;
    };
    const steps = 20;
    const points = Array.from({ length: steps + 1 }, (_, i) => at(i / steps));
    for (let i = 0; i < steps - 2; i++) {
      if (!edge.structural && i % 2 === 1) continue;
      const a = points[i]!, b = points[i + 1]!;
      const t: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const length = Math.hypot(...t) || 1;
      const dir: Vec3 = [t[0] / length, t[1] / length, t[2] / length];
      let side: Vec3 = [-dir[2], 0, dir[0]];
      const sl = Math.hypot(...side);
      side = sl < 1e-6 ? [1, 0, 0] : [side[0] / sl, 0, side[2] / sl];
      const up: Vec3 = [side[1] * dir[2] - side[2] * dir[1], side[2] * dir[0] - side[0] * dir[2], side[0] * dir[1] - side[1] * dir[0]];
      const ring = (c: Vec3) => [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([s, u]) => [
        c[0] + routeHalf * (s! * side[0] + u! * up[0]),
        c[1] + routeHalf * (s! * side[1] + u! * up[1]),
        c[2] + routeHalf * (s! * side[2] + u! * up[2]),
      ] as Vec3);
      const positions = [...ring(a), ...ring(b)];
      const indices: number[] = [];
      for (let k = 0; k < 4; k++) {
        const n = (k + 1) % 4;
        indices.push(k, n, 4 + n, k, 4 + n, 4 + k);
      }
      push({ id: mark, color: tint(mark, color), positions, indices });
    }
    // Arrowhead pyramid ending at the target anchor.
    const base = points[steps - 2]!;
    const tip = p3;
    const t: Vec3 = [tip[0] - base[0], tip[1] - base[1], tip[2] - base[2]];
    const tl = Math.hypot(...t) || 1;
    const dir: Vec3 = [t[0] / tl, t[1] / tl, t[2] / tl];
    let side: Vec3 = [-dir[2], 0, dir[0]];
    const sl = Math.hypot(...side);
    side = sl < 1e-6 ? [1, 0, 0] : [side[0] / sl, 0, side[2] / sl];
    const up: Vec3 = [side[1] * dir[2] - side[2] * dir[1], side[2] * dir[0] - side[0] * dir[2], side[0] * dir[1] - side[1] * dir[0]];
    const hw = 0.32;
    push({ id: mark, color: tint(mark, color), indices: [0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4, 0, 1, 2, 0, 2, 3], positions: [
      ...[[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([s, u]) => [
        base[0] + hw * (s! * side[0] + u! * up[0]),
        base[1] + hw * (s! * side[1] + u! * up[1]),
        base[2] + hw * (s! * side[2] + u! * up[2]),
      ] as Vec3), tip,
    ] });
    routes.push({ id, source, target, kind, structural: edge.structural, midpoint: at(10.5 / steps) });
  }

  // Decorative floor plates, year/day grid and time direction (no IDs).
  const front = plates.length ? plates[0]!.from : rowGap / 2;
  const back = plates.length ? plates.at(-1)!.to : -rowGap / 2;
  const left = -width / 2 - plateMargin;
  const right = width / 2 + plateMargin;
  for (const plate of plates) {
    box(null, palette.floor[plate.lane % 2]!, [left, -0.2, plate.to], [right, 0, plate.from]);
  }
  const ticks = (extent ? ticksFor(extent) : []).map(({ day, label }) => {
    box(null, palette.grid, [x(day) - 0.05, 0, back], [x(day) + 0.05, 0.03, front]);
    return { day, label, position: [x(day), 0, front + 1.6] as Vec3 };
  });
  box(null, palette.grid, [left, -0.2, front + 0.6], [right - 1, 0.08, front + 0.9]);
  push({ id: null, color: palette.grid, indices: [0, 1, 2], positions: [
    [right + 0.6, 0.08, front + 0.75], [right - 1, 0.08, front + 0.1], [right - 1, 0.08, front + 1.4],
  ] });

  if (vertices > timelineSceneVertexLimit) {
    throw new RangeError(`This timeline needs ${vertices} 3D vertices; the limit is ${timelineSceneVertexLimit}. `
      + "Use the 2D view or filter the timeline.");
  }
  const center: Vec3 = [0, 1, 2].map((i) => (all.min[i]! + all.max[i]!) / 2) as unknown as Vec3;
  const radius = Math.hypot(all.max[0] - all.min[0], all.max[1] - all.min[1], all.max[2] - all.min[2]) / 2 * 1.01 + 0.01;
  return {
    origin, unitsPerDay, bounds: { center, radius }, box: { min: [...all.min], max: [...all.max] },
    pose: timelineScenePose, background: palette.background, meshes, entries, unplaced, routes, omitted, lanes, ticks,
    vertices,
  };
}

/**
 * Returns the smallest focus sphere whose camera, at the scene pose, keeps every
 * corner of the domain's slab (or the whole scene without a domain) inside the
 * viewport with label headroom. Pure; for camera framing.
 */
export function fitTimelineFocus(scene: TimelineScene, domain: TimeDomain | null, aspect: number): Bounds {
  const { min, max } = scene.box;
  let x0 = min[0];
  let x1 = max[0];
  if (domain && Number.isFinite(domain.start) && Number.isFinite(domain.end) && domain.end > domain.start) {
    const a = Math.max(min[0], (domain.start - scene.origin) * scene.unitsPerDay);
    const b = Math.min(max[0], (domain.end - scene.origin) * scene.unitsPerDay);
    if (b > a) [x0, x1] = [a, b];
  }
  const ratio = Number.isFinite(aspect) && aspect > 0 ? Math.min(16, Math.max(1 / 16, aspect)) : 1;
  const size = { width: 1000 * ratio, height: 1000 };
  const center: Vec3 = [(x0 + x1) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  const corners: Vec3[] = [];
  for (const x of [x0, x1]) for (const y of [min[1], max[1]]) for (const z of [min[2], max[2]]) corners.push([x, y, z]);
  const fits = (radius: number) => {
    const camera = { ...fitCamera({ center, radius }, size, scene.pose), bounds: scene.bounds };
    return corners.every((corner) => {
      const p = project(camera, size, corner);
      return p !== undefined && p[0] >= 0.03 * size.width && p[0] <= 0.97 * size.width
        && p[1] >= 0.12 * size.height && p[1] <= 0.96 * size.height;
    });
  };
  let low = 0;
  let high = Math.max(1, 4 * scene.bounds.radius);
  for (let i = 0; i < 40 && fits(high) && high - low > 1e-3 * high; i++) {
    const middle = (low + high) / 2;
    if (fits(middle)) high = middle;
    else low = middle;
  }
  return { center, radius: Math.max(high, 0.5) };
}
