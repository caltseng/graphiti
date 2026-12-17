import type { GraphEdge, GraphNode } from "./index.js";
import type { LabelSize, Timeline, TimelineEntry, TimelineMark, TimelineView, layoutTimeline } from "./timeline.js";
import { timeScale } from "./timeline-viewport.js";
import { glyphFor } from "./timeline-glyph.js";
import { describeDate, describeMonthDate, describePlacement } from "./timeline-annotations.js";
import { decorateDetailGroup } from "./timeline-groups.js";
import { decorateDatedCard } from "./timeline-detail-cards.js";
import type { TimelineLevel } from "./timeline-level.js";

type Member<N> = Extract<TimelineEntry<N>, { kind: "node" }>["node"];

export const anchoredLaneChrome = 32;
export const anchoredTrackGap = 8;
export const preferredVerticalCard = 132;

export function clusterSpan<N>(members: readonly Member<N>[], level: TimelineLevel, spoken = false) {
  const date = level === "months" ? describeMonthDate : describeDate;
  const first = members[0]!.placement;
  const start = first.kind === "interval" ? date(first.start) : first.kind === "point" ? date(first.date) :
    first.kind === "uncertain" ? date(first.earliest) : "";
  const last = members.reduce((a, b) => b.bounds.end > a.bounds.end ? b : a).placement;
  const hasEnd = (kind: "unknown" | "ongoing") => members.some(({ placement: p }) =>
    p.kind === "interval" && p.end.kind === kind);
  const end = hasEnd("ongoing") ? spoken ? "present" : "now" : hasEnd("unknown") ? spoken ? "unknown" : "?" :
    last.kind === "interval" && last.end.kind === "known" ? date(last.end.date) :
      last.kind === "point" ? date(last.date) : last.kind === "uncertain" ? date(last.latest) : start;
  return start === end ? start : `${start}${spoken ? " to " : "–"}${end}`;
}

export function dressCard<N>(button: HTMLButtonElement, entry: TimelineEntry<N>, level: TimelineLevel,
  role?: string, compact = false) {
  if (compact) {
    const title = button.ownerDocument.createElement("span");
    title.className = "gt-fit-card-title";
    title.append(...button.childNodes);
    button.append(title);
  }
  if (entry.kind === "group") {
    decorateDetailGroup(button, `${entry.members.length} members · ${clusterSpan(entry.members, level)}`, true);
  } else {
    decorateDatedCard(button, { context: false, role,
      dates: describePlacement(entry.node.placement, level === "months" ? describeMonthDate : describeDate) });
  }
}

/**
 * Form connected components of intersecting card footprints before projecting into the moving window.
 * A record in `milestones` never joins an earlier card: it starts its own card (or a cluster of later colliding
 * records) at its true date, on the first card track of its lane that its footprint does not overlap.
 */
export function anchoredLayout<N extends GraphNode, E extends GraphEdge>(
  timeline: Timeline<N, E>, view: TimelineView, length: number, crossStart: number, width: (lane: string) => number,
  title: (members: Member<N>[]) => string,
  measure: (entries: TimelineEntry<N>[]) => LabelSize[], heading: (lane: string) => LabelSize | undefined,
  milestones: ReadonlySet<string> = new Set(),
) {
  const vertical = view.orientation === "vertical";
  const scale = timeScale(view.domain, length);
  const pixels = length / (view.domain.end - view.domain.start);
  const lanes = new Map(timeline.lanes.map(id => [id, [] as Member<N>[]]));
  for (const node of timeline.nodes) if (node.bounds) lanes.get(node.lane)?.push({ ...node, bounds: node.bounds });
  const edges = new Map<string, typeof timeline.edges[number][]>();
  for (const edge of timeline.edges) {
    const row = edges.get(edge.record.source) ?? [];
    row.push(edge);
    edges.set(edge.record.source, row);
  }
  const layout: ReturnType<typeof layoutTimeline<N, E>> = { marks: [], groups: [], containers: [], routes: [],
    omitted: [], unplaced: timeline.nodes.filter(n => !n.bounds), laneBands: [], crossExtent: 0 };
  let cross = crossStart + 6;
  const entries: TimelineEntry<N>[] = [];
  const point = (along: number, across: number) => vertical ? { x: across, y: along } : { x: along, y: across };
  for (const nodes of lanes.values()) {
    nodes.sort((a, b) => a.bounds.start - b.bounds.start || a.record.id.localeCompare(b.record.id));
    for (const node of nodes) entries.push({ kind: "node", node });
  }
  let sizes = vertical ? measure(entries) : [];
  const members = (e: TimelineEntry<N>) => e.kind === "node" ? [e.node] : e.members;
  // A summary can be taller than its first member. Recheck only while a pass reduces the number of cards.
  for (;;) {
    const next: TimelineEntry<N>[] = [];
    for (let i = 0; i < entries.length;) {
      const first = entries[i]!;
      const start = members(first)[0]!;
      const batch: Member<N>[] = [];
      let right = 0;
      do {
        const row = members(entries[i]!);
        const offset = (row[0]!.bounds.start - start.bounds.start) * pixels;
        if (batch.length && (row[0]!.lane !== start.lane || offset >= right + 8 - 1e-6 ||
          milestones.has(row[0]!.record.id))) break;
        right = Math.max(right, offset + (vertical ? sizes[i]!.height : width(start.lane)));
        batch.push(...row);
        i++;
      } while (i < entries.length);
      if (batch.length === members(first).length) next.push(first);
      else next.push({ kind: "group", members: batch, lane: start.lane,
        title: title(batch),
        id: JSON.stringify(batch.map(n => n.record.id).sort()),
        bounds: { start: start.bounds.start, end: Math.max(...batch.map(n => n.bounds.end)) } });
    }
    if (next.length === entries.length) break;
    entries.splice(0, entries.length, ...next);
    if (vertical) sizes = measure(entries);
  }
  if (!vertical) sizes = measure(entries);
  let index = 0;
  const extraTracks = new Map<string, number>();
  for (const lane of lanes.keys()) {
    const top = cross;
    const h = heading(lane);
    const titleBox = h ? { ...h, ...point(0, top) } : null;
    const rail = top + (h ? (vertical ? h.width : h.height) + 4 : 0);
    const card = rail + 20;
    // Cards normally share one track; only a milestone overlapping an earlier card's footprint opens another.
    const placed: { entry: TimelineEntry<N>; glyph: ReturnType<typeof glyphFor>; size: LabelSize; track: number }[] = [];
    const ends: number[] = [];
    const depths: number[] = [];
    while (index < entries.length && members(entries[index]!)[0]!.lane === lane) {
      const entry = entries[index]!;
      const glyph = glyphFor(entry, scale.project);
      const size = sizes[index++]!;
      const free = ends.findIndex(end => end + 8 - 1e-6 <= glyph.start);
      const track = free < 0 ? ends.length : free;
      ends[track] = glyph.start + (vertical ? size.height : size.width);
      depths[track] = Math.max(depths[track] ?? 0, vertical ? size.width : size.height);
      placed.push({ entry, glyph, size, track });
    }
    if (depths.length > 1) extraTracks.set(lane, depths.length - 1);
    let depth = 0;
    const offsets = depths.map((size, track) => {
      if (track) depth += anchoredTrackGap;
      const offset = depth;
      depth += size;
      return offset;
    });
    for (const { entry, glyph, size, track } of placed) {
      const mark: TimelineMark<N> = { entry, glyph, origin: point(glyph.start, rail + 6),
        label: { ...point(glyph.start, card + offsets[track]!), ...size },
        hit: { ...point(glyph.start - 12, rail - 6), width: 24, height: 24 } };
      layout.marks.push(mark);
      if (entry.kind === "group") {
        const ids = new Set(entry.members.map(n => n.record.id));
        layout.groups.push({ mark, internalEdges: entry.members.flatMap(n =>
          edges.get(n.record.id)?.filter(e => ids.has(e.record.target)) ?? []) });
      }
    }
    cross = rail + (depths.length ? depth : vertical ? width(lane) : 0) + anchoredLaneChrome;
    layout.laneBands.push({ id: lane, cross: [top, cross - 4], title: titleBox });
  }
  return { ...layout, crossExtent: cross, extraTracks };
}
