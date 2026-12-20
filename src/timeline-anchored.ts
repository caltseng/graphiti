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
const cardInset = 12;
const compactRailPitch = 8;
export const yearSourcePitch = 24;
// Trailing lane padding beyond the rail inset, gutter and one compact rail offset.
const sparePadding = anchoredLaneChrome - (cardInset + anchoredLaneGutter + compactRailPitch);
export const verticalCardGrowth = 6;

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
  laneLimit = Infinity, laneGrowthLimit = Infinity, trackLimit = 0, absorbOverflow = false,
  sourceTracks?: ReadonlyMap<string, { slots: ReadonlyMap<string, number>; count: number }>,
  sourcePitch = yearSourcePitch,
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
  const geometry = new Map<string, { size: number; cardWidth: number; packSize: number }>();
  const branchRails = new Map<string, number>();
  const point = (along: number, across: number) => vertical ? { x: across, y: along } : { x: along, y: across };
  for (const [lane, nodes] of lanes) {
    nodes.sort((a, b) => a.bounds.start - b.bounds.start || a.record.id.localeCompare(b.record.id));
    for (const node of nodes) entries.push({ kind: "node", node });
    const h = heading(lane);
    const chrome = (h ? (vertical ? h.width : h.height) + 4 : 0) + anchoredLaneChrome;
    const fit = chrome + (vertical ? fitCardWidth : 66);
    const growth = (laneZoom - 1) * Math.min(fit, laneGrowthLimit);
    const size = Math.min(laneLimit, fit + growth);
    // A capped lane keeps its narrow width, but may widen up to the uncapped zoom growth (within trackLimit)
    // when packing needs another card track, so co-dated cards split instead of clustering.
    geometry.set(lane, { size, cardWidth: width,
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
      // Lanes that absorb whole-word overflow may also pack into their trailing padding.
      rooms.set(lane, geometry.get(lane)!.packSize - chrome + (absorbOverflow ? sparePadding : 0));
    }
  }
  const initial = entries.slice();
  let assigned: number[] = [];
  // A summary can be taller than its first member. Recheck only while a pass reduces the number of cards.
  const pack = () => { for (;;) {
    const next: TimelineEntry<N>[] = [];
    assigned = [];
    let activeLane: string | undefined;
    let coDatedEnd = 0, keepCoDated = false;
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
      const foldIntoPeer = i < coDatedEnd && keepCoDated;
      if (i >= coDatedEnd) {
        coDatedEnd = i + 1;
        keepCoDated = false;
        if (!vertical && room !== undefined && entry.kind === "node" && !milestones.has(start.record.id)) {
          let required = depth;
          while (coDatedEnd < entries.length) {
            const peer = entries[coDatedEnd]!;
            if (peer.kind !== "node" || peer.node.lane !== start.lane ||
                peer.node.bounds.start !== start.bounds.start || milestones.has(peer.node.record.id)) break;
            required += anchoredTrackGap + crossSize(sizes[coDatedEnd++]!);
          }
          // Do not peel members off a same-date cohort that cannot fit even in an empty lane.
          keepCoDated = required > room + 1e-6;
        }
      }
      const total = slots.reduce((sum, slot, k) => sum + slot.depth + (k ? anchoredTrackGap : 0), 0);
      const fits = (k: number) => room !== undefined && (slots.length === 0 || (slots.length === 1 && k === 0) ||
        (k < slots.length ? total - slots[k]!.depth + Math.max(slots[k]!.depth, depth)
          : total + anchoredTrackGap + depth) <= room + 1e-6);
      // An overflow milestone starts the next cluster when this lane cannot otherwise pack parallel cards.
      const free = slots.findIndex((slot, k) => (fits(k) || k === slots.length - 1) &&
        slot.end + anchoredTrackGap - 1e-6 <= at);
      if (!foldIntoPeer && (free >= 0 || slots.length === 0 || fits(slots.length) || milestones.has(start.record.id))) {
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
  // Spend spare padding only on the narrow retry, where cluster membership is checked below.
  if (trackLimit > 0 && laneZoom > 1) {
    const baseRooms = new Map(rooms);
    const tried = new Set<string>(), kept = new Set<string>();
    for (const attempt of [0, 1]) {
      const widths = new Map<string, number>();
      for (const entry of entries) {
        if (entry.kind !== "group" || widths.has(entry.lane) || kept.has(entry.lane) ||
            (attempt === 1 && (!tried.has(entry.lane) ||
              entries.some(e => e.kind === "group" && e.lane === entry.lane && members(e).length > 2)))) continue;
        const lane = geometry.get(entry.lane)!;
        const room = baseRooms.get(entry.lane)!;
        // When whole words keep a co-dated pair closed, retry with each card at its own narrowest width and let the
        // cards alone span up to the plot budget; the lane title may then scroll out of view beside them.
        const reach = attempt ? Math.max(room, trackLimit - anchoredLaneChrome) : room;
        const split = attempt ? narrowSplitCard
          : Math.min(lane.cardWidth, Math.floor((room + sparePadding - anchoredTrackGap) / 2));
        if (split >= narrowSplitCard && 2 * lane.cardWidth + anchoredTrackGap > room) {
          tried.add(entry.lane);
          widths.set(entry.lane, lane.cardWidth);
          lane.cardWidth = split;
          rooms.set(entry.lane, reach + sparePadding);
        }
      }
      if (!widths.size) break;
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
        if (after.size < before.size && [...after].every(id => before.has(id))) {
          kept.add(lane);
          continue;
        }
        geometry.get(lane)!.cardWidth = cardWidth;
        rooms.set(lane, baseRooms.get(lane)!);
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
    const laneStart = top + (h ? (vertical ? h.width : h.height) + 4 : 0);
    const sources = sourceTracks?.get(lane);
    const gutter = (sources?.count ?? 0) * sourcePitch;
    const rail = laneStart + gutter;
    if (sources) for (const [id, slot] of sources.slots) {
      branchRails.set(id, laneStart + (slot + .5) * sourcePitch);
    }
    const geometryForLane = geometry.get(lane)!;
    const card = rail + cardInset;
    const placed: { entry: TimelineEntry<N>; glyph: ReturnType<typeof glyphFor>; size: LabelSize;
      track: number; line: number }[] = [];
    const cardEnds: number[] = [];
    const ends: number[][] = [];
    const depths: number[] = [];
    while (index < entries.length && members(entries[index]!)[0]!.lane === lane) {
      const entry = entries[index]!;
      const glyph = glyphFor(entry, scale.project);
      let slot = assigned[index]!;
      const size = sizes[index++]!;
      if (!measuredPacking) {
        // Preserve Fit clusters while giving wide, whole-word cards enough room at their true dates.
        const free = cardEnds.findIndex(end => end + anchoredTrackGap - 1e-6 <= glyph.start);
        slot = free < 0 ? cardEnds.length : free;
        cardEnds[slot] = glyph.start + size.width;
      }
      const end = members(entry).some(({ placement }) => placement.kind === "interval" && placement.end.kind === "ongoing")
        ? scale.project(extentEnd) : Math.max(glyph.endPrecision?.[1] ?? glyph.end ?? glyph.start,
          glyph.startPrecision?.[1] ?? glyph.start);
      const rails = ends[slot] ??= [];
      const free = rails.findIndex(end => end + anchoredTrackGap <= glyph.start);
      const line = end <= glyph.start ? 0 : free < 0 ? rails.length : free;
      if (end > glyph.start) rails[line] = end;
      depths[slot] = Math.max(depths[slot] ?? 0, crossSize(size));
      placed.push({ entry, glyph, size, track: slot, line });
    }
    extraTracks += Math.max(0, depths.length - 1);
    const cardDepth = depths.reduce((sum, size) => sum + size, 0) + Math.max(0, depths.length - 1) * anchoredTrackGap;
    // Whole-word cards wider than planned spend the lane's trailing padding before widening the plot.
    const borrowed = absorbOverflow ? Math.min(sparePadding,
      Math.max(0, rail + cardDepth + anchoredLaneChrome - top - gutter - geometryForLane.size)) : 0;
    const cardExtent = Math.max(top + gutter + geometryForLane.size,
      rail + (depths.length ? cardDepth : vertical ? width : 0) + anchoredLaneChrome - borrowed);
    const offsetsNeeded = ends.reduce((sum, rails) => sum + Math.max(0, rails.length - 1), 0);
    // Share the unused lane space between overlapping lifespans without widening the packed cards.
    const railPitch = offsetsNeeded ? Math.min(Math.max(compactRailPitch, ...depths),
      (cardExtent - rail - cardDepth - cardInset - anchoredLaneGutter) / offsetsNeeded) : 0;
    let depth = 0;
    const offsets = depths.map((size, track) => {
      if (track) depth += anchoredTrackGap;
      const offset = depth;
      depth += size + Math.max(0, ends[track]!.length - 1) * railPitch;
      return offset;
    });
    for (const { entry, glyph, size, track, line } of placed) {
      const across = card + offsets[track]! + line * railPitch + (vertical ? 0 : depths[track]! - size.height);
      const sourceRail = entry.kind === "node" ? branchRails.get(entry.node.record.id) : undefined;
      const mark: TimelineMark<N> = { entry, glyph, origin: point(glyph.start, sourceRail ?? across + (vertical ? 0 : size.height)),
        label: { ...point(glyph.start, across), ...size },
        hit: { ...point(glyph.start - 12, across - 12), width: 24, height: 24 } };
      layout.marks.push(mark);
      if (entry.kind === "group") {
        const ids = new Set(entry.members.map(n => n.record.id));
        layout.groups.push({ mark, internalEdges: entry.members.flatMap(n =>
          edges.get(n.record.id)?.filter(e => ids.has(e.record.target)) ?? []) });
      }
    }
    cross = cardExtent;
    layout.laneBands.push({ id: lane, cross: [top, cross - anchoredLaneGutter], title: titleBox });
  }
  return { ...layout, crossExtent: cross, extraTracks, ...(branchRails.size ? { branchRails } : {}) };
}
