import type { GraphEdge, GraphNode } from "./index.js";
import type {
  LabelSize, Point, Timeline, TimelineEdge, TimelineEntry, TimelineGlyph, TimelineLaneBand, TimelineMark,
  TimelineNode, TimelineOrientation, TimelineView, layoutTimeline,
} from "./timeline.js";
import { timeScale } from "./timeline-viewport.js";
import type { TimelineLevel } from "./timeline-level.js";
import type { MarkRenderer } from "./timeline-plot-contract.js";
import { describePlacement } from "./timeline-annotations.js";
import { decorateDatedCard, detailCardContent } from "./timeline-detail-cards.js";
import { decorateDetailGroup } from "./timeline-groups.js";

type Placed<N> = Extract<TimelineEntry<N>, { kind: "node" }>["node"];
type Rect = Point & LabelSize;

/** Below this plot width detail levels default to one vertical column. */
export const narrowPlotWidth = 600;
/** Cross-axis pitch of one lifespan track in a vertical column. */
export const columnTrack = 12;
const trackInset = 6;
const leaderGap = 8;
const laneGap = 16;
const cardGap = 8;
const minCard = 120;
const laneBudget = 232;
/** Cross-axis width of one lane column with two lifespan tracks and the narrowest card, including its gap. */
export const columnLaneMinimum = 4 + 2 * columnTrack + trackInset + leaderGap + minCard + laneGap;
const pixelsPerYear: Readonly<Record<Exclude<TimelineLevel, "overview">, number>> = { decades: 34, years: 110, months: 420 };

export function verticalPanelHeight(flowing: boolean, vertical: boolean, limit: number, windowHeight: number): number {
  return flowing && vertical ? Math.min(limit, Math.max(640, windowHeight - 130)) : 0;
}

export function verticalPanelSize(enabled: boolean, width: number, axisCross: number, laneCount: number, zoomed: boolean): number {
  const columnBudget = zoomed && width >= 600 ? 170 : 100;
  return enabled ? Math.min(laneCount, Math.max(1, Math.floor((width - axisCross - 6) / columnBudget))) : laneCount;
}

/** Vertical page-flow detail levels use shared card columns; other vertical plots keep the foundation. */
export function usesVerticalColumns(level: TimelineLevel, vertical: boolean, flowing: boolean, rotated: boolean): boolean {
  return vertical && flowing && !rotated && level !== "overview";
}

/**
 * Narrow plots read detail levels top to bottom and return to horizontal for the overview.
 * An explicit orientation choice always wins.
 */
export function narrowDetailOrientation(
  level: TimelineLevel, width: number, current: TimelineOrientation, explicit: boolean,
): TimelineOrientation {
  if (explicit || width <= 0 || width >= narrowPlotWidth) return current;
  return level === "overview" ? "horizontal" : "vertical";
}

/** Proportional time-axis length: one constant pixels-per-day for the whole visible domain. */
export function columnTimeLength(level: TimelineLevel, spanDays: number, narrow: boolean, limit: number, minimum: number): number {
  const perYear = pixelsPerYear[level === "overview" ? "decades" : level] * (narrow ? 1.9 : 1);
  return Math.round(Math.max(Math.min(minimum, limit), Math.min(limit, spanDays / 365.2425 * perYear)));
}

export function columnCapacity(width: number, crossStart: number): number {
  return width < narrowPlotWidth ? 1 : Math.max(1, Math.floor((width - crossStart - 4) / laneBudget));
}

/**
 * Lanes shown as columns, in model order. A host or reader choice is kept (trimmed to capacity, most
 * recent choices first); otherwise the first lanes with entries in view fill the available columns.
 */
export function chooseColumns(
  lanes: readonly string[], chosen: readonly string[] | undefined, capacity: number, occupied: (lane: string) => boolean,
): string[] {
  const known = chosen?.filter((lane, index) => lanes.includes(lane) && chosen.indexOf(lane) === index) ?? [];
  const picked = known.length ? known.slice(-Math.max(1, capacity)) :
    [...lanes.filter(occupied), ...lanes.filter((lane) => !occupied(lane))].slice(0, Math.max(1, capacity));
  return lanes.filter((lane) => picked.includes(lane));
}

/** Toggle one lane in a reader's choice: single-column plots replace it; full plots drop the oldest choice. */
export function toggleColumn(shown: readonly string[], lane: string, capacity: number): string[] {
  if (capacity <= 1) return [lane];
  if (shown.includes(lane)) return shown.length > 1 ? shown.filter((other) => other !== lane) : [...shown];
  return [...shown, lane].slice(-capacity);
}

function glyphFor<N>(entry: TimelineEntry<N>, project: (day: number) => number): TimelineGlyph {
  const base = { startPrecision: null, endPrecision: null, ending: null };
  if (entry.kind === "group") {
    return { ...base, kind: "group", start: project(entry.bounds.start), end: project(entry.bounds.end) };
  }
  const { placement, bounds } = entry.node;
  const range = (date: { firstDay: number; afterLastDay: number }): [number, number] =>
    [project(date.firstDay), project(date.afterLastDay)];
  if (placement.kind === "unplaced") throw new TypeError("Unplaced nodes do not have timeline glyphs.");
  if (placement.kind === "point") {
    const { date } = placement;
    const start = project(date.anchorDay ?? date.firstDay);
    return { ...base, kind: "point", start, end: date.anchorDay === null ? null : start,
      startPrecision: date.anchorDay === null ? range(date) : null };
  }
  if (placement.kind === "uncertain") {
    return { ...base, kind: "uncertain", start: project(bounds.start), end: project(bounds.end) };
  }
  const { start, end } = placement;
  const endDate = end.kind === "known" ? end.date : null;
  return {
    kind: "interval", start: project(start.anchorDay ?? start.firstDay),
    end: endDate?.anchorDay != null && start.anchorDay !== null ? project(endDate.anchorDay) : null,
    startPrecision: start.anchorDay === null ? range(start) : null,
    endPrecision: endDate === null ? null : endDate.anchorDay === null ? range(endDate)
      : start.anchorDay === null ? [project(endDate.anchorDay), project(endDate.anchorDay)] : null,
    ending: end.kind,
  };
}

export interface VerticalColumnOptions<N> {
  /** Lanes to draw, in order. */
  readonly lanes: readonly string[];
  /** Time-axis length in CSS pixels. */
  readonly length: number;
  /** Cross-axis start after the pinned date labels. */
  readonly crossStart: number;
  /** Available cross-axis width. */
  readonly width: number;
  /** Space above the time axis available for lane titles. */
  readonly header: number;
  readonly narrow: boolean;
  /** Exact editorial sets (`detailMembership`); a set is stacked only when every member is in view. */
  readonly membership?: ReadonlyMap<string, string>;
  readonly groupTitle: (members: readonly TimelineNode<N>[]) => string;
  readonly measureTitleMinimum?: (entry: TimelineEntry<N>) => number;
  readonly measureCard: (node: TimelineNode<N>, width: number) => LabelSize;
  readonly measureGroup: (title: string, members: readonly TimelineNode<N>[], bounds: { start: number; end: number },
    width: number) => LabelSize;
  readonly measureLaneTitle: (lane: string, width: number) => LabelSize | undefined;
}

export type VerticalColumnLayout<N extends GraphNode, E extends GraphEdge> = ReturnType<typeof layoutTimeline<N, E>> & {
  /** Bottom of the lowest card; at least the time-axis length. */
  readonly alongExtent: number;
  /** False when the requested columns need more than the available width. */
  readonly fits: boolean;
};

/**
 * Time runs down at one proportional scale. Each lane is a column of thin lifespan tracks (a body reuses the
 * first track whose previous lifespan ended) and one shared card column. A card starts level with its true
 * start date and moves down only when the card above it needs the space; anchors never move.
 */
export function layoutVerticalColumns<N extends GraphNode, E extends GraphEdge>(
  timeline: Timeline<N, E>, view: TimelineView, options: VerticalColumnOptions<N>,
): VerticalColumnLayout<N, E> {
  const { length, domain } = { length: options.length, domain: view.domain };
  if (!(length > 0) || !Number.isFinite(length)) throw new RangeError("Vertical columns need a positive time length.");
  const scale = timeScale(domain, length);
  const project = (day: number) => scale.project(day);
  const within = (along: number) => Math.max(0, Math.min(length, along));
  const inView = (node: Placed<N>) => node.bounds.start < domain.end && (node.bounds.end > domain.start ||
    node.placement.kind === "interval" && node.placement.end.kind === "ongoing");
  const placed = timeline.nodes.filter((node): node is Placed<N> => node.bounds !== null);
  const marks: TimelineMark<N>[] = [];
  const groups: { mark: TimelineMark<N>; internalEdges: TimelineEdge<E>[] }[] = [];
  const laneBands: TimelineLaneBand[] = [];
  const allot = Math.floor((options.width - options.crossStart - 4) / Math.max(1, options.lanes.length));
  let x = options.crossStart + 4;
  let fits = true;
  let alongExtent = length;
  for (const lane of options.lanes) {
    const nodes = placed.filter((node) => node.lane === lane && inView(node));
    const sets = new Map<string, Placed<N>[]>();
    const entries: TimelineEntry<N>[] = [];
    for (const node of nodes) {
      const set = options.membership?.get(node.record.id);
      if (!set) {
        entries.push({ kind: "node", node });
        continue;
      }
      const members = sets.get(set);
      if (members) members.push(node); else sets.set(set, [node]);
    }
    for (const [id, members] of sets) {
      const complete = (JSON.parse(id) as string[]).length === members.length;
      if (!complete || members.length < 2) {
        for (const node of members) entries.push({ kind: "node", node });
        continue;
      }
      members.sort((a, b) => a.bounds.start - b.bounds.start || (a.record.id < b.record.id ? -1 : 1));
      const bounds = { start: Math.min(...members.map((m) => m.bounds.start)), end: Math.max(...members.map((m) => m.bounds.end)) };
      entries.push({ kind: "group", id, title: options.groupTitle(members), members, bounds, lane });
    }
    const items = entries.map((entry) => {
      const glyph = glyphFor(entry, project);
      const ongoing = glyph.ending === "ongoing";
      const last = entry.kind === "group" ? glyph.end! :
        ongoing ? length : Math.max(glyph.end ?? glyph.start, glyph.endPrecision?.[1] ?? -Infinity,
          glyph.startPrecision?.[1] ?? -Infinity, glyph.kind === "uncertain" ? glyph.end ?? -Infinity : -Infinity);
      const id = entry.kind === "group" ? entry.id : entry.node.record.id;
      return { entry, glyph, id, top: within(glyph.start), bottom: Math.max(within(glyph.start) + 4, within(last)) };
    }).sort((a, b) => a.top - b.top || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const tracks: number[] = [];
    const trackOf = items.map(({ top, bottom }) => {
      let track = tracks.findIndex((end) => end + cardGap <= top);
      if (track === -1) track = tracks.push(-Infinity) - 1;
      tracks[track] = bottom;
      return track;
    });
    const lineArea = Math.max(1, tracks.length) * columnTrack + trackInset;
    const available = allot - lineArea - leaderGap - laneGap;
    let cardWidth = Math.min(options.narrow ? 440 : 200, available);
    if (options.measureTitleMinimum) {
      for (const { entry } of items) {
        if (cardWidth >= available) break;
        const minimum = options.measureTitleMinimum(entry);
        if (minimum <= available) cardWidth = Math.max(cardWidth, minimum);
      }
    }
    if (cardWidth < minCard) {
      fits = false;
      cardWidth = minCard;
    }
    const cardX = x + lineArea + leaderGap;
    const titleSize = options.measureLaneTitle(lane, cardWidth);
    // Titles head the shared card column, leaving the lifespan tracks clear from the first day in view.
    const title = titleSize ? { ...titleSize, x: cardX, y: 2 - options.header } : null;
    let last = title ? title.y + title.height + 4 : -Infinity;
    for (const [index, { entry, glyph, top }] of items.entries()) {
      const size = entry.kind === "group"
        ? options.measureGroup(entry.title, entry.members, entry.bounds, cardWidth)
        : options.measureCard(entry.node, cardWidth);
      const cardY = Math.max(top - 8, last + cardGap);
      const trackX = x + trackInset + trackOf[index]! * columnTrack;
      const label = { x: cardX, y: cardY, width: cardWidth, height: size.height };
      last = cardY + size.height;
      alongExtent = Math.max(alongExtent, last);
      const hitX = Math.max(x, trackX - 12);
      const mark = { entry, glyph, origin: { x: trackX, y: glyph.start }, label,
        hit: { x: hitX, y: top - 12, width: Math.min(24, cardX - hitX), height: 24 } };
      marks.push(mark);
      if (entry.kind === "group") {
        const ids = new Set(entry.members.map(({ record }) => record.id));
        groups.push({ mark, internalEdges: timeline.edges.filter(({ record }) => ids.has(record.source) && ids.has(record.target)) });
      }
    }
    const end = cardX + cardWidth;
    laneBands.push({ id: lane, cross: [x, end + laneGap / 2], title });
    x = end + laneGap;
  }
  const crossExtent = x - laneGap / 2;
  if (crossExtent > options.width) fits = false;
  return { marks, groups, containers: [], routes: [], omitted: [],
    unplaced: timeline.nodes.filter(({ bounds }) => bounds === null), laneBands, crossExtent, alongExtent, fits };
}

/** Draws a body or stacked group as a lifespan track and a card in its column's shared card column. */
export function renderVerticalMark<N extends GraphNode>(renderer: MarkRenderer<N>, groupCaption?: string): void {
  const { mark, frame, action, placeCard, placeHit } = renderer;
  const { entry, glyph, origin, label } = mark;
  const { element, group, band, visible, within, length } = frame;
  const x = origin.x;
  const anchor = within(glyph.start);
  let control: HTMLButtonElement;
  let name: string;
  if (entry.kind === "group") {
    const caption = groupCaption ?? "";
    name = `Group: ${entry.title}. ${caption}`;
    control = action("group", entry.id, name, entry.title);
    decorateDetailGroup(control, caption, true);
    band(glyph.start, glyph.end!, x, "gt-window gt-group-window gt-column-track");
  } else {
    const { node } = entry;
    const text = renderer.detail?.text ?? node.record.id;
    const fullName = renderer.detail?.fullName ?? text;
    const content = detailCardContent(node.placement, renderer.detail?.domain ?? { start: 0, end: 1 }, renderer.role,
      renderer.level);
    name = [text === fullName ? text : `${text} (${fullName})`, describePlacement(node.placement), content.role]
      .filter(Boolean).join(". ");
    control = action("node", node.record.id, name, text);
    decorateDatedCard(control, content);
    if (glyph.kind === "interval") {
      const start = glyph.startPrecision?.[1] ?? glyph.start;
      const end = glyph.end ?? glyph.endPrecision?.[0] ?? (glyph.ending === "ongoing" ? length : null);
      if (end !== null && end >= start && end >= 0 && start <= length) {
        const top = within(start), height = within(end) - top;
        if (content.role && height > 0) {
          const cap = Math.min(1, height / 4);
          element("path", { d: `M${x - 2} ${top}v${height}h4v${-height}Z` +
            `M${x - 1} ${top + cap}v${height - 2 * cap}h2v${2 * cap - height}Z`,
          "fill-rule": "evenodd", class: "gt-hollow-duration" }, group);
          frame.noteEncoding({ id: "parallel", label: "Hollow lifespan: role named on card" });
        } else {
          const track = band(start, end, x, `gt-duration gt-detail-duration gt-column-track${content.context ? " gt-context-duration" : ""}`);
          if (track && start < 0) track.dataset.gtContext = node.record.id;
        }
        if (glyph.ending === "ongoing") {
          element("path", { d: `M${x - 4} ${length - 6}L${x} ${length}L${x + 4} ${length - 6}`, class: "gt-ongoing-tip" }, group);
          frame.noteEncoding({ id: "ongoing", label: "Arrow: ongoing lifespan" });
        }
      }
    } else if (glyph.kind === "uncertain" && glyph.end !== null) {
      band(glyph.start, glyph.end, x, "gt-window gt-dashed");
    }
    for (const range of [glyph.startPrecision, glyph.endPrecision]) {
      if (range && range[0] !== range[1]) band(range[0], range[1], x, "gt-window gt-dashed");
    }
    if (glyph.kind !== "uncertain" && !glyph.startPrecision && visible(glyph.start)) {
      element("circle", { cx: x, cy: glyph.start, r: 3, class: "gt-anchor", "data-node": node.record.id }, group);
    }
  }
  control.title = name;
  // The leader joins the true start (or the top edge for earlier starts) to the card's first line.
  const port = label.y + Math.min(12, label.height / 2);
  const elbow = label.x - 4;
  element("path", { d: `M${x} ${anchor}H${elbow}V${port}H${label.x}`, class: "gt-leader gt-column-leader",
    "data-node": entry.kind === "group" ? entry.id : entry.node.record.id }, group);
  placeCard(control, label);
  if (visible(glyph.start)) placeHit(action(entry.kind, entry.kind === "group" ? entry.id : entry.node.record.id, name, ""));
}

/** Curve from a source track at the relationship date to the near edge of the target card. */
export function columnCurve(source: Point, card: Rect): { readonly target: Point; readonly d: string } {
  const right = source.x > card.x + card.width / 2;
  const target = { x: right ? card.x + card.width + 1 : card.x - 1, y: card.y + Math.min(12, card.height / 2) };
  const dx = target.x - source.x;
  const reach = Math.max(26, Math.abs(dx) / 2) * Math.sign(dx || 1);
  return { target, d: `M ${source.x} ${source.y} C ${source.x + reach} ${source.y} ${target.x - reach * .7} ${target.y} ${target.x} ${target.y}` };
}
