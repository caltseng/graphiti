import type { Result } from "./index.js";
import type { NetworkDiagnostic, NetworkEdge, NetworkLayout, NetworkNode, NetworkObservation } from "./network.js";
import type { Bounds, Pose, Vec3 } from "./spatial-camera.js";
import type { Mesh } from "./spatial-renderer.js";

type Layout = NetworkLayout<NetworkNode, NetworkEdge, NetworkObservation>;
export type NetworkIdentity = { readonly kind: "node" | "edge"; readonly id: string };
export const networkKey = ({ kind, id }: NetworkIdentity) => JSON.stringify([kind, id]);

export interface NetworkScene {
  readonly bounds: Bounds;
  readonly pose: Pose;
  readonly background: Vec3;
  readonly meshes: readonly Mesh[];
  readonly anchors: ReadonlyMap<string, Vec3>;
  readonly nodeRadius: number;
  readonly center: string | undefined;
}

const pose = { yaw: -0.32, pitch: 0.91 };
const background: Vec3 = [0.037, 0.081, 0.13];
const ringColor: Vec3 = [0.25, 0.39, 0.49];
const selectionColor: Vec3 = [1, 0.78, 0.32];
const nodeColors: Record<NetworkNode["role"], Vec3> = {
  center: [0.42, 0.86, 0.73], peer: [0.48, 0.76, 0.96], thread: [0.94, 0.67, 0.91],
};
const edgeColors: Record<NetworkEdge["role"], Vec3> = {
  direct: [0.34, 0.57, 0.69], activity: [0.66, 0.57, 0.84], membership: [0.89, 0.58, 0.47],
};
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const times = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const unit = (a: Vec3) => times(a, 1 / Math.hypot(...a));
const cross = (a: Vec3, b: Vec3): Vec3 =>
  [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mix = (a: Vec3, b: Vec3, t: number) => add(times(a, 1 - t), times(b, t));

function solid(id: string, at: Vec3, r: number, role: NetworkNode["role"]): Mesh[] {
  const points: Vec3[] = [];
  const triangles: number[] = [];
  if (role === "center") {
    const half = r / Math.SQRT2;
    points.push([-half, -half, -half], [half, -half, -half], [half, -half, half], [-half, -half, half],
      [-half, half, -half], [half, half, -half], [half, half, half], [-half, half, half]);
    triangles.push(0, 1, 2, 0, 2, 3, 4, 7, 6, 4, 6, 5);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      triangles.push(i, i + 4, j + 4, i, j + 4, j);
    }
  } else {
    const sides = role === "peer" ? 10 : 4;
    const latitudes = role === "peer" ? [-Math.PI / 4, 0, Math.PI / 4] : [0];
    for (const angle of latitudes) {
      for (let i = 0; i < sides; i++) {
        const turn = i * 2 * Math.PI / sides;
        points.push([r * Math.sin(turn) * Math.cos(angle), r * Math.sin(angle), r * Math.cos(turn) * Math.cos(angle)]);
      }
    }
    const bottom = points.length;
    points.push([0, -r, 0], [0, r, 0]);
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      triangles.push(bottom, i, j, bottom + 1, bottom - sides + j, bottom - sides + i);
      for (let row = 0; row < bottom - sides; row += sides) {
        triangles.push(row + i, row + sides + i, row + sides + j, row + i, row + sides + j, row + j);
      }
    }
  }
  const faces: number[][] = [[], [], []];
  for (let i = 0; i < triangles.length; i += 3) {
    const a = points[triangles[i]!]!, b = points[triangles[i + 1]!]!, c = points[triangles[i + 2]!]!;
    const normal = cross(sub(b, a), sub(c, a));
    const middle = add(add(a, b), c);
    const outward = normal[0] * middle[0] + normal[1] * middle[1] + normal[2] * middle[2] < 0 ? -1 : 1;
    const [x, y, z] = unit(times(normal, outward));
    const light = -0.3 * x + 0.8 * y - 0.5 * z;
    faces[light > 0.4 ? 2 : light < -0.15 ? 0 : 1]!.push(...triangles.slice(i, i + 3));
  }
  const positions = points.map((point) => add(at, point));
  return faces.flatMap((indices, i) => indices.length
    ? [{ id, indices, positions, color: times(nodeColors[role], [0.49, 0.74, 1][i]!) }] : []);
}

function ring(r: number, width: number, dashed: boolean): Mesh {
  const positions: Vec3[] = [], indices: number[] = [];
  for (let i = 0; i < 96; i++) {
    if (dashed && i % 4 >= 2) continue;
    for (const end of [i, i + 1]) {
      const angle = end * Math.PI / 48;
      for (const radius of [r - width, r + width]) {
        positions.push([Math.sin(angle) * radius, 0, Math.cos(angle) * radius]);
      }
    }
    const j = positions.length - 4;
    indices.push(j, j + 1, j + 2, j + 2, j + 1, j + 3);
  }
  return { id: null, positions, indices, color: ringColor };
}

function tube(positions: Vec3[], indices: number[], from: Vec3, to: Vec3, start: number, end: number) {
  const direction = unit(sub(to, from));
  const side = unit(cross([0, 1, 0], direction));
  const up = cross(direction, side);
  const base = positions.length;
  for (const [point, width] of [[from, start], [to, end]] as const) {
    for (const axis of [side, up, times(side, -1), times(up, -1)]) {
      positions.push(add(point, times(axis, width)));
    }
  }
  for (let i = 0; i < 4; i++) {
    const a = base + i, b = base + (i + 1) % 4;
    indices.push(a, b, a + 4, b, b + 4, a + 4);
  }
}

function relationship(id: string, from: Vec3, control: Vec3, to: Vec3, r: number, role: NetworkEdge["role"]) {
  const start = add(from, times(unit(sub(control, from)), r * 0.87));
  const tip = add(to, times(unit(sub(control, to)), r * 1.05));
  const at = (t: number) => mix(mix(start, control, t), mix(control, tip, t), t);
  const end = 1 - Math.min(0.27, r * 0.86 / Math.hypot(...sub(tip, start)));
  const positions: Vec3[] = [], indices: number[] = [];
  const steps = role === "direct" ? 16 : Math.max(4, Math.min(36, Math.ceil(Math.hypot(...sub(to, from)) / r)));
  const duty = role === "direct" ? 1 : role === "activity" ? 0.61 : 0.19;
  for (let i = 0; i < steps; i++) {
    const a = at(end * i / steps), b = at(end * (i + duty) / steps);
    tube(positions, indices, a, b, r * 0.14, r * 0.14);
  }
  tube(positions, indices, at(end), tip, r * 0.47, 0);
  return { mesh: { id, positions, indices, color: edgeColors[role] },
    anchor: at(end * (Math.floor(steps / 2) + duty / 2) / steps) };
}

export function buildNetworkScene(layout: Layout): Result<NetworkScene, NetworkDiagnostic> {
  const extent = layout.bounds.maxX;
  const r = layout.nodeRadius / extent * 100;
  const rejected = (id: string | null, message: string) => ({
    ok: false as const, diagnostics: [{ code: "invalid-bounds" as const, id, field: "spatialGeometry", message }],
  });
  if (!Number.isFinite(r) || r < 0.0001) {
    return rejected(null, "Node radius is too small relative to the 3D network extent. Use the 2D network.");
  }
  const meshes: Mesh[] = [];
  const anchors = new Map<string, Vec3>();
  let elements = 0, radius = 1;
  function include(mesh: Mesh) {
    elements += mesh.indices.length;
    if (elements > 300_000) return false;
    for (const point of mesh.positions) radius = Math.max(radius, Math.hypot(...point));
    meshes.push(mesh);
    return true;
  }
  const overBudget = (id: string | null) =>
    rejected(id, "3D network exceeds its mesh budget. Use the 2D network for the full observation.");
  for (const { radius: distance } of layout.bands) {
    if (!include(ring(distance / extent * 100, r * 0.095, false))) return overBudget(null);
  }
  if (layout.threads && !include(ring(layout.threads.radius / extent * 100, r * 0.095, true))) {
    return overBudget(null);
  }
  for (const [i, { node, x, y }] of layout.nodes.entries()) {
    const id = networkKey({ kind: "node", id: node.id });
    // Elevation is a decorative stagger, not an observation value or a band rank.
    const at: Vec3 = [x / extent * 100, r * (1.6 + 0.95 * (i % 3)), y / extent * 100];
    anchors.set(id, at);
    for (const mesh of solid(id, at, r, node.role)) if (!include(mesh)) return overBudget(node.id);
  }
  for (const { edge, control } of layout.edges) {
    const from = anchors.get(networkKey({ kind: "node", id: edge.source }))!;
    const to = anchors.get(networkKey({ kind: "node", id: edge.target }))!;
    const above: Vec3 = [control.x / extent * 100, (from[1] + to[1]) / 2 + 1.55 * r, control.y / extent * 100];
    const id = networkKey({ kind: "edge", id: edge.id });
    const { mesh, anchor } = relationship(id, from, above, to, r, edge.role);
    if (!include(mesh)) return overBudget(edge.id);
    anchors.set(id, anchor);
  }
  return { ok: true, value: {
    bounds: { center: [0, 0, 0], radius: radius * 1.04 }, pose, background, meshes, anchors, nodeRadius: r,
    center: layout.center ? networkKey({ kind: "node", id: layout.center.node.id }) : undefined,
  } };
}

export function emphasizeNetwork(scene: NetworkScene, key: string) {
  return key ? { ...scene, meshes: scene.meshes.map((mesh) => mesh.id === key
    ? { ...mesh, color: mix(mesh.color, selectionColor, 0.76) } : mesh) } : scene;
}
