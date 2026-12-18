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
export const anchoredLaneGutter = 4;
export const preferredVerticalCard = 132;
// Narrowest card a crowded narrow lane accepts to show co-dated members side by side.
const narrowSplitCard = 64;
export const detailLifespanPitch = 22;
const fitLifespanRail = 11;
// At double lane width, reserve one split rail and the card gap before widening two cards.
export const verticalCardGrowth = Math.floor((anchoredLaneChrome - (detailLifespanPitch - fitLifespanRail) - anchoredTrackGap) / 2);

export function laneZoomFactor(fittedSpan: number, visibleSpan: number) {
  return Math.min(2, 1 + Math.max(0, Math.log2(fittedSpan / visibleSpan)) / 4);
}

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
  role?: string) {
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
  timeline: Timeline<N, E>, view: TimelineView, length: number, crossStart: number, width: number,
  title: (members: Member<N>[]) => string,
  measure: (entries: TimelineEntry<N>[], cardWidth: (lane: string) => number) => LabelSize[],
  heading: (lane: string) => LabelSize | undefined,
  milestones: ReadonlySet<string> = new Set(),
  laneZoom = 1, fitCardWidth = width, extentEnd = timeline.extent?.end ?? view.domain.end,
  laneLimit = Infinity, laneGrowthLimit = Infinity, trackLimit = 0,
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
  const memberTracks = new Map<string, { track: number; pitch: number }>();
  const geometry = new Map<string, { size: number; rail: number; cardWidth: number; packSize: number }>();
  const point = (along: number, across: number) => vertical ? { x: across, y: along } : { x: along, y: across };
  for (const [lane, nodes] of lanes) {
    nodes.sort((a, b) => a.bounds.start - b.bounds.start || a.record.id.localeCompare(b.record.id));
    const ends: number[] = [];
    const tracks = nodes.map(node => {
      entries.push({ kind: "node", node });
      const available = ends.findIndex(end => end <= node.bounds.start);
      const track = available < 0 ? ends.length : available;
      ends[track] = node.placement.kind === "interval" && node.placement.end.kind === "ongoing" ? extentEnd : node.bounds.end;
      return track;
    });
    const extra = Math.max(0, ends.length - 1);
    const h = heading(lane);
    const chrome = (h ? (vertical ? h.width : h.height) + 4 : 0) + anchoredLaneChrome;
    const fit = chrome + (vertical ? fitCardWidth : 66);
    const growth = (laneZoom - 1) * Math.min(fit, laneGrowthLimit);
    const fitPitch = Math.min(7, fitLifespanRail / Math.max(1, extra));
    const zoomedPitch = fitPitch + (detailLifespanPitch - fitPitch) * Math.min(1, (laneZoom - 1) * 2);
    const pitch = Math.min(zoomedPitch, (fitLifespanRail + growth) / Math.max(1, extra));
    nodes.forEach(({ record }, i) => memberTracks.set(record.id, { track: tracks[i]!, pitch }));
    const rail = Math.max(0, extra * pitch - fitLifespanRail);
    // Narrow lanes cap rail growth, so their cards keep the shared zoomed width rather than ceding it to the rail.
    const cardWidth = vertical && laneLimit === Infinity && laneGrowthLimit === Infinity
      ? Math.min(width, fitCardWidth + Math.floor(Math.max(0, growth - rail) + 1e-6)) : width;
    const size = Math.min(laneLimit, fit + growth);
    // A capped lane keeps its narrow width, but may widen up to the uncapped zoom growth (within trackLimit)
    // when packing needs another card track, so co-dated cards split instead of clustering.
    geometry.set(lane, { size, rail, cardWidth,
      packSize: Math.max(size, Math.min(laneLimit, trackLimit, fit * laneZoom)) });
  }
  const measureEntries = () => measure(entries, lane => geometry.get(lane)!.cardWidth);
  const measuredPacking = vertical || laneZoom > 1;
  let sizes = measuredPacking ? measureEntries() : [];
  const members = (e: TimelineEntry<N>) => e.kind === "node" ? [e.node] : e.members;
  const crossSize = (size: LabelSize) => vertical ? size.width : size.height;
  const alongSize = (size: LabelSize) => vertical ? size.height : size.width;
  // Zoomed lanes pack parallel tracks while each track's own deepest card, plus gaps, fits the lane's card room.
  const rooms = new Map<string, number>();
  if (laneZoom > 1) {
    for (const lane of lanes.keys()) {
      const h = heading(lane);
      const chrome = (h ? (vertical ? h.width : h.height) + 4 : 0) + anchoredLaneChrome;
      const { packSize, rail } = geometry.get(lane)!;
      rooms.set(lane, packSize - chrome - rail);
    }
  }
  // The final pass's track choices are kept so placement honors the per-track depths that made them fit.
  let assigned: number[] = [];
  const initial = entries.slice();
  // A summary can be taller than its first member. Recheck only while a pass reduces the number of cards.
  const pack = () => { for (;;) {
    const next: TimelineEntry<N>[] = [];
    assigned = [];
    let activeLane: string | undefined;
    const slots: { index: number; end: number; depth: number }[] = [];
    const grouped = new Map<number, Member<N>[]>();
    entries.forEach((entry, i) => {
      const row = members(entry);
      const start = row[0]!;
      if (activeLane !== start.lane) {
        activeLane = start.lane;
        slots.length = 0;
      }
      const at = (start.bounds.start - view.domain.start) * pixels;
      const end = at + (measuredPacking ? alongSize(sizes[i]!) : width);
      const room = rooms.get(start.lane);
      const depth = room === undefined ? 0 : crossSize(sizes[i]!);
      const total = slots.reduce((sum, slot, k) => sum + slot.depth + (k ? anchoredTrackGap : 0), 0);
      const fits = (k: number) => room !== undefined && (slots.length === 0 || (slots.length === 1 && k === 0) ||
        (k < slots.length ? total - slots[k]!.depth + Math.max(slots[k]!.depth, depth)
          : total + anchoredTrackGap + depth) <= room + 1e-6);
      // An overflow milestone starts the next cluster when this lane cannot otherwise pack parallel cards.
      const free = slots.findIndex((slot, k) => (fits(k) || k === slots.length - 1) &&
        slot.end + anchoredTrackGap - 1e-6 <= at);
      if (free >= 0 || slots.length === 0 || fits(slots.length) || milestones.has(start.record.id)) {
        const k = free < 0 ? slots.length : free;
        slots[k] = { index: next.length, end, depth: Math.max(free < 0 ? 0 : slots[k]!.depth, depth) };
        assigned[next.length] = k;
        next.push(entry);
        return;
      }
      // Extend the most recent colliding card, keeping its true start and reserving the union footprint.
      const slot = slots.reduce((latest, candidate) => candidate.index > latest.index ? candidate : latest);
      const target = grouped.get(slot.index) ?? [...members(next[slot.index]!)];
      for (const member of row) target.push(member);
      grouped.set(slot.index, target);
      slot.end = Math.max(slot.end, end);
      slot.depth = Math.max(slot.depth, depth);
    });
    if (next.length === entries.length) break;
    for (const [index, batch] of grouped) {
      batch.sort((a, b) => a.bounds.start - b.bounds.start || a.record.id.localeCompare(b.record.id));
      const start = batch[0]!;
      next[index] = { kind: "group", members: batch, lane: start.lane, title: title(batch),
        id: JSON.stringify(batch.map(n => n.record.id).sort()),
        bounds: { start: start.bounds.start, end: batch.reduce((end, node) => Math.max(end, node.bounds.end), start.bounds.end) } };
    }
    entries.splice(0, entries.length, ...next);
    if (measuredPacking) sizes = measureEntries();
  } };
  pack();
  // A narrow lane that still clusters can trade card width for a second track within its widest allowed size.
  if (trackLimit > 0 && laneZoom > 1) {
    const widths = new Map<string, number>();
    for (const entry of entries) {
      if (entry.kind !== "group" || widths.has(entry.lane)) continue;
      const lane = geometry.get(entry.lane)!;
      const split = Math.floor((rooms.get(entry.lane)! - anchoredTrackGap) / 2);
      if (split >= narrowSplitCard && split < lane.cardWidth) {
        widths.set(entry.lane, lane.cardWidth);
        lane.cardWidth = split;
      }
    }
    if (widths.size) {
      const packed = { entries: entries.slice(), sizes, assigned };
      // Lanes pack independently, so only the narrowed lanes are re-measured and re-packed.
      entries.splice(0, entries.length, ...initial.filter(e => widths.has(members(e)[0]!.lane)));
      sizes = measureEntries();
      pack();
      // Keep a narrowed lane only where it dissolves a whole cluster and leaves every other cluster intact;
      // peeling one member off a larger cluster would misname the rest.
      const groups = (list: TimelineEntry<N>[], lane: string) => new Set(list.flatMap(e =>
        e.kind === "group" && e.lane === lane ? [e.id] : []));
      for (const [lane, cardWidth] of widths) {
        const before = groups(packed.entries, lane);
        const after = groups(entries, lane);
        if (after.size < before.size && [...after].every(id => before.has(id))) continue;
        geometry.get(lane)!.cardWidth = cardWidth;
        widths.delete(lane);
      }
      const fresh = { entries: entries.slice(), sizes, assigned };
      entries.length = 0;
      sizes = [];
      assigned = [];
      // Both packings keep lane order, so take each lane's contiguous segment from the packing it keeps.
      for (const lane of lanes.keys()) {
        const from = widths.has(lane) ? fresh : packed;
        from.entries.forEach((entry, i) => {
          if (members(entry)[0]!.lane !== lane) return;
          assigned[entries.length] = from.assigned[i]!;
          entries.push(entry);
          sizes.push(from.sizes[i]!);
        });
      }
    }
  }
  if (!measuredPacking) sizes = measureEntries();
  let index = 0;
  let extraTracks = 0;
  for (const lane of lanes.keys()) {
    const top = cross;
    const h = heading(lane);
    const titleBox = h ? { ...h, ...point(0, top) } : null;
    const rail = top + (h ? (vertical ? h.width : h.height) + 4 : 0);
    const geometryForLane = geometry.get(lane)!;
    const card = rail + 20 + geometryForLane.rail;
    const placed: { entry: TimelineEntry<N>; glyph: ReturnType<typeof glyphFor>; size: LabelSize; track: number }[] = [];
    const ends: number[] = [];
    const depths: number[] = [];
    while (index < entries.length && members(entries[index]!)[0]!.lane === lane) {
      const entry = entries[index]!;
      const glyph = glyphFor(entry, scale.project);
      const packed = rooms.has(lane) ? assigned[index] : undefined;
      const size = sizes[index++]!;
      const free = ends.findIndex(end => end + 8 - 1e-6 <= glyph.start);
      const track = packed ?? (free < 0 ? ends.length : free);
      ends[track] = glyph.start + (vertical ? size.height : size.width);
      depths[track] = Math.max(depths[track] ?? 0, vertical ? size.width : size.height);
      placed.push({ entry, glyph, size, track });
    }
    extraTracks += Math.max(0, depths.length - 1);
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
    cross = Math.max(top + geometryForLane.size,
      rail + geometryForLane.rail + (depths.length ? depth : vertical ? width : 0) + anchoredLaneChrome);
    layout.laneBands.push({ id: lane, cross: [top, cross - anchoredLaneGutter], title: titleBox });
  }
  return { ...layout, crossExtent: cross, extraTracks, memberTracks };
}
