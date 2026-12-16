export interface GeoPoint {
  readonly longitude: number;
  readonly latitude: number;
}

export interface GlobeView extends GeoPoint {
  readonly zoom: number;
}

export interface GlobeFeature {
  readonly id: string;
  readonly label: string;
  readonly geometry:
    | { readonly type: "point"; readonly point: GeoPoint }
    | { readonly type: "line"; readonly points: readonly GeoPoint[] };
}

export interface GlobePoint {
  readonly x: number;
  readonly y: number;
}

interface Vector extends GlobePoint {
  readonly z: number;
}

export const initialGlobeView: Readonly<GlobeView> = Object.freeze({ longitude: 0, latitude: 0, zoom: 1 });
const radians = Math.PI / 180;
const horizonTolerance = 1e-12;

function validatePoint(point: GeoPoint): void {
  if (!Number.isFinite(point.longitude) || !Number.isFinite(point.latitude) || Math.abs(point.latitude) > 90) {
    throw new RangeError(`Invalid globe coordinates: longitude ${point.longitude}, latitude ${point.latitude}`);
  }
}

function wrap(longitude: number): number {
  return ((longitude % 360 + 540) % 360) - 180;
}

function camera(view: GeoPoint): (point: GeoPoint) => Vector {
  validatePoint(view);
  const tilt = view.latitude * radians;
  return (point) => {
    validatePoint(point);
    const latitude = point.latitude * radians;
    const longitude = (wrap(point.longitude) - wrap(view.longitude)) * radians;
    const east = Math.cos(latitude) * Math.sin(longitude);
    const north = Math.sin(latitude);
    const forward = Math.cos(latitude) * Math.cos(longitude);
    return {
      x: east,
      y: Math.sin(tilt) * forward - Math.cos(tilt) * north,
      z: Math.sin(tilt) * north + Math.cos(tilt) * forward,
    };
  };
}

function screen({ x, y }: Vector): GlobePoint {
  return { x, y };
}

export function projectGlobePoint(point: GeoPoint, view: GeoPoint): GlobePoint | null {
  const projected = camera(view)(point);
  return projected.z >= -horizonTolerance ? screen(projected) : null;
}

function mixOnSphere(a: Vector, b: Vector, weight: number): Vector {
  const x = a.x + (b.x - a.x) * weight;
  const y = a.y + (b.y - a.y) * weight;
  const z = a.z + (b.z - a.z) * weight;
  const length = Math.hypot(x, y, z);
  return { x: x / length, y: y / length, z: z / length };
}

function angularDistance(a: Vector, b: Vector): number {
  return Math.atan2(
    Math.hypot(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x),
    a.x * b.x + a.y * b.y + a.z * b.z,
  );
}

function arcPoint(a: Vector, b: Vector, angle: number, progress: number): Vector {
  if (angle < horizonTolerance) return b;
  const endWeight = Math.sin(progress * angle);
  return mixOnSphere(a, b, endWeight / (Math.sin((1 - progress) * angle) + endWeight));
}

export function projectGlobeLeg(from: GeoPoint, to: GeoPoint, view: GeoPoint, progress = 1): GlobePoint[][] {
  if (!Number.isFinite(progress) || progress < 0 || progress > 1) throw new RangeError("Invalid globe leg progress");
  const project = camera(view);
  const a = project(from);
  const b = project(to);
  const angle = angularDistance(a, b);
  if (Math.PI - angle < horizonTolerance) throw new RangeError("Antipodal globe journey stops; add a waypoint");
  return progress === 0 ? [] : visiblePaths([a, progress === 1 ? b : arcPoint(a, b, angle, progress)]);
}

export function projectGlobeLine(points: readonly GeoPoint[], view: GeoPoint): GlobePoint[][] {
  return visiblePaths(points.map(camera(view)));
}

function visiblePaths(vectors: readonly Vector[]): GlobePoint[][] {
  const paths: GlobePoint[][] = [];
  let path: GlobePoint[] | undefined;
  for (let i = 1; i < vectors.length; i++) {
    const a = vectors[i - 1]!;
    const b = vectors[i]!;
    const firstVisible = a.z >= -horizonTolerance;
    const lastVisible = b.z >= -horizonTolerance;
    const angle = angularDistance(a, b);
    if (Math.PI - angle < horizonTolerance) {
      throw new RangeError(`Antipodal globe line endpoints at indices ${i - 1} and ${i}; add a waypoint`);
    }
    if (!firstVisible && !lastVisible) continue;

    // Clip the great-circle arc at the limb before sampling its visible portion.
    const horizon = firstVisible !== lastVisible
      ? mixOnSphere(a, b, Math.max(0, Math.min(1, a.z / (a.z - b.z))))
      : undefined;
    const start = firstVisible ? a : horizon!;
    const end = lastVisible ? b : horizon!;
    if (!path) {
      path = [screen(start)];
      paths.push(path);
    }
    const visibleAngle = angularDistance(start, end);
    const steps = Math.max(1, Math.ceil(visibleAngle / (3 * radians)));
    for (let step = 1; step <= steps; step++) {
      path.push(screen(arcPoint(start, end, visibleAngle, step / steps)));
    }
    if (!lastVisible) path = undefined;
  }
  return paths;
}

export interface GlobePolygon {
  readonly exterior: readonly GeoPoint[];
  readonly holes?: readonly (readonly GeoPoint[])[];
}

const tau = 2 * Math.PI;
const vertexTolerance = 1e-9;
const limbStep = 3 * radians;

function dot(a: Vector, b: Vector): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function cross(a: Vector, b: Vector): Vector {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}

function along(a: Vector, b: Vector, scale: number): Vector {
  return { x: a.x - b.x * scale, y: a.y - b.y * scale, z: a.z - b.z * scale };
}

function sameVertex(a: Vector, b: Vector): boolean {
  return angularDistance(a, b) <= vertexTolerance;
}

function ringVectors(ring: readonly GeoPoint[], project: (point: GeoPoint) => Vector, label: string): Vector[] {
  const vectors: Vector[] = [];
  for (const point of ring) {
    const vector = project(point);
    if (!vectors.length || !sameVertex(vectors.at(-1)!, vector)) vectors.push(vector);
  }
  while (vectors.length > 1 && sameVertex(vectors[0]!, vectors.at(-1)!)) vectors.pop();
  // Remove there-and-back spikes, such as a pole edge between longitudes 180 and -180.
  for (let i = 0; vectors.length >= 3 && i < vectors.length;) {
    const next = (i + 1) % vectors.length;
    if (!sameVertex(vectors[(i + vectors.length - 1) % vectors.length]!, vectors[next]!)) {
      i++;
      continue;
    }
    if (next > i) {
      vectors.splice(i, 2);
    } else {
      vectors.splice(i, 1);
      vectors.splice(0, 1);
    }
    i = Math.max(0, i - 1);
  }
  if (vectors.length < 3) throw new RangeError(`Globe polygon ${label} needs at least three distinct vertices`);
  return vectors;
}

// Area to the left of the ring, from the Gauss-Bonnet turning sum.
function leftArea(ring: readonly Vector[]): number {
  let turning = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[(i + ring.length - 1) % ring.length]!;
    const b = ring[i]!;
    const c = ring[(i + 1) % ring.length]!;
    // Tangents at b: backward toward a and forward toward c.
    const backward = along(a, b, dot(a, b));
    const outgoing = along(c, b, dot(c, b));
    turning += Math.atan2(-dot(b, cross(backward, outgoing)), -dot(backward, outgoing));
  }
  return ((tau - turning) % (2 * tau) + 2 * tau) % (2 * tau);
}

function appendLimbArc(contour: GlobePoint[], from: number, gap: number): void {
  const steps = Math.ceil(gap / limbStep);
  for (let step = 1; step < steps; step++) {
    const angle = from + gap * step / steps;
    contour.push({ x: Math.cos(angle), y: Math.sin(angle) });
  }
}

export function projectGlobePolygon(polygon: GlobePolygon, view: GeoPoint): GlobePoint[][] {
  const project = camera(view);
  const rings = [
    { ring: ringVectors(polygon.exterior, project, "exterior"), hole: false },
    ...(polygon.holes ?? []).map((ring, i) => ({ ring: ringVectors(ring, project, `hole ${i}`), hole: true })),
  ];
  const contours: GlobePoint[][] = [];
  const chunks: GlobePoint[][] = [];
  for (const { ring, hole } of rings) {
    // Each ring bounds its smaller side; orient so the filled area lies on its left.
    const oriented = (leftArea(ring) > tau) !== hole ? [...ring].reverse() : ring;
    const paths = visiblePaths([...oriented, oriented[0]!]);
    if (oriented.every(({ z }) => z >= -horizonTolerance)) {
      const contour = paths[0]!;
      contour[contour.length - 1] = contour[0]!;
      contours.push(contour);
      continue;
    }
    if (oriented[0]!.z >= -horizonTolerance && paths.length > 1) {
      const last = paths.pop()!;
      paths[0] = [...last, ...paths[0]!.slice(1)];
    }
    chunks.push(...paths.filter((path) =>
      path.some(({ x, y }) => Math.hypot(x - path[0]!.x, y - path[0]!.y) > vertexTolerance)));
  }

  // Join limb-to-limb pieces along the limb, keeping the filled area on the left.
  const angle = ({ x, y }: GlobePoint) => Math.atan2(y, x);
  const unused = new Set(chunks.keys());
  for (const first of chunks.keys()) {
    if (!unused.delete(first)) continue;
    const contour = [...chunks[first]!];
    for (;;) {
      const exit = angle(contour.at(-1)!);
      let next = first;
      let nextGap = Infinity;
      for (const candidate of [...unused, first]) {
        let gap = ((angle(chunks[candidate]![0]!) - exit) % tau + tau) % tau;
        if (tau - gap <= vertexTolerance) gap = 0;
        if (gap < nextGap) {
          next = candidate;
          nextGap = gap;
        }
      }
      appendLimbArc(contour, exit, nextGap);
      if (next === first) break;
      unused.delete(next);
      contour.push(...chunks[next]!);
    }
    contour.push(contour[0]!);
    contours.push(contour);
  }
  return contours;
}

export function globeAreaContains(contours: readonly (readonly GlobePoint[])[], point: GlobePoint): boolean {
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y) || Math.hypot(point.x, point.y) > 1 + horizonTolerance) {
    return false;
  }
  let inside = false;
  for (const contour of contours) {
    for (let i = 0, j = contour.length - 1; i < contour.length; j = i++) {
      const a = contour[i]!;
      const b = contour[j]!;
      if ((a.y > point.y) !== (b.y > point.y)
        && point.x < a.x + (point.y - a.y) * (b.x - a.x) / (b.y - a.y)) inside = !inside;
    }
  }
  return inside;
}

export function adjustGlobeView(view: GlobeView, east: number, north: number, zoomFactor = 1): GlobeView {
  validatePoint(view);
  if (![east, north, view.zoom, zoomFactor].every(Number.isFinite) || view.zoom <= 0 || zoomFactor <= 0) {
    throw new RangeError("Globe rotation must be finite and zoom must be finite and positive");
  }
  return {
    longitude: wrap(wrap(view.longitude) + wrap(east)),
    latitude: Math.max(-90, Math.min(90, view.latitude + north)),
    zoom: Math.max(1, Math.min(4, view.zoom * zoomFactor)),
  };
}

export interface GlobeHitTarget {
  readonly id: string;
  readonly paths: readonly (readonly GlobePoint[])[];
}

function segmentDistance(point: GlobePoint, a: GlobePoint, b: GlobePoint): number | undefined {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared <= horizonTolerance ** 2) return undefined;
  const along = Math.max(0, Math.min(1,
    ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared));
  return Math.hypot(point.x - a.x - along * dx, point.y - a.y - along * dy);
}

export function hitTestGlobe(
  targets: readonly GlobeHitTarget[], point: GlobePoint, tolerance: number,
): string | null {
  if (Math.hypot(point.x, point.y) > 1 + horizonTolerance) return null;
  let markerDistance = tolerance;
  let lineDistance = tolerance;
  let marker: string | null = null;
  let line: string | null = null;
  for (const { id, paths } of targets) {
    for (const path of paths) {
      if (path.length === 1) {
        const distance = Math.hypot(point.x - path[0]!.x, point.y - path[0]!.y);
        if (distance <= markerDistance) {
          markerDistance = distance;
          marker = id;
        }
      }
      for (let i = 1; i < path.length; i++) {
        const distance = segmentDistance(point, path[i - 1]!, path[i]!);
        if (distance !== undefined && distance <= lineDistance) {
          lineDistance = distance;
          line = id;
        }
      }
    }
  }
  return marker ?? line;
}
