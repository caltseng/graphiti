import type { Result } from "./validation.js";

export type { Result } from "./validation.js";
export type { ChartCitation } from "./chart-citations.js";
export { MotionOptionsError } from "./motion.js";
export type { MotionCapability, MotionDiagnostic, MotionHandle, MotionLevel, MotionOption, MotionOptions } from "./motion.js";
export type { StoryDiagnostic, StoryHandle, StoryOptions, StoryStep } from "./story.js";

export interface GraphNode<Kind extends string = string, Metadata = unknown> {
  readonly id: string;
  readonly kind: Kind;
  readonly metadata?: Metadata;
}

export interface GraphEdge<Kind extends string = string, Metadata = unknown>
  extends GraphNode<Kind, Metadata> {
  readonly source: string;
  readonly target: string;
}

export interface GraphData<N extends GraphNode, E extends GraphEdge> {
  readonly nodes: readonly N[];
  readonly edges: readonly E[];
}

export interface GraphSnapshot<N extends GraphNode, E extends GraphEdge>
  extends GraphData<N, E> {
  readonly node: (id: string) => N | undefined;
  readonly edge: (id: string) => E | undefined;
}

export interface GraphDiagnostic {
  readonly code: "missing-record" | "invalid-id" | "invalid-kind" | "duplicate-id" | "dangling-endpoint" | "structural-cycle";
  readonly collection: "nodes" | "edges";
  readonly index: number;
  readonly id: string | null;
  readonly field: "record" | "id" | "kind" | "source" | "target";
  readonly message: string;
}

function indexRecords<T extends GraphNode>(
  records: readonly T[],
  collection: GraphDiagnostic["collection"],
  diagnostics: GraphDiagnostic[],
): Map<string, T> {
  const index = new Map<string, T>();
  const firstIndices = new Map<string, number>();
  for (const [position, record] of records.entries()) {
    if (record === undefined) {
      diagnostics.push({
        code: "missing-record", collection, index: position, id: null, field: "record",
        message: `Missing record at ${collection}[${position}].`,
      });
      continue;
    }
    const { id, kind } = record;
    const location = { collection, index: position, id };
    if (typeof id !== "string" || !id.trim()) {
      diagnostics.push({ ...location, code: "invalid-id", field: "id", message: "Expected a nonblank string ID." });
    } else {
      const first = firstIndices.get(id);
      if (first === undefined) {
        firstIndices.set(id, position);
        index.set(id, record);
      } else {
        diagnostics.push({
          ...location, code: "duplicate-id", field: "id",
          message: `ID ${JSON.stringify(id)} already appears at ${collection}[${first}].`,
        });
      }
    }
    if (typeof kind !== "string" || !kind.trim()) {
      diagnostics.push({ ...location, code: "invalid-kind", field: "kind", message: "Expected a nonblank string kind." });
    }
  }
  return index;
}

/** Validate a whole replacement before the caller swaps snapshots. */
export function createGraph<N extends GraphNode, E extends GraphEdge>(
  data: GraphData<N, E>,
): Result<GraphSnapshot<N, E>, GraphDiagnostic> {
  const diagnostics: GraphDiagnostic[] = [];
  const nodes = indexRecords(data.nodes, "nodes", diagnostics);
  const edges = indexRecords(data.edges, "edges", diagnostics);
  data.edges.forEach((edge, index) => {
    if (edge === undefined) return; // Already diagnosed by indexRecords.
    for (const field of ["source", "target"] as const) {
      if (!nodes.has(edge[field])) {
        diagnostics.push({
          code: "dangling-endpoint", collection: "edges", index, id: edge.id, field,
          message: `No node has ID ${JSON.stringify(edge[field])}.`,
        });
      }
    }
  });
  if (diagnostics.length) return { ok: false, diagnostics };
  return {
    ok: true,
    value: Object.freeze({
      nodes: Object.freeze([...data.nodes]),
      edges: Object.freeze([...data.edges]),
      node: (id: string) => nodes.get(id),
      edge: (id: string) => edges.get(id),
    }),
  };
}

/** Opt-in DAG validation for explicitly designated structural edges. */
export function validateLineage<N extends GraphNode, E extends GraphEdge>(
  graph: GraphSnapshot<N, E>,
  isStructural: (edge: E) => boolean,
): Result<GraphSnapshot<N, E>, GraphDiagnostic> {
  const outgoing = new Map<string, { edge: E; index: number }[]>();
  graph.edges.forEach((edge, index) => {
    if (!isStructural(edge)) return;
    const entry = { edge, index };
    const list = outgoing.get(edge.source);
    if (list) list.push(entry);
    else outgoing.set(edge.source, [entry]);
  });

  const diagnostics: GraphDiagnostic[] = [];
  const state = new Map<string, "visiting" | "done">();
  const frame = (id: string) => ({ id, next: (outgoing.get(id) ?? []).values() });
  for (const { id } of graph.nodes) {
    if (state.has(id)) continue;
    state.set(id, "visiting");
    const stack = [frame(id)];
    // Keep an explicit stack so a long valid lineage cannot overflow the call stack.
    for (let current = stack.at(-1); current; current = stack.at(-1)) {
      const next = current.next.next();
      if (next.done) {
        state.set(current.id, "done");
        stack.pop();
        continue;
      }
      const { edge, index } = next.value;
      const target = state.get(edge.target);
      if (target === "visiting") {
        diagnostics.push({
          code: "structural-cycle", collection: "edges", index, id: edge.id, field: "target",
          message: `Structural edge from ${JSON.stringify(edge.source)} to ${JSON.stringify(edge.target)} closes a cycle.`,
        });
      } else if (target === undefined) {
        state.set(edge.target, "visiting");
        stack.push(frame(edge.target));
      }
    }
  }
  return diagnostics.length ? { ok: false, diagnostics } : { ok: true, value: graph };
}
