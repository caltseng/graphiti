import type { PieArc, PiePanel, PieRadii, PieRecord } from "./pie.js";
import type { Bounds, Vec3 } from "./spatial-camera.js";
import type { Mesh } from "./spatial-renderer.js";

export const pieSceneThickness = 0.18;
export const pieSceneSegmentLimit = 4096;
const turn = Math.PI * 2;
const palette: readonly Vec3[] = [
  [0, .494, .518], [.322, .294, .639], [.647, .243, .376], [.220, .416, .216],
  [.604, .325, .106], [.141, .384, .557], [.451, .282, .576], [.522, .396, .106],
];
const shade = (color: Vec3, factor: number): Vec3 => [color[0] * factor, color[1] * factor, color[2] * factor];
type MutableMesh = Omit<Mesh, "positions" | "indices"> & { positions: Vec3[]; indices: number[] };

export interface PieScene {
  readonly meshes: readonly Mesh[];
  readonly bounds: Bounds;
  readonly pose: { readonly yaw: number; readonly pitch: number };
  readonly anchors: ReadonlyMap<string, Vec3>;
}

/** Unit-radius XZ sectors, with constant Y thickness: height never encodes a value. */
export function buildPieScene<R extends PieRecord>(
  panel: PiePanel<R>, radii: PieRadii = { outer: 1, inner: .58 }, highlighted?: string,
): PieScene {
  if (!Number.isFinite(radii.outer) || radii.outer <= 0 || !Number.isFinite(radii.inner)
    || radii.inner < 0 || radii.inner >= radii.outer) throw new RangeError("Require finite radii with 0 <= inner < outer.");
  const inner = Math.min(radii.inner / radii.outer, 1 - Number.EPSILON / 2);
  const meshes: Mesh[] = [];
  const anchors = new Map<string, Vec3>();
  const half = pieSceneThickness / 2;
  let segments = 0;
  const point = (r: number, angle: number, y: number): Vec3 => {
    const theta = angle === turn ? 0 : angle;
    return [r * Math.sin(theta), y, -r * Math.cos(theta)];
  };
  function sector(arc: PieArc, id: string | null, color: Vec3) {
    if (arc.sweep <= 0 || arc.end <= arc.start) return;
    const count = Math.max(1, Math.ceil(arc.sweep / (turn / 192)));
    segments += count;
    if (segments > pieSceneSegmentLimit) throw new RangeError(
      `Pie 3D exceeds ${pieSceneSegmentLimit} tessellation segments at ${id ?? "coverage gap"}; use 2D/list access.`,
    );
    const top: MutableMesh = { id, color, positions: [], indices: [] };
    const bottom: MutableMesh = { id, color: shade(color, .55), positions: [], indices: [] };
    const walls: MutableMesh = { id, color: shade(color, .72), positions: [], indices: [] };
    const stripe: MutableMesh = { id: null, color: [.42, .47, .49], positions: [], indices: [] };
    const quad = (mesh: MutableMesh, a: Vec3, b: Vec3, c: Vec3, d: Vec3) => {
      const n = mesh.positions.length;
      mesh.positions.push(a, b, c, d);
      mesh.indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
    };
    for (let i = 0; i < count; i++) {
      const a = arc.start + arc.sweep * i / count;
      const b = i === count - 1 ? arc.end : arc.start + arc.sweep * (i + 1) / count;
      quad(id === null && i % 2 === 0 ? stripe : top,
        point(inner, a, half), point(1, a, half), point(1, b, half), point(inner, b, half));
      quad(bottom, point(inner, b, -half), point(1, b, -half), point(1, a, -half), point(inner, a, -half));
      quad(walls, point(1, a, half), point(1, a, -half), point(1, b, -half), point(1, b, half));
      if (inner > 0) quad(walls, point(inner, b, half), point(inner, b, -half), point(inner, a, -half), point(inner, a, half));
    }
    if (arc.sweep < turn) {
      quad(walls, point(inner, arc.start, half), point(inner, arc.start, -half), point(1, arc.start, -half), point(1, arc.start, half));
      quad(walls, point(1, arc.end, half), point(1, arc.end, -half), point(inner, arc.end, -half), point(inner, arc.end, half));
    }
    meshes.push(top, bottom, walls);
    if (stripe.indices.length) meshes.push(stripe);
    if (id !== null) anchors.set(id, point((1 + inner) / 2, (arc.start + arc.end) / 2, half));
  }
  const indices = new Map(panel.rows.map((row, i) => [row.id, i]));
  for (const slice of panel.slices) {
    const id = slice.record.id;
    sector(slice, id, id === highlighted ? [.88, .53, .10] : palette[(indices.get(id) ?? 0) % palette.length]!);
  }
  if (panel.gap) sector(panel.gap, null, [.76, .80, .81]);
  return { meshes, anchors, bounds: { center: [0, 0, 0], radius: Math.hypot(1, half) },
    pose: { yaw: .18, pitch: .85 } };
}
