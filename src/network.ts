import { nonblank } from "./validation.js";
import { createGraph } from "./index.js";
import type { GraphData, GraphDiagnostic, GraphEdge, GraphNode, Result } from "./index.js";

export interface NetworkObservation {
  readonly id: string;
}

interface ObservedRecord {
  readonly observationId?: string;
  readonly evidenceKeys?: readonly string[];
}

export type NetworkNode = GraphNode & ObservedRecord & { readonly label: string } & (
  | { readonly role: "center"; readonly bandId?: never }
  | { readonly role: "peer"; readonly bandId: string }
  | { readonly role: "thread"; /** Omit to use the outer thread ring. */ readonly bandId?: string }
);

export type NetworkEdge = GraphEdge & ObservedRecord & {
  readonly role: "direct" | "activity" | "membership";
  readonly label: string;
};

export interface NetworkBand {
  readonly id: string;
  readonly label: string;
  /** Clockwise radians from the top; defaults to zero. */
  readonly rotationOffset?: number;
}

export interface NetworkOptions {
  readonly nodeRadius: number;
  readonly gap: number;
  readonly mode?: "radar" | "packed-rings";
}

export interface NetworkPoint {
  readonly x: number;
  readonly y: number;
}

export interface NetworkPlacement<N extends NetworkNode> extends NetworkPoint {
  readonly node: N;
}

export interface NetworkRoute<N extends NetworkNode, E extends NetworkEdge> {
  readonly edge: E;
  readonly source: NetworkPlacement<N>;
  readonly target: NetworkPlacement<N>;
  readonly control: NetworkPoint;
}

interface NetworkRing<N extends NetworkNode> {
  readonly radius: number;
  readonly members: readonly NetworkPlacement<N>[];
}

export interface NetworkLane<N extends NetworkNode> extends NetworkRing<N> {
  readonly slotCount: number;
}

interface PackedNetworkRing<N extends NetworkNode> extends NetworkRing<N> {
  readonly lanes: readonly NetworkLane<N>[];
}

export interface NetworkLayout<N extends NetworkNode, E extends NetworkEdge, O extends NetworkObservation> {
  readonly observation: O;
  readonly center: NetworkPlacement<N> | null;
  readonly bands: readonly (NetworkBand & NetworkRing<N>)[];
  /** The default outer ring contains only threads without an explicit band. */
  readonly threads: NetworkRing<N> | null;
  readonly nodes: readonly NetworkPlacement<N>[];
  readonly edges: readonly NetworkRoute<N, E>[];
  readonly nodeRadius: number;
  readonly bounds: { readonly minX: number; readonly minY: number; readonly maxX: number; readonly maxY: number };
  readonly incidentEdges: (id: string) => readonly NetworkRoute<N, E>[];
}

interface RadarNetworkLayout<N extends NetworkNode, E extends NetworkEdge, O extends NetworkObservation>
  extends NetworkLayout<N, E, O> {
  readonly mode?: never;
}

interface PackedNetworkLayout<N extends NetworkNode, E extends NetworkEdge, O extends NetworkObservation>
  extends NetworkLayout<N, E, O> {
  readonly mode: "packed-rings";
  readonly bands: readonly (NetworkBand & PackedNetworkRing<N>)[];
  readonly threads: PackedNetworkRing<N> | null;
}

export type NetworkLayoutResult<N extends NetworkNode, E extends NetworkEdge, O extends NetworkObservation> =
  RadarNetworkLayout<N, E, O> | PackedNetworkLayout<N, E, O>;

export interface NetworkDiagnostic {
  readonly code: "invalid-observation" | "stale-observation" | "invalid-band" | "invalid-center"
    | "invalid-role" | "invalid-endpoints" | "invalid-radius" | "invalid-gap" | "invalid-bounds"
    | "invalid-layout-mode" | "invalid-network-time";
  readonly id: string | null;
  readonly field: string;
  readonly message: string;
}

const byId = (a: { readonly id: string }, b: { readonly id: string }) =>
  a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

function laneCapacity(radius: number, spacing: number): number {
  const ratio = spacing / radius / 2;
  const capacity = Math.floor(Math.PI / Math.asin(ratio));
  const fits = (count: number) => Math.sin(Math.PI / count) >= ratio;
  return !fits(capacity) ? capacity - 1 : fits(capacity + 1) ? capacity + 1 : capacity;
}

/** Lay out one host-classified observation. Directed cycles are allowed; self-edges are not. */
export function layoutNetwork<N extends NetworkNode, E extends NetworkEdge, O extends NetworkObservation>(
  data: GraphData<N, E> & { readonly observation: O; readonly bands: readonly NetworkBand[] },
  options: NetworkOptions,
): Result<NetworkLayoutResult<N, E, O>, GraphDiagnostic | NetworkDiagnostic> {
  return layoutNetworkInSlots(data, options);
}

/** @internal The time view reserves the same slots in all its periods. */
export function layoutNetworkInSlots<N extends NetworkNode, E extends NetworkEdge, O extends NetworkObservation>(
  data: GraphData<N, E> & { readonly observation: O; readonly bands: readonly NetworkBand[] },
  { nodeRadius, gap, mode }: NetworkOptions,
  slots?: ReadonlyMap<string, readonly string[]>,
  peerBands?: Readonly<Record<string, string>>,
): Result<NetworkLayoutResult<N, E, O>, GraphDiagnostic | NetworkDiagnostic> {
  const graph = createGraph(data);
  if (!graph.ok) return graph;
  const diagnostics: NetworkDiagnostic[] = [];
  function issue(code: NetworkDiagnostic["code"], id: string | null, field: string, message: string) {
    diagnostics.push({ code, id, field, message });
  }

  if (!Number.isFinite(nodeRadius) || nodeRadius <= 0) {
    issue("invalid-radius", null, "nodeRadius", "Expected a finite positive node radius.");
  }
  if (!Number.isFinite(gap) || gap <= 0) {
    issue("invalid-gap", null, "gap", "Expected a finite positive gap.");
  }
  if (mode !== undefined && mode !== "radar" && mode !== "packed-rings") {
    issue("invalid-layout-mode", null, "mode", "Expected radar or packed-rings.");
  }
  const observationId = data.observation?.id;
  const hasObservation = nonblank(observationId);
  if (!hasObservation) {
    issue("invalid-observation", null, "observation.id", "Expected a nonblank observation ID.");
  }
  const bandMembers = new Map<string, N[]>();
  for (const [index, band] of data.bands.entries()) {
    if (!band || !nonblank(band.id) || bandMembers.has(band.id)) {
      issue("invalid-band", band?.id ?? null, `bands[${index}].id`, "Expected a unique nonblank band ID.");
      continue;
    }
    if (!nonblank(band.label)) {
      issue("invalid-band", band.id, `bands[${index}].label`, "Expected a nonblank band label.");
    }
    if (band.rotationOffset !== undefined && !Number.isFinite(band.rotationOffset)) {
      issue("invalid-band", band.id, `bands[${index}].rotationOffset`, "Expected a finite rotation offset in radians.");
    }
    bandMembers.set(band.id, []);
  }

  function validateObservation(record: ObservedRecord & { readonly id: string }, collection: string) {
    if (hasObservation && record.observationId !== undefined && record.observationId !== observationId) {
      issue("stale-observation", record.id, `${collection}.observationId`,
        `Expected observation ${JSON.stringify(observationId)}, received ${JSON.stringify(record.observationId)}.`);
    }
  }
  let centerNode: N | undefined;
  const threads: N[] = [];
  for (const node of [...graph.value.nodes].sort(byId)) {
    const { id, role } = node;
    const bandId = role === "peer" && peerBands && Object.hasOwn(peerBands, id) ? peerBands[id] : node.bandId;
    validateObservation(node, "nodes");
    if (role === "peer" || (role === "thread" && bandId !== undefined)) {
      if (typeof bandId !== "string") {
        issue("invalid-band", id, "bandId", "Expected a string band ID.");
        continue;
      }
      const band = bandMembers.get(bandId);
      if (band) band.push(node);
      else issue("invalid-band", id, "bandId", `No band has ID ${JSON.stringify(bandId)}.`);
    } else if (role === "thread") {
      threads.push(node);
    } else if (role === "center") {
      if (bandId !== undefined) {
        issue("invalid-band", id, "bandId", "The center cannot specify a band.");
      }
      if (centerNode) issue("invalid-center", id, "role", `Center ${JSON.stringify(centerNode.id)} already exists.`);
      else centerNode = node;
    } else {
      issue("invalid-role", id, "role", "Expected center, peer or thread.");
    }
  }
  if (!centerNode && graph.value.nodes.length) {
    issue("invalid-center", null, "role", "A nonempty network requires exactly one center.");
  }
  const edges = [...graph.value.edges].sort(byId);
  const parallel = new Map<string, number>();
  const pairKey = (edge: E) => edge.source < edge.target
    ? JSON.stringify([edge.source, edge.target]) : JSON.stringify([edge.target, edge.source]);
  for (const edge of edges) {
    validateObservation(edge, "edges");
    const source = graph.value.node(edge.source)?.role;
    const target = graph.value.node(edge.target)?.role;
    const sourcePerson = source === "center" || source === "peer";
    const targetPerson = target === "center" || target === "peer";
    const key = pairKey(edge);
    parallel.set(key, (parallel.get(key) ?? 0) + 1);
    if (edge.role !== "direct" && edge.role !== "activity" && edge.role !== "membership") {
      issue("invalid-role", edge.id, "role", "Expected direct, activity or membership.");
    } else if (edge.source === edge.target || (edge.role === "direct"
      ? !sourcePerson || !targetPerson
      : !((sourcePerson && target === "thread") || (source === "thread" && targetPerson)))) {
      issue("invalid-endpoints", edge.id, "source/target",
        `${edge.role} edge ${JSON.stringify(edge.source)} -> ${JSON.stringify(edge.target)} requires ${
          edge.role === "direct" ? "distinct center/peer nodes" : "one center/peer and one thread"}.`);
    }
  }
  if (diagnostics.length) return { ok: false, diagnostics };

  const spacing = 2 * nodeRadius + gap;
  // Leave numerical margin above the exact chord/ring separation.
  const pitch = spacing * (1 + 1e-9);
  const positions = new Map<string, NetworkPlacement<N>>();
  const center = centerNode ? Object.freeze({ node: centerNode, x: 0, y: 0 }) : null;
  if (center) positions.set(center.node.id, center);
  let radius = 0;
  function ring(cohort: readonly N[], rotationOffset = 0, reserved?: readonly string[]) {
    const count = reserved?.length ?? cohort.length;
    radius = Math.max(radius + pitch, count > 1 ? pitch / (2 * Math.sin(Math.PI / count)) : 0);
    const startAngle = rotationOffset % (2 * Math.PI);
    const members = cohort.map((node, index) => {
      const angle = startAngle + 2 * Math.PI * (reserved?.indexOf(node.id) ?? index) / count;
      const placement = Object.freeze({ node, x: radius * Math.sin(angle), y: -radius * Math.cos(angle) });
      positions.set(node.id, placement);
      return placement;
    });
    return { radius, members: Object.freeze(members) };
  }
  const padding = gap / 4;
  const withinBand = pitch - padding;
  let invalidPackedBounds = false;
  function packedRing(cohort: readonly N[], rotationOffset = 0, reserved?: readonly string[]): PackedNetworkRing<N> {
    const nextRadius = radius === 0 ? pitch : radius + (pitch + padding);
    if (radius !== 0 && nextRadius <= radius + withinBand) invalidPackedBounds = true;
    radius = nextRadius;
    const bySlot = reserved && new Map(cohort.map((node) => [node.id, node]));
    const count = reserved?.length ?? cohort.length;
    const lanes: NetworkLane<N>[] = [];
    const startAngle = rotationOffset % (2 * Math.PI);
    let start = 0;
    do {
      if (!Number.isFinite(radius) || invalidPackedBounds) break;
      const slotCount = Math.min(count - start, laneCapacity(radius, spacing));
      const phase = (lanes.length % 2) / 2;
      const members: NetworkPlacement<N>[] = [];
      for (let i = 0; i < slotCount; i++) {
        const node = reserved ? bySlot!.get(reserved[start + i]!) : cohort[start + i];
        if (!node) continue;
        const angle = startAngle + 2 * Math.PI * (i + phase) / slotCount;
        const placement = Object.freeze({ node, x: radius * Math.sin(angle), y: -radius * Math.cos(angle) });
        positions.set(node.id, placement);
        members.push(placement);
      }
      lanes.push(Object.freeze({ radius, slotCount, members: Object.freeze(members) }));
      start += slotCount;
      if (start < count) {
        const next = radius + withinBand;
        if (next - radius <= 2 * nodeRadius) invalidPackedBounds = true;
        radius = next;
      }
    } while (start < count);
    return { radius, lanes: Object.freeze(lanes), members: Object.freeze(lanes.flatMap(({ members }) => members)) };
  }

  const buildBands = <R extends NetworkRing<N>>(place: (cohort: readonly N[], offset?: number, reserved?: readonly string[]) => R) =>
    Object.freeze(data.bands.map(({ id, label, rotationOffset }) => Object.freeze({
      id, label, ...(rotationOffset === undefined ? {} : { rotationOffset }),
      ...place(bandMembers.get(id)!, rotationOffset, slots?.get(id)),
    })));
  const geometry = mode === "packed-rings" ? {
    mode, bands: buildBands(packedRing), threads: threads.length ? Object.freeze(packedRing(threads)) : null,
  } : {
    bands: buildBands(ring), threads: threads.length ? Object.freeze(ring(threads)) : null,
  };
  const extent = mode === "packed-rings" ? radius + nodeRadius + padding : radius + pitch + nodeRadius;
  if (!Number.isFinite(2 * extent) || spacing < Number.MIN_VALUE / Number.EPSILON ||
      (mode === "packed-rings" && (!Number.isFinite(pitch) || invalidPackedBounds))) {
    issue("invalid-bounds", null, "bounds", "Network dimensions are outside the supported finite geometry range.");
    return { ok: false, diagnostics };
  }
  const routesByNode = new Map([...positions.keys()].map((id) => [id, Array<NetworkRoute<N, E>>()]));
  const seen = new Map<string, number>();
  const routes = edges.map((edge) => {
    // Validation guarantees that both endpoints have placements.
    const source = positions.get(edge.source)!;
    const target = positions.get(edge.target)!;
    const [a, b] = edge.source < edge.target ? [source, target] : [target, source];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy);
    const key = pairKey(edge);
    const index = seen.get(key) ?? 0;
    seen.set(key, index + 1);
    const count = parallel.get(key)!;
    const offset = count === 1 ? 0 : (2 * index / (count - 1) - 1) * nodeRadius;
    const route = Object.freeze({
      edge, source, target,
      control: Object.freeze({ x: a.x + dx / 2 - dy / length * offset, y: a.y + dy / 2 + dx / length * offset }),
    });
    routesByNode.get(edge.source)!.push(route);
    routesByNode.get(edge.target)!.push(route);
    return route;
  });
  for (const incident of routesByNode.values()) Object.freeze(incident);
  const empty = Object.freeze([]);
  return { ok: true, value: Object.freeze({
    observation: data.observation, center, ...geometry,
    nodes: Object.freeze([...positions.values()]), edges: Object.freeze(routes), nodeRadius,
    bounds: Object.freeze({ minX: -extent, minY: -extent, maxX: extent, maxY: extent }),
    incidentEdges: (id: string) => routesByNode.get(id) ?? empty,
  }) };
}
