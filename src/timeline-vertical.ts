import type { GraphEdge, GraphNode } from "./index.js";
import type {
  LabelSize, Point, Timeline, TimelineEdge, TimelineEntry, TimelineLaneBand, TimelineMark,
  TimelineNode, TimelineOrientation, TimelineView, layoutTimeline,
} from "./timeline.js";
import { glyphFor } from "./timeline-glyph.js";
import { timeScale } from "./timeline-viewport.js";
import type { TimelineLevel } from "./timeline-level.js";
import type { MarkRenderer } from "./timeline-plot-contract.js";
import { describePlacement } from "./timeline-annotations.js";
import { decorateDatedCard, detailCardContent, noteDetailCardDates, pinEdgeCard, pinToView } from "./timeline-detail-cards.js";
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
/** Cross-axis width of one lane column with two lifespan tracks and the narrowest card, including its gap. */
export const columnLaneMinimum = 4 + 2 * columnTrack + trackInset + leaderGap + minCard + laneGap;

/** Vertical detail levels use shared card columns; other vertical plots keep the foundation. */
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

/** Reserve space for later labels before placing each one near its date. Grow sideways, never down. */
export function packVerticalLabels(items: readonly { start: number; height: number }[], length: number,
  first: number, gap: number, inset = 0) {
  const positions = [];
  let column = 0;
  for (let i = 0; i < items.length; column++) {
    // A single tall label gets a separate column, including the plot's end padding.
    if (first + items[i]!.height > length) {
      if (!column && first > 0) column++;
      const height = Math.min(items[i]!.height, length + 2 * inset);
      positions.push({ column, y: (length - height) / 2, height });
      i++;
      continue;
    }
    let end = i;
    let remaining = 0;
    while (end < items.length) {
      const needed = items[end]!.height + (end === i ? 0 : gap);
      if (end > i && first + remaining + needed > length) break;
      remaining += needed;
      end++;
    }
    let top = first;
    for (; i < end; i++) {
      const { start, height } = items[i]!;
      const y = Math.max(top, Math.min(start - 8, length - remaining));
      positions.push({ column, y, height });
      top = y + height + gap;
      remaining -= height + gap;
    }
  }
  return positions;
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

export interface VerticalColumnOptions<N> {
  /** Lanes to draw, in order. */
  readonly lanes: readonly string[];
  /** Time-axis length in CSS pixels. */
  readonly length: number;
  readonly inset?: number;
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
  readonly measureBatch?: <T>(reads: readonly (() => T)[]) => T[];
  readonly measureTitleMinimum?: (entry: TimelineEntry<N>, available: number) => number;
  readonly measureCard: (node: TimelineNode<N>, width: number) => LabelSize;
  readonly measureGroup: (title: string, members: readonly TimelineNode<N>[], bounds: { start: number; end: number },
    width: number) => LabelSize;
  readonly measureLaneTitle: (lane: string, width: number) => LabelSize | undefined;
}

export type VerticalColumnLayout<N extends GraphNode, E extends GraphEdge> = ReturnType<typeof layoutTimeline<N, E>> & {
  /** False when the requested columns need more than the available width. */
  readonly fits: boolean;
};

/**
 * Time runs down at one proportional scale. Each lane is a column of thin lifespan tracks (a body reuses the
 * first track whose previous lifespan ended) and shared card columns. Cards move, anchors never do.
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
  const placeLanes: ((sizes: readonly (LabelSize | undefined)[]) => void)[] = [];
  const reads: (() => LabelSize | undefined)[] = [];
  const allot = Math.floor((options.width - options.crossStart - 4) / Math.max(1, options.lanes.length));
  let x = options.crossStart + 4;
  let fits = true;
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
        cardWidth = Math.max(cardWidth, options.measureTitleMinimum(entry, available));
      }
    }
    if (cardWidth < minCard) {
      fits = false;
      cardWidth = minCard;
    }
    const offset = reads.length;
    reads.push(() => options.measureLaneTitle(lane, cardWidth), ...items.map(({ entry }) => () =>
      entry.kind === "group" ? options.measureGroup(entry.title, entry.members, entry.bounds, cardWidth) :
        options.measureCard(entry.node, cardWidth)));
    placeLanes.push((sizes) => {
      const laneX = x;
      const cardX = laneX + lineArea + leaderGap;
      const titleSize = sizes[offset];
      // Titles head the shared card column, leaving the lifespan tracks clear from the first day in view.
      const title = titleSize ? { width: titleSize.width, height: Math.min(titleSize.height, length + (options.inset ?? 0) - 2),
        x: cardX, y: 2 - options.header } : null;
      const positions = packVerticalLabels(items.map(({ top }, index) =>
        ({ start: top, height: sizes[offset + index + 1]!.height })), length,
        title ? title.y + title.height + 4 + cardGap : 0, cardGap, options.inset);
      let end = cardX + cardWidth;
      for (const [index, { entry, glyph, top }] of items.entries()) {
        const { column, y, height } = positions[index]!;
        const trackX = laneX + trackInset + trackOf[index]! * columnTrack;
        const label = { x: cardX + column * (cardWidth + cardGap), y, width: cardWidth, height };
        end = label.x + cardWidth;
        const hitX = Math.max(laneX, trackX - 12);
        const mark = { entry, glyph, origin: { x: trackX, y: glyph.start }, label,
          hit: { x: hitX, y: top - 12, width: Math.min(24, cardX - hitX), height: 24 } };
        marks.push(mark);
        if (entry.kind === "group") {
          const ids = new Set(entry.members.map(({ record }) => record.id));
          groups.push({ mark, internalEdges: timeline.edges.filter(({ record }) => ids.has(record.source) && ids.has(record.target)) });
        }
      }
      laneBands.push({ id: lane, cross: [laneX, end + laneGap / 2], title });
      x = end + laneGap;
    });
  }
  const sizes = options.measureBatch ? options.measureBatch(reads) : reads.map((read) => read());
  placeLanes.forEach((place) => place(sizes));
  const crossExtent = x - laneGap / 2;
  if (crossExtent > options.width) fits = false;
  return { marks, groups, containers: [], routes: [], omitted: [],
    unplaced: timeline.nodes.filter(({ bounds }) => bounds === null), laneBands, crossExtent, fits };
}

function reuseColumnControl(control: HTMLButtonElement | undefined, name: string, selected: boolean) {
  if (!control || control.getAttribute("aria-label") !== name) return;
  const pressed = String(selected);
  if (control.getAttribute("aria-pressed") !== pressed) control.setAttribute("aria-pressed", pressed);
  return control;
}

/** Draws a body or stacked group as a lifespan track and a card in its column's shared card column. */
export function renderVerticalMark<N extends GraphNode>(renderer: MarkRenderer<N>, groupCaption?: string,
  prior?: { card?: HTMLButtonElement; hit?: HTMLButtonElement; pressed: boolean }): void {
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
    const card = prior?.card;
    const retained = card && card.firstChild?.nodeValue === text &&
      card.querySelector(".gt-qualifier")?.textContent === [content.dates, content.role].filter(Boolean).join(" \u00b7 ") &&
      card.classList.contains("gt-context-card") === content.context &&
      card.classList.contains("gt-parallel-card") === (content.role !== undefined)
      ? reuseColumnControl(card, name, prior.pressed) : undefined;
    control = retained ?? action("node", node.record.id, name, text);
    if (!retained) decorateDatedCard(control, content);
    else {
      if (control.hasAttribute("aria-expanded")) control.removeAttribute("aria-expanded");
      if (glyph.start >= 0 && control.classList.contains("gt-view-pin")) {
        control.classList.remove("gt-view-pin");
        control.style.removeProperty("--gt-pin-from");
        control.style.removeProperty("--gt-pin-until");
      }
    }
    noteDetailCardDates(node.placement, frame.noteEncoding);
    if (glyph.kind === "interval") {
      const start = glyph.startPrecision?.[1] ?? glyph.start;
      const end = glyph.end ?? glyph.endPrecision?.[0] ?? (glyph.ending === "ongoing" ? 2 * length : null);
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
          pinToView(element("path", { d: `M${x - 4} ${length - 6}L${x} ${length}L${x + 4} ${length - 6}`, class: "gt-ongoing-tip",
            "data-gt-ongoing": node.record.id }, group), start - length);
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
  const leader = element("path", { d: `M${x} ${anchor}H${elbow}V${port}H${label.x}`, class: "gt-leader gt-column-leader",
    "data-node": entry.kind === "group" ? entry.id : entry.node.record.id }, group);
  placeCard(control, label);
  pinEdgeCard(control, glyph, label, true, leader);
  if (visible(glyph.start)) {
    const hit = prior && reuseColumnControl(prior.hit, name, prior.pressed);
    placeHit(hit ?? action(entry.kind, entry.kind === "group" ? entry.id : entry.node.record.id, name, ""));
  }
}

/** Curve from a source track at the relationship date to the near edge of the target card. */
export function columnCurve(source: Point, card: Rect): { readonly target: Point; readonly d: string;
  readonly controls: readonly [Point, Point] } {
  const right = source.x > card.x + card.width / 2;
  const target = { x: right ? card.x + card.width + 1 : card.x - 1, y: card.y + Math.min(12, card.height / 2) };
  const dx = target.x - source.x;
  const reach = Math.max(26, Math.abs(dx) / 2) * Math.sign(dx || 1);
  const controls = [{ x: source.x + reach, y: source.y }, { x: target.x - reach * .7, y: target.y }] as const;
  return { target, controls,
    d: `M ${source.x} ${source.y} C ${controls[0].x} ${controls[0].y} ${controls[1].x} ${controls[1].y} ${target.x} ${target.y}` };
}
