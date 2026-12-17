import { svgEl } from "./dom.js";
import type { GraphEdge, GraphNode } from "./index.js";
import { actionKey } from "./timeline-action.js";
import type { NormalizedPlacement } from "./temporal.js";
import type { CalendarTicks, LabelSize, Point, TimelineMark, TimelineView, layoutTimeline } from "./timeline.js";
import { describePlacement } from "./timeline-annotations.js";
import { renderTimelineRoutes } from "./timeline-route-plot.js";
import { renderDetailRelationships, type DetailRelationships } from "./timeline-detail-routes.js";
import type { MovingRoutes, RouteCaptions } from "./timeline-route-plot.js";
import type { PlotAction, PlotMarks } from "./timeline-plot-contract.js";
import { decorateDetailGroup, decorateGroupCard, groupCaption, groupContext, renderGroupMark } from "./timeline-groups.js";
import { decorateDetailCard, pinEdgeCard, placementQualifier, renderDetailMark } from "./timeline-detail-cards.js";
import { drawOverviewLandmarks, overviewRouteOverflow, renderOverviewMark } from "./timeline-overview.js";
import { renderVerticalMark } from "./timeline-vertical.js";
import type { OverviewBands } from "./timeline-overview.js";
import type { TimelineLevel } from "./timeline-level.js";
import { mountAxisLabels, renderTimeAnnotations, renderTimeAxis } from "./timeline-months.js";
import type { AnnotationLayout } from "./timeline-months.js";
import type { TimelineKeyContribution } from "./timeline-key.js";

export { describePlacement, formatDay } from "./timeline-annotations.js";
export { addQualifier, placementQualifier } from "./timeline-detail-cards.js";

export const axisInset = 16;

type Rect = Point & LabelSize;
interface MovingMark {
  readonly signature: string;
  readonly shift: number;
  /** The mark's card stays at the leading edge of the view. */
  readonly held: boolean;
  readonly svg: readonly SVGElement[];
  readonly html: readonly HTMLElement[];
  readonly occupied: readonly Rect[];
  readonly hits: readonly Rect[];
  readonly key: readonly TimelineKeyContribution[];
}
/**
 * Marks of a moving drawing, kept between its frames. A frame whose layout only carries a mark along with the pan
 * leaves the mark's nodes where they are, in layers that move with the content, instead of drawing it again, so a
 * frame mounts and restyles only the marks that change.
 */
export interface MovingMarks {
  /** Pixels along time from the frame's view to the reference content: content = view + shift. */
  shift: number;
  marks: Map<string, MovingMark>;
  layers?: { readonly svg: SVGGElement; readonly html: HTMLElement };
  /** Routes kept the same way, below the kept marks; see `MovingRoutes`. */
  routes?: MovingRoutes["routes"];
  routeLayer?: { readonly root: SVGGElement; readonly wires: SVGGElement; readonly ends: SVGGElement };
}

export function renderTimelinePlot<N extends GraphNode, E extends GraphEdge>(
  svg: SVGSVGElement, labels: HTMLElement, axis: HTMLElement, size: LabelSize, view: TimelineView,
  layout: ReturnType<typeof layoutTimeline<N, E>> & { readonly overviewBands?: OverviewBands },
  nodeLabel: (node: N) => string,
  action: PlotAction,
  ticks: CalendarTicks | null,
  laneTitle: (lane: string) => string | undefined,
  laneHeading: (lane: string, title: string) => HTMLElement,
  captions: RouteCaptions<E> & {
    measureBatch?: <T>(reads: readonly (() => T)[]) => T[];
    level?: TimelineLevel;
    cardLabel?: (node: N) => string;
    anchoredDetail?: boolean;
    relationships?: DetailRelationships<N, E>;
    groupedDetail?: boolean;
    playback?: boolean;
    role?: (node: N) => string | undefined;
    showGroupContext: boolean;
    /** Marks come from `layoutVerticalColumns` and render as tracks with shared card columns. */
    columns?: boolean;
    reuseColumnControls?: boolean;
    reuseMarkGraphics?: boolean;
    /** Inert moving view: hit geometry still reserves space, but there are no hit targets or tile pins. */
    moving?: boolean;
    /** With `moving`, the marks of the previous frame that this frame may reuse. */
    movingMarks?: MovingMarks;
    nodeContext?: (placement: NormalizedPlacement) => string;
    annotations: AnnotationLayout;
    headingInset?: number;
    /** Selected-story emphasis: marks keep their geometry and are tagged `data-story` member or quiet. */
    story?: { readonly emphasis: (kind: "node" | "group", id: string) => "member" | "quiet";
      readonly lane: (lane: string) => boolean };
  },
) {
  const doc = svg.ownerDocument;
  // The controls the mark being rendered creates, whichever helper creates them.
  let created: HTMLButtonElement[] = [];
  const plotAction = action;
  action = (...args) => {
    const control = plotAction(...args);
    created.push(control);
    return control;
  };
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
  const graphicKey = (mark: string, tag: string, style: string, overscanned: boolean) =>
    `${mark}:${tag}:${style}:${overscanned}`;
  const isGraphic = <K extends keyof SVGElementTagNameMap>(
    shape: SVGElement | undefined, tag: K,
  ): shape is SVGElementTagNameMap[K] => shape?.localName === tag;
  const priorGraphics = captions.reuseMarkGraphics ? new Map<string, SVGElement[]>() : undefined;
  if (priorGraphics) {
    for (const shape of svg.querySelectorAll<SVGElement>(
      ":is(line, circle.gt-anchor, path.gt-column-leader, path.gt-ongoing-tip)[data-gt-mark]",
    )) {
      const mark = shape.dataset.gtMark!;
      // Pins differ between paints (a pan can pin a leader whose start is in view), so they key without the pin.
      const style = (shape.getAttribute("class") ?? "").split(" ").filter((name) => name !== "gt-view-pin").join(" ");
      if (shape.hasAttribute("style") && !(captions.columns && (style === "gt-leader gt-column-leader" ||
          style === "gt-ongoing-tip") && [...shape.style].every((name) => name.startsWith("--gt-pin-")))) continue;
      const key = graphicKey(mark, shape.localName, style, shape.parentElement?.classList.contains("gt-overscan") === true);
      const bucket = priorGraphics.get(key);
      if (bucket) bucket.push(shape);
      else priorGraphics.set(key, [shape]);
    }
  }
  const translate = vertical ? `translate(0 ${axisInset})` : `translate(${inset} 0)`;
  const group = element("g", { transform: translate });
  const overscan = element("g", { class: "gt-overscan", "aria-hidden": "true" }, group);
  const visible = (value: number) => value >= 0 && value <= length;
  // A moving drawing's marks reach one view length past each edge, so a later frame can carry them along.
  let reach = 0;
  const within = (value: number) => Math.max(-reach, Math.min(length + reach, value));
  const outside = (start: number, end: number) => {
    const low = Math.min(start, end), high = Math.max(start, end);
    const parts: (readonly [number, number])[] = [];
    if (captions.moving) return parts;
    if (low < 0 && high > -length) parts.push([Math.max(low, -length), Math.min(high, 0)]);
    if (high > length && low < 2 * length) parts.push([Math.max(low, length), Math.min(high, 2 * length)]);
    return parts;
  };
  const storyLayers = new Map<string, SVGGElement>();
  const overscanFor = (target: Node) => {
    const story = target instanceof Element ? target.getAttribute("data-story") : null;
    if (!story) return overscan;
    let layer = storyLayers.get(story);
    if (!layer) storyLayers.set(story, layer = element("g", { "data-story": story }, overscan));
    return layer;
  };
  const bandIn = (target: Node, key?: string, drawLine = line) => (start: number, end: number, cross: number, type: string) => {
    for (const [a, b] of outside(start, end)) {
      const copy = drawLine(point(a, cross), point(b, cross), type, overscanFor(target));
      if (key !== undefined && copy.dataset.gtMark !== key) copy.dataset.gtMark = key;
    }
    if (Math.max(start, end) < 0 || Math.min(start, end) > length) return;
    return drawLine(point(within(start), cross), point(within(end), cross), type, target);
  };
  const band = bandIn(group);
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
  const hits: (Point & LabelSize)[] = [];
  for (const lane of layout.laneBands) {
    line(point(0, lane.cross[1]), point(length, lane.cross[1]), "gt-grid", group);
    for (const [a, b] of outside(-length, 2 * length)) {
      line(point(a, lane.cross[1]), point(b, lane.cross[1]), "gt-grid", overscan);
    }
    const wrapper = doc.createElement("div");
    wrapper.className = "gt-lane";
    wrapper.dataset.lane = lane.id;
    const title = laneTitle(lane.id);
    if (title && lane.title) {
      const heading = laneHeading(lane.id, title);
      heading.dataset.gtMotionLane = lane.id;
      heading.title = title;
      if (captions.story && !captions.story.lane(lane.id)) heading.dataset.story = "quiet";
      fitLabel(heading, lane.title.x, lane.title.y, lane.title, wrapper);
      if (inset > axisInset && !vertical) {
        heading.style.left = "0px";
        heading.style.width = `${inset - 8}px`;
      } else occupied.push(lane.title);
    }
    lanes.set(lane.id, wrapper);
  }
  const wires = element("g", { class: "gt-calendar-wires" }, group);
  const containerOf = new Map<string, HTMLElement>();
  for (const { entry, heading, region } of layout.containers) {
    const motionKey = actionKey("group", entry.id);
    const background = element("rect", { ...region, rx: 8, class: "gt-group-region", "data-gt-group-shape": motionKey }, group);
    group.insertBefore(background, wires);
    const title = doc.createElement("h4");
    title.dataset.gtGroupShape = motionKey;
    title.textContent = entry.title;
    decorateDetailGroup(title, groupCaption(entry.members, entry.bounds, nodeLabel, false, view.domain), false);
    const section = doc.createElement("div");
    section.setAttribute("role", "group");
    section.setAttribute("aria-label", entry.title);
    lanes.get(entry.lane)?.append(section);
    fitLabel(title, heading.x, heading.y, heading, section);
    for (const { record } of entry.members) containerOf.set(record.id, section);
    occupied.push(heading);
    frame.noteEncoding({ id: "container", label: "Tinted region: group members" });
  }
  const placeHit = (target: HTMLButtonElement, hit: Point & LabelSize, parent: Node) => {
    hits.push(hit);
    if (captions.moving) return;
    target.classList.add("gt-hit");
    target.tabIndex = -1;
    target.setAttribute("aria-hidden", "true");
    fitLabel(target, hit.x, hit.y, hit, parent);
  };
  const renderFoundation = ({ entry, glyph, origin, label, hit }: TimelineMark<N>,
    { group: target, band, element, line }: PlotMarks) => {
    const cross = vertical ? origin.x : origin.y;
    const isGroup = entry.kind === "group";
    if (glyph.end !== null && (glyph.kind !== "point")) {
      band(glyph.start, glyph.end, cross, glyph.kind === "interval" ? "gt-duration" :
        glyph.kind === "uncertain" ? "gt-window gt-dashed" : "gt-window gt-group-window");
    }
    for (const range of [glyph.startPrecision, glyph.endPrecision]) {
      if (range) band(range[0], range[1], cross, "gt-window gt-dashed");
    }
    const startVisible = visible(glyph.start);
    const rangeVisible = glyph.start <= length &&
      Math.max(glyph.end ?? -Infinity, glyph.startPrecision?.[1] ?? -Infinity,
        glyph.endPrecision?.[1] ?? -Infinity) >= 0;
    if (!startVisible && !rangeVisible && !captions.nodeContext) return;
    if (startVisible && !glyph.startPrecision && glyph.kind !== "uncertain" && !isGroup) {
      element("circle", { cx: origin.x, cy: origin.y, r: 4, class: "gt-anchor" }, target);
    }
    const fullName = entry.kind === "group" ? entry.title : nodeLabel(entry.node.record);
    const text = entry.kind === "group" ? fullName : captions.cardLabel?.(entry.node.record) ?? fullName;
    const context = entry.kind === "group" ? groupContext(entry.members.length, entry.bounds) : "";
    const name = entry.kind === "group" ? `Group: ${text}. ${context}` :
      `${text === fullName ? text : `${text} (${fullName})`}. ${describePlacement(entry.node.placement)}`;
    const id = entry.kind === "group" ? entry.id : entry.node.record.id;
    const labelAlong = vertical ? label.y : label.x;
    const labelLength = vertical ? label.height : label.width;
    const adjacent = labelAlong > glyph.start;
    if (captions.nodeContext) {
      const edge = vertical ? label.x + label.width : label.y + label.height;
      line(point(within(glyph.start), cross), point(labelAlong + labelLength / 2, edge), "gt-leader", target);
    } else if (startVisible && !adjacent) line(origin,
      point(labelAlong + labelLength / 2, vertical ? label.x : label.y), "gt-leader", target);
    const button = action(entry.kind, id, name, text);
    button.title = name;
    if (entry.kind === "node") decorateDetailCard(button, captions.nodeContext?.(entry.node.placement) ??
      placementQualifier(entry.node.placement));
    else decorateGroupCard(button, entry.bounds, captions.showGroupContext);
    const parent = (entry.kind === "node" ? containerOf.get(id) : undefined) ??
      lanes.get(entry.kind === "group" ? entry.lane : entry.node.lane) ?? buttons;
    if (startVisible) placeHit(action(entry.kind, id, name, ""), hit, parent);
    fitLabel(button, label.x, label.y, label, parent);
    occupied.push(label);
  };
  const marks = captions.playback ? element("g", {}, group) : undefined;
  const markGroup = marks ?? group;
  const columnControls = captions.reuseColumnControls ? new Map<string, {
    card?: HTMLButtonElement; hit?: HTMLButtonElement;
  }>() : undefined;
  if (columnControls) {
    for (const control of labels.querySelectorAll<HTMLButtonElement>(
      `button[data-gt-action^='["node",']:is(.gt-dated-card, .gt-hit)`,
    )) {
      const key = control.dataset.gtAction!;
      let pair = columnControls.get(key);
      if (!pair) columnControls.set(key, pair = {});
      if (control.classList.contains("gt-hit")) pair.hit = control;
      else pair.card = control;
    }
  }
  const keyEntries = key;
  const reuse = captions.moving && !captions.columns ? captions.movingMarks : undefined;
  const nextMarks = new Map<string, MovingMark>();
  const along = vertical ? "y" : "x";
  const shiftBy = (pixels: number) => vertical ? `0 ${pixels}px` : `${pixels}px 0`;
  // A kept mark's nodes are translated by the shift it was drawn at, inside layers translated by -shift. These nodes
  // undo the layer's move instead: an ongoing tip keeps to the trailing edge, a held card to the leading edge.
  const holdInView = (mark: MovingMark, shift: number) => {
    for (const node of mark.svg) {
      if (node.classList.contains("gt-ongoing-tip")) node.style.translate = shiftBy(shift);
      else for (const tip of node.querySelectorAll<SVGElement>(".gt-ongoing-tip")) tip.style.translate = shiftBy(shift - mark.shift);
    }
    if (mark.held) for (const node of mark.html) node.style.translate = shiftBy(shift);
  };
  const layers = reuse ? reuse.layers ??= {
    svg: svgEl(doc, "g", { class: "gt-pan-kept" }),
    html: Object.assign(doc.createElement("div"), { className: "gt-pan-kept" }),
  } : undefined;
  /**
   * A mark's layout as a later frame of the same pan would key it: dates inside the view in reference content
   * coordinates, and past an edge only the side. A card whose record began before the view is held by the
   * layout at the leading edge, so it keys by its position in the view.
   */
  const movingSignature = (mark: TimelineMark<N>, band: unknown, caption: string | undefined, emphasis: string | undefined) => {
    if (!reuse) return undefined;
    const { entry, glyph, label, hit, origin } = mark;
    const held = !band && glyph.start < 0;
    // A context leader runs from the clamped start to the card.
    if (held && captions.nodeContext) return undefined;
    const round = (value: number) => Math.round(value * 100) / 100;
    const exact = (value: number) => round(value + reuse.shift);
    // Detail cards read a record that began over half a view before it as context.
    const date = (value: number) => value < -length / 2 ? "far" : value < 0 ? "before" : value > length ? "after" : exact(value);
    const at = (rect: Rect, inView = false) => ({ ...rect, [along]: inView ? round(rect[along]) : exact(rect[along]) });
    const bar = band as { bar: Rect; label: Rect; ticks: readonly number[] } | undefined;
    return { held, signature: JSON.stringify([
      entry.kind === "group" ? [entry.title, entry.members.map(({ record }) => record.id)] : null,
      { ...glyph, start: date(glyph.start), end: glyph.end === null ? null : date(glyph.end),
        startPrecision: glyph.startPrecision?.map(date) ?? null, endPrecision: glyph.endPrecision?.map(date) ?? null },
      at(label, held), at(hit), { ...origin, [along]: date(origin[along]) },
      bar ? { ...bar, bar: at(bar.bar), label: at(bar.label), ticks: bar.ticks.map(exact) } : null,
      caption ?? null, emphasis ?? null,
    ]) };
  };
  for (const [index, mark] of layout.marks.entries()) {
    const { entry } = mark;
    const parent = (entry.kind === "node" ? containerOf.get(entry.node.record.id) : undefined) ??
      lanes.get(entry.kind === "node" ? entry.node.lane : entry.lane) ?? buttons;
    const record = entry.kind === "node" ? entry.node.record : undefined;
    const fullName = (captions.anchoredDetail || captions.columns) && record ? nodeLabel(record) : undefined;
    const id = entry.kind === "node" ? entry.node.record.id : entry.id;
    const key = actionKey(entry.kind, id);
    const emphasis = captions.story?.emphasis(entry.kind, id);
    const caption = entry.kind === "group" && (captions.columns || captions.groupedDetail)
      ? groupCaption(entry.members, entry.bounds, captions.cardLabel ?? nodeLabel, true, view.domain) : undefined;
    const moving = movingSignature(mark, layout.overviewBands?.bands[index], caption, emphasis);
    const cached = moving && reuse!.marks.get(key);
    // Geometry drawn up to one view length past an edge still reaches it after moving at most that far.
    if (cached && cached.signature === moving.signature && Math.abs(cached.shift - reuse!.shift) <= length) {
      const delta = cached.shift - reuse!.shift;
      holdInView(cached, reuse!.shift);
      const moved = (by: number) => (rect: Rect) => ({ ...rect, [along]: rect[along] + by });
      occupied.push(...cached.occupied.map(moved(moving.held ? 0 : delta)));
      hits.push(...cached.hits.map(moved(delta)));
      keyEntries.push(...cached.key);
      nextMarks.set(key, cached);
      continue;
    }
    reach = moving ? length : 0;
    const before = { occupied: occupied.length, hits: hits.length, key: keyEntries.length,
      graphics: graphics.childNodes.length, overscan: overscan.childNodes.length };
    const previousMark = markGroup.lastElementChild;
    const target = emphasis ? element("g", { "data-story": emphasis }, markGroup) : markGroup;
    const draw = priorGraphics && entry.kind === "node" ? <K extends keyof SVGElementTagNameMap>(
      tag: K, attrs: Record<string, string | number>, parent: Node = target,
    ): SVGElementTagNameMap[K] => {
      const style = attrs.class;
      const pinned = tag === "path" && captions.columns &&
        (style === "gt-ongoing-tip" || style === "gt-leader gt-column-leader" && mark.glyph.start < 0);
      if (tag === "line" || tag === "circle" && style === "gt-anchor" ||
          tag === "path" && (style === "gt-leader gt-column-leader" || pinned)) {
        const className = pinned ? `${style} gt-view-pin` : String(style);
        const bucket = priorGraphics.get(graphicKey(key, tag, String(style), parent === overscan));
        const shape = bucket?.shift();
        if (isGraphic(shape, tag)) {
          for (const name in attrs) {
            const value = name === "class" ? className : String(attrs[name]);
            if (shape.getAttribute(name) !== value) shape.setAttribute(name, value);
          }
          // Pinning below sets the edge again where this paint keeps it.
          if (!pinned && shape.hasAttribute("style")) shape.removeAttribute("style");
          if (shape.dataset.gtContext !== undefined) delete shape.dataset.gtContext;
          parent.appendChild(shape);
          return shape;
        }
      }
      return element(tag, attrs, parent);
    } : element;
    const drawLine = draw === element && target === group ? line :
      (a: Point, b: Point, name: string, parent: Node = target) =>
        draw("line", { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: name }, parent);
    const markFrame = { ...frame, group: target, element: draw, band: bandIn(target, key, drawLine), line: drawLine };
    created = [];
    const renderer = { level: captions.level ?? "decades", frame: markFrame, mark, action, role: record ? captions.role?.(record) : undefined,
      ...(record && fullName !== undefined ? { detail: { domain: view.domain, fullName,
        text: captions.cardLabel?.(record) ?? fullName } } : {}),
      placeHit: (control: HTMLButtonElement) => placeHit(control, mark.hit, parent),
      placeCard(control: HTMLButtonElement, rect: Point & LabelSize) {
        fitLabel(control, rect.x, rect.y, rect, parent);
        occupied.push(rect);
        // Retained column cards are placed without a new action.
        if (!created.includes(control)) created.push(control);
      },
      renderFoundation: () => renderFoundation(mark, markFrame) } as const;
    if (captions.columns) {
      const prior = columnControls?.get(key);
      renderVerticalMark(renderer, caption,
      prior && { ...prior, pressed: view.selection?.kind === "node" && view.selection.id === id });
    } else if (layout.overviewBands) renderOverviewMark(renderer, layout.overviewBands.bands[index]);
    else if (entry.kind === "group") renderGroupMark(renderer, caption);
    else renderDetailMark(renderer);
    // Every card whose interval runs past the leading edge keeps to it while a pan moves the drawing, and every card
    // whose start is in view keeps inside the trailing edge.
    for (const control of captions.moving ? [] : created) {
      if (control.classList.contains("gt-hit")) continue;
      // Where the card was placed, which for overview bands is not the mark's own label box.
      const placed = control.style.left ? { ...mark.label, x: parseFloat(control.style.left) - (vertical ? 0 : inset),
        y: parseFloat(control.style.top) - (vertical ? axisInset : 0) } : mark.label;
      if (!control.classList.contains("gt-view-pin")) pinEdgeCard(control, mark.glyph, placed, vertical);
      control.classList.add("gt-trail-pin");
      control.style.setProperty("--gt-trail-at", `${vertical ? placed.y : placed.x}px`);
      control.style.setProperty("--gt-trail-size", `${vertical ? placed.height : placed.width}px`);
      control.style.setProperty("--gt-trail-start", `${Math.max(-1e6, Math.min(1e6, mark.glyph.start))}px`);
    }
    if (emphasis) target.setAttribute("data-gt-mark", key);
    else {
      for (let mark = previousMark ? previousMark.nextElementSibling : markGroup.firstElementChild;
        mark; mark = mark.nextElementSibling) {
        if (!priorGraphics || mark.getAttribute("data-gt-mark") !== key) mark.setAttribute("data-gt-mark", key);
      }
    }
    // A mark drawn only into its own group and lane can be carried by a later frame.
    if (moving && graphics.childNodes.length === before.graphics && overscan.childNodes.length === before.overscan &&
        created.every((control) => !control.parentNode || control.parentNode === parent)) {
      const svgNodes: SVGElement[] = [];
      if (emphasis) svgNodes.push(target);
      else {
        for (let node = previousMark ? previousMark.nextElementSibling : markGroup.firstElementChild; node;
          node = node.nextElementSibling) svgNodes.push(node as SVGElement);
      }
      const kept: MovingMark = { signature: moving.signature, shift: reuse!.shift, held: moving.held, svg: svgNodes,
        html: created.filter((control) => control.parentNode === parent),
        occupied: occupied.slice(before.occupied), hits: hits.slice(before.hits), key: keyEntries.slice(before.key) };
      for (const node of kept.svg) {
        node.style.translate = shiftBy(kept.shift);
        layers!.svg.appendChild(node);
      }
      for (const node of kept.html) {
        node.style.translate = shiftBy(kept.shift);
        layers!.html.appendChild(node);
      }
      holdInView(kept, kept.shift);
      nextMarks.set(key, kept);
    }
  }
  reach = 0;
  if (reuse) {
    for (const [key, mark] of reuse.marks) {
      if (nextMarks.get(key) === mark) continue;
      for (const node of [...mark.svg, ...mark.html]) node.remove();
    }
    reuse.marks = nextMarks;
    layers!.svg.setAttribute("transform", translate);
    layers!.svg.style.translate = layers!.html.style.translate = shiftBy(-reuse.shift);
  }
  if (layout.overviewBands) drawOverviewLandmarks(frame, layout.overviewBands, action, fitLabel);
  if (captions.story && group.querySelector('[data-story="quiet"]')) {
    frame.noteEncoding({ id: "story-quiet", label: "Grey line: outside the selected story" });
  }
  const routeLabels = doc.createElement("div");
  if (captions.relationships) {
    buttons.append(routeLabels);
    group.append(wires);
  }
  const routeLayer = reuse && !captions.relationships ? reuse.routeLayer ??= (() => {
    const wires = svgEl(doc, "g", {}), ends = svgEl(doc, "g", {});
    const root = svgEl(doc, "g", { class: "gt-pan-kept" });
    root.append(wires, ends);
    return { root, wires, ends };
  })() : undefined;
  const movingRoutes: MovingRoutes | undefined = routeLayer && {
    shift: reuse!.shift, layer: { wires: routeLayer.wires, ends: routeLayer.ends, labels: layers!.html },
    routes: reuse!.routes ?? new Map(),
  };
  if (routeLayer) {
    routeLayer.root.setAttribute("transform", translate);
    routeLayer.root.style.translate = shiftBy(-reuse!.shift);
  }
  const routes = captions.relationships
    ? renderDetailRelationships(frame, view, size, layout, wires, routeLabels, [...occupied, ...hits],
      action, fitLabel, captions.measureRoute, captions.relationships, captions.axisCross, captions.measureBatch)
    : renderTimelineRoutes(frame, view, size, layout.crossExtent, layout.overviewBands ? [] : layout.routes,
      wires, occupied, hits, action, fitLabel, movingRoutes ? { ...captions, movingRoutes } : captions);
  if (movingRoutes) reuse!.routes = movingRoutes.routes;
  if (layout.overviewBands) {
    const drawn = new Set(layout.overviewBands.landmarks.map(l => l.id));
    routes.overflow.push(...overviewRouteOverflow(layout.routes, drawn, action, captions.routeName, captions.routeCaption));
  }
  for (const lane of lanes.values()) if (lane.hasChildNodes()) buttons.appendChild(lane);
  // Removing the focused old label can flush layout. Do it before mounting
  // new graphics, and keep SVG size writes out of the route measurement pass.
  // Kept layers stay mounted, so their marks are not restyled or laid out again.
  const mount = (parent: Element, content: DocumentFragment, kept: readonly (Element | undefined)[]) => {
    const keep = kept.filter((layer): layer is Element => !!layer);
    if (!keep.length) return parent.replaceChildren(content);
    for (const child of [...parent.childNodes]) if (!keep.includes(child as Element)) child.remove();
    // Only layers out of place move, so a kept layer is not taken out of the document.
    for (const [index, layer] of keep.entries()) {
      if (layer.parentNode !== parent || index && layer.previousSibling !== keep[index - 1]) {
        parent.insertBefore(layer, keep[index + 1]?.parentNode === parent ? keep[index + 1]! : null);
      }
    }
    parent.insertBefore(content, keep[0]!);
  };
  mount(labels, buttons, [layers?.html]);
  if (svg.getAttribute("width") !== String(width)) svg.setAttribute("width", String(width));
  if (svg.getAttribute("height") !== String(height)) svg.setAttribute("height", String(height));
  mount(svg, graphics, [routeLayer?.root, layers?.svg]);
  labels.style.setProperty("--gt-view-length", `${length}px`);
  // The caller trims the end tick with its other layout reads.
  mountAxisLabels(axis, axisLabels, false);
  return { ...routes, key, marks };
}
