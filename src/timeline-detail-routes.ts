import { button as createButton } from "./dom.js";
import type { GraphEdge, GraphNode } from "./index.js";
import { memberActionKey } from "./timeline-action.js";
import { describePlacement, spokenPlacement } from "./timeline-annotations.js";
import { glyphFor } from "./timeline-glyph.js";
import type { PlotAction, PlotLabel, PlotMarks } from "./timeline-plot-contract.js";
import { cubicCurve, placeRouteLabel, routeLabelOverlaps, type PathGeometry } from "./timeline-route-plot.js";
import { columnCurve } from "./timeline-vertical.js";
import { renderTimeScale } from "./timeline-viewport.js";
import type { LabelSize, Point, Timeline, TimelineEdge, TimelineView, layoutTimeline } from "./timeline.js";
import type { NormalizedPlacement } from "./temporal.js";
import type { PlotVisibility } from "./timeline-visibility.js";

type Rect = Point & LabelSize;
type Predecessor = { at: Point; text: string; short: string | undefined; preferShort?: boolean };
type PredecessorCaption = { rect: Rect; text: string; compact: boolean; wrapPrefix?: boolean };
type BranchRailLayout = { branchRails?: ReadonlyMap<string, number> };
type DetailLayout<N extends GraphNode, E extends GraphEdge> = ReturnType<typeof layoutTimeline<N, E>> & BranchRailLayout;
const predecessorReach = 64;
const continuationReach = 128;
export const routeStubCrossReach = 10;
const junctionRadius = 4.5;
const junctionClearance = 2 * junctionRadius + 3;
const distanceToRect = (p: Point, { x, y, width, height }: Rect) =>
  Math.hypot(Math.max(x - p.x, 0, p.x - x - width), Math.max(y - p.y, 0, p.y - y - height));
const isBranch = ({ record, structural }: TimelineEdge<GraphEdge>) =>
  structural && (record.kind === "split" || record.kind === "merge" || record.kind === "merger");

const datedStart = (placement: NormalizedPlacement) =>
  placement.kind === "point" ? placement.date : placement.kind === "interval" ? placement.start : undefined;
const isYearBranch = (edge: TimelineEdge<GraphEdge>) => isBranch(edge) && datedStart(edge.placement)?.precision === "year";
export const isDayRoute = (edge: TimelineEdge<GraphEdge>) => datedStart(edge.placement)?.precision === "day";
const routeStart = (placement: NormalizedPlacement) =>
  placement.kind === "uncertain" ? placement.earliest : datedStart(placement);
const namedStart = (placement: NormalizedPlacement) => {
  const start = datedStart(placement);
  return start !== undefined && (start.anchorDay !== null || start.precision === "year");
};

export function selectDetailEdges<N extends GraphNode, E extends GraphEdge>(
  timeline: Timeline<N, E>, headlines: ReadonlyMap<string, string> | undefined, phone: boolean,
) {
  if (!headlines) return timeline.edges;
  if (!phone) return timeline.edges.filter(edge => headlines.has(edge.record.id));
  // A headline names a landmark, not every input that makes up its junction.
  const lanes = new Map(timeline.nodes.filter(node => node.bounds).map(node => [node.record.id, node.lane]));
  return timeline.edges.filter(edge => {
    const { id, source, target } = edge.record;
    const lane = lanes.get(source);
    return headlines.has(id) || isYearBranch(edge) && lane !== undefined && lane === lanes.get(target);
  });
}

/** Required year sources sharing a lane need separate rails even when their cards cluster. */
export function yearSourceTracks<N extends GraphNode, E extends GraphEdge>(
  timeline: Timeline<N, E>, lanes: readonly string[], domain: TimelineView["domain"], length: number,
) {
  const visible = new Set(lanes);
  const nodes = new Map(timeline.nodes.filter(node => node.bounds)
    .map(node => [node.record.id, node]));
  const sources = new Map<string, Map<string, { start: number; end: number }>>();
  const sameLane = new Set<string>();
  const branches = timeline.edges.filter(isBranch);
  for (const edge of branches) {
    const { source, target } = edge.record;
    const date = datedStart(edge.placement), from = nodes.get(source), to = nodes.get(target);
    if (date?.precision !== "year" || !from?.bounds || !visible.has(from.lane) || !to) continue;
    let lane = sources.get(from.lane);
    if (!lane) sources.set(from.lane, lane = new Map());
    if (!lane.has(source)) lane.set(source, { start: from.bounds.start,
      end: from.placement.kind === "interval" && from.placement.end.kind === "ongoing" ? Infinity : from.bounds.end });
    if (from.lane === to.lane) sameLane.add(from.lane);
  }
  // Every branch of a moved source shares its rail, including exact-day branches.
  for (const { record: { source }, placement } of branches) {
    const from = nodes.get(source), date = routeStart(placement);
    const range = from && sources.get(from.lane)?.get(source);
    if (!range || !date) continue;
    range.start = Math.min(range.start, date.firstDay);
    range.end = Math.max(range.end, placement.kind === "uncertain" ? placement.window.afterLastDay : date.afterLastDay);
  }
  const gap = junctionClearance * (domain.end - domain.start) / length;
  const tracks = new Map<string, { slots: Map<string, number>; count: number }>();
  for (const [lane, ranges] of sources) {
    if (ranges.size < 2 && !sameLane.has(lane)) continue;
    const ends: number[] = [];
    const slots = new Map<string, number>();
    for (const [id, { start, end }] of [...ranges].sort(([a, x], [b, y]) => x.start - y.start || a.localeCompare(b))) {
      const free = ends.findIndex(last => last + gap <= start);
      const slot = free < 0 ? ends.length : free;
      ends[slot] = end;
      slots.set(id, slot);
    }
    tracks.set(lane, { slots, count: ends.length });
  }
  return tracks;
}

export interface DetailRelationships<N extends GraphNode, E extends GraphEdge> {
  traceContinuations: boolean;
  timeline: Timeline<N, E>;
  headlines?: ReadonlyMap<string, string>;
  phrase: (edge: E) => string;
  title: (edge: E) => string;
  type: (edge: E) => string;
  label: (id: string) => string;
  shortLabel?: (record: N) => string | undefined;
  viewportCross: number;
  decades: boolean;
  overview: boolean;
  narrowOverview: boolean;
  /** Plots under 600 CSS px retry a caption at a narrower wrap before moving it to Key and lists. */
  narrowPlot?: boolean;
  displayDate?: (placement: NormalizedPlacement) => string;
  anchoredCards: boolean;
  summary?: (edges: readonly E[]) => string | undefined;
  register: (id: string, edges: readonly TimelineEdge<E>[], title: string) => void;
  reveal: (id: string) => void;
  /**
   * Marks come from vertical shared card columns: curves leave the source track at the relationship date
   * and enter the near edge of the target card, and stacked group cards are valid endpoints.
   */
  columns?: boolean;
  /** Selected-story emphasis by original edge IDs. Members connect across lanes; quiet captions use the overflow list. */
  story?: (ids: readonly string[]) => "member" | "quiet";
}

const targetList = new Intl.ListFormat("en");

// Lane-axis buckets narrow the search; the exact overlap test still decides placement.
function captionSpace(initial: readonly Rect[], cross: "x" | "y") {
  // Cells on both axes keep each probe to nearby rects; rects spanning many along cells (lifespan rails) stay in a
  // per-column list instead of filling every cell they cross.
  const along = cross === "x" ? "y" : "x";
  const span = cross === "x" ? "width" : "height";
  const alongSpan = cross === "x" ? "height" : "width";
  const cell = (value: number) => Math.floor(value / 64);
  const alongCell = (value: number) => Math.floor(value / 256);
  const longCells = 16;
  const cells = new Map<number, Map<number, Rect[]>>();
  const long = new Map<number, Rect[]>();
  const placed: Rect[] = [];
  const push = <K>(map: Map<K, Rect[]>, key: K, rect: Rect) => {
    const list = map.get(key);
    if (list) list.push(rect);
    else map.set(key, [rect]);
  };
  const isLong = (rect: Rect) => alongCell(rect[along] + rect[alongSpan]) - alongCell(rect[along]) > longCells;
  const add = (rect: Rect) => {
    placed.push(rect);
    const wide = isLong(rect);
    for (let i = cell(rect[cross]); i <= cell(rect[cross] + rect[span]); i++) {
      if (wide) {
        push(long, i, rect);
        continue;
      }
      let column = cells.get(i);
      if (!column) cells.set(i, column = new Map());
      for (let j = alongCell(rect[along]); j <= alongCell(rect[along] + rect[alongSpan]); j++) push(column, j, rect);
    }
  };
  const pop = <K>(map: Map<K, Rect[]>, key: K) => {
    const list = map.get(key)!;
    list.pop();
    if (!list.length) map.delete(key);
  };
  for (const rect of initial) add(rect);
  return {
    add,
    get length() { return placed.length; },
    /** The first placed rect the probe overlaps, so a search can test it first at nearby positions. */
    blocker(rect: Rect, gap: number, accept?: (other: Rect) => boolean): Rect | undefined {
      const overlaps = (other: Rect) => routeLabelOverlaps(rect, other, gap) && (!accept || accept(other));
      const first = alongCell(rect[along] - gap), last = alongCell(rect[along] + rect[alongSpan] + gap);
      for (let i = cell(rect[cross] - gap); i <= cell(rect[cross] + rect[span] + gap); i++) {
        const hit = long.get(i)?.find(overlaps);
        if (hit) return hit;
        const column = cells.get(i);
        if (column) for (let j = first; j <= last; j++) {
          const found = column.get(j)?.find(overlaps);
          if (found) return found;
        }
      }
      return undefined;
    },
    forEachOverlap(rect: Rect, gap: number, visit: (other: Rect) => void) {
      this.blocker(rect, gap, other => { visit(other); return false; });
    },
    reset(length: number) {
      while (placed.length > length) {
        const rect = placed.pop()!;
        const wide = isLong(rect);
        for (let i = cell(rect[cross]); i <= cell(rect[cross] + rect[span]); i++) {
          if (wide) {
            pop(long, i);
            continue;
          }
          const column = cells.get(i)!;
          for (let j = alongCell(rect[along]); j <= alongCell(rect[along] + rect[alongSpan]); j++) pop(column, j);
          if (!column.size) cells.delete(i);
        }
      }
    },
  };
}

const detailMarks = <N extends GraphNode, E extends GraphEdge>({ marks }: DetailLayout<N, E>) =>
  new Map(marks.flatMap((mark) => (mark.entry.kind === "node" ? [mark.entry.node] :
    mark.entry.members).map(({ record }) => [record.id, mark] as const)));

export function horizontalRoutePorts<N extends GraphNode, E extends GraphEdge>(
  layout: DetailLayout<N, E>, edges: readonly TimelineEdge<E>[],
) {
  const marks = detailMarks(layout);
  const lanes = new Map(layout.laneBands.map(({ id }, index) => [id, index]));
  const laneOf = (entry: DetailLayout<N, E>["marks"][number]["entry"]) =>
    lanes.get(entry.kind === "node" ? entry.node.lane : entry.lane)!;
  const ports = new Map<string, readonly [number, number]>();
  for (const edge of edges) {
    const { id, source, target } = edge.record;
    const a = marks.get(source), b = marks.get(target);
    if (!a || !b || a === b && a.entry.kind === "group" ||
        !isBranch(edge) && Math.abs(laneOf(a.entry) - laneOf(b.entry)) > 1) continue;
    // An anchored horizontal card meets its lifespan at the card's bottom edge.
    ports.set(id, [layout.branchRails?.get(source) ?? a.origin.y, layout.branchRails?.get(target) ?? b.origin.y]);
  }
  return ports;
}

export function planDetailRelationships<N extends GraphNode, E extends GraphEdge>(
  view: TimelineView, length: number, layout: DetailLayout<N, E>, detail: DetailRelationships<N, E>,
) {
  const vertical = view.orientation === "vertical";
  const point = (along: number, cross: number): Point => vertical ? { x: cross, y: along } : { x: along, y: cross };
  const scale = renderTimeScale(view.domain, length);
  const marks = detailMarks(layout);
  const lanes = new Map(detail.timeline.nodes.filter((n) => n.bounds).map((n) => [n.record.id, n.lane]));
  const bands = new Map(layout.laneBands.map((b) => [b.id, b]));
  const starts = new Map(detail.timeline.nodes.flatMap((n) => {
    const band = bands.get(n.lane);
    return n.bounds && band ? [[n.record.id, point(scale.project(n.bounds.start), band.cross[0])] as const] : [];
  }));
  const ordered = [...detail.timeline.edges].sort((a, b) => a.record.id < b.record.id ? -1 : a.record.id > b.record.id ? 1 : 0);
  const bundles = new Map<string, TimelineEdge<E>[]>();
  for (const edge of ordered) {
    const { record, placement } = edge;
    const s = marks.get(record.source), t = marks.get(record.target);
    if ((!s && !t && (placement.kind !== "point" || !starts.has(record.source) && !starts.has(record.target))) ||
        !lanes.has(record.source) || !lanes.has(record.target) ||
        (s && s === t && s.entry.kind === "group" && detail.story?.([record.id]) !== "member" &&
          !(isYearBranch(edge) && layout.branchRails?.has(record.source)))) continue;
    const phrase = detail.phrase(record);
    const key = !detail.headlines && (phrase || detail.overview) && placement.kind === "point" ? JSON.stringify([record.source, record.kind, detail.type(record), edge.structural,
      phrase, placement.date.original.value, !!placement.date.original.approximate,
      lanes.get(record.target), detail.story?.([record.id])]) : JSON.stringify([record.id]);
    const bundle = bundles.get(key);
    if (bundle) bundle.push(edge); else bundles.set(key, [edge]);
  }
  const isSelected = (edges: readonly TimelineEdge<E>[]) => edges.some(({ record }) =>
    view.selection?.kind === "edge" && record.id === view.selection.id);
  const branches = [...bundles.values()].sort((a, b) => Number(isSelected(b)) - Number(isSelected(a)) || b.length - a.length)
    .map((edges) => {
      const { record, placement } = edges[0]!;
      const date = describePlacement(placement), phrase = detail.phrase(record);
      const names = [...new Set(edges.map((e) => e.record.target))].map(detail.label);
      const targets = targetList.format(names);
      const type = detail.type(record), description = detail.title(record);
      const relation = phrase || `has a ${type} relationship with`;
      const qualifier = !phrase && description !== type ? ` (${description})` : "";
      const sentence = (edges.length > 1 && detail.summary?.(edges.map((e) => e.record))?.trim()) ||
        `${detail.label(record.source)} ${relation} ${targets}${qualifier}`;
      const captionDate = detail.displayDate?.(placement) ?? date;
      const title = `${sentence} \u00b7 ${captionDate}`;
      const heading = detail.headlines?.get(record.id);
      const short = [heading, type].find((text) => text && text.length <= 32) ?? "Relationship";
      const caption = `${short} \u00b7 ${captionDate}`;
      const destination = marks.get(record.target)?.entry;
      const spoken = detail.overview && edges.length > 1 && destination?.kind === "group" &&
        edges.every(e => marks.get(e.record.target)?.entry === destination)
        ? `${edges.length} ${type} relationships: ${detail.label(record.source)} \u2192 ${destination.title}` : sentence;
      const ids = edges.map((e) => e.record.id);
      const emphasis = detail.story?.(ids);
      const putInOverflow = emphasis === "quiet" || (detail.headlines !== undefined && !detail.headlines.has(record.id)) ||
        detail.decades && edges.length === 1 && record.kind === "succession" && phrase === "became";
      return { edges, title, caption, spoken, ids, emphasis, putInOverflow };
    });
  return { marks, lanes, bands, starts, scale, branches };
}

export function detailCaptionTexts<N extends GraphNode, E extends GraphEdge>(
  plan: ReturnType<typeof planDetailRelationships<N, E>>, detail: DetailRelationships<N, E>,
) {
  const badges = new Set<string>(), endpoints = new Set<string>(), origins = new Set<string>();
  const { marks, starts, branches } = plan;
  for (const { caption, edges, emphasis, putInOverflow } of branches) {
    if (emphasis !== "quiet" && !putInOverflow) badges.add(caption);
    // A continuation can change between a curve and a stub as the reader scrolls.
    for (const edge of edges) {
      const { source, target } = edge.record;
      const branch = isBranch(edge);
      if (branch && marks.has(source)) origins.add(detail.label(source));
      if (emphasis === "quiet" && !branch) continue;
      if (marks.has(source) || starts.has(source)) endpoints.add(`To ${detail.label(target)}`);
      if (marks.has(target) || starts.has(target)) endpoints.add(`From ${detail.label(source)}`);
    }
  }
  return { badges, endpoints, origins };
}

export type MeasureDetailCaption = (text: string, endpoint?: boolean | "origin", narrow?: boolean | number,
  wrapPrefix?: boolean) => LabelSize;

export function* renderDetailRelationships<N extends GraphNode, E extends GraphEdge>(
  frame: PlotMarks, view: TimelineView, size: LabelSize, layout: DetailLayout<N, E>,
  wires: SVGGElement, labels: HTMLElement, occupied: Rect[], action: PlotAction, fit: PlotLabel, measure: MeasureDetailCaption,
  detail: DetailRelationships<N, E>, axisCross: number,
  memberOrigins: ReadonlyMap<string, Point>, headingStrips: ReadonlyMap<Rect, Rect>,
  measureBatch?: <T>(reads: readonly (() => T)[]) => T[],
  plan = planDetailRelationships(view, frame.length, layout, detail), chunked = false, batchCaptionProbes = false,
  visibility?: PlotVisibility, retainAction?: (key: string) => boolean, retainControl?: (node: Element) => boolean,
) {
  const { element, vertical, point, within } = frame;
  const along = vertical ? "y" : "x", cross = vertical ? "x" : "y";
  const { marks, lanes, bands, starts, scale, branches } = plan;
  const reservePredecessors = branches.some(({ edges: [edge] }) => edge && isBranch(edge) && namedStart(edge.placement));
  const shortLabel = detail.shortLabel;
  const shortNames = new Map<string, string>();
  if (shortLabel && reservePredecessors) {
    const predecessors = new Set(branches.flatMap(({ edges: [edge] }) =>
      edge && isBranch(edge) && namedStart(edge.placement) ? [edge.record.source] : []));
    for (const { record } of detail.timeline.nodes) if (predecessors.has(record.id)) {
      const short = shortLabel(record)?.trim();
      if (short) shortNames.set(record.id, short);
    }
  }
  const start = scale.project(detail.timeline.extent?.start ?? view.domain.start) - 300;
  const end = scale.project(detail.timeline.extent?.end ?? view.domain.end) + 300;
  const bounds = vertical ? { x: axisCross, y: start, width: layout.crossExtent - axisCross, height: end - start } :
    { x: start, y: axisCross, width: end - start, height: layout.crossExtent - axisCross };
  const overflow: HTMLButtonElement[] = [];
  const terminals = element("g", { class: "gt-detail-terminals" }, frame.group);
  const originLeaders = element("g", {}, terminals);
  const coords = (p: Point) => `${p.x} ${p.y}`;
  const space = captionSpace(occupied, cross);
  const fixedSpace = reservePredecessors ? captionSpace([], cross) : undefined;
  const fixedLabels = new Map<Rect, { hide(): void; show(): void }>();
  let displaced = new Set<Rect>();
  const displace = (rect: Rect) => fixedSpace?.forEachOverlap(rect, 3, other => displaced.add(other));
  const headings = [...headingStrips.values()];
  let shiftedHeadings = headings;
  const blocker = (rect: Rect, gap: number, ignoreFixed = false, useHeadingBoxes = false) =>
    space.blocker(rect, gap, useHeadingBoxes ? other => !headingStrips.has(other) : undefined) ??
    (useHeadingBoxes ? shiftedHeadings.find(heading => routeLabelOverlaps(rect, heading, gap)) : undefined) ??
    (!ignoreFixed ? fixedSpace?.blocker(rect, gap, other => !displaced.has(other)) : undefined);
  const onPathBlocked = (rect: Rect) => blocker(rect, 2) !== undefined;
  // A leader can move a label, never its junction. Prefer the nearest clear space.
  const nearest = (p: Point, box: LabelSize, radius: number, step = 16, region = bounds, gap = 3,
    maxLeader?: number, ignoreFixed = false, accept?: (rect: Rect) => boolean, useHeadingBoxes = false) => {
    const candidate = { ...box, x: 0, y: 0 };
    const maxX = region.x + region.width - box.width, maxY = region.y + region.height - box.height;
    const recent: Rect[] = [];
    for (let r = 0; r <= radius && box.width <= region.width && box.height <= region.height; r += step) {
      for (let dx = -r; dx <= r; dx += step) {
        const x = Math.max(region.x, Math.min(maxX, p.x + dx - box.width / 2));
        const upper = r - Math.abs(dx);
        for (const dy of upper ? [upper, -upper] : [0]) {
          candidate.x = x;
          candidate.y = Math.max(region.y, Math.min(maxY, p.y + dy - box.height / 2));
          if (maxLeader !== undefined && distanceToRect(p, candidate) > maxLeader) continue;
          if (recent.some(other => routeLabelOverlaps(candidate, other, gap))) continue;
          const hit = blocker(candidate, gap, ignoreFixed, useHeadingBoxes);
          if (!hit) {
            if (!accept || accept(candidate)) return { ...candidate };
            continue;
          }
          if (recent.unshift(hit) > 4) recent.pop();
        }
      }
    }
    return undefined;
  };
  const labelLeader = (p: Point, rect: Rect, parent: SVGGElement, name = "gt-leader") =>
    frame.line(p, { x: Math.max(rect.x, Math.min(p.x, rect.x + rect.width)),
      y: Math.max(rect.y, Math.min(p.y, rect.y + rect.height)) }, name, parent);
  const overflowLabel = (button: HTMLButtonElement) => {
    visibility?.forget(button);
    button.remove();
    button.classList.remove("gt-edge-label", "gt-edge-label-text", "gt-junction-compact", "gt-junction-prefix-wrap");
    button.removeAttribute("style");
    overflow.push(button);
  };
  const searchRadius = (box: LabelSize, reach: number, step: number) =>
    Math.ceil((Math.SQRT2 * reach + (box.width + box.height) / 2) / step) * step;
  const compactTip = (text: string, wrapPrefix = false) => {
    const name = text.slice("From ".length);
    const prefix = wrapPrefix ? "From\n" : "From ";
    const sample = `${prefix}${Array.from(name).slice(0, 2).join("")}\u2026`;
    const label = wrapPrefix ? prefix + name.replace(/\s+/g, " ") : text;
    const width = measure(sample, true, measure(sample, true).width, wrapPrefix).width;
    return { text: label, box: measure(label, true, width, wrapPrefix), wrapPrefix };
  };
  const fitPredecessor = (text: string, short: string | undefined, at: Point, endpoint: true | "origin", region: Rect,
    compactOnly = false, ignoreFixed = true, preferShort = false): PredecessorCaption | undefined => {
    const origin = endpoint === "origin";
    const place = (box: LabelSize, radius: number, step: number, gap = 3) =>
      nearest(at, box, radius, step, region, gap, origin ? predecessorReach : undefined, ignoreFixed);
    const compact = short || text;
    if (!compactOnly) {
      if (preferShort && short && short !== text) {
        const box = measure(short, endpoint);
        const rect = place(box, searchRadius(box, predecessorReach, 2), 2, 1);
        if (rect) return { rect, text: short, compact: false };
      }
      const full = measure(text, endpoint);
      const near = place(full, 48, 8);
      if (near) return { rect: near, text, compact: false };
      const wrap = measure(text, endpoint, true);
      if (wrap.width < full.width) {
        const rect = place(wrap, 64, 8);
        if (rect) return { rect, text, compact: false };
      }
      if (short && short !== text) {
        const rect = place(measure(short, endpoint), 64, 8);
        if (rect) return { rect, text: short, compact: false };
      }
      const widths = origin ? [96, 72, 48] : [112, 88];
      for (const width of widths) {
        const rect = place(measure(compact, endpoint, width), 64, 4);
        if (rect) return { rect, text: compact, compact: true };
      }
    }
    // Keep more of the name by giving up the decorative gap before shrinking the text box again.
    const smallest = origin ? measure(compact, endpoint,
      Math.max(32, measure(`${Array.from(compact).slice(0, 2).join("")}\u2026`, endpoint).width)) : compactTip(compact).box;
    const minimum = smallest.width;
    const tight = compactOnly ? [minimum] : origin ? [40, 36, minimum] : [72, minimum];
    for (const width of tight) {
      const rect = place(measure(compact, endpoint, width), 64, 2, 1);
      if (rect) return { rect, text: compact, compact: true };
    }
    // Search by box center, but bound the actual leader to its nearest edge.
    // A continuation can reach farther than a source name because its source dot is offscreen.
    const reach = origin ? predecessorReach : continuationReach;
    const searchCompact = (box: LabelSize, step: number) =>
      nearest(at, box, searchRadius(box, reach, step), step, region, 1, reach, ignoreFixed);
    const rect = searchCompact(smallest, origin ? 2 : 4);
    if (rect) return { rect, text: compact, compact: true };
    if (!origin) {
      const wrapped = compactTip(compact, true);
      const rect = searchCompact(wrapped.box, 2);
      if (rect) return { rect, text: wrapped.text, compact: true, wrapPrefix: true };
    }
    return undefined;
  };
  const packIncoming = <T extends Predecessor>(items: readonly T[], region: Rect, placements: Map<T, PredecessorCaption>,
    missing: ReadonlySet<T>) => {
    const groups = new Map<string, T[]>();
    for (const item of items) {
      const key = coords(item.at);
      const group = groups.get(key);
      if (group) group.push(item);
      else groups.set(key, [item]);
    }
    for (const group of groups.values()) {
      if (group.length < 2 || !group.some(item => missing.has(item))) continue;
      // Pack inputs sharing a tip before one caption takes the gap the others need.
      const gap = 3;
      const at = group[0]!.at;
      const pack = (parts: ReturnType<typeof compactTip>[], stacked: boolean) => {
        const axis = stacked ? "height" : "width";
        let offset = 0;
        const boxes = parts.map(({ box }) => {
          const rect = { ...box, x: stacked ? 0 : offset, y: stacked ? offset : 0 };
          offset += box[axis] + gap;
          return rect;
        });
        const size = { width: stacked ? Math.max(...boxes.map(box => box.width)) : offset - gap,
          height: stacked ? offset - gap : Math.max(...boxes.map(box => box.height)) };
        const translate = (box: Rect, at: Point) => ({ ...box, x: box.x + at.x, y: box.y + at.y });
        const slot = nearest(at, size, searchRadius(size, continuationReach, 2), 2, region, 1, continuationReach, true,
          rect => boxes.every(box => distanceToRect(at, translate(box, rect)) <= continuationReach));
        if (!slot) return false;
        for (const [i, { text, wrapPrefix }] of parts.entries()) {
          const rect = translate(boxes[i]!, slot);
          placements.set(group[i]!, { rect, text, compact: true, wrapPrefix });
          space.add(rect);
        }
        return true;
      };
      for (const wrapPrefix of [false, true]) {
        const parts = group.map(item => compactTip(item.short ?? item.text, wrapPrefix));
        if (pack(parts, false) || pack(parts, true)) break;
      }
    }
  };
  const planNames = <T extends Predecessor>(items: readonly T[], endpoint: true | "origin", region: Rect) => {
    const reserved = space.length;
    const plan = (order: readonly T[], missing?: ReadonlySet<T>) => {
      const placements = new Map<T, PredecessorCaption>();
      if (missing && endpoint === true) packIncoming(items, region, placements, missing);
      for (const item of order) {
        if (placements.has(item)) continue;
        const named = fitPredecessor(item.text, item.short, item.at, endpoint, region, Boolean(missing), true, item.preferShort);
        if (named) { placements.set(item, named); space.add(named.rect); }
      }
      space.reset(reserved);
      return placements;
    };
    const placements = plan(items);
    if (placements.size === items.length || items.length < 2) return placements;
    // A wider name can use the only slot a neighbor can reach.
    const missing = items.filter(item => !placements.has(item));
    const compact = plan([...missing, ...placements.keys()], new Set(missing));
    if (compact.size <= placements.size) return placements;
    for (const [item, original] of placements) {
      if (compact.has(item) && !Array.from(compact).some(([other, named]) =>
        other !== item && routeLabelOverlaps(original.rect, named.rect, 3))) compact.set(item, original);
    }
    return compact;
  };
  const put = (button: HTMLButtonElement, text: string, p: Point, parent: SVGGElement,
    curve?: { path: PathGeometry; length: number }, retained = false, region = bounds,
    named?: PredecessorCaption, fixed = false) => {
    const endpoint = button.classList.contains("gt-wire-stub");
    if (endpoint && button.textContent !== (named?.text ?? text)) button.textContent = named?.text ?? text;
    button.classList.toggle("gt-junction-compact", Boolean(named?.compact));
    if (endpoint) button.classList.toggle("gt-junction-prefix-wrap", Boolean(named?.wrapPrefix));
    const box = named?.rect ?? measure(text, endpoint);
    const onPath = !named && curve && placeRouteLabel(curve.path, box, bounds, onPathBlocked,
      { width: bounds.x + bounds.width, height: bounds.y + bounds.height }, curve.length);
    // A caption wraps narrower before it gives up its place beside the plot.
    const near = named || onPath ? undefined : nearest(p, box, 240, 16, region);
    const narrow = named || onPath || near || !detail.narrowPlot ? undefined :
      nearest(p, measure(text, endpoint, true), 240, 16, region);
    const rect = named?.rect ?? (onPath || near || narrow);
    button.classList.toggle("gt-edge-label-wrap", !endpoint && !!narrow);
    if (!rect) {
      overflowLabel(button);
      return;
    }
    const leader = !onPath ? labelLeader(p, rect, parent) : undefined;
    button.classList.add("gt-edge-label", "gt-edge-label-text");
    const mount = () => {
      fit(button, rect.x, rect.y, rect, labels);
      visibility?.layer(button, rect, () => retained || Boolean(retainControl?.(button)));
    };
    mount();
    if (fixed && fixedSpace) {
      fixedSpace.add(rect);
      fixedLabels.set(rect, {
        hide() { visibility?.forget(button); button.remove(); leader?.remove(); },
        show() { if (leader) parent.append(leader); mount(); },
      });
    } else {
      space.add(rect);
      if (named) displace(rect);
    }
    return leader;
  };
  const scrolling: { a: number; b?: number; paint: (aVisible: boolean, bVisible: boolean) => void }[] = [];
  let laneBounds = bounds, visibleBounds = bounds, placedBranchTip = false;
  let timeNear = 0, timeFar = frame.length;
  const timeVisible = (p: Point) => p[along] >= timeNear && p[along] <= timeFar;
  const captions: (() => void)[] = [];
  const branchCaptions: (() => void)[] = [];
  const permanentTips: (() => void)[] = [];
  type PredecessorTip = Predecessor & { name: string; shortName: string | undefined; wire: SVGGElement;
    place(named?: PredecessorCaption): void; drop(): void };
  const predecessorTips: PredecessorTip[] = [];
  const tipCaptions: { label: HTMLSpanElement; leader: SVGLineElement }[] = [];
  const continuationTips: (() => void)[] = [];
  type Origin = Predecessor & { required: boolean; captionReach: number;
    label?: HTMLSpanElement; leader?: SVGLineElement };
  const origins = new Map<string, Origin>();
  const branchPaths = new Map<string, number>();
  const badgeTexts = new Set<string>(), endpointTexts = new Set<string>(), originTexts = new Set<string>();
  const batchSize = 12;
  let processed = 0;
  for (const { edges, title, caption, spoken, ids, emphasis, putInOverflow } of branches) {
    if (chunked && processed++ % batchSize === 0 && processed > 1) yield;
    const first = edges[0]!, { record, placement } = first;
    const branch = isBranch(first);
    const required = branch && namedStart(placement);
    const key = JSON.stringify(ids);
    detail.register(key, edges, title);
    const badge = action(ids.length > 1 ? "route" : "edge", ids.length > 1 ? key : record.id,
      `${spoken} \u00b7 ${spokenPlacement(placement)}`, caption);
    badge.title = `${detail.type(record)}: ${title}`;
    const wire = element("g", { class: "gt-calendar-route" }, wires);
    const ends = element("g", { class: "gt-calendar-route" }, terminals);
    wire.dataset.routeIds = ends.dataset.routeIds = key;
    if (branch) wire.dataset.branchRoute = ends.dataset.branchRoute = "";
    if (emphasis) wire.dataset.story = ends.dataset.story = emphasis;
    const selected = view.selection?.kind === "edge" && ids.includes(view.selection.id);
    const retained = selected || Boolean(visibility && retainAction?.(badge.dataset.gtAction!));
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    const include = (...points: Point[]) => {
      if (!visibility) return;
      for (const { x, y } of points) {
        left = Math.min(left, x); right = Math.max(right, x);
        top = Math.min(top, y); bottom = Math.max(bottom, y);
      }
    };
    const activeTips: Element[] | undefined = visibility ? [] : undefined;
    const emphasize = () => {
      for (const part of [wire, ends]) part.toggleAttribute("data-active", selected || badge.matches(":hover, :focus-visible"));
    };
    for (const e of ["focus", "blur", "mouseenter", "mouseleave"]) badge.addEventListener(e, emphasize);
    if (selected) for (const part of [wire, ends]) part.setAttribute("data-active", "");
    const stroke = (d: string, parent = wire) => {
      element("path", { d, class: "gt-route-gap" }, parent);
      return element("path", { d, class: `gt-route ${first.structural ? "gt-structural" : "gt-reference"}` }, parent);
    };
    const stub = (at: Point, other: string, prefix: string, direction: number, edgeId: string, permanent = true) => {
      const tip = point(within(at[along] + direction * 18), at[cross] + direction * routeStubCrossReach);
      include(at, tip);
      const segment = element("g", {}, wire);
      const name = detail.label(other);
      const text = `${prefix} ${name}`;
      const short = shortNames.get(other);
      const nameTip = emphasis !== "quiet" || branch;
      if (nameTip) endpointTexts.add(text);
      const drawTip = () => stroke(`M ${coords(at)} L ${coords(tip)}`, segment);
      // A node trace snapshots every stroke, including continuations revealed by later scrolling.
      const eagerStroke = permanent || detail.traceContinuations;
      if (eagerStroke) {
        drawTip();
        if (!permanent) segment.style.display = "none";
      }
      const createTip = () => {
        const button = createButton(wire.ownerDocument, text);
        button.setAttribute("aria-label", `Reveal ${name}. ${title}`);
        if (required && prefix === "From") button.title = text;
        button.className = "gt-wire-stub";
        button.dataset.gtAction = memberActionKey("stub", [edgeId, prefix]);
        button.addEventListener("click", (event) => { event.stopPropagation(); detail.reveal(other); });
        activeTips?.push(button);
        return button;
      };
      const fixed = permanent && !branch ? createTip() : undefined;
      let leader: SVGLineElement | undefined;
      if (fixed && nameTip) permanentTips.push(() =>
        put(fixed, text, tip, wire, undefined, retained || Boolean(retainAction?.(fixed.dataset.gtAction!)),
          bounds, undefined, true));
      let button = fixed;
      let neededOverflow = false;
      const paint = (show: boolean, neitherVisible: boolean) => {
        if (!button) {
          if (!show) return;
          if (!eagerStroke) drawTip();
          button = createTip();
        }
        segment.style.display = show ? "" : "none";
        leader?.remove();
        if (show && nameTip) {
          if (branch) placedBranchTip = true;
          const region = !branch ? bounds : timeVisible(at) ? visibleBounds : laneBounds;
          const control = button;
          const place = (named?: PredecessorCaption) => {
            leader = put(control, text, tip, wire, undefined, false, region, named);
            neededOverflow ||= overflow.includes(control);
          };
          if (required && prefix === "From" && timeVisible(at)) {
            predecessorTips.push({ at: tip, text, short: short ? `From ${short}` : undefined, place,
              name, shortName: short, wire,
              drop: () => { overflowLabel(control); neededOverflow = true; } });
          } else continuationTips.push(place);
        } else if (neitherVisible && neededOverflow) {
          // Keep the fallback reachable as the reader scrolls down to its disclosure.
          overflowLabel(button);
        } else {
          visibility?.forget(button);
          button.remove();
        }
      };
      if (permanent && branch) scrolling.push({ a: at[cross], paint: visible => paint(visible, !visible) });
      return paint;
    };
    let labelAt: Point | undefined, labelCurve: { path: PathGeometry; length: number } | undefined;
    for (const edge of edges) {
      const { source, target } = edge.record;
      const sm = marks.get(source), tm = marks.get(target);
      const a = memberOrigins.get(source) ?? starts.get(source);
      const b = memberOrigins.get(target) ?? starts.get(target);
      const fromLane = lanes.get(source)!, toLane = lanes.get(target)!;
      const start = routeStart(placement);
      const datesAt = start && scale.project(start.anchorDay ?? start.firstDay);
      const sa = a && point(within(datesAt ?? a[along]), a[cross]);
      if (a && start && (start.anchorDay === null || placement.kind === "uncertain")) {
        const end = placement.kind === "uncertain" ? placement.window.afterLastDay : start.afterLastDay;
        const early = scale.project(start.firstDay), late = scale.project(end);
        const from = point(within(early), a[cross]), to = point(within(late), a[cross]);
        include(from, to);
        frame.line(from, to, "gt-route gt-reference", wire);
      }
      const card = tm?.label;
      const targetOnPlot = b && frame.visible(b[along]) && card && tm.entry.kind === "node" && !layout.branchRails?.has(target);
      const port = targetOnPlot && detail.columns && sa ? columnCurve(sa, card) : undefined;
      const tb = b && (port ? port.target : targetOnPlot ? point(Math.max(card[along], Math.min(b[along], card[along] +
        (vertical ? card.height : card.width))), card[cross] + (vertical ? card.width : card.height)) :
        b);
      if (branch && sa && sm && a && frame.visible(datesAt ?? a[along])) {
        const id = JSON.stringify([source, sa.x, sa.y]);
        const origin = origins.get(id);
        const year = start?.precision === "year";
        const preferShort = year && Boolean(layout.branchRails?.has(source));
        const captionReach = year && !preferShort ? continuationReach : predecessorReach;
        if (origin) {
          origin.required ||= required;
          origin.captionReach = Math.max(origin.captionReach, captionReach);
        }
        else {
          const text = detail.label(source);
          origins.set(id, { at: sa, text, short: shortNames.get(source), required, captionReach, preferShort });
          originTexts.add(text);
          space.add({ x: sa.x - 5, y: sa.y - 5, width: 10, height: 10 });
        }
        const member = sm.entry.kind === "group" ? sm.entry.members.find(node => node.record.id === source) : undefined;
        const glyph = member ? glyphFor({ kind: "node", node: member }, scale.project) : sm.glyph;
        const railStart = glyph.startPrecision?.[1] ?? glyph.start;
        const railEnd = glyph.ending === "ongoing" ? scale.project(detail.timeline.extent?.end ?? view.domain.end) :
          glyph.end ?? glyph.endPrecision?.[0] ?? railStart;
        // Only emphasize a real lifespan segment; a gap or uncertain span is not a lifespan.
        if (glyph.kind !== "uncertain" && sa[along] > railStart && sa[along] <= railEnd) {
          frame.line(point(Math.max(railStart, sa[along] - 18), sa[cross]), sa, "gt-route-origin-rail", ends);
        }
        element("circle", { cx: sa.x, cy: sa.y, r: junctionRadius,
          class: start?.anchorDay != null && placement.kind !== "uncertain" ? "gt-route-source" : "gt-route-origin-window" }, ends);
        include(sa);
      }
      const remote = (!branch && emphasis !== "member" &&
        (detail.narrowOverview && fromLane !== toLane && sm && tm &&
          sm.glyph.kind !== "point" && tm.glyph.kind !== "point" ||
          Math.abs(detail.timeline.lanes.indexOf(fromLane) - detail.timeline.lanes.indexOf(toLane)) > 1)) ||
        !sm || !tm ||
        !a || !b || !frame.visible(b[along]) || !frame.visible(datesAt ?? a[along]) ||
        Math.abs(a[cross] - b[cross]) >= detail.viewportCross - axisCross;
      if (remote) {
        if (sa && bands.has(fromLane)) labelAt ??= sa;
        if (sa && bands.has(fromLane)) stub(sa, target, "To", 1, edge.record.id);
        if (tb && bands.has(toLane)) { stub(tb, source, "From", -1, edge.record.id); labelAt ??= tb; }
      } else if (sa && tb) {
        const bend = Math.max(sa[cross], tb[cross]) + 22;
        const curve = element("g", {}, wire);
        const tips = element("g", {}, ends);
        const gap = tb[cross] - sa[cross];
        let fan = 0;
        if (branch) {
          const endpoints = `${coords(sa)} | ${coords(tb)}`;
          const index = branchPaths.get(endpoints) ?? 0;
          branchPaths.set(endpoints, index + 1);
          // Grouped predecessors can share both ports. Spread their curves, not their dated endpoints.
          fan = 24 * Math.ceil(index / 2) * (index % 2 ? 1 : -1);
        }
        const bow = (vertical ? 1 : -1) * Math.min(48, Math.abs(gap) / 4);
        let [c1, c2] = branch && gap
          ? [point(within(sa[along] + bow), sa[cross] + gap / 3),
            point(within(tb[along] + bow), tb[cross] - gap / 3)]
          : port?.controls ?? [point(sa[along], bend), point(tb[along], bend)];
        if (fan) {
          c1 = point(within(c1[along] + fan), c1[cross]);
          c2 = point(within(c2[along] + fan), c2[cross]);
        }
        include(sa, c1, c2, tb);
        stroke(`M ${coords(sa)} C ${coords(c1)} ${coords(c2)} ${coords(tb)}`, curve);
        // Geometry comes entirely from the curve; keep reads off the SVG tree.
        const path = cubicCurve(sa, c1, c2, tb);
        if (!branch && start?.anchorDay != null && placement.kind !== "uncertain") {
          element("circle", { cx: sa.x, cy: sa.y, r: 2.5, class: "gt-route-source" }, tips);
        }
        const pathLength = path.getTotalLength();
        const tip = path.getPointAtLength(Math.max(0, pathLength - 3));
        element("path", { d: "M -5,-3 L 0,0 L -5,3", class: "gt-route gt-route-arrow",
          transform: `translate(${tb.x} ${tb.y}) rotate(${Math.atan2(tb.y - tip.y, tb.x - tip.x) * 180 / Math.PI})` }, tips);
        if (!labelCurve) {
          labelCurve = { path, length: pathLength };
          labelAt = path.getPointAtLength(pathLength / 2);
        }
        if (sa[cross] !== tb[cross]) {
          const to = stub(sa, target, "To", 1, edge.record.id, false), from = stub(tb, source, "From", -1, edge.record.id, false);
          scrolling.push({ a: sa[cross], b: tb[cross], paint(aVisible, bVisible) {
            const oneVisible = aVisible !== bVisible, neitherVisible = !aVisible && !bVisible;
            curve.style.display = tips.style.display = oneVisible ? "none" : "";
            to(oneVisible && (!branch || aVisible), neitherVisible);
            from(oneVisible && (!branch || bVisible), neitherVisible);
          } });
        }
      }
    }
    if (labelAt) {
      const anchor = labelAt;
      if (putInOverflow) {
        badge.textContent = title;
        overflow.push(badge);
      } else {
        badgeTexts.add(caption);
        let leader: SVGLineElement | undefined;
        const place = () => {
          leader?.remove();
          leader = put(badge, caption, anchor, wire, labelCurve, retained, bounds, undefined, !branch);
          const text = overflow.at(-1) === badge ? title : caption;
          if (badge.textContent !== text) badge.textContent = text;
        };
        (branch ? branchCaptions : captions).push(place);
      }
    }
    if (visibility && left !== Infinity) {
      // A leader may reach 240 px away from the path; include it even when only the leader is in view.
      const box = { x: left - 248, y: top - 248, width: right - left + 496, height: bottom - top + 496 };
      const keep = () => retained || Boolean(retainControl &&
        (retainControl(badge) || activeTips?.some(retainControl)));
      visibility.layer(wire, box, keep);
      visibility.layer(ends, box, keep);
    }
  }
  if (chunked) yield;
  const reads = [...Array.from(badgeTexts, text => () => measure(text)),
    ...Array.from(endpointTexts, text => () => measure(text, true)),
    ...Array.from(originTexts, text => () => measure(text, "origin")),
    ...Array.from(originTexts, text => () => measure(text, "origin", true))];
  if (measureBatch && batchCaptionProbes) {
    for (let i = 0; i < reads.length; i += 64) {
      if (i) yield;
      measureBatch(reads.slice(i, i + 64));
    }
  } else measureBatch?.(reads);
  // The hidden endpoint is more useful than a second copy of the relationship caption.
  const placeCaptions = function* (items: (() => void)[]) {
    for (const place of items) {
      if (chunked && processed++ % batchSize === 0 && processed > 1) yield;
      place();
    }
  };
  if (chunked) yield;
  processed = 0;
  if (origins.size) frame.noteEncoding({ id: "branch-source", label: "Named junction: split or merger source" });
  const headingFallbacks = new Map<Origin, Rect>();
  const clearOrigin = ({ label, leader }: Origin) => {
    if (label) { visibility?.forget(label); label.remove(); }
    if (leader) { visibility?.forget(leader); leader.remove(); }
  };
  const paintOrigin = (origin: Origin, region: Rect, named?: PredecessorCaption) => {
    const { at, text, required } = origin;
    let rect = named?.rect;
    if (!required) {
      const full = measure(text, "origin");
      const near = nearest(at, full, 48, 16, region);
      const wrap = near ? undefined : measure(text, "origin", true);
      rect = near ??
        (wrap && (detail.narrowPlot || wrap.width < full.width) ? nearest(at, wrap, 64, 8, region) : undefined) ??
        nearest(at, full, 128, 16, region);
    }
    if (!rect) {
      clearOrigin(origin);
      return;
    }
    if (origin.leader) { visibility?.forget(origin.leader); origin.leader.remove(); }
    const label = origin.label ??= labels.ownerDocument.createElement("span");
    label.className = "gt-route-origin-name";
    if (label.style.visibility) label.style.visibility = "";
    label.classList.toggle("gt-junction-compact", Boolean(named?.compact));
    if (label.textContent !== (named?.text ?? text)) label.textContent = named?.text ?? text;
    label.title = text;
    label.setAttribute("aria-hidden", "true");
    const leader = origin.leader = labelLeader(at, rect, originLeaders, "gt-route-origin-leader");
    fit(label, rect.x, rect.y, rect, labels);
    visibility?.layer(label, rect, () => false);
    visibility?.layer(leader, { x: Math.min(at.x, rect.x), y: Math.min(at.y, rect.y),
      width: Math.max(at.x, rect.x + rect.width) - Math.min(at.x, rect.x),
      height: Math.max(at.y, rect.y + rect.height) - Math.min(at.y, rect.y) }, () => false);
    space.add(rect);
  };
  const fixedCaptions = view.focusedLane !== undefined ? [...permanentTips, ...captions] : [...captions, ...permanentTips];
  // Where no control fits, a plain caption still names the predecessor; Key and lists keeps its reveal action.
  const fitPlainCaption = ({ at, text: name, short: shortName }: Predecessor, region: Rect,
    reach = continuationReach, useHeadingBoxes = false): PredecessorCaption | undefined => {
    const place = (box: LabelSize, step = 4) =>
      nearest(at, box, searchRadius(box, reach, step), step, region, 1, reach, true, undefined, useHeadingBoxes);
    const full = measure(name, "origin");
    let rect = place(full);
    if (rect) return { rect, text: name, compact: false };
    const wrap = measure(name, "origin", true);
    if (wrap.width < full.width && (rect = place(wrap))) return { rect, text: name, compact: false };
    if (shortName && shortName !== name && (rect = place(measure(shortName, "origin")))) {
      return { rect, text: shortName, compact: false };
    }
    const compact = shortName || name;
    const minimum = Math.max(32, measure(`${Array.from(compact).slice(0, 2).join("")}\u2026`, "origin").width);
    for (const width of [96, 72, 48, minimum]) {
      if (width < minimum) continue;
      rect = place(measure(compact, "origin", width), width === minimum ? 2 : 4);
      if (rect) return { rect, text: compact, compact: true };
    }
    return undefined;
  };
  const paintTipCaption = (tip: PredecessorTip, { rect, text, compact }: PredecessorCaption) => {
    const label = labels.ownerDocument.createElement("span");
    label.className = "gt-route-origin-name";
    label.classList.toggle("gt-junction-compact", compact);
    label.textContent = text;
    label.title = tip.text;
    label.setAttribute("aria-hidden", "true");
    const leader = labelLeader(tip.at, rect, tip.wire);
    fit(label, rect.x, rect.y, rect, labels);
    visibility?.layer(label, rect, () => false);
    visibility?.layer(leader, { x: Math.min(tip.at.x, rect.x), y: Math.min(tip.at.y, rect.y),
      width: Math.max(tip.at.x, rect.x + rect.width) - Math.min(tip.at.x, rect.x),
      height: Math.max(tip.at.y, rect.y + rect.height) - Math.min(tip.at.y, rect.y) }, () => false);
    space.add(rect);
    displace(rect);
    tipCaptions.push({ label, leader });
  };
  yield* placeCaptions(fixedCaptions);
  const fixedRects = space.length, fixedOverflow = overflow.length;
  let prior: string | undefined, lastNear = NaN, lastFar = NaN;
  return { terminals, overflow, keepOriginNamesClear: (offset: number) => {
    for (const [{ label, leader }, rect] of headingFallbacks) {
      // Headings stay fixed while the fallback captions travel with the plot during a pan.
      const screenRect = { ...rect, [along]: rect[along] + offset };
      const value = headings.some(heading => routeLabelOverlaps(screenRect, heading, 1)) ? "hidden" : "";
      if (label && label.style.visibility !== value) label.style.visibility = value;
      if (leader && leader.style.visibility !== value) leader.style.visibility = value;
    }
  }, paintLaneContinuations: (scroll: number, near = scroll + axisCross, far = scroll + detail.viewportCross,
    [startTime, endTime]: readonly [number, number] = [0, frame.length], offset = 0) => {
    const outside = (x: number) => x < near || x > far;
    const mask = scrolling.map(({ a, b }) => Number(!outside(a)) + 2 * Number(b !== undefined && !outside(b))).join("");
    if (mask === prior && (!(placedBranchTip || origins.size) ||
      near === lastNear && far === lastFar && startTime === timeNear && endTime === timeFar)) return;
    prior = mask;
    lastNear = near; lastFar = far;
    timeNear = startTime; timeFar = endTime;
    headingFallbacks.clear();
    // The sticky axis covers the scrolled lanes before near; keep named tips out of it.
    laneBounds = vertical ? { ...bounds, x: near, width: far - near } : { ...bounds, y: near, height: far - near };
    visibleBounds = vertical ? { ...laneBounds, y: timeNear, height: timeFar - timeNear } :
      { ...laneBounds, x: timeNear, width: timeFar - timeNear };
    placedBranchTip = false;
    space.reset(fixedRects);
    overflow.length = fixedOverflow;
    const previousDisplaced = displaced;
    displaced = new Set();
    const overscan: Origin[] = [], secondary: Origin[] = [], required: Origin[] = [];
    for (const origin of origins.values()) {
      if (outside(origin.at[cross])) clearOrigin(origin);
      else if (!timeVisible(origin.at)) overscan.push(origin);
      else if (origin.required) required.push(origin);
      else secondary.push(origin);
    }
    if (layout.branchRails?.size) required.sort((a, b) => a.at[along] - b.at[along] || a.at[cross] - b.at[cross]);
    const placements = planNames(required, "origin", visibleBounds);
    for (const origin of required) {
      const named = placements.get(origin);
      if (!named && origin.captionReach > predecessorReach) continue;
      if (named) displace(named.rect);
      paintOrigin(origin, visibleBounds, named);
    }
    // Coarse-year cards can consume the entire nearby gap; reuse the plain-caption fallback
    // after reserving all names that already fit, without changing exact-day placement.
    for (const origin of required) if (!placements.has(origin) && origin.captionReach > predecessorReach) {
      const named = fitPlainCaption(origin, visibleBounds, origin.captionReach);
      if (named) displace(named.rect);
      paintOrigin(origin, visibleBounds, named);
    }
    // On tight phone year rails only, reuse the empty part of the heading strip as a last resort.
    if (headings.length && required.some(origin => origin.preferShort && !placements.has(origin))) {
      shiftedHeadings = offset ? headings.map(heading => ({ ...heading, [along]: heading[along] - offset })) : headings;
      for (const origin of required) {
        if (!origin.preferShort || placements.has(origin)) continue;
        const named = fitPlainCaption(origin, visibleBounds, predecessorReach, true);
        if (!named) continue;
        displace(named.rect);
        paintOrigin(origin, visibleBounds, named);
        headingFallbacks.set(origin, named.rect);
      }
    }
    for (const { label, leader } of tipCaptions) {
      visibility?.forget(label); label.remove();
      visibility?.forget(leader); leader.remove();
    }
    tipCaptions.length = 0;
    predecessorTips.length = continuationTips.length = 0;
    scrolling.forEach(({ paint }, i) => paint(mask[i] === "1" || mask[i] === "3", mask[i] === "2" || mask[i] === "3"));
    const tipNames = planNames(predecessorTips, true, visibleBounds);
    for (const [tip, named] of tipNames) tip.place(named);
    for (const tip of predecessorTips) {
      if (tipNames.has(tip)) continue;
      const caption = fitPlainCaption({ ...tip, text: tip.name, short: tip.shortName }, visibleBounds);
      if (!caption) tip.place();
      else {
        tip.drop();
        paintTipCaption(tip, caption);
      }
    }
    // Keep fixed captions and leaders in place unless a new predecessor name needs their slot.
    for (const rect of displaced) if (!previousDisplaced.has(rect)) fixedLabels.get(rect)!.hide();
    for (const rect of previousDisplaced) if (!displaced.has(rect)) fixedLabels.get(rect)!.show();
    for (const origin of secondary) paintOrigin(origin, visibleBounds);
    // Keep names ready for panning, without letting offscreen names displace visible ones.
    for (const origin of overscan) paintOrigin(origin, laneBounds, origin.required
      ? fitPredecessor(origin.text, origin.short, origin.at, "origin", laneBounds, false, false) : undefined);
    for (const place of continuationTips) place();
    // The named junction and continuation take priority over the event badge.
    for (const place of branchCaptions) place();
  } };
}
