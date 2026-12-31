import { createGraph, validateLineage } from "./index.js";
import type { GraphData, GraphDiagnostic, GraphEdge, GraphNode, GraphSnapshot, Result } from "./index.js";
import { normalizeTemporal } from "./temporal.js";
import type { NormalizedPlacement, TemporalDiagnostic, TemporalPlacement, TemporalRecord } from "./temporal.js";
import { glyphFor } from "./timeline-glyph.js";
import { clusterNamer } from "./timeline-names.js";
import { clampDomain, fitDomain, revealDomain, timeScale } from "./timeline-viewport.js";
import type { TimeDomain, TimelineOrientation, TimelineView } from "./timeline-viewport.js";

export * from "./timeline-viewport.js";
export { calendarTicks, formatCalendarDay, formatCalendarRange, formatYear, snapCalendarDay } from "./timeline-calendar.js";
export type { CalendarTick, CalendarTicks, CalendarUnit } from "./timeline-calendar.js";

export interface TimelineOptions<N, E> {
  readonly placementOf: (node: N) => TemporalPlacement | undefined;
  readonly edgePlacementOf?: (edge: E) => TemporalPlacement | undefined;
  readonly isStructural: (edge: E) => boolean;
  readonly lanes?: { readonly order: readonly string[]; readonly of: (node: N) => string };
}

export interface TimelineNode<N> extends TemporalRecord<N> {
  readonly lane: string;
  readonly bounds: TimeDomain | null;
}

export interface TimelineEdge<E> extends TemporalRecord<E> {
  readonly structural: boolean;
}

export interface Timeline<N extends GraphNode, E extends GraphEdge> {
  readonly graph: GraphSnapshot<N, E>;
  readonly nodes: readonly TimelineNode<N>[];
  readonly edges: readonly TimelineEdge<E>[];
  readonly lanes: readonly string[];
  readonly extent: TimeDomain | null;
}

export type TimelineDiagnostic = GraphDiagnostic |
  (TemporalDiagnostic & { readonly collection: "nodes" | "edges" }) |
  { readonly code: "invalid-lane"; readonly id: string; readonly message: string };

const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;

function boundsOf(placement: NormalizedPlacement): TimeDomain | null {
  switch (placement.kind) {
    case "unplaced": return null;
    case "point": return { start: placement.date.firstDay, end: placement.date.afterLastDay };
    case "uncertain": return { start: placement.window.firstDay, end: placement.window.afterLastDay };
    case "interval": return {
      start: placement.start.firstDay,
      end: Math.max(placement.start.afterLastDay,
        placement.end.kind === "known" ? placement.end.date.afterLastDay : placement.start.afterLastDay),
    };
  }
}

function enclosing(bounds: Iterable<TimeDomain>): TimeDomain | null {
  let start = Infinity;
  let end = -Infinity;
  for (const bound of bounds) {
    start = Math.min(start, bound.start);
    end = Math.max(end, bound.end);
  }
  return start < end ? { start, end } : null;
}

function branchLanes<N extends GraphNode, E extends GraphEdge>(
  nodes: readonly TemporalRecord<N>[], edges: readonly TimelineEdge<E>[],
) {
  const ordered = nodes.map(({ record, placement }) => ({
    id: record.id, start: boundsOf(placement)?.start ?? Infinity,
  })).sort((a, b) => a.start - b.start || compare(a.id, b.id));
  const rank = new Map(ordered.map(({ id }, index) => [id, index] as const));
  const parents = new Map<string, Set<string>>();
  const children = new Map<string, Set<string>>();
  const add = (map: Map<string, Set<string>>, from: string, to: string) => {
    const entries = map.get(from);
    if (entries) entries.add(to);
    else map.set(from, new Set([to]));
  };
  for (const { record, structural } of edges) {
    if (!structural) continue;
    add(parents, record.target, record.source);
    add(children, record.source, record.target);
  }
  const orderIds = (ids: Iterable<string>) => [...ids].sort((a, b) => (rank.get(a) ?? 0) - (rank.get(b) ?? 0));
  const lanes: string[] = [];
  const assignments = new Map<string, string>();
  const remaining = new Map([...parents].map(([id, entries]) => [id, entries.size] as const));
  const firstChild = new Map([...children].map(([id, entries]) => [id, orderIds(entries)[0]] as const));
  const ready = ordered.filter(({ id }) => !parents.has(id)).map(({ id }) => id);
  for (const id of ready) {
    const predecessors = orderIds(parents.get(id) ?? []);
    const continuation = predecessors.find((parent) => firstChild.get(parent) === id);
    const inherited = continuation === undefined ? undefined : assignments.get(continuation);
    if (inherited === undefined) lanes.push(id);
    assignments.set(id, inherited ?? id);
    for (const child of orderIds(children.get(id) ?? [])) {
      const count = (remaining.get(child) ?? 0) - 1;
      remaining.set(child, count);
      if (count === 0) ready.push(child);
    }
  }
  return { lanes, assignments };
}

export function createTimeline<N extends GraphNode, E extends GraphEdge>(
  data: GraphData<N, E>, options: TimelineOptions<N, E>,
): Result<Timeline<N, E>, TimelineDiagnostic> {
  const graph = createGraph(data);
  if (!graph.ok) return graph;
  const structural = new Set(graph.value.edges.filter(options.isStructural).map(({ id }) => id));
  const lineage = validateLineage(graph.value, ({ id }) => structural.has(id));
  if (!lineage.ok) return lineage;
  const nodes = normalizeTemporal(graph.value.nodes, options.placementOf);
  if (!nodes.ok) return { ok: false, diagnostics: nodes.diagnostics.map((d) => ({ ...d, collection: "nodes" })) };
  const edges = normalizeTemporal(graph.value.edges, options.edgePlacementOf ?? (() => undefined));
  if (!edges.ok) return { ok: false, diagnostics: edges.diagnostics.map((d) => ({ ...d, collection: "edges" })) };
  const timelineEdges = edges.value.map((entry) => ({ ...entry, structural: structural.has(entry.record.id) }));
  let lanes: readonly string[];
  let assignments: Map<string, string>;
  if (options.lanes) {
    lanes = [...options.lanes.order];
    const allowed = new Set<string>();
    for (const id of lanes) {
      if (!id.trim() || allowed.has(id)) {
        return { ok: false, diagnostics: [{ code: "invalid-lane", id, message: "Lane order requires unique, nonblank IDs." }] };
      }
      allowed.add(id);
    }
    assignments = new Map();
    for (const { record } of nodes.value) {
      const lane = options.lanes.of(record);
      if (!allowed.has(lane)) {
        return { ok: false, diagnostics: [{ code: "invalid-lane", id: record.id, message: `Unknown lane ${JSON.stringify(lane)}.` }] };
      }
      assignments.set(record.id, lane);
    }
  } else {
    ({ lanes, assignments } = branchLanes(nodes.value, timelineEdges));
  }
  const timelineNodes = nodes.value.map((entry) => ({
    ...entry, lane: assignments.get(entry.record.id) ?? entry.record.id, bounds: boundsOf(entry.placement),
  }));
  return {
    ok: true, value: {
      graph: graph.value, nodes: timelineNodes, edges: timelineEdges, lanes,
      extent: enclosing([
        ...timelineNodes.flatMap(({ bounds }) => bounds ? [bounds] : []),
        ...timelineEdges.flatMap(({ placement }) => {
          const bounds = boundsOf(placement);
          return bounds ? [bounds] : [];
        }),
      ]),
    },
  };
}

export function resetTimelineView<N extends GraphNode, E extends GraphEdge>(
  timeline: Timeline<N, E>, emptyDomain: TimeDomain, orientation: TimelineOrientation = "horizontal",
): TimelineView {
  return { version: 1, orientation, domain: fitDomain(timeline.extent ?? emptyDomain), selection: null };
}

export function updateTimelineView<N extends GraphNode, E extends GraphEdge>(
  view: TimelineView, replacement: Timeline<N, E>, minSpan = 1,
) {
  const { selection, focusedLane, ...camera } = view;
  const selectionInvalidated = selection !== null && !(selection.kind === "node"
    ? replacement.graph.node(selection.id)
    : replacement.graph.edge(selection.id));
  const change = clampDomain(view.domain, replacement.extent ?? view.domain, minSpan);
  return {
    view: { ...camera, domain: change.domain, selection: selectionInvalidated ? null : selection,
      ...(focusedLane !== undefined && replacement.lanes.includes(focusedLane) ? { focusedLane } : {}) },
    clamped: change.clamped, selectionInvalidated,
  };
}

export function revealTimelineSelection<N extends GraphNode, E extends GraphEdge>(
  timeline: Timeline<N, E>, view: TimelineView, selection: NonNullable<TimelineView["selection"]>, minSpan = 1,
): { readonly view: TimelineView; readonly revealed: boolean; readonly clamped: boolean } {
  const nodeBounds = (id: string) => timeline.nodes.find(({ record }) => record.id === id)?.bounds;
  let bounds: TimeDomain | null | undefined;
  if (selection.kind === "node") {
    bounds = nodeBounds(selection.id);
    if (bounds === undefined) throw new RangeError(`Unknown timeline node ${JSON.stringify(selection.id)}.`);
  } else {
    const edge = timeline.edges.find(({ record }) => record.id === selection.id);
    if (!edge) throw new RangeError(`Unknown timeline edge ${JSON.stringify(selection.id)}.`);
    bounds = boundsOf(edge.placement) ?? enclosing(
      [nodeBounds(edge.record.source), nodeBounds(edge.record.target)].filter((bound) => bound != null),
    );
  }
  if (!bounds || !timeline.extent) return { view: { ...view, selection }, revealed: false, clamped: false };
  const change = revealDomain(view.domain, bounds, timeline.extent, minSpan);
  return { view: { ...view, domain: change.domain, selection }, revealed: true, clamped: change.clamped };
}

type Placed<N> = TimelineNode<N> & { readonly bounds: TimeDomain };
type PixelRange = readonly [start: number, end: number];

export interface LabelSize {
  readonly width: number;
  readonly height: number;
}

export interface Point {
  readonly x: number;
  readonly y: number;
}

/**
 * `comfortable` (default) places each label across the axis from its anchor. `compact` packs
 * labels beside their anchors, extending later in time where space allows, to fit
 * many lanes in one viewport. Compact density also groups overlapping intervals and uncertain windows.
 */
export type TimelineDensity = "comfortable" | "compact";

export interface TimelineLayoutOptions<N> {
  readonly size: LabelSize;
  readonly measureNode: (node: TimelineNode<N>) => LabelSize;
  readonly measureGroup: (title: string, members: readonly TimelineNode<N>[], bounds: TimeDomain) => LabelSize;
  readonly groupTitle?: (members: readonly TimelineNode<N>[]) => string | undefined;
  readonly partition?: (node: TimelineNode<N>) => string;
  readonly visible?: (node: TimelineNode<N>) => boolean;
  readonly previousGroups?: readonly (readonly string[])[];
  readonly expandGroups?: boolean;
  /** Pack measured compact callouts into this many rows per lane before grouping. */
  readonly compactRows?: number;
  /**
   * Compact rows shared by all lanes, with `compactRows` as each lane's share when it needs that many. Lanes take rows
   * by content: a sparse lane keeps only the rows its entries need and dense lanes take the spare rows, so names
   * merge into a group only when the pool runs out.
   */
  readonly compactRowPool?: number;
  /** Compact horizontal detail: keep visible named cards at their dates (clamped at plot edges), using more rows. */
  readonly anchorCards?: boolean;
  /** Cross-axis space for measured relationship callouts beneath each compact lane. */
  readonly relationshipGutter?: number;
  /** Complete, lane-local sets keyed by node ID. Open sets reserve consecutive
   * rows for their visible members; the heading is measured by measureGroup. */
  readonly detailGroups?: { readonly membership: ReadonlyMap<string, string>; readonly open: boolean; readonly revealMember?: string };
  readonly density?: TimelineDensity;
  /** Compact only: minimum hit-target size in pixels (default 24; use 44 for coarse pointers). */
  readonly minTarget?: number;
  /** Cross-axis pixels reserved before the first lane, for example under an overlaid axis. */
  readonly crossStart?: number;
  /** Size of a lane's title, or undefined for an untitled lane. Titles occupy the lane's first row at the axis start. */
  readonly measureLaneTitle?: (lane: string) => LabelSize | undefined;
}

export interface TimelineLaneBand {
  readonly id: string;
  /** Cross-axis pixel range of the lane. */
  readonly cross: PixelRange;
  readonly title: (Point & LabelSize) | null;
}

export type TimelineEntry<N> =
  | { readonly kind: "node"; readonly node: Placed<N> }
  | { readonly kind: "group"; readonly id: string; readonly title: string; readonly members: readonly Placed<N>[];
      readonly bounds: TimeDomain; readonly lane: string };

export interface TimelineGlyph {
  readonly kind: "point" | "uncertain" | "interval" | "group";
  /** Pixel offsets on the time axis. A null end has no known coordinate. */
  readonly start: number;
  readonly end: number | null;
  readonly startPrecision: PixelRange | null;
  readonly endPrecision: PixelRange | null;
  readonly ending: "known" | "ongoing" | "unknown" | null;
}

export interface TimelineMark<N> {
  readonly entry: TimelineEntry<N>;
  readonly origin: Point;
  readonly label: Point & LabelSize;
  readonly hit: Point & LabelSize;
  readonly glyph: TimelineGlyph;
}

export interface TimelineRoute<E> {
  readonly from: { readonly kind: "node" | "group"; readonly id: string };
  readonly to: { readonly kind: "node" | "group"; readonly id: string };
  readonly structural: boolean;
  readonly kind: string;
  readonly edges: readonly TimelineEdge<E>[];
  readonly points: readonly Point[];
}

function labelAxes(size: LabelSize, vertical: boolean, id: string) {
  if (!Number.isFinite(size.width) || !Number.isFinite(size.height) || size.width < 0 || size.height < 0) {
    throw new RangeError(`Expected finite, nonnegative label dimensions for ${JSON.stringify(id)}.`);
  }
  return { along: vertical ? size.height : size.width, cross: vertical ? size.width : size.height };
}

const hitHalf = 12;
const gutter = 12;
const labelOffset = 16;
const enterGap = 0;
const exitGap = 6;
const compactTarget = 24;
const compactInset = 6;
const compactBar = 4;
const compactGap = 2;
const compactLaneGap = 6;
/** Compact span clusters wider than this fraction of the time axis expand to label-collision groups. */
const spanExpansion = 0.5;

function layoutCoordinate(value: number): number {
  // Routing relies on a one-pixel clearance remaining representable.
  if (!Number.isFinite(value) || Math.abs(value) >= Number.MAX_SAFE_INTEGER) {
    throw new RangeError("Timeline layout exceeds representable pixel clearance.");
  }
  return value;
}

function clearTransit(goal: number, obstacles: readonly PixelRange[]): number {
  let left = goal;
  let right = goal;
  const sorted = [...obstacles].sort((a, b) => a[0] - b[0]);
  for (const [start, end] of sorted) {
    if (start <= right && right <= end) right = end + 1;
  }
  for (const [start, end] of sorted.reverse()) {
    if (start <= left && left <= end) left = start - 1;
  }
  return right - goal < goal - left ? right : left;
}

/**
 * Shares a compact row pool by lane demand. `fit` rows keep every name unmerged; `dated` rows also keep each card at
 * its date. Each lane keeps up to `floor` rows if it needs them; spare rows first end merges (cheapest lanes first),
 * then go round-robin to lanes whose cards would otherwise move off their dates.
 */
function shareCompactRows(demands: readonly { readonly fit: number; readonly dated: number }[],
  floor: number, pool: number): number[] {
  const shares = demands.map(({ dated }) => Math.max(1, Math.min(dated, floor)));
  let spare = pool - shares.reduce((sum, share) => sum + share, 0);
  const order = demands.map((_, i) => i).sort((a, b) =>
    demands[a]!.fit - shares[a]! - (demands[b]!.fit - shares[b]!) || a - b);
  for (const i of order) {
    const add = Math.max(0, Math.min(spare, demands[i]!.fit - shares[i]!));
    shares[i]! += add;
    spare -= add;
  }
  for (let given = true; spare > 0 && given;) {
    given = false;
    for (let i = 0; i < shares.length && spare > 0; i++) {
      if (shares[i]! < demands[i]!.dated) {
        shares[i]!++;
        spare--;
        given = true;
      }
    }
  }
  return shares;
}

export function layoutTimeline<N extends GraphNode, E extends GraphEdge>(
  timeline: Timeline<N, E>, view: TimelineView, options: TimelineLayoutOptions<N>,
) {
  const vertical = view.orientation === "vertical";
  const { along: length, cross: crossSize } = labelAxes(options.size, vertical, "viewport");
  const nameCluster = clusterNamer<N>(undefined, options.groupTitle);
  if (crossSize <= 0) throw new RangeError("Viewport cross-axis size must be positive.");
  const scale = timeScale(view.domain, layoutCoordinate(length));
  layoutCoordinate(crossSize);
  const project = (day: number) => layoutCoordinate(scale.project(day));
  const point = (along: number, cross: number): Point => {
    layoutCoordinate(along);
    layoutCoordinate(cross);
    return vertical ? { x: cross, y: along } : { x: along, y: cross };
  };
  const rect = (along: number, cross: number, size: LabelSize) => ({ ...point(along, cross), ...size });
  const visible = timeline.nodes.filter(options.visible ?? (() => true));
  const visibleIds = new Set(visible.map(({ record }) => record.id));
  const unplaced = visible.filter(({ bounds }) => bounds === null);
  const lanes = new Map<string, Placed<N>[]>();
  for (const node of visible) {
    if (node.bounds === null) continue;
    const placed = { ...node, bounds: node.bounds };
    const lane = lanes.get(node.lane);
    if (lane) lane.push(placed);
    else lanes.set(node.lane, [placed]);
  }
  const previous = new Map<string, number>();
  options.previousGroups?.forEach((ids, index) => ids.forEach((id) => previous.set(id, index)));
  const marks: TimelineMark<N>[] = [];
  const groups: { mark: TimelineMark<N>; internalEdges: TimelineEdge<E>[] }[] = [];
  const containers: { entry: Extract<TimelineEntry<N>, {kind: "group"}>; heading: Point & LabelSize;
    region: Point & LabelSize }[] = [];
  const laneBands: TimelineLaneBand[] = [];
  const obstacles: { along: PixelRange; cross: PixelRange }[] = [];
  const transits: { along: PixelRange; cross: PixelRange }[] = [];
  const endpoints = new Map<string, {
    ref: TimelineRoute<E>["from"]; along: number; cross: number; glyph: TimelineGlyph; internal?: TimelineEdge<E>[];
  }>();
  const compact = options.density === "compact";
  const anchorCards = compact && !vertical && options.anchorCards;
  const rowBudget = compact && !anchorCards ? options.compactRows : undefined;
  if (rowBudget !== undefined && (!Number.isSafeInteger(rowBudget) || rowBudget < 1)) {
    throw new RangeError("Expected a positive integer compact row budget.");
  }
  const rowPool = rowBudget === undefined ? undefined : options.compactRowPool;
  if (rowPool !== undefined && (!Number.isSafeInteger(rowPool) || rowPool < 0)) {
    throw new RangeError("Expected a nonnegative integer compact row pool.");
  }
  const target = compact ? options.minTarget ?? compactTarget : 2 * hitHalf;
  const crossStart = options.crossStart ?? 0;
  if (!Number.isFinite(target) || target <= 0 || !Number.isFinite(crossStart) || crossStart < 0) {
    throw new RangeError("Expected a positive minimum target and a finite, nonnegative cross start.");
  }
  const fitted = (start: number, along: number) => Math.max(0, Math.min(length - along, start));
  const labelStart = (start: number, along: number, visible: boolean) => {
    const preferred = anchorCards ? start : compact ? start + compactInset : start - along / 2;
    return visible ? fitted(preferred, along) : preferred;
  };
  const visibleAnchor = (start: number) => start >= 0 && start <= length;
  const visibleGlyph = (glyph: TimelineGlyph) => visibleAnchor(glyph.start) || (glyph.start < 0 &&
    (anchorCards && glyph.ending === "ongoing" ||
      Math.max(glyph.end ?? -Infinity, glyph.startPrecision?.[1] ?? -Infinity, glyph.endPrecision?.[1] ?? -Infinity) >= 0));
  // Along-axis extent a label claims around its anchor at glyph start.
  const claim = (start: number, along: number, visible = compact && visibleAnchor(start)): PixelRange => {
    const label = labelStart(start, along, visible);
    return [Math.min(start - target / 2, label), Math.max(start + target / 2, label + along)];
  };
  // Rows each lane needs in view: `fit` packs names without merging (the merge test below), `dated` also keeps
  // each card at its date (the track rule below).
  const rowDemand = (lane: string) => {
    const items = (lanes.get(lane) ?? [])
      .filter(({ bounds }) => bounds.end > view.domain.start && bounds.start < view.domain.end)
      .sort((a, b) => a.bounds.start - b.bounds.start || compare(a.record.id, b.record.id));
    const titleSize = options.measureLaneTitle?.(lane);
    const title = titleSize ? labelAxes(titleSize, vertical, lane).along + compactInset : 0;
    const used = [title];
    const ends = titleSize ? [title] : [];
    for (const node of items) {
      const { along } = labelAxes(options.measureNode(node), vertical, node.record.id);
      const need = along + compactGap;
      const row = used.findIndex((end) => end + need <= length);
      if (row < 0) used.push(need); else used[row]! += need;
      const glyph = glyphFor({ kind: "node", node }, project);
      const [left, claimed] = claim(glyph.start, along, visibleGlyph(glyph));
      const right = Math.max(claimed, glyph.end ?? -Infinity, glyph.startPrecision?.[1] ?? -Infinity,
        glyph.endPrecision?.[1] ?? -Infinity);
      const track = ends.findIndex((end) => end < left);
      if (track < 0) ends.push(right); else ends[track] = right;
    }
    return { fit: used.length, dated: Math.max(used.length, ends.length) };
  };
  const shares = rowBudget !== undefined && rowPool !== undefined
    ? new Map(shareCompactRows(timeline.lanes.map(rowDemand), rowBudget, rowPool)
      .map((share, i) => [timeline.lanes[i]!, share])) : undefined;
  let cross = layoutCoordinate(crossStart + (compact ? compactLaneGap : gutter + hitHalf));
  for (const lane of timeline.lanes) {
    const budget = shares?.get(lane) ?? rowBudget;
    const laneStart = compact ? cross : cross - hitHalf;
    const items = lanes.get(lane) ?? [];
    // `range` is the label claim; `extent` adds the drawn span and precision windows of non-point entries.
    type Candidate = { node: Placed<N>; size: LabelSize; range: PixelRange; extent: PixelRange };
    const partitions = new Map<string, Candidate[]>();
    const sets = new Map<string, Candidate[]>();
    const opened = new Map<string, { entry: Extract<TimelineEntry<N>, {kind: "group"}>; size: LabelSize }>();
    const entries: { entry: TimelineEntry<N>; size: LabelSize; glyph: TimelineGlyph }[] = [];
    const add = (entry: TimelineEntry<N>, size: LabelSize) => entries.push({ entry, size, glyph: glyphFor(entry, project) });
    for (const node of items) {
      const size = options.measureNode(node);
      const { along } = labelAxes(size, vertical, node.record.id);
      const isPoint = node.placement.kind === "point";
      const set = anchorCards && options.detailGroups?.membership.get(node.record.id);
      if (set) {
        const range = claim(project(node.bounds.start), along);
        const candidate = { node, size, range, extent: range };
        const members = sets.get(set);
        if (members) members.push(candidate); else sets.set(set, [candidate]);
        continue;
      }
      // Comfortable density groups only points; compact density also groups intervals and uncertain windows.
      if (options.expandGroups || !(isPoint || compact)) {
        add({ kind: "node", node }, size);
        continue;
      }
      const key = options.partition?.(node) ?? "";
      let range: PixelRange;
      let extent: PixelRange;
      if (isPoint) {
        range = claim(project(node.bounds.start), along);
        extent = range;
      } else {
        const glyph = glyphFor({ kind: "node", node }, project);
        range = claim(glyph.start, along);
        // Like offscreen points, spans anchored outside the viewport cluster by their own label only, so a visible
        // entry is never absorbed into a group whose label sits off screen.
        extent = glyph.start < 0 || glyph.start > length ? range : [range[0], Math.max(range[1], glyph.end ?? -Infinity,
          glyph.startPrecision?.[1] ?? -Infinity, glyph.endPrecision?.[1] ?? -Infinity)];
      }
      const partition = partitions.get(key);
      if (partition) partition.push({ node, size, range, extent });
      else partitions.set(key, [{ node, size, range, extent }]);
    }
    const cluster = (candidates: readonly Candidate[], rangeOf: (candidate: Candidate) => PixelRange) => {
      const sorted = [...candidates].sort((a, b) =>
        rangeOf(a)[0] - rangeOf(b)[0] || compare(a.node.record.id, b.node.record.id));
      const clusters: Candidate[][] = [];
      let members: Candidate[] = [];
      const previousIds = new Set<number>();
      let end = -Infinity;
      for (const item of sorted) {
        const [start, stop] = rangeOf(item);
        const prior = previous.get(item.node.record.id);
        const gap = prior !== undefined && previousIds.has(prior) ? exitGap : enterGap;
        if (members.length && start > end + gap) {
          clusters.push(members);
          members = [];
          previousIds.clear();
          end = -Infinity;
        }
        members.push(item);
        if (prior !== undefined) previousIds.add(prior);
        end = Math.max(end, stop);
      }
      if (members.length) clusters.push(members);
      return clusters;
    };
    const combine = (members: readonly Candidate[]) => {
      const first = members[0];
      if (!first) throw new RangeError("Cannot place an empty group.");
      if (members.length === 1) {
        return { entry: { kind: "node" as const, node: first.node }, size: first.size };
      }
      const nodes = members.map(({ node }) => node)
        .sort((a, b) => a.bounds.start - b.bounds.start || compare(a.record.id, b.record.id));
      const id = JSON.stringify(nodes.map(({ record }) => record.id).sort(compare));
      const title = nameCluster(nodes, record => record.id, options.size.width);
      const bounds = { start: first.node.bounds.start, end: first.node.bounds.end };
      for (const node of nodes) {
        bounds.start = Math.min(bounds.start, node.bounds.start);
        bounds.end = Math.max(bounds.end, node.bounds.end);
      }
      return { entry: { kind: "group" as const, id, title, members: nodes, bounds, lane },
        size: options.measureGroup(title, nodes, bounds) };
    };
    const titleSize = options.measureLaneTitle?.(lane);
    for (const [id, members] of sets) {
      const inView = ({ node }: Candidate) => node.bounds.start < view.domain.end &&
        (node.bounds.end > view.domain.start || node.placement.kind === "interval" && node.placement.end.kind === "ongoing");
      const combined = combine(members);
      if (combined.entry.kind === "group" && combined.entry.id === id) {
        const open = options.detailGroups?.open || members.some(({ node }) => node.record.id === options.detailGroups?.revealMember);
        if (open && members.some(inView)) {
          opened.set(id, { entry: combined.entry, size: combined.size });
        } else if (!open && members.every(inView) &&
            combined.entry.bounds.end > view.domain.start) {
          // A finite group window cannot represent ongoing lifespans whose
          // only dated bounds precede the camera. Keep their individual ports.
          add(combined.entry, combined.size);
          continue;
        }
      }
      for (const { node, size } of members) add({ kind: "node", node }, size);
    }
    const titleLength = titleSize ? labelAxes(titleSize, vertical, lane).along + compactInset : 0;
    for (const partition of partitions.values()) {
      if (budget) {
        // Keep clipped ports for routing, but never let off-domain labels consume a row.
        const cells = partition.sort((a, b) => a.node.bounds.start - b.node.bounds.start ||
          compare(a.node.record.id, b.node.record.id)).flatMap((candidate) => {
          const { node, size } = candidate;
          if (node.bounds.end > view.domain.start && node.bounds.start < view.domain.end) {
            return [{ members: [candidate], ...combine([candidate]) }];
          }
          add({ kind: "node", node }, size);
          return [];
        });
        // Try every row first. Merge only adjacent names, preferring the closest dates
        // and retaining previous neighbours across a small screen-space dead band.
        while (cells.length > 1) {
          const used = [titleLength];
          const fits = cells.every(({ size }) => {
            const need = (vertical ? size.height : size.width) + compactGap;
            let index = used.findIndex((end) => end + need <= length);
            if (index < 0) index = used.length;
            used[index] = (used[index] ?? 0) + need;
            return index < budget;
          });
          if (fits) break;
          let closest = Infinity, index = 0;
          for (let i = 1; i < cells.length; i++) {
            const left = cells[i - 1]!.members.at(-1)!.node;
            const right = cells[i]!.members[0]!.node;
            const prior = previous.get(left.record.id);
            const distance = project(right.bounds.start) - project(left.bounds.start) -
              (prior !== undefined && prior === previous.get(right.record.id) ? exitGap : 0);
            if (distance < closest) { closest = distance; index = i - 1; }
          }
          const members = cells[index]!.members.concat(cells[index + 1]!.members);
          cells.splice(index, 2, { members, ...combine(members) });
        }
        for (const { entry, size } of cells) add(entry, size);
        continue;
      }
      for (const spanning of cluster(partition, ({ extent }) => extent)) {
        // Overlapping spans never separate by zooming alone, so a cluster wider than the expansion limit falls back
        // to label collisions; further zooming then separates every label. Point-only clusters are unaffected.
        const left = Math.min(...spanning.map(({ extent }) => extent[0]));
        const right = Math.max(...spanning.map(({ extent }) => extent[1]));
        const wide = spanning.length > 1 && right - left > length * spanExpansion;
        for (const members of wide ? cluster(spanning, ({ range }) => range) : [spanning]) {
          const { entry, size } = combine(members);
          add(entry, size);
        }
      }
    }
    type Occupant = {
      entry: TimelineEntry<N> | null; size: LabelSize; glyph: TimelineGlyph | null; along: number; width: number;
      left: number; right: number; id: string;
    };
    type Track = { end: number; portEnd: number; width: number; items: Occupant[] };
    const tracks: Track[] = [];
    const memberTracks = new Map<string, Track[]>();
    const occupied: Occupant[] = entries.map(({ entry, size, glyph }) => {
      const id = entry.kind === "node" ? entry.node.record.id : entry.id;
      const { along, cross: width } = labelAxes(size, vertical, id);
      const [left, claimed] = claim(glyph.start, along, visibleGlyph(glyph));
      const right = layoutCoordinate(Math.max(claimed, anchorCards && glyph.ending === "ongoing" ? length : -Infinity,
        glyph.end ?? -Infinity,
        glyph.startPrecision?.[1] ?? -Infinity, glyph.endPrecision?.[1] ?? -Infinity));
      return { entry, size, glyph, along, width, left: layoutCoordinate(left), right, id };
    }).sort((a, b) => budget ? a.glyph!.start - b.glyph!.start :
      a.left - b.left || compare(a.entry?.kind ?? "", b.entry?.kind ?? "") || compare(a.id, b.id));
    if (titleSize) {
      // The title claims the start of the lane's first row, so marks near the axis start move to later rows.
      const { along, cross: width } = labelAxes(titleSize, vertical, lane);
      occupied.unshift({ entry: null, size: titleSize, glyph: null, along, width,
        left: -Infinity, right: along + (compact ? compactInset : gutter), id: lane });
    }
    let title: (Point & LabelSize) | null = null;
    for (const item of occupied) {
      if ((budget || anchorCards) && item.entry && item.glyph) {
        const bounds = item.entry.kind === "node" ? item.entry.node.bounds : item.entry.bounds;
        if (bounds.start >= view.domain.end ||
            (bounds.end <= view.domain.start && !(anchorCards && item.glyph.ending === "ongoing"))) {
          endpoints.set(item.id, { ref: { kind: "node", id: item.id }, along: item.glyph.start,
            cross: laneStart, glyph: item.glyph });
          continue;
        }
      }
      const portEnd = item.right;
      // Prefer the row where the card can stay at its date. Only displace a
      // label along the axis when all available rows are already occupied.
      const set = item.entry?.kind === "node" && options.detailGroups?.membership.get(item.id);
      let pool = tracks;
      if (set && opened.has(set)) {
        pool = memberTracks.get(set) ?? [];
        memberTracks.set(set, pool);
      }
      const track = budget ? pool.find(({ end, portEnd }) =>
        portEnd < item.left && end + item.along + compactGap <= length) ??
        (tracks.length < budget ? undefined : tracks.find(({ end }) => end + item.along + compactGap <= length))
        : pool.find(({ end }) => end < item.left);
      if (budget && item.entry) item.right = (track?.end ?? 0) + item.along + compactGap;
      if (track) {
        track.end = item.right;
        track.portEnd = Math.max(track.portEnd, portEnd);
        track.width = Math.max(track.width, item.width);
        track.items.push(item);
      } else pool.push({ end: item.right, portEnd, width: item.width, items: [item] });
    }
    const packTrack = (track: Track) => {
      // Comfortable: `cross` is the anchor line and labels sit beyond it. Compact: `cross` is the row top;
      // labels sit before the anchor line, which runs along the row's far edge.
      // Reserve the suffix before pushing a callout forward. Each overlapping
      // duration gets its own rail, independent of the displaced label.
      const rails: number[] = [];
      const offsets = new Map<Occupant, number>();
      if (budget) for (const item of track.items) {
        if (!item.glyph) continue;
        const { start, end } = item.glyph;
        let rail = rails.findIndex((last) => last + 8 < start);
        if (rail < 0) rail = rails.length;
        rails[rail] = Math.max(start, end ?? start, item.glyph.startPrecision?.[1] ?? start,
          item.glyph.endPrecision?.[1] ?? start);
        offsets.set(item, rail * 7);
      }
      const bar = compactBar + Math.max(0, rails.length - 1) * 7;
      const row = compact ? Math.max(target, track.width + bar) : 0;
      const labelCross = compact ? cross + (row - track.width - bar) / 2 : cross + labelOffset;
      let cursor = 0;
      let remaining = track.end;
      for (const item of track.items) {
        const { entry, size, glyph, along } = item;
        const anchor = compact ? labelCross + track.width + compactBar / 2 + 1 + (offsets.get(item) ?? 0) : cross;
        if (!entry || !glyph) {
          cursor = titleLength;
          remaining -= titleLength;
          title = rect(0, labelCross, size);
          obstacles.push({ along: [0, along], cross: [labelCross, labelCross + (vertical ? size.width : size.height)] });
          continue;
        }
        const labelAlong = budget ? Math.max(cursor, Math.min(length - remaining, glyph.start + compactInset))
          : labelStart(glyph.start, along, visibleGlyph(glyph));
        cursor = labelAlong + along + compactGap;
        remaining -= along + compactGap;
        const hitSize = vertical ? { width: row, height: target } : { width: target, height: row };
        const cardCross = anchorCards ? labelCross + track.width - size.height : labelCross;
        const mark = {
          entry, glyph, origin: point(glyph.start, anchor),
          label: rect(labelAlong, cardCross, size),
          hit: compact
            ? rect(glyph.start - target / 2, cross, hitSize)
            : rect(glyph.start - hitHalf, cross - hitHalf, { width: 2 * hitHalf, height: 2 * hitHalf }),
        };
        marks.push(mark);
        obstacles.push({ along: [labelAlong, labelAlong + along],
          cross: [cardCross, cardCross + (vertical ? size.width : size.height)] });
        const internal: TimelineEdge<E>[] = [];
        if (entry.kind === "group") groups.push({ mark, internalEdges: internal });
        const ref = entry.kind === "group"
          ? { kind: entry.kind, id: entry.id }
          : { kind: entry.kind, id: entry.node.record.id };
        for (const member of entry.kind === "group" ? entry.members : [entry.node]) {
          endpoints.set(member.record.id, { ref, along: glyph.start, cross: anchor, glyph,
            ...(entry.kind === "group" ? { internal } : {}) });
        }
      }
      cross = layoutCoordinate(compact ? cross + row + compactGap : cross + labelOffset + track.width + gutter + hitHalf);
    };
    for (const track of tracks) packTrack(track);
    for (const [id, rows] of memberTracks) {
      const { entry, size } = opened.get(id)!;
      const x = fitted(project(entry.bounds.start), size.width);
      const heading = rect(x, cross + 4, size);
      obstacles.push({ along: [x, x + size.width], cross: [cross, heading.y + size.height] });
      const top = cross;
      cross += size.height + 8;
      const first = marks.length;
      for (const track of rows) packTrack(track);
      let left = x, right = x + size.width;
      for (const mark of marks.slice(first)) {
        left = Math.min(left, mark.label.x, Math.max(0, mark.glyph.start));
        right = Math.max(right, mark.label.x + mark.label.width, Math.min(length,
          mark.glyph.ending === "ongoing" ? length : mark.glyph.end ?? mark.glyph.start));
      }
      left = Math.max(0, left - 4);
      containers.push({ entry, heading, region: { x: left, y: top, width: Math.min(length, right + 4) - left,
        height: cross - top } });
      cross += compactGap;
    }
    if (compact) {
      const laneEnd = Math.max(laneStart, cross - compactGap) + (options.relationshipGutter ?? 0);
      cross = layoutCoordinate(laneEnd + compactLaneGap);
      laneBands.push({ id: lane, cross: [laneStart, laneEnd + compactLaneGap / 2], title });
    } else {
      cross = layoutCoordinate(cross + gutter);
      laneBands.push({ id: lane, cross: [laneStart, cross - hitHalf], title });
    }
  }
  const routes = new Map<string, Omit<TimelineRoute<E>, "edges"> & { edges: TimelineEdge<E>[] }>();
  const omitted: { edge: TimelineEdge<E>; reason: "filtered" | "unplaced" }[] = [];
  for (const edge of [...timeline.edges].sort((a, b) => compare(a.record.id, b.record.id))) {
    const { source, target, kind, id } = edge.record;
    const from = endpoints.get(source);
    const to = endpoints.get(target);
    if (!from || !to) {
      omitted.push({ edge, reason: visibleIds.has(source) && visibleIds.has(target) ? "unplaced" : "filtered" });
      continue;
    }
    if (from.internal && from.internal === to.internal) {
      from.internal.push(edge);
      continue;
    }
    const key = from.ref.kind === "node" && to.ref.kind === "node"
      ? JSON.stringify([id])
      : JSON.stringify([from.ref, to.ref, kind, edge.structural]);
    const existing = routes.get(key);
    if (existing) { existing.edges.push(edge); continue; }
    const a = edge.structural && from.glyph.kind === "interval" && from.glyph.end !== null
      ? Math.max(from.along, Math.min(from.glyph.end, to.along)) : from.along;
    const b = to.along;
    let points: Point[];
    if (from.cross === to.cross) {
      points = a === b
        ? [point(a, from.cross), point(a, from.cross - gutter), point(a + gutter, from.cross - gutter),
          point(a + gutter, from.cross), point(b, to.cross)]
        : [point(a, from.cross), point(b, to.cross)];
    } else {
      const low = Math.min(from.cross, to.cross);
      const high = Math.max(from.cross, to.cross);
      const intersects = ({ cross: [start, end] }: { cross: PixelRange }) => start <= high && end >= low;
      const clear = obstacles.filter(intersects).map(({ along }) => along);
      const middle = clearTransit(a / 2 + b / 2, clear);
      const spread = clearTransit(middle, clear.concat(transits.filter(intersects).map(({ along }) => along)));
      // Separate coincident cross-lane rails where there is room, without a long detour for a small visual gap.
      const transit = Math.abs(spread - middle) <= 24 ? spread : middle;
      transits.push({ along: [transit - 4, transit + 4], cross: [low, high] });
      points = [point(a, from.cross), point(transit, from.cross), point(transit, to.cross), point(b, to.cross)];
    }
    routes.set(key, { from: from.ref, to: to.ref, kind, structural: edge.structural, edges: [edge], points });
  }
  return { marks, groups, containers, routes: [...routes.values()], omitted, unplaced, laneBands,
    crossExtent: Math.max(crossSize, cross) };
}
