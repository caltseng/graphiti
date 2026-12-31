import { activeIn, svgEl } from "./dom.js";
import type { GraphEdge, GraphNode } from "./index.js";
import { actionKey } from "./timeline-action.js";
import type { NormalizedPlacement } from "./temporal.js";
import type { CalendarTicks, LabelSize, Point, TimelineGlyph, TimelineView, layoutTimeline } from "./timeline.js";
import { spokenPlacement } from "./timeline-annotations.js";
import { clusterSpan, dressCard } from "./timeline-anchored.js";
import { glyphFor } from "./timeline-glyph.js";
import { renderTimeScale } from "./timeline-viewport.js";
import { renderTimelineRoutes } from "./timeline-route-plot.js";
import { renderDetailRelationships, type DetailRelationships, type MeasureDetailCaption,
  type planDetailRelationships } from "./timeline-detail-routes.js";
import type { RouteCaptions } from "./timeline-route-plot.js";
import type { PlotAction, PlotMarks } from "./timeline-plot-contract.js";
import { noteDetailCardDates } from "./timeline-detail-cards.js";
import type { OverviewBands } from "./timeline-overview.js";
import type { TimelineLevel } from "./timeline-level.js";
import { mountAxisLabels, renderTimeAnnotations, renderTimeAxis } from "./timeline-months.js";
import type { AnnotationLayout } from "./timeline-months.js";
import type { TimelineKeyContribution } from "./timeline-key.js";
import type { PlotVisibility } from "./timeline-visibility.js";

export { describePlacement, formatDay } from "./timeline-annotations.js";
export { addQualifier, placementQualifier } from "./timeline-detail-cards.js";

export const axisInset = 16;

type Box = Point & LabelSize;

type PlotLayout<N extends GraphNode, E extends GraphEdge> =
  ReturnType<typeof layoutTimeline<N, E>> & { readonly overviewBands?: OverviewBands;
    readonly branchRails?: ReadonlyMap<string, number> };

interface LifespanLayer {
  paintLifespans(near: number, far: number, crossNear: number, crossFar: number, titles?: readonly Box[]): void;
  setLifespanCutoff(cutoff?: number): void;
  highlightLifespan(preview?: string, selected?: string): void;
}

type PaintLaneContinuations = (scroll: number, near?: number, far?: number, time?: readonly [number, number], offset?: number) => void;

/** A relationship-only repaint of a mounted plot; undefined when the plot is no longer mounted as drawn. */
export type RelationshipRedraw<N extends GraphNode, E extends GraphEdge> = (next: {
  view: TimelineView;
  layout: PlotLayout<N, E>;
  relationships: DetailRelationships<N, E>;
  relationshipPlan?: ReturnType<typeof planDetailRelationships<N, E>>;
  measureRoute: MeasureDetailCaption;
  measureBatch?: <T>(reads: readonly (() => T)[]) => T[];
  /** The new selected story, if any; retained marks, lane titles and the key follow it. */
  story?: { readonly emphasis: (kind: "node" | "group", id: string) => "member" | "quiet";
    readonly lane: (lane: string) => boolean };
}) => {
  overflow: HTMLButtonElement[];
  paintLaneContinuations: PaintLaneContinuations;
  keepOriginNamesClear?: (offset: number) => void;
  key: TimelineKeyContribution[];
  marks: SVGGElement | undefined;
  redrawRelationships: RelationshipRedraw<N, E>;
} & LifespanLayer | undefined;

export function renderTimelinePlot<N extends GraphNode, E extends GraphEdge>(
  svg: SVGSVGElement, labels: HTMLElement, axis: HTMLElement, size: LabelSize, view: TimelineView,
  layout: PlotLayout<N, E>,
  nodeLabel: (node: N) => string,
  action: PlotAction,
  ticks: CalendarTicks | null,
  laneTitle: (lane: string) => string | undefined,
  laneHeading: (lane: string, title: string) => HTMLElement,
  captions: RouteCaptions<E> & {
    measureRoute: MeasureDetailCaption;
    measureLifespanName: (text: string, maxWidth: number, available: number) => LabelSize;
    restoreLifespanFocus: (card?: HTMLButtonElement) => void;
    measureBatch?: <T>(reads: readonly (() => T)[]) => T[];
    level?: TimelineLevel;
    cardLabel?: (node: N) => string;
    anchoredDetail?: boolean;
    relationships?: DetailRelationships<N, E>;
    relationshipPlan?: ReturnType<typeof planDetailRelationships<N, E>>;
    /** Mount the relationship layer empty; the returned `renderRelationships` draws it later. */
    deferRelationships?: boolean;
    chunkRelationships?: boolean;
    groupedDetail?: boolean;
    playback?: boolean;
    role?: (node: N) => string | undefined;
    showGroupContext: boolean;
    /** Marks come from `layoutVerticalColumns` and render as tracks with shared card columns. */
    columns?: boolean;
    reuseMarks?: boolean;
    visibility?: PlotVisibility;
    retainAction?: (key: string) => boolean;
    retainSelectedMark?: (key: string) => boolean;
    retainControl?: (node: Element) => boolean;
    nodeContext?: (placement: NormalizedPlacement) => string;
    annotations: AnnotationLayout;
    extentEnd: number;
    headingInset?: number;
    /** Selected-story emphasis: marks keep their geometry and are tagged `data-story` member or quiet. */
    story?: { readonly emphasis: (kind: "node" | "group", id: string) => "member" | "quiet";
      readonly lane: (lane: string) => boolean };
  },
) {
  const doc = svg.ownerDocument;
  const vertical = view.orientation === "vertical";
  const inset = vertical ? axisInset : captions.headingInset ?? axisInset;
  const length = vertical ? size.height : size.width;
  const width = vertical ? layout.crossExtent : size.width + inset + axisInset;
  const height = vertical ? size.height + axisInset * 2 : layout.crossExtent;
  const graphics = doc.createDocumentFragment();
  const buttons = doc.createDocumentFragment();
  const element = <K extends keyof SVGElementTagNameMap>(
    tag: K, attrs: Record<string, string | number>, parent: Node = graphics,
  ): SVGElementTagNameMap[K] => {
    const el = svgEl(doc, tag, attrs);
    parent.appendChild(el);
    return el;
  };
  const point = (along: number, cross: number): Point => vertical
    ? { x: cross, y: along } : { x: along, y: cross };
  const line = (a: Point, b: Point, name: string, parent?: Node) =>
    element("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: name }, parent);
  const translate = vertical ? `translate(0 ${axisInset})` : `translate(${inset} 0)`;
  const group = element("g", { transform: translate });
  const overscan = element("g", { class: "gt-overscan", "aria-hidden": "true" }, group);
  const visible = (value: number) => Number.isFinite(value);
  const within = (value: number) => value;
  const outside = () => [];
  const band: PlotMarks["band"] = (start, end, cross, type) =>
    line(point(start, cross), point(end, cross), type, group);
  const fitLabel = (button: HTMLElement, x: number, y: number, label: LabelSize, parent: Node = buttons) => {
    button.style.left = `${x + (vertical ? 0 : inset)}px`;
    button.style.top = `${y + (vertical ? axisInset : 0)}px`;
    button.style.width = `${label.width}px`;
    button.style.height = `${label.height}px`;
    if (button.parentNode !== parent) parent.appendChild(button);
  };
  const key: TimelineKeyContribution[] = [];
  const frame = { vertical, length, group, element, point, line, visible, within, band, outside, overscan,
    noteEncoding: (entry: TimelineKeyContribution) => { key.push(entry); } };
  const annotationRects = renderTimeAnnotations(frame, view.domain, layout.crossExtent, captions.axisCross, inset,
    captions.annotations, buttons);
  const axisLabels = renderTimeAxis(frame, inset, view.domain, ticks, layout.crossExtent);
  const lanes = new Map<string, HTMLElement>();
  const occupied: (Point & LabelSize)[] = [...annotationRects];
  const headingStrips = new Map<Box, Box>();
  const hits: (Point & LabelSize)[] = [];
  const laneHeadings: [string, HTMLElement][] = [];
  const storyMarks: { kind: "node" | "group"; id: string; key: string;
    card: () => HTMLButtonElement | undefined; rail: () => SVGGElement | undefined }[] = [];
  for (const lane of layout.laneBands) {
    line(point(-length * 5, lane.cross[1]), point(length * 6, lane.cross[1]), "gt-grid", group);
    const wrapper = doc.createElement("div");
    wrapper.className = "gt-lane";
    wrapper.dataset.lane = lane.id;
    const title = laneTitle(lane.id);
    if (title && lane.title) {
      const heading = laneHeading(lane.id, title);
      heading.dataset.gtMotionLane = lane.id;
      heading.title = title;
      laneHeadings.push([lane.id, heading]);
      if (captions.story && !captions.story.lane(lane.id)) heading.dataset.story = "quiet";
      fitLabel(heading, lane.title.x, lane.title.y, lane.title, wrapper);
      if (inset > axisInset && !vertical) {
        heading.style.left = "0px";
        heading.style.width = `${inset - 8}px`;
      }
      // Headings stay fixed while badges pan through the entire lane.
      const strip = vertical ? { ...lane.title, y: Number.MIN_SAFE_INTEGER, height: 2 * Number.MAX_SAFE_INTEGER } :
        { ...lane.title, x: Number.MIN_SAFE_INTEGER, width: 2 * Number.MAX_SAFE_INTEGER };
      occupied.push(strip);
      if (layout.branchRails?.size) headingStrips.set(strip,
        inset > axisInset && !vertical ? { ...lane.title, x: -inset, width: inset - 8 } : lane.title);
    }
    lanes.set(lane.id, wrapper);
  }
  const wires = element("g", { class: "gt-calendar-wires" }, group);
  const trackLayer = element("g", { class: "gt-lifespan-layer" }, group);
  const marks = captions.playback ? trackLayer : undefined;
  const visibility = captions.visibility;
  const scale = renderTimeScale(view.domain, length);
  const level = captions.level ?? "overview";
  const cards = new Map<string, HTMLButtonElement>();
  const strokes = new Map<string, SVGLineElement>();
  if (captions.reuseMarks) {
    for (const card of labels.querySelectorAll<HTMLButtonElement>(".gt-node-label[data-gt-action]")) {
      cards.set(card.dataset.gtAction!, card);
    }
    for (const stroke of svg.querySelectorAll<SVGLineElement>("line[data-member]")) {
      strokes.set(stroke.dataset.member!, stroke);
    }
  }
  const memberOrigins = new Map<string, Point>();
  const memberGroups = new Map<string, string>();
  type RailBounds = { rail: number; start: number; end: number; width: number };
  const cardsByLane = new Map<HTMLElement, Box[]>();
  const trackBounds = new Map<HTMLElement, RailBounds[]>();
  const tracks = new Map<string, {
    // Culled rails and cards exist only once their window first reaches them.
    readonly target: SVGGElement | undefined; readonly card: HTMLButtonElement | undefined;
    label: Box; rail: number; start: number; end: number;
    bounds: RailBounds; makeControl: () => HTMLButtonElement; parent: HTMLElement; text: string; name?: HTMLButtonElement;
    hitWidth?: number; alternateSides?: { depth: number; positions: number[] };
    anchor?: number; cross?: number; nameSize?: LabelSize; mode?: "name" | "hit" | "hidden";
  }>();
  const along = vertical ? "y" : "x", across = vertical ? "x" : "y";
  const alongSize = vertical ? "height" : "width", acrossSize = vertical ? "width" : "height";
  const occupyRail = (parent: HTMLElement, rail: number, start: number, end: number, width: number) => {
    const bounds = trackBounds.get(parent) ?? [];
    const railBounds = { rail, start, end, width };
    bounds.push(railBounds);
    trackBounds.set(parent, bounds);
    const box = point(start, rail - width / 2);
    occupied.push({ ...box, width: vertical ? width : end - start, height: vertical ? end - start : width });
    return railBounds;
  };
  const paintRailEnds = (rail: SVGGElement, glyph: TimelineGlyph, cross: number, end: number, flags: {
    tip: boolean; cap: boolean; exactStart: boolean; id?: string;
  }) => {
    const { tip, cap, exactStart, id } = flags;
    if (tip) {
      const to = point(end, cross);
      element("path", { class: "gt-ongoing-tip", ...(id === undefined ? {} : { "data-gt-ongoing": id }),
        d: vertical ? `M${to.x - 4} ${to.y - 6}l4 6 4 -6` : `M${to.x - 6} ${to.y - 4}l6 4 -6 4` }, rail);
    } else if (cap) {
      line(point(end, cross - 4), point(end, cross + 4), "gt-lifespan-cap", rail);
    }
    for (const range of [glyph.startPrecision, glyph.endPrecision]) {
      if (range && range[0] !== range[1]) line(point(range[0], cross), point(range[1], cross), "gt-window gt-dashed", rail);
    }
    if (exactStart) {
      const at = point(glyph.start, cross);
      element("circle", { cx: at.x, cy: at.y, r: 3.5, class: "gt-anchor",
        ...(id === undefined ? {} : { "data-node": id }) }, rail);
    }
  };
  const noteRailEnds = (tip: boolean, cap: boolean) => {
    if (tip) frame.noteEncoding({ id: "lifespan-ongoing", label: "Arrow: still active" });
    if (cap) frame.noteEncoding({ id: "lifespan-ended", label: "Flat cap: ended at this date" });
  };
  let activeTrack: string | undefined, selectedTrack: string | undefined, quietStory = false;
  const markLifespan = (key: string, node: Element) => {
    node.toggleAttribute("data-lifespan-active", activeTrack === key);
    node.toggleAttribute("data-lifespan-selected", selectedTrack === key);
  };
  const restorePressed = (node: Element) => {
    const key = node.getAttribute("data-gt-action");
    const pressed = String(key !== null && captions.retainSelectedMark?.(key) === true);
    if (node.getAttribute("aria-pressed") !== pressed) node.setAttribute("aria-pressed", pressed);
  };
  for (const { entry, label, origin, glyph } of layout.marks) {
    const isGroup = entry.kind === "group";
    const id = isGroup ? entry.id : entry.node.record.id;
    const lane = isGroup ? entry.lane : entry.node.lane;
    const parent = lanes.get(lane)!;
    const key = actionKey(entry.kind, id);
    const text = isGroup ? entry.title : (captions.cardLabel ?? nodeLabel)(entry.node.record);
    const role = isGroup ? undefined : captions.role?.(entry.node.record);
    const name = isGroup ? `Group: ${text}. ${entry.members.length} members, ${clusterSpan(entry.members, level, true)}` :
      [nodeLabel(entry.node.record), spokenPlacement(entry.node.placement), role].filter(Boolean).join(". ");
    const members = isGroup ? entry.members : [entry.node];
    const emphasis = captions.story?.emphasis(entry.kind, id);
    if (emphasis === "quiet") quietStory = true;
    const selectedRail = () => captions.retainSelectedMark?.(key) === true;
    let card: HTMLButtonElement | undefined, target: SVGGElement | undefined;
    const makeCard = () => {
      const prior = cards.get(key);
      const button = prior ?? action(entry.kind, id, name, text);
      if (prior) {
        button.textContent = text;
        button.removeAttribute("aria-expanded");
        button.setAttribute("aria-label", name);
        const pressed = visibility ? !isGroup && selectedRail() : view.selection?.kind === "node" && view.selection.id === id;
        button.setAttribute("aria-pressed", String(pressed));
        delete button.dataset.story;
      }
      button.title = name;
      dressCard(button, entry, level, role);
      fitLabel(button, label.x, label.y, label, visibility ? buttons : parent);
      if (emphasis) button.dataset.story = emphasis;
      markLifespan(key, button);
      return card = button;
    };
    if (visibility) visibility.mount(parent, label, makeCard,
      (node) => Boolean(selectedRail() || captions.retainAction?.(key) || (node && captions.retainControl?.(node))),
      isGroup ? undefined : restorePressed);
    else makeCard();
    occupied.push(label);
    const laneCards = cardsByLane.get(parent) ?? [];
    laneCards.push(label);
    cardsByLane.set(parent, laneCards);
    const cross = origin[across];
    let exactStart = !glyph.startPrecision && glyph.kind !== "uncertain" && !isGroup;
    for (const node of members) {
      const member = isGroup ? glyphFor({ kind: "node", node }, scale.project) : glyph;
      const branchRail = isGroup ? layout.branchRails?.get(node.record.id) : undefined;
      memberOrigins.set(node.record.id, point(member.start, branchRail ?? cross));
      if (branchRail !== undefined) {
        const start = member.startPrecision?.[1] ?? member.start;
        const ongoing = member.ending === "ongoing";
        const end = ongoing ? scale.project(captions.extentEnd) : member.end ?? member.endPrecision?.[0] ?? start;
        const duration = end > start && member.kind !== "point";
        const memberRole = captions.role?.(node.record);
        const tip = duration && ongoing;
        const cap = duration && member.ending === "known" && !member.endPrecision;
        const rail = element("g", { class: "gt-lifespan", "aria-hidden": "true" }, trackLayer);
        if (duration) {
          const a = point(start, branchRail), b = point(end, branchRail);
          const type = member.kind === "uncertain" ? "gt-window gt-dashed" :
            memberRole ? "gt-duration gt-column-track gt-parallel-track" : "gt-duration gt-column-track";
          line(a, b, type, rail).dataset.member = node.record.id;
          if (memberRole) {
            frame.noteEncoding({ id: "parallel", label: "Hollow lifespan: parallel role" });
            line(a, b, "gt-hollow-duration gt-track-inset", rail);
          }
        }
        noteRailEnds(tip, cap);
        paintRailEnds(rail, member, branchRail, end, {
          tip, cap, exactStart: !member.startPrecision && member.kind !== "uncertain",
        });
        const last = Math.max(end, member.startPrecision?.[1] ?? end, member.endPrecision?.[1] ?? end);
        if (last > member.start) occupyRail(parent, branchRail, member.start, last, 3);
      }
      if (isGroup) {
        memberGroups.set(actionKey("node", node.record.id), key);
        exactStart ||= member.start === glyph.start && !member.startPrecision && member.kind !== "uncertain";
      }
      noteDetailCardDates(node.placement, frame.noteEncoding);
    }
    const ongoing = glyph.ending === "ongoing" || isGroup && members.some(({ placement }) =>
      placement.kind === "interval" && placement.end.kind === "ongoing");
    const start = glyph.startPrecision?.[1] ?? glyph.start;
    const end = ongoing ? scale.project(captions.extentEnd) : glyph.end ?? glyph.endPrecision?.[0] ?? start;
    const duration = end > start && glyph.kind !== "point";
    const tip = duration && !isGroup && ongoing;
    const cap = duration && !tip && glyph.ending === "known" && !glyph.endPrecision;
    if (duration && role) frame.noteEncoding({ id: "parallel", label: "Hollow lifespan: parallel role" });
    noteRailEnds(tip, cap);
    const makeTarget = () => {
      const rail = svgEl(doc, "g", { "data-gt-mark": key, class: "gt-lifespan" }) as SVGGElement;
      if (!visibility) trackLayer.append(rail);
      if (emphasis) rail.dataset.story = emphasis;
      if (duration) {
        const from = point(start, cross), to = point(end, cross);
        const type = isGroup ? "gt-lifespan-band" : glyph.kind === "uncertain" ? "gt-window gt-dashed" :
          role ? "gt-duration gt-column-track gt-parallel-track" : "gt-duration gt-column-track";
        const previous = !isGroup ? strokes.get(id) : undefined;
        const stroke = previous ?? line(from, to, type, rail);
        if (previous) {
          previous.setAttribute("class", type);
          previous.setAttribute("x1", String(from.x));
          previous.setAttribute("y1", String(from.y));
          previous.setAttribute("x2", String(to.x));
          previous.setAttribute("y2", String(to.y));
          rail.append(previous);
        }
        if (!isGroup) stroke.dataset.member = id;
        if (role) line(from, to, "gt-hollow-duration gt-track-inset", rail);
      }
      paintRailEnds(rail, glyph, cross, end, { tip, cap, exactStart, ...(isGroup ? {} : { id }) });
      markLifespan(key, rail);
      return target = rail;
    };
    const last = Math.max(end, glyph.startPrecision?.[1] ?? end, glyph.endPrecision?.[1] ?? end);
    if (visibility) {
      const low = Math.min(glyph.start, glyph.startPrecision?.[0] ?? glyph.start);
      const high = Math.max(glyph.start, last);
      // Plot bounds of the whole rail, its cap and its start dot, in plot coordinates.
      const railBox = point(low - 8, cross - 8);
      visibility.mount(trackLayer, { ...railBox, width: vertical ? 16 : high - low + 16,
        height: vertical ? high - low + 16 : 16 }, makeTarget, selectedRail);
    } else makeTarget();
    storyMarks.push({ kind: entry.kind, id, key, card: () => card, rail: () => target });
    if (last > glyph.start) {
      const railBounds = occupyRail(parent, cross, glyph.start, last, isGroup ? 10 : 3);
      const makeControl = () => {
        const control = action(entry.kind, id, name, "");
        control.classList.add("gt-lifespan-name");
        control.append(doc.createElement("span"));
        return control;
      };
      tracks.set(key, { get target() { return target; }, get card() { return card; }, label, rail: cross,
        start: glyph.start, end: last, bounds: railBounds, makeControl, parent, text });
    }
  }
  let captionBoxes = new Map<HTMLElement, Box>();
  const collectCaption = (boxes: typeof captionBoxes): typeof fitLabel => (button, x, y, size, parent) => {
    if (button.matches(".gt-edge-label-text, .gt-route-origin-name")) boxes.set(button, { x, y, ...size });
    fitLabel(button, x, y, size, parent);
  };
  let lifespanCutoff: number | undefined;
  type RevealedControl = { start: number; visibleStart: number; nameEnd: number | undefined; cardFits: boolean };
  const playbackControls = captions.playback ? new Map<HTMLButtonElement, RevealedControl>() : undefined;
  const setRailTabStop = (name: HTMLButtonElement, reachable: boolean) => {
    const tabIndex = reachable ? 0 : -1;
    if (name.tabIndex !== tabIndex) name.tabIndex = tabIndex;
  };
  const syncRailReveal = (name: HTMLButtonElement, { visibleStart, nameEnd, cardFits }: RevealedControl, focused: boolean) => {
    const cutoff = lifespanCutoff ?? Infinity;
    const future = visibleStart >= cutoff;
    const concealed = future || nameEnd !== undefined && nameEnd > cutoff;
    name.toggleAttribute("data-gt-playback-future", future);
    name.toggleAttribute("data-gt-unrevealed-name", concealed);
    setRailTabStop(name, !concealed && (!cardFits || focused));
    return concealed && focused;
  };
  const setLifespanCutoff: LifespanLayer["setLifespanCutoff"] = (cutoff) => {
    if (!playbackControls || cutoff === lifespanCutoff) return;
    const changedMask = (cutoff === undefined) !== (lifespanCutoff === undefined);
    lifespanCutoff = cutoff;
    if (cutoff === undefined) labels.style.removeProperty("--gt-lifespan-cutoff");
    else labels.style.setProperty("--gt-lifespan-cutoff", `${cutoff}px`);
    // Names keep their world position; reveal whole names without running placement on playback frames.
    const focus = activeIn(labels);
    let restoreFocus = false;
    for (const [name, bounds] of playbackControls) {
      if (changedMask) {
        if (cutoff === undefined) name.style.removeProperty("--gt-track-position");
        else name.style.setProperty("--gt-track-position", `${bounds.start}px`);
      }
      if (syncRailReveal(name, bounds, name === focus)) restoreFocus = true;
    }
    if (restoreFocus) captions.restoreLifespanFocus();
  };
  const paintLifespans: LifespanLayer["paintLifespans"] = (near, far, crossNear, crossFar, titles) => {
    const focus = activeIn(labels);
    let restoreFocus = false, focusCard: HTMLButtonElement | undefined;
    const inWindow = (box: Box) => box[along] < far && box[along] + box[alongSize] > near &&
      box[across] < crossFar && box[across] + box[acrossSize] > crossNear;
    const intersects = ({ start, end, rail }: RailBounds) =>
      far > near && start < far && end > near && rail >= crossNear && rail <= crossFar;
    const fitsCard = (label: Box) => label[along] >= near && label[along] + label[alongSize] <= far &&
      label[across] >= crossNear && label[across] + label[acrossSize] <= crossFar;
    const available = Math.floor(vertical ? crossFar - crossNear : far - near);
    const measureNames: (() => readonly [string, LabelSize])[] = [];
    if (available > 0) for (const [key, { label, bounds, text }] of tracks) {
      if (intersects(bounds) && !fitsCard(label)) {
        measureNames.push(() => [key, captions.measureLifespanName(text, Math.min(label.width, available), available)]);
      }
    }
    const nameSizes = new Map(captions.measureBatch?.(measureNames) ?? measureNames.map(read => read()));
    const visibleCaptions: Box[] = [];
    for (const [button, rect] of captionBoxes) {
      if (inWindow(rect) && button.parentElement?.classList.contains("gt-route-labels")) visibleCaptions.push(rect);
    }
    const visibleObstacles = new Map<HTMLElement, { cards: Box[]; rails: RailBounds[] }>();
    const laneRanges = layout.laneBands.filter(({ cross }) => cross[0] < crossFar + 5 && cross[1] > crossNear - 5);
    const names: Box[] = [];
    for (const [key, track] of tracks) {
      const { label, rail, start, end, parent } = track;
      const cardFits = fitsCard(label);
      if (!intersects(track.bounds)) {
        if (track.mode !== "hidden") {
          if (track.name === focus) {
            restoreFocus = true;
            if (cardFits) focusCard = track.card;
          }
          if (track.name) {
            playbackControls?.delete(track.name);
            if (lifespanCutoff !== undefined) track.name.style.removeProperty("--gt-track-position");
            track.name.remove();
          }
          track.mode = "hidden";
        }
        continue;
      }
      const bounds = trackBounds.get(parent)!;
      const spacing = (room: number) => Math.max(12, Math.min(room / 2, (length - room) / 3));
      const locateName = (size: LabelSize) => {
        const depth = size[acrossSize], room = size[alongSize];
        if (cardFits || room > far - near || depth > crossFar - crossNear) return;
        const cross = vertical ? rail : rail - depth;
        const crossFits = (at: number) => at >= crossNear && at + depth <= crossFar;
        // Positions repeat from the record's true start, not the viewport edge.
        const first = start + room + 4, step = spacing(room);
        const repeat = first + step * Math.max(0, Math.ceil((near - first) / step - 1e-8));
        const sides = new Map<number, { cards: Box[]; rails: RailBounds[] }>();
        const obstaclesAt = (side: number) => {
          const known = sides.get(side);
          if (known) return known;
          const crosses = (box: Box) => box[across] < side + depth && box[across] + box[acrossSize] > side;
          const cards = [...names.filter(crosses), ...visibleCaptions.filter(crosses)];
          if (titles) for (const title of titles) if (crosses(title)) cards.push(title);
          const rails: RailBounds[] = [];
          for (const lane of laneRanges) {
            if (lane.cross[0] >= side + depth + 5 || lane.cross[1] <= side - 5) continue;
            const wrapper = lanes.get(lane.id)!;
            let obstacles = visibleObstacles.get(wrapper);
            if (!obstacles) {
              obstacles = {
                cards: (cardsByLane.get(wrapper) ?? []).filter(inWindow),
                rails: (trackBounds.get(wrapper) ?? []).filter(other => other.start < far && other.end > near),
              };
              visibleObstacles.set(wrapper, obstacles);
            }
            for (const box of obstacles.cards) if (crosses(box)) cards.push(box);
            for (const other of obstacles.rails) if (other !== track.bounds &&
                other.rail - other.width / 2 < side + depth && other.rail + other.width / 2 > side) rails.push(other);
          }
          const result = { cards, rails };
          sides.set(side, result);
          return result;
        };
        const clear = (at: number, { cards, rails }: ReturnType<typeof obstaclesAt>) => {
          if (at < near || at + room > far) return false;
          return !cards.some(box => box[along] < at + room && box[along] + box[alongSize] > at) &&
            !rails.some(other => other.start < at + room && other.end > at);
        };
        const findAnchor = (candidate: number) => {
          if (!crossFits(candidate)) return undefined;
          const obstacles = obstaclesAt(candidate);
          for (let at = repeat; at <= end && at + room <= far; at += step) {
            if (clear(at, obstacles)) return at;
          }
          return [end - room, start, start - room, end].find(at => clear(at, obstacles));
        };
        const opposite = vertical ? rail - depth : rail;
        const clippedSide = Math.max(crossNear, Math.min(cross, crossFar - depth));
        const adjacent = [cross, opposite];
        if (!adjacent.includes(clippedSide)) adjacent.push(clippedSide);
        for (const side of adjacent) {
          const anchor = findAnchor(side);
          if (anchor !== undefined) return { anchor, cross: side, size };
        }
        // Only continuation names with neither adjacent slot free need the wider search.
        const alternateSides = () => [...new Set(bounds
            .filter(other => other.rail !== rail && other.start < end && other.end > start)
            .flatMap(other => [other.rail - other.width / 2 - depth - 2, other.rail + other.width / 2 + 2]))]
            .filter(at => at !== cross && at !== opposite).sort((a, b) => Math.abs(a - cross) - Math.abs(b - cross));
        if (track.alternateSides?.depth !== depth) track.alternateSides = { depth, positions: alternateSides() };
        const alternate = track.alternateSides.positions;
        for (const side of alternate) {
          const anchor = findAnchor(side);
          if (anchor !== undefined) return { anchor, cross: side, size };
        }
        // A clear interval can fall between repeating positions. Keep a surviving world anchor,
        // otherwise jump past each obstruction until this name fits beside the visible rail.
        for (const side of [...adjacent, ...alternate]) {
          if (!crossFits(side)) continue;
          const obstacles = obstaclesAt(side);
          const low = Math.max(near, start - room), high = Math.min(far - room, end);
          if (track.mode === "name" && track.cross === side && track.anchor !== undefined &&
              track.anchor >= low && track.anchor <= high && clear(track.anchor, obstacles)) {
            return { anchor: track.anchor, cross: side, size };
          }
          const nextFree = (at: number) => {
            let next = at;
            for (const box of obstacles.cards) if (box[along] < at + room)
              next = Math.max(next, box[along] + box[alongSize]);
            for (const other of obstacles.rails) if (other.start < at + room) next = Math.max(next, other.end);
            return next;
          };
          for (let at = low; at <= high;) {
            const next = nextFree(at);
            if (next === at) return { anchor: at, cross: side, size };
            at = next;
          }
        }
      };
      const measured = nameSizes.get(key);
      const slot = measured && locateName(measured);
      if (slot) names.push({ ...slot.size, ...point(slot.anchor, slot.cross) });
      const mode = slot ? "name" : "hit";
      const name = track.name ??= track.makeControl();
      const size = slot?.size ?? label;
      const nameCross = slot?.cross ?? label[across];
      const depth = size[acrossSize], room = size[alongSize], step = spacing(room);
      const hit = start + step * Math.max(0, Math.ceil((near - start) / step));
      const at = slot?.anchor ?? (cardFits ? start : Math.min(end, hit));
      if (mode !== track.mode) {
        name.firstChild!.textContent = mode === "name" ? track.text : "";
        name.classList.toggle("gt-lifespan-hit", mode === "hit");
        track.mode = mode;
      }
      if (playbackControls) {
        if (lifespanCutoff !== undefined && !playbackControls.has(name)) {
          name.style.setProperty("--gt-track-position", `${start}px`);
        }
        const reveal = { start, visibleStart: Math.max(near, start), nameEnd: slot ? at + room : undefined, cardFits };
        playbackControls.set(name, reveal);
        if (syncRailReveal(name, reveal, name === focus)) restoreFocus = true;
      } else setRailTabStop(name, !cardFits || name === focus);
      if (at !== track.anchor || nameCross !== track.cross || name.parentNode !== parent ||
          size.width !== track.nameSize?.width || size.height !== track.nameSize.height) {
        if (track.hitWidth === undefined) {
          let width = 8;
          for (const other of bounds) {
            const distance = Math.abs(other.rail - rail);
            if (distance > 0 && distance < width && other.start < end && other.end > start) width = distance;
          }
          track.hitWidth = width;
        }
        const p = point(at, nameCross);
        fitLabel(name, p.x, p.y, size, parent);
        name.style.setProperty("--gt-track-start", `${start - at}px`);
        name.style.setProperty("--gt-track-length", `${end - start}px`);
        name.style.setProperty("--gt-track-cross", `${rail - nameCross}px`);
        name.style.setProperty("--gt-track-hit-width", `${track.hitWidth}px`);
        const linkFrom = Math.min(rail - nameCross, depth);
        const linkTo = Math.max(0, rail - nameCross);
        name.style.setProperty("--gt-name-link-offset", `${linkFrom}px`);
        name.style.setProperty("--gt-name-link-length", `${Math.max(0, linkTo - linkFrom)}px`);
        name.style.setProperty("--gt-name-link-time", `${Math.max(0, Math.min(room, start - at))}px`);
        track.anchor = at;
        track.cross = nameCross;
        track.nameSize = size;
      }
    }
    if (restoreFocus) captions.restoreLifespanFocus(focusCard);
  };
  const highlightLifespan: LifespanLayer["highlightLifespan"] = (preview, selected) => {
    if (preview) preview = memberGroups.get(preview) ?? preview;
    if (selected) selected = memberGroups.get(selected) ?? selected;
    const set = (key: string | undefined, attribute: string, on: boolean) => {
      const track = key && tracks.get(key);
      if (!track) return;
      track.target?.toggleAttribute(attribute, on);
      track.card?.toggleAttribute(attribute, on);
    };
    if (activeTrack !== preview) {
      set(activeTrack, "data-lifespan-active", false);
      set(preview, "data-lifespan-active", true);
      activeTrack = preview;
    }
    if (selectedTrack !== selected) {
      set(selectedTrack, "data-lifespan-selected", false);
      set(selected, "data-lifespan-selected", true);
      selectedTrack = selected;
    }
    trackLayer.toggleAttribute("data-emphasis", tracks.has(preview ?? "") || tracks.has(selected ?? ""));
  };
  const storyKeyAt = key.length;
  const quietStoryKey = { id: "story-quiet", label: "Grey line: outside the selected story" } as const;
  if (captions.story && (quietStory || group.querySelector('[data-story="quiet"]'))) frame.noteEncoding(quietStoryKey);
  const routeLabelLayer = () => {
    const layer = doc.createElement("div");
    layer.className = "gt-route-labels";
    return layer;
  };
  const routeLabels = routeLabelLayer();
  if (captions.relationships) {
    buttons.append(routeLabels);
    group.append(wires);
  }
  const relationships = captions.relationships;
  const blocked = [...occupied, ...hits];
  // Contributions from the retained marks, axis and annotations; a relationship redraw adds its own.
  const markKey = [...key];
  let layer = { wires, labels: routeLabels, complete: false };
  let routeTerminals: SVGGElement | undefined;
  const drawRelationships = relationships && function* (chunked: boolean) {
    // Keep an incomplete route layer offscreen and out of keyboard navigation.
    const stagedWires = chunked ? element("g", { class: "gt-calendar-wires" }, doc.createDocumentFragment()) : wires;
    const stagedLabels = chunked ? routeLabelLayer() : routeLabels;
    const stagedGroup = chunked ? svgEl(doc, "g") : group;
    const registrations: Parameters<typeof relationships.register>[] = [];
    const detail = chunked ? { ...relationships, register: (...args: Parameters<typeof relationships.register>) => {
      registrations.push(args);
    } } : relationships;
    const boxes: typeof captionBoxes = new Map();
    const result = yield* renderDetailRelationships({ ...frame, group: stagedGroup }, view, size, layout, stagedWires,
      stagedLabels, [...blocked], action, collectCaption(boxes), captions.measureRoute, detail, captions.axisCross,
      memberOrigins, headingStrips, captions.measureBatch, captions.relationshipPlan, chunked,
      chunked && Boolean(captions.relationshipPlan), visibility, captions.retainAction, captions.retainControl);
    if (chunked) {
      wires.replaceWith(stagedWires);
      routeLabels.replaceWith(stagedLabels);
      group.append(...stagedGroup.childNodes);
      for (const args of registrations) relationships.register(...args);
    }
    captionBoxes = boxes;
    routeTerminals = result.terminals;
    layer = { wires: stagedWires, labels: stagedLabels, complete: true };
    return result;
  };
  /** Re-tags the retained marks, lane titles and key note for another selected story (or none) over the same plot. */
  const restyleStory = (story: typeof captions.story, nextKey: TimelineKeyContribution[]) => {
    let quiet = false;
    const tag = (node: HTMLElement | SVGElement | undefined, emphasis: "member" | "quiet" | undefined) => {
      if (!node || node.dataset.story === emphasis) return;
      if (emphasis) node.dataset.story = emphasis;
      else delete node.dataset.story;
    };
    for (const { kind, id, key: markKey, card, rail } of storyMarks) {
      const emphasis = story?.emphasis(kind, id);
      if (emphasis === "quiet") quiet = true;
      tag(card(), emphasis);
      tag(rail(), emphasis);
      tag(tracks.get(markKey)?.name, emphasis);
    }
    for (const [lane, heading] of laneHeadings) tag(heading, story && !story.lane(lane) ? "quiet" : undefined);
    if (nextKey[storyKeyAt] === quietStoryKey) nextKey.splice(storyKeyAt, 1);
    // Before relationships draw, only the mark rails in the group can be quiet.
    if (story && quiet) nextKey.splice(storyKeyAt, 0, quietStoryKey);
  };
  /**
   * Redraws only the relationship layer over the mounted marks, for a repaint whose marks, lanes, axis and
   * annotations are unchanged (a selection).
   */
  const redrawRelationships: RelationshipRedraw<N, E> | undefined = !visibility && relationships ? function redraw(next) {
    if (!layer.complete || group.parentNode !== svg || layer.labels.parentNode !== labels ||
        layer.wires.parentNode !== group) return undefined;
    const nextKey = [...markKey];
    const stagedWires = svgEl(doc, "g", { class: "gt-calendar-wires" });
    const stagedLabels = routeLabelLayer();
    const stagedGroup = svgEl(doc, "g");
    const boxes: typeof captionBoxes = new Map();
    const result = renderDetailRelationships({ ...frame, group: stagedGroup, noteEncoding: (entry) => { nextKey.push(entry); } },
      next.view, size, next.layout, stagedWires, stagedLabels, [...blocked], action, collectCaption(boxes), next.measureRoute,
      next.relationships, captions.axisCross, memberOrigins, headingStrips, next.measureBatch, next.relationshipPlan).next();
    if (!result.done) throw new Error("Immediate timeline relationship paint yielded");
    routeTerminals?.remove();
    layer.wires.replaceWith(stagedWires);
    layer.labels.replaceWith(stagedLabels);
    group.append(...stagedGroup.childNodes);
    restyleStory(next.story, nextKey);
    routeTerminals = result.value.terminals;
    captionBoxes = boxes;
    layer = { wires: stagedWires, labels: stagedLabels, complete: true };
    return { ...result.value, key: nextKey, marks, redrawRelationships: redraw,
      paintLifespans, highlightLifespan, setLifespanCutoff };
  } : undefined;
  let drawn: ReturnType<typeof drawImmediately> | undefined;
  const deferred = drawRelationships && captions.deferRelationships;
  const drawImmediately = () => {
    const result = drawRelationships!(false).next();
    if (!result.done) throw new Error("Immediate timeline relationship paint yielded");
    return result.value;
  };
  const routes = drawRelationships
    ? deferred ? { overflow: [] as HTMLButtonElement[],
      paintLaneContinuations: (...args: Parameters<PaintLaneContinuations>) => drawn?.paintLaneContinuations(...args),
      keepOriginNamesClear: (offset: number) => drawn?.keepOriginNamesClear(offset) } : drawImmediately()
    : renderTimelineRoutes(frame, view, size, layout.crossExtent, layout.overviewBands ? [] : layout.routes,
      wires, occupied, hits, action, fitLabel, captions);
  for (const lane of lanes.values()) if (visibility || lane.hasChildNodes()) buttons.appendChild(lane);
  // Removing the focused old label can flush layout. Do it before mounting
  // new graphics, and keep SVG size writes out of the route measurement pass.
  labels.replaceChildren(buttons);
  if (svg.getAttribute("width") !== String(width)) svg.setAttribute("width", String(width));
  if (svg.getAttribute("height") !== String(height)) svg.setAttribute("height", String(height));
  svg.replaceChildren(graphics);
  labels.style.setProperty("--gt-view-length", `${length}px`);
  labels.style.removeProperty("--gt-lifespan-cutoff");
  // The caller trims the end tick with its other layout reads.
  mountAxisLabels(axis, axisLabels, false);
  return { ...routes, key, marks, redrawRelationships, paintLifespans, highlightLifespan, setLifespanCutoff,
    keepOriginNamesClear: "keepOriginNamesClear" in routes ? routes.keepOriginNamesClear : undefined,
    ...(deferred ? { *renderRelationships() { drawn ??= yield* drawRelationships(Boolean(captions.chunkRelationships)); } } : {}) };
}
