import { createGraph, validateLineage } from "./index.js";
import type { GraphData, GraphDiagnostic, GraphEdge, GraphNode, Result } from "./index.js";

export interface LineageNode extends GraphNode {
  readonly label: string;
  readonly laneId: string;
  readonly ordinal?: number;
  readonly activeToday?: boolean;
  readonly aggregate?: { readonly memberIds: readonly string[] };
}

export type LineageEdge = GraphEdge & { readonly label: string } & (
  | { readonly role: "split"; readonly hiddenHops?: never }
  | { readonly role: "collapsed-ancestry"; readonly hiddenHops: number }
);

export interface LineageLane {
  readonly id: string;
  readonly label: string;
}

export interface LineageData<N extends LineageNode, E extends LineageEdge> extends GraphData<N, E> {
  readonly lanes: readonly LineageLane[];
  readonly scope?: string;
}

export interface LineageOptions {
  readonly cardWidth?: number;
  readonly cardHeight?: number;
  readonly columnGap?: number;
  readonly laneGap?: number;
  readonly channelGap?: number;
}

export interface LineagePoint { readonly x: number; readonly y: number }

export interface LineageCard<N extends LineageNode> extends LineagePoint {
  readonly node: N;
  readonly rank: number;
  readonly width: number;
  readonly height: number;
  readonly memberCount: number | null;
}

export interface LineageRoute<N extends LineageNode, E extends LineageEdge> {
  readonly edge: E;
  readonly source: LineageCard<N>;
  readonly target: LineageCard<N>;
  readonly points: readonly LineagePoint[];
  readonly path: string;
}

export interface LineageLayout<N extends LineageNode, E extends LineageEdge> {
  readonly nodes: readonly LineageCard<N>[];
  readonly lanes: readonly (LineageLane & { readonly y: number; readonly height: number })[];
  readonly edges: readonly LineageRoute<N, E>[];
  readonly bounds: { readonly width: number; readonly height: number };
}

export interface LineageDiagnostic {
  readonly code: "invalid-lane" | "invalid-label" | "invalid-ordinal" | "invalid-aggregate"
    | "invalid-edge" | "invalid-dimensions" | "invalid-bounds";
  readonly id: string | null;
  readonly field: string;
  readonly message: string;
}

export type LineageProblem = GraphDiagnostic | LineageDiagnostic;
const nonblank = (value: string) => typeof value === "string" && value.trim().length > 0;

/** Ordinal spacing, not elapsed time. Ties and unspecified ordinals retain input order. */
export function layoutLineage<N extends LineageNode, E extends LineageEdge>(
  data: LineageData<N, E>, options: LineageOptions = {},
): Result<LineageLayout<N, E>, LineageProblem> {
  const graph = createGraph(data);
  if (!graph.ok) return graph;
  const dag = validateLineage(graph.value, () => true);
  const diagnostics: LineageProblem[] = dag.ok ? [] : [...dag.diagnostics];
  const issue = (code: LineageDiagnostic["code"], id: string | null, field: string, message: string) =>
    diagnostics.push({ code, id, field, message });
  const dimensions = {
    cardWidth: options.cardWidth ?? 184, cardHeight: options.cardHeight ?? 104,
    columnGap: options.columnGap ?? 40, laneGap: options.laneGap ?? 32,
    channelGap: options.channelGap ?? 14,
  };
  for (const [field, value] of Object.entries(dimensions)) {
    if (!Number.isFinite(value) || value < 1) {
      issue("invalid-dimensions", null, field, "Expected a finite dimension of at least one layout unit.");
    }
  }
  const laneIndices = new Map<string, number>();
  data.lanes.forEach((lane, index) => {
    if (!nonblank(lane.id) || laneIndices.has(lane.id) || !nonblank(lane.label)) {
      issue("invalid-lane", lane.id, `lanes[${index}]`, "Expected a unique nonblank lane ID and label.");
    } else laneIndices.set(lane.id, index);
  });
  for (const node of data.nodes) {
    if (!nonblank(node.label)) issue("invalid-label", node.id, "label", "Expected a nonblank card label.");
    if (!laneIndices.has(node.laneId)) issue("invalid-lane", node.id, "laneId", `No lane has ID ${JSON.stringify(node.laneId)}.`);
    if (node.ordinal !== undefined && !Number.isFinite(node.ordinal)) {
      issue("invalid-ordinal", node.id, "ordinal", "Expected a finite ordinal or no ordinal.");
    }
    if (node.aggregate) {
      const members = node.aggregate.memberIds;
      if (!members.length || new Set(members).size !== members.length ||
          members.some((id) => !nonblank(id) || id === node.id)) {
        issue("invalid-aggregate", node.id, "aggregate.memberIds", "Expected unique nonblank member IDs, excluding the aggregate itself.");
      }
    }
  }
  for (const edge of data.edges) {
    if (!nonblank(edge.label)) issue("invalid-label", edge.id, "label", "Expected a nonblank relationship label.");
    if ((edge.role !== "split" && edge.role !== "collapsed-ancestry") ||
        (edge.role === "collapsed-ancestry" ? !Number.isSafeInteger(edge.hiddenHops) || edge.hiddenHops < 1
          : edge.hiddenHops !== undefined)) {
      issue("invalid-edge", edge.id, "role/hiddenHops", "Expected split, or collapsed-ancestry with a positive safe integer hidden-hop count.");
    }
  }
  if (diagnostics.length) return { ok: false, diagnostics };

  const { cardWidth, cardHeight, columnGap, laneGap, channelGap } = dimensions;
  const padding = 24;
  const laneHeader = 28;
  const laneHeight = laneHeader + cardHeight + laneGap;
  const ordered = data.nodes.map((node, index) => ({ node, index })).sort((a, b) => {
    const x = a.node.ordinal, y = b.node.ordinal;
    return x === y ? a.index - b.index : x === undefined ? 1 : y === undefined ? -1 : x < y ? -1 : 1;
  });
  const cards = ordered.map(({ node }, rank): LineageCard<N> => Object.freeze({
    node, rank, x: padding + columnGap + rank * (cardWidth + columnGap),
    y: padding + laneIndices.get(node.laneId)! * laneHeight + laneHeader,
    width: cardWidth, height: cardHeight, memberCount: node.aggregate?.memberIds.length ?? null,
  }));
  const positions = new Map(cards.map((card) => [card.node.id, card]));
  const channelStart = padding + data.lanes.length * laneHeight;
  const width = 2 * padding + columnGap + cards.length * (cardWidth + columnGap);
  const height = channelStart + (data.edges.length + 1) * channelGap + padding;
  if (!Number.isFinite(width) || !Number.isFinite(height) ||
      Math.max(width, height) > Number.MAX_SAFE_INTEGER) {
    return { ok: false, diagnostics: [{
      code: "invalid-bounds", id: null, field: "bounds", message: "Lineage exceeds the supported finite geometry range.",
    }] };
  }
  const edges = [...data.edges].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0).map((edge, index) => {
    const source = positions.get(edge.source)!, target = positions.get(edge.target)!;
    const channelY = channelStart + (index + 1) * channelGap;
    // Both vertical legs stay in column gutters; horizontal travel is below every lane.
    const points = [
      { x: source.x + cardWidth, y: source.y + cardHeight / 2 },
      { x: source.x + cardWidth + columnGap / 3, y: source.y + cardHeight / 2 },
      { x: source.x + cardWidth + columnGap / 3, y: channelY },
      { x: target.x - columnGap / 3, y: channelY },
      { x: target.x - columnGap / 3, y: target.y + cardHeight / 2 },
      { x: target.x, y: target.y + cardHeight / 2 },
    ].map((point) => Object.freeze(point));
    return Object.freeze({
      edge, source, target, points: Object.freeze(points),
      path: points.map((point, i) => `${i ? "L" : "M"}${point.x},${point.y}`).join(" "),
    });
  });
  return { ok: true, value: Object.freeze({
    nodes: Object.freeze(cards), edges: Object.freeze(edges),
    lanes: Object.freeze(data.lanes.map((lane, index) => Object.freeze({
      ...lane, y: padding + index * laneHeight, height: laneHeight,
    }))),
    bounds: Object.freeze({ width, height }),
  }) };
}
