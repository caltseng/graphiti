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

function mix(a: Vector, b: Vector, weight: number): Vector {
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

export function projectGlobeLine(points: readonly GeoPoint[], view: GeoPoint): GlobePoint[][] {
  const project = camera(view);
  const vectors = points.map(project);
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
      ? mix(a, b, Math.max(0, Math.min(1, a.z / (a.z - b.z))))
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
      const progress = step / steps;
      const weight = Math.sin(progress * visibleAngle);
      const startWeight = Math.sin((1 - progress) * visibleAngle);
      path.push(screen(visibleAngle < horizonTolerance ? end : mix(start, end, weight / (weight + startWeight))));
    }
    if (!lastVisible) path = undefined;
  }
  return paths;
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
