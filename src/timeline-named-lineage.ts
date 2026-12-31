import { activeIn, button, el, svgEl } from "./dom.js";
import type { GraphEdge, GraphNode } from "./index.js";
import { describeDate, describePlacement, spokenPlacement, startDay } from "./timeline-annotations.js";
import { formatCalendarDay, viewportCalendarTicks } from "./timeline-calendar.js";
import type { TimelineEra, TimelineHeadlineRelationship } from "./timeline-presentation.js";
import type { Timeline, TimelineEdge, TimelineNode } from "./timeline.js";
import { normalizeTemporal } from "./temporal.js";
import { renderTimeScale, type TimeDomain, type TimelineOrientation, type TimelineView } from "./timeline-viewport.js";

export interface TimelineNamedLineageOptions {
  readonly reveal?: "eras-first" | "churches-by-era";
  readonly minRowHeight?: number;
  readonly minColumnWidth?: number;
  readonly rowHeaderWidth?: number;
  readonly columnHeaderWidth?: number;
  readonly showLineageNote?: boolean;
  readonly landmarks?: boolean | readonly TimelineHeadlineRelationship[];
  readonly eraNames?: "full" | "shorten";
  readonly defaultOrientation?: TimelineOrientation;
}

type Era = { id: string; lane: string; name: string; range: TimeDomain };
type Track<N> = {
  id: string; lane: string; name: string; range: TimeDomain | undefined; node?: TimelineNode<N>;
  era?: Era; bands?: readonly Era[]; heading?: boolean;
};
type CrossTrack<N> = Track<N> & { at: number; size: number; dates: string; note: string; hiddenNote: string; wordWidth: number;
  nameWord: number; inlineWidth: number };
type Edge<E> = { edge: TimelineEdge<E>; day: number; name: string; caption: string; targetCaption: string };
type WireCaption = { group: SVGGElement; route: SVGGElement; text: string; at: number; from: number; to: number;
  selected: boolean; sourceVisible: boolean };
type Box = { start: number; end: number; from: number; to: number };
type Caption = { id: string; text: string; box: Box };
type Leader = [along: number, across: number, toAlong: number, toAcross: number];
type CaptionPlacement = { lines: string[]; box: Box; leader?: Leader[] };
const intersects = (a: Box, b: Box) => a.start < b.end && b.start < a.end && a.from < b.to && b.from < a.to;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const captionLine = 16, captionGap = 4, wirePadding = 2;
const isMerger = (kind: string) => /merg|unif/i.test(kind);
const isReference = (edge: TimelineEdge<GraphEdge>) => !edge.structural || /influenc|tentative/i.test(edge.record.kind);
const possibleMerge = "may have merged into";
const mergerPhrase = (phrase: string, reference: boolean) => !phrase || phrase.toLowerCase() === "merged into" ?
  reference ? possibleMerge : "merged into" : phrase;
const qualification = (phrase: string, reference: boolean) =>
  reference && phrase.toLowerCase() !== possibleMerge ? "Unconfirmed: " : "";

export function namedMergerWording(edge: TimelineEdge<GraphEdge>, supplied: string) {
  if (!isMerger(edge.record.kind)) return undefined;
  const reference = isReference(edge);
  const phrase = mergerPhrase(supplied, reference);
  return { phrase, qualifier: qualification(phrase, reference) };
}

export function bindNamedLineage<N extends GraphNode, E extends GraphEdge>(
  viewport: HTMLElement, surface: HTMLElement, axis: HTMLElement, signal: AbortSignal,
  host: {
    read: () => TimelineView;
    visibleLanes: () => readonly string[];
    focus: (lane: string, domain: TimeDomain) => void;
    zoomEra: (domain: TimeDomain) => void;
    onPaint: () => void;
    select: (id: string, control: HTMLElement) => void;
    label: (record: N) => string;
    shortLabel: (record: N) => string | undefined;
    laneTitle: (lane: string) => string | undefined;
    phrase: (record: E) => string | undefined;
    edgeName: (record: E) => string | undefined;
    edgeType: (record: E) => string | undefined;
    eras: readonly TimelineEra[] | undefined;
    landmarks: readonly TimelineHeadlineRelationship[] | undefined;
  },
) {
  const doc = viewport.ownerDocument;
  const win = doc.defaultView!;
  const stage = el(doc, "div", "gt-named-stage");
  const plot = svgEl(doc, "svg", { "aria-hidden": "true", class: "gt-named-plot" });
  const headers = el(doc, "div", "gt-named-headers");
  stage.append(plot, headers);
  const ticks = el(doc, "div", "gt-named-ticks");
  const eraList = el(doc, "section", "gt-named-era-list");
  eraList.append(el(doc, "h4", "", "Eras"));
  const eraEntries = el(doc, "ul");
  eraList.append(eraEntries);
  const measure = doc.createElement("canvas").getContext("2d");
  let config: TimelineNamedLineageOptions = {};
  let model: Timeline<N, E>;
  let lanes = new Map<string, TimelineNode<N>[]>();
  let eraByLane = new Map<string, Era[]>();
  let extents = new Map<string, TimeDomain>();
  let ongoingLanes = new Set<string>();
  let nodeById = new Map<string, TimelineNode<N>>();
  let edges: Edge<E>[] = [];
  let edgesByNode = new Map<string, Edge<E>[]>();
  let cachedModel: Timeline<N, E> | undefined;
  let tracks: CrossTrack<N>[] = [];
  let controls = new Map<string, HTMLButtonElement>();
  let markGroups = new Map<string, SVGGElement>();
  let wires: { path: SVGGElement; caption: SVGGElement; from: string; to: string }[] = [];
  let active: string | undefined;
  let focusKey: string | undefined;
  let geometry = { inset: 0, length: 1 };
  let openedEra: { lane: string; domain: TimeDomain; previous: TimeDomain } | undefined;
  let paintFrame = 0;
  let layoutKey = "";
  let eraListKey = "";
  let paintedOrientation: TimelineOrientation | undefined;
  let paintedWidth = -1, paintedHeight = -1;
  let measuredLayout: ReturnType<typeof measureLayout> | undefined;
  let pendingCross: { view: TimelineView; position: (tracks: CrossTrack<N>[]) => number | undefined;
    pixel: number; fallback?: number } | undefined;

  const pixel = (value: number | undefined, fallback: number) => {
    if (value === undefined) return fallback;
    if (!Number.isFinite(value) || value < 1) throw new RangeError("Named timeline dimensions must be positive finite pixels.");
    return value;
  };
  function configure(next: TimelineNamedLineageOptions) {
    for (const value of [next.minRowHeight, next.minColumnWidth, next.rowHeaderWidth, next.columnHeaderWidth]) pixel(value, 1);
    config = next;
    layoutKey = "";
  }

  function index(next: Timeline<N, E>) {
    if (cachedModel === next) return;
    cachedModel = model = next;
    layoutKey = "";
    lanes = new Map(model.lanes.map(lane => [lane, []]));
    nodeById = new Map();
    extents = new Map();
    ongoingLanes = new Set();
    openedEra = undefined;
    eraListKey = "";
    for (const node of model.nodes) {
      lanes.get(node.lane)?.push(node);
      nodeById.set(node.record.id, node);
      if (!node.bounds) continue;
      const { start, end } = node.bounds;
      const previous = extents.get(node.lane);
      const ongoing = node.placement.kind === "interval" && node.placement.end.kind === "ongoing";
      if (ongoing) ongoingLanes.add(node.lane);
      extents.set(node.lane, {
        start: Math.min(start, previous?.start ?? start),
        end: Math.max(end, previous?.end ?? end, ongoing ? model.extent?.end ?? end : end),
      });
    }
    for (const nodes of lanes.values()) nodes.sort((a, b) => startDay(a.placement) - startDay(b.placement));
    eraByLane = new Map();
    for (const [index, era] of (host.eras ?? []).entries()) {
      const id = `era:${index}`;
      const result = normalizeTemporal([{ id }], () => ({
        kind: "interval", start: era.start, end: { kind: "known", date: era.end },
      }));
      if (!result.ok) continue;
      const p = result.value[0]?.placement;
      if (p?.kind !== "interval" || p.end.kind !== "known") continue;
      const items = eraByLane.get(era.lane) ?? [];
      items.push({ id, lane: era.lane, name: era.title, range: { start: p.start.firstDay, end: p.end.date.afterLastDay } });
      eraByLane.set(era.lane, items);
    }
    for (const [lane, eras] of eraByLane) {
      eras.sort((a, b) => a.range.start - b.range.start);
      const range = extents.get(lane);
      if (range) extents.set(lane, eras.reduce((bounds, era) => ({
        start: Math.min(bounds.start, era.range.start), end: Math.max(bounds.end, era.range.end),
      }), range));
    }
    edgesByNode = new Map();
    edges = [];
    for (const edge of model.edges) {
      const { source, target } = edge.record;
      const supplied = host.phrase(edge.record)?.trim() || host.edgeType(edge.record)?.trim() || "";
      const phrase = supplied || edge.record.kind.replace(/[-_]/g, " ");
      const merger = namedMergerWording(edge, supplied);
      const captionPhrase = merger?.phrase ?? phrase;
      const qualifier = merger?.qualifier ?? "";
      const shortName = (id: string) => {
        const node = nodeById.get(id);
        return node ? host.shortLabel(node.record)?.trim() || host.label(node.record) : id;
      };
      const day = startDay(edge.placement);
      const targetCaption = `${qualifier}${captionPhrase} \u2192 ${shortName(target)}`;
      const named = {
        edge, day,
        name: host.edgeName(edge.record)?.trim() || qualifier + [nodeById.get(source), captionPhrase, nodeById.get(target)]
          .map(value => typeof value === "string" ? value : value ? host.label(value.record) : "").join(" "),
        caption: `${shortName(source)} \u00b7 ${targetCaption}`, targetCaption,
      };
      if (Number.isFinite(day)) edges.push(named);
      for (const id of new Set([source, target])) {
        const list = edgesByNode.get(id) ?? [];
        list.push(named);
        edgesByNode.set(id, list);
      }
    }
  }

  const label = (node: TimelineNode<N>) => host.label(node.record);
  const laneName = (lane: string) => host.laneTitle(lane) ?? lane;
  const eraFor = (node: TimelineNode<N>) => eraByLane.get(node.lane)?.find(({ range }) => {
    const day = startDay(node.placement);
    return day >= range.start && day < range.end;
  });
  const compact = (range: TimeDomain, ongoing = false, spoken = false) => {
    const a = formatCalendarDay(range.start, "year"), b = formatCalendarDay(range.end - 1, "year");
    return !ongoing && a === b ? a : `${a}${spoken ? " to " : "\u2013"}${ongoing ? spoken ? "present" : "now" : b}`;
  };
  const noteFor = (node: TimelineNode<N>) => {
    const list = edgesByNode.get(node.record.id) ?? [];
    const confirmed = new Map<string, Map<string, string>>();
    const references = new Map<string, Map<string, string>>();
    const named = list.flatMap(({ edge }) => {
      const { record } = edge;
      const incoming = record.target === node.record.id;
      const counterpart = nodeById.get(incoming ? record.source : record.target);
      if (!counterpart || counterpart === node) return [];
      const supplied = host.phrase(record)?.trim() ?? "";
      const complete = /(?:\.{3}|\u2026|[.!?])$/.test(supplied) ? "" : supplied;
      const name = label(counterpart);
      if (!name.trim()) return [];
      if (isMerger(record.kind)) {
        const reference = isReference(edge);
        const phrase = mergerPhrase(complete, reference);
        if (!incoming) return [{
          text: `${qualification(phrase, reference)}${phrase.charAt(0).toUpperCase()}${phrase.slice(1)} ${name}`, priority: 1,
        }];
        const groups = reference ? references : confirmed;
        const predecessors = groups.get(phrase) ?? new Map<string, string>();
        predecessors.set(record.source, name.trim());
        groups.set(phrase, predecessors);
        return [];
      }
      if (!complete) return [];
      const text = incoming && complete === "merged into" ? `Merged from ${name}` :
        incoming ? `${name} ${complete} ${label(node)}` :
        `${complete.charAt(0).toUpperCase()}${complete.slice(1)} ${name}`;
      return [{ text, priority: incoming ? edge.structural ? 2 : 3 : 4 }];
    });
    if (confirmed.size || references.size) {
      const format = new Intl.ListFormat("en");
      const successor = label(node);
      const clauses = (groups: typeof confirmed, reference: boolean) => [...groups].flatMap(([phrase, sources]) => {
        const names = [...sources.values()];
        if (phrase === "merged into") return [`Merged from ${format.format(names)}`];
        if (phrase === "may have merged into") return [`${format.format(names)} ${phrase} ${successor}`];
        return names.map(name => `${qualification(phrase, reference)}${name} ${phrase} ${successor}`);
      });
      return [...clauses(confirmed, false), ...clauses(references, true)].join("; ");
    }
    return named.sort((a, b) => a.priority - b.priority)[0]?.text;
  };
  const nodeKey = (id: string) => `node:${id}`;
  const laneKey = (id: string) => `lane:${id}`;
  const trackMinimum = (vertical: boolean) => vertical ? pixel(config.minColumnWidth, 148) : pixel(config.minRowHeight, 62);
  function churchSpanLimit(view: TimelineView, lane: string, minimum: number, cross: number) {
    const extent = model.extent ?? view.domain;
    const fullSpan = extent.end - extent.start;
    const grouped = config.reveal === "churches-by-era";
    const focused = view.focusedLane !== undefined;
    const range = extents.get(lane);
    const scoped = focused
      ? range ? (range.end - range.start) * (grouped || !eraByLane.get(lane)?.length ? 1 : .58) : 0
      : fullSpan / (grouped ? 2 : 4);
    const required = (lanes.get(lane)?.length ?? 0) * minimum;
    return Math.max(1, required > cross ? Math.min(scoped, fullSpan * (cross / required) ** 2) : scoped);
  }
  function rows(view: TimelineView, minimum: number, cross: number): Track<N>[] {
    const focused = view.focusedLane;
    const span = view.domain.end - view.domain.start;
    const fit = model.extent ?? view.domain;
    const ratio = Math.max(1, (fit.end - fit.start) / span);
    const scoped = focused !== undefined ? [focused] : host.visibleLanes();
    const grouped = config.reveal === "churches-by-era";
    return scoped.flatMap((lane): Track<N>[] => {
      const members = lanes.get(lane) ?? [];
      const eras = eraByLane.get(lane) ?? [];
      const range = extents.get(lane);
      const opened = focused !== undefined || ratio >= 2;
      const records = (openedEra?.lane === lane && span <= openedEra.domain.end - openedEra.domain.start + 1 &&
        view.domain.start < openedEra.domain.end && view.domain.end > openedEra.domain.start) ||
        (opened && span <= churchSpanLimit(view, lane, minimum, cross));
      const recordTrack = (node: TimelineNode<N>): Track<N> => ({
        id: nodeKey(node.record.id), lane, name: label(node), range: node.bounds ?? undefined, node,
      });
      const eraTrack = (era: Era, heading = false): Track<N> => ({
        id: era.id, lane, name: era.name, range: era.range, era, heading,
      });
      if (records) {
        if (!grouped) return members.map(recordTrack);
        const items = new Map(eras.map(era => [era, [] as TimelineNode<N>[]]));
        const other = [];
        for (const member of members) {
          const era = eraFor(member);
          if (era) items.get(era)?.push(member);
          else other.push(member);
        }
        return [...eras.flatMap(era => {
          const records = items.get(era)!;
          return records.length ? [eraTrack(era, true), ...records.map(recordTrack)] : [];
        }), ...other.map(recordTrack)];
      }
      if (opened && eras.length && !grouped) return eras.map(era => eraTrack(era));
      return [{ id: laneKey(lane), lane, name: laneName(lane), range, bands: eras }];
    });
  }

  function updateHighlight() {
    const selection = host.read().selection;
    const key = [active, focusKey, selection?.kind === "node" ? nodeKey(selection.id) : undefined]
      .find(id => id !== undefined && (controls.has(id) || markGroups.has(id)));
    const related = new Set(key ? [key] : []);
    for (const { from, to } of wires) {
      if (from === key) related.add(to);
      if (to === key) related.add(from);
    }
    for (const [id, control] of controls) {
      control.classList.toggle("gt-named-dim", !!key && !related.has(id));
      control.classList.toggle("gt-named-active", key === id);
      if (control.hasAttribute("data-gt-lineage-node")) {
        control.setAttribute("aria-pressed", String(selection?.kind === "node" && nodeKey(selection.id) === id));
      }
    }
    for (const [id, mark] of markGroups) mark.classList.toggle("gt-named-dim", !!key && !related.has(id));
    for (const { path, caption, from, to } of wires) {
      const dim = !!key && key !== from && key !== to;
      path.classList.toggle("gt-named-dim", dim);
      caption.classList.toggle("gt-named-dim", dim);
    }
  }
  const openEra = (era: Era) => {
    const view = host.read();
    const margin = (era.range.end - era.range.start) * .045;
    const domain = { start: era.range.start - margin, end: era.range.end + margin };
    const repeated = openedEra?.domain.start === domain.start &&
      openedEra.domain.end === domain.end && view.domain.start === domain.start && view.domain.end === domain.end;
    openedEra = { lane: era.lane, domain, previous: repeated && openedEra ? openedEra.previous : view.domain };
    pendingCross = { view: { ...view, domain }, pixel: 0,
      position: next => next.find(track => track.lane === era.lane)?.at, fallback: 0 };
    layoutKey = "";
    host.zoomEra(domain);
  };
  const activate = (track: Track<N>, control: HTMLElement) => {
    if (track.heading) return;
    if (track.node) host.select(track.node.record.id, control);
    else if (track.era) openEra(track.era);
    else if (track.range) host.focus(track.lane, track.range);
  };
  const axisPoint = (vertical: boolean, along: number, cross: number) => vertical ? [cross, along] as const : [along, cross] as const;
  const tooltip = (parent: SVGElement, text: string) => {
    const title = svgEl(doc, "title");
    title.textContent = text;
    parent.append(title);
  };
  const textWidth = (value: string) => measure?.measureText(value).width ?? value.length * 7;
  function wrap(text: string, width: number) {
    const lines: string[] = [];
    for (const word of text.split(/\s+/)) {
      const last = lines.at(-1);
      if (last && textWidth(`${last} ${word}`) <= width) lines[lines.length - 1] += ` ${word}`;
      else lines.push(word);
    }
    return lines;
  }
  const headerLines = (text: string, width: number) => text ? wrap(text, width).length : 0;
  const longestWord = (text: string) => text.split(/\s+/).reduce((width, word) => Math.max(width, textWidth(word)), 0);
  const isOngoing = (track: Track<N>) => !track.node && !track.era && ongoingLanes.has(track.lane);
  const datesFor = (track: Track<N>) => track.node ? describePlacement(track.node.placement, describeDate) :
    track.range ? compact(track.range, isOngoing(track)) : "";
  function headerHeight(name: string, dates: string, note: string, width: number) {
    if (measure) measure.font = "700 13px system-ui";
    const names = headerLines(name, width - 24);
    if (measure) measure.font = "400 11px system-ui";
    return 15 + 17 * names + 16 * (headerLines(dates, width - 24) + headerLines(note, width - 24));
  }

  function edgeTrack(id: string, positions: ReadonlyMap<string, CrossTrack<N>>) {
    if (positions.has(nodeKey(id))) return nodeKey(id);
    const node = nodeById.get(id);
    if (!node) return "";
    const era = eraFor(node);
    return era && positions.has(era.id) ? era.id : laneKey(node.lane);
  }
  function landmarkTitles() {
    const landmarks = config.landmarks === false ? [] : typeof config.landmarks === "object" ? config.landmarks : host.landmarks;
    return new Map((landmarks ?? []).map(item => [item.edgeId, item.name]));
  }
  const drawsConnection = (a: CrossTrack<N>, b: CrossTrack<N>, landmark: string | undefined) =>
    a !== b && (a.lane === b.lane || (a.node && b.node) || !!landmark);

  function narrowCaptionTail(tracks: CrossTrack<N>[], tails: ReadonlyMap<string, number>, available: number) {
    const candidates = tracks.flatMap(track => {
      const tail = tails.get(track.id);
      return tail !== undefined && 2 * tail > available && tail <= available - 64 ? [{ at: track.at, tail }] : [];
    });
    if (!candidates.length) return 0;
    const positions = new Map(tracks.map(track => [track.id, track]));
    const titles = landmarkTitles();
    const spans = edges.flatMap(({ edge }) => {
      const { id, source, target } = edge.record;
      const a = positions.get(edgeTrack(source, positions)), b = positions.get(edgeTrack(target, positions));
      return a && b && drawsConnection(a, b, titles.get(id)) ?
        [{ top: Math.min(a.at, b.at), bottom: Math.max(a.at, b.at) }] : [];
    });
    // An open half-row already has the full plot width. Only reserve a shelf
    // when wires constrain both halves of a candidate row.
    return candidates.reduce((reserved, { at, tail }) => {
      const above = spans.some(({ top, bottom }) => top < at && bottom >= at);
      const below = spans.some(({ top, bottom }) => top <= at && bottom > at);
      return above && below ? Math.max(reserved, tail) : reserved;
    }, 0);
  }

  function measureLayout(view: TimelineView, width: number, height: number) {
    const vertical = view.orientation === "vertical";
    const cross = vertical ? width : height;
    const time = vertical ? height : width;
    const min = trackMinimum(vertical);
    const measuredWidth = Math.max(min, pixel(config.columnHeaderWidth, 156));
    const items = rows(view, min, cross).map(item => {
      const dates = datesFor(item);
      const lineageNote = item.node ? noteFor(item.node) ?? "" : "";
      const note = config.showLineageNote === false ? "" : lineageNote;
      if (measure) measure.font = "700 13px system-ui";
      const nameWidth = textWidth(item.name);
      const nameWord = longestWord(item.name);
      if (measure) measure.font = "400 11px system-ui";
      return { item, dates, note, hiddenNote: note ? "" : lineageNote, nameWord,
        wordWidth: Math.max(nameWord, longestWord(dates), longestWord(note)),
        inlineWidth: Math.ceil(nameWidth + textWidth(dates) + textWidth(note) + 28) };
    });
    const fullNames = config.eraNames === "full";
    const shortTimeline = time < 350;
    const hasChurches = items.some(({ item }) => !!item.node);
    const compactEraHeaders = vertical && fullNames && shortTimeline && !hasChurches;
    const inlineHeaders = vertical && (time < 136 || compactEraHeaders && items.every(({ inlineWidth }) => inlineWidth <= cross));
    const rowShare = fullNames && width < 500 ? .33 : .44;
    const rowWidth = Math.min(Math.max(28, width - 72), Math.max(
      Math.min(pixel(config.rowHeaderWidth, 260), Math.max(90, width * rowShare)),
      items.reduce((size, item) => Math.max(size, Math.ceil(item.wordWidth + 24)), 0),
    ));
    const natural = cross / Math.max(1, items.length);
    const captionWidth = width - rowWidth - 22;
    const narrowRows = fullNames && !vertical && captionWidth < 220;
    const portraitEras = fullNames && vertical && cross < 500 && !shortTimeline;
    const extent = view.focusedLane === undefined ? model.extent : extents.get(view.focusedLane);
    const growth = extent ? Math.min(2, Math.max(1, Math.sqrt((extent.end - extent.start) /
      (view.domain.end - view.domain.start)) / 4)) : 1;
    let at = 0;
    const headerBudget = Math.min(time - 72, Math.max(110, Math.floor(time * .50)));
    let columnHeaderHeight = inlineHeaders || compactEraHeaders ? 32 : hasChurches ? 44 : Math.min(110, headerBudget);
    let captionTail = 0;
    const narrowTails = new Map<string, number>();
    const tracks = items.map(({ item, dates, note, hiddenNote, nameWord, wordWidth, inlineWidth }) => {
      let size = vertical ? Math.max(item.node ? measuredWidth : item.era ? 116 : 60, wordWidth + 24, natural) :
        Math.max(item.node ? min * growth : item.era ? 45 : 38, headerHeight(item.name, dates, note, rowWidth), natural);
      if (portraitEras && !item.node) size = Math.max(size, cross);
      const eraNames = item.bands?.length ? item.bands.map(era => era.name) : item.era ? [item.era.name] : [];
      if (fullNames && eraNames.length) {
        if (measure) measure.font = "600 12px system-ui";
        const word = Math.max(...eraNames.map(longestWord));
        if (vertical) {
          if (!portraitEras) {
            const shelf = shortTimeline ? Math.max(156, word * 2.2) : Math.max(76, word * (eraNames.length > 1 ? 1.65 : 1.4));
            size = Math.max(size, Math.min(cross, 20 + 2 * (shelf + 3 * captionGap)));
            if (shortTimeline) captionTail = 3 * captionLine + 2 * captionGap;
          }
        } else {
          const wrapWidth = Math.max(word, Math.min(140, captionWidth / 3));
          const lines = Math.max(...eraNames.map(name => headerLines(name, wrapWidth)));
          const tiers = captionWidth < 440 ? eraNames.length : Math.ceil(eraNames.length / 2);
          size = Math.max(size, Math.min(cross, 20 + 2 * (lines * tiers * captionLine + 2 * captionGap)));
          if (narrowRows) {
            // Text box padding, plot edge, and clearance from the wire at the last date.
            narrowTails.set(item.id, Math.ceil(word) + 4 * captionGap + wirePadding);
          } else if (captionWidth >= 350) {
            captionTail = Math.max(captionTail, Math.ceil(word) + 3 * captionGap);
          }
        }
      }
      const zoomWidth = item.node ? measuredWidth * growth : 0;
      if (inlineHeaders) {
        size = Math.max(size, zoomWidth, Math.min(cross, inlineWidth));
      } else if (vertical) {
        // Solve wrapping from the unzoomed width so a later zoom cannot shrink a widened column.
        let needed = headerHeight(item.name, dates, note, size);
        while (needed > headerBudget) {
          size = Math.ceil(size * 1.25);
          needed = headerHeight(item.name, dates, note, size);
        }
        if (zoomWidth > size) {
          size = zoomWidth;
          needed = headerHeight(item.name, dates, note, size);
        }
        columnHeaderHeight = Math.max(columnHeaderHeight, needed);
      }
      if (fullNames && !item.node && (vertical ? shortTimeline : narrowRows || cross < 350) && size <= cross) {
        // Use half- or full-screen tracks so complete captions and headers can scroll into view together.
        size = size <= cross / 2 ? cross / 2 : cross;
      }
      const track = { ...item, at, size, dates, note, hiddenNote, wordWidth, nameWord, inlineWidth };
      at += size;
      return track;
    });
    const level = tracks.some(item => item.node) ? "churches" : tracks.some(item => item.era) ? "eras" : "overview";
    const header = vertical ? columnHeaderHeight : rowWidth;
    const inset = Math.max(0, Math.min(time - 2, header + (inlineHeaders ? 4 : 8)));
    const available = time - inset;
    const reservedTail = narrowRows ? narrowCaptionTail(tracks, narrowTails, available) :
      Math.min(captionTail, Math.floor(available * .46));
    const tail = Math.max(inlineHeaders ? 4 : 14, reservedTail);
    const length = Math.max(1, time - inset - tail);
    const captionEnd = fullNames ? time - captionGap : inset + length - captionGap;
    return { tracks, cross, inlineHeaders, header, inset, length, captionEnd, level, end: Math.ceil(at) };
  }

  function layoutFor(view: TimelineView, width: number, height: number) {
    const key = JSON.stringify([view.orientation, view.focusedLane, host.visibleLanes(),
      view.domain.end - view.domain.start, openedEra && view.domain.start < openedEra.domain.end &&
        view.domain.end > openedEra.domain.start, width, height]);
    if (key !== layoutKey || !measuredLayout) {
      measuredLayout = measureLayout(view, width, height);
      layoutKey = key;
    }
    return measuredLayout;
  }

  function laneSpan(tracks: CrossTrack<N>[], lane: string) {
    const first = tracks.findIndex(track => track.lane === lane);
    if (first < 0) return undefined;
    let last = first;
    while (tracks[last + 1]?.lane === lane) last++;
    const start = tracks[first]!.at;
    return { start, size: tracks[last]!.at + tracks[last]!.size - start };
  }

  function draw() {
    const view = host.read(), vertical = view.orientation === "vertical";
    const width = viewport.clientWidth, height = viewport.clientHeight;
    if (width < 1 || height < 1) return;
    const layout = layoutFor(view, width, height);
    const { cross, header, inset, length } = layout;
    const visibleLanes = view.focusedLane === undefined ? host.visibleLanes() : [view.focusedLane];
    const listKey = JSON.stringify(visibleLanes);
    if (listKey !== eraListKey) {
      eraListKey = listKey;
      const eras = visibleLanes.flatMap(lane => eraByLane.get(lane) ?? [])
        .sort((a, b) => a.range.start - b.range.start);
      eraList.hidden = !eras.length;
      eraEntries.replaceChildren(...eras.map(era => {
        const entry = el(doc, "li", "gt-entry");
        entry.append(button(doc, `${laneName(era.lane)}: ${era.name} (${compact(era.range)})`,
          () => openEra(era)));
        return entry;
      }));
    }
    const axis = vertical ? "scrollLeft" : "scrollTop";
    const pending = pendingCross;
    pendingCross = undefined;
    const anchor = pending && pending.view.orientation === view.orientation && pending.view.focusedLane === view.focusedLane &&
      pending.view.domain.start === view.domain.start && pending.view.domain.end === view.domain.end ? pending : undefined;
    const target = anchor?.position(layout.tracks);
    if (tracks !== layout.tracks) {
      const previousTrack = tracks.find(track => track.at + track.size > viewport[axis]);
      tracks = layout.tracks;
      stage.toggleAttribute("data-gt-inline-headers", layout.inlineHeaders);
      viewport.dataset.gtReveal = layout.level;
      stage.style.width = `${vertical ? Math.max(width, layout.end) : width}px`;
      stage.style.height = `${vertical ? height : Math.max(height, layout.end)}px`;
      if (target === undefined && anchor?.fallback === undefined && previousTrack &&
          paintedOrientation === view.orientation && paintedWidth === width && paintedHeight === height &&
          !view.focusedLane) {
        const equivalent = tracks.find(track => track.id === previousTrack.id) ?? tracks.find(track => track.lane === previousTrack.lane);
        if (equivalent) viewport[axis] += equivalent.at - previousTrack.at;
      }
    }
    if (anchor && target !== undefined) viewport[axis] = target - Math.max(0, anchor.pixel);
    else if (anchor?.fallback !== undefined) viewport[axis] = anchor.fallback;
    paintedWidth = width;
    paintedHeight = height;
    paintedOrientation = view.orientation;
    geometry = { inset, length };
    const offset = viewport[axis];
    const scale = renderTimeScale(view.domain, length);
    const at = (day: number) => inset + scale.project(day);
    const visible = tracks.filter(t => t.at + t.size >= offset - 40 && t.at <= offset + cross + 40);
    const visibleIds = new Set(visible.map(t => t.id));
    const positions = new Map(tracks.map(t => [t.id, t]));
    const alive = new Set<string>();
    const chart = doc.createDocumentFragment();
    const wireLayer = svgEl(doc, "g", { class: "gt-named-wires" });
    const captionLayer = svgEl(doc, "g", { class: "gt-named-wire-captions" });
    const captions = new Map<CrossTrack<N>, Caption[]>();
    const crossings: Box[] = [];
    const wireCaptions: WireCaption[] = [];
    const marks: Box[] = [];
    markGroups = new Map();
    wires = [];
    const axisTicks = doc.createDocumentFragment();
    const line = (parent: Node, a: number, b: number, c: number, d: number, className: string) => {
      const [x1, y1] = axisPoint(vertical, a, c), [x2, y2] = axisPoint(vertical, b, d);
      const node = svgEl(doc, "line", { x1, y1, x2, y2, class: className });
      parent.appendChild(node);
      return node;
    };
    for (const { day, label } of viewportCalendarTicks(view.domain, length).ticks) {
      const position = at(day);
      line(chart, position, position, offset, offset + cross, "gt-named-grid");
      const tick = el(doc, "span", "", label);
      if (vertical) tick.style.top = `${position}px`;
      else tick.style.left = `${position}px`;
      axisTicks.append(tick);
    }
    ticks.replaceChildren(axisTicks);
    const colors = ["#387e69", "#49789a", "#8268a0", "#92612f", "#617c3e", "#955b72"];
    const inks = new Map(model.lanes.map((lane, i) => [lane, colors[i % colors.length]!]));
    for (const track of visible) {
      const c = track.at + track.size / 2;
      const ink = inks.get(track.lane)!;
      line(chart, inset, inset + length, track.at + track.size, track.at + track.size, "gt-named-grid");
      alive.add(track.id);
      let control = controls.get(track.id);
      const name = track.name;
      const { dates, note, hiddenNote } = track;
      const spoken = track.node ? spokenPlacement(track.node.placement) :
        track.range ? compact(track.range, isOngoing(track), true) : "";
      const title = [name, spoken, note].filter(Boolean).join(", ");
      const description = track.node ? hiddenNote : spoken;
      if (!control) {
        control = button(doc);
        control.className = "gt-named-header";
        control.dataset.gtTrack = track.id;
        if (track.node) control.dataset.gtLineageNode = track.node.record.id;
        const key = track.id;
        control.addEventListener("pointerenter", () => { active = key; updateHighlight(); });
        control.addEventListener("pointerleave", () => { if (active === key) active = undefined; updateHighlight(); });
        control.addEventListener("focus", () => { focusKey = key; updateHighlight(); });
        control.addEventListener("blur", () => { if (focusKey === key) focusKey = undefined; updateHighlight(); });
        const headerControl = control;
        control.addEventListener("click", () => {
          const current = tracks.find(row => row.id === key);
          if (current) activate(current, headerControl);
        });
        controls.set(track.id, control);
        headers.append(control);
      }
      control.style.cssText = vertical ?
        `left:${track.at}px;top:0;width:${track.size}px;height:${track.node && !layout.inlineHeaders ? "auto" : `${header}px`};--gt-named-ink:${ink}` :
        `left:0;top:${track.at}px;width:${header}px;height:${track.size}px;--gt-named-ink:${ink}`;
      const leading = Math.max(0, offset - track.at);
      const trailing = Math.max(0, track.at + track.size - offset - cross);
      const clipped = leading + trailing;
      const partial = clipped > 1 && clipped < track.size;
      const visibleSize = track.size - clipped;
      const compactHeader = layout.inlineHeaders && visibleSize < track.inlineWidth;
      if (measure && compactHeader) measure.font = "700 13px system-ui";
      const nameFits = compactHeader && visibleSize >= track.nameWord + 24 && headerLines(name, visibleSize - 24) <= 2;
      const detailsFit = compactHeader && !nameFits && !!track.node && visibleSize >= 70;
      control.toggleAttribute("data-gt-header-name-only", nameFits);
      control.toggleAttribute("data-gt-header-details", detailsFit);
      if (layout.inlineHeaders || partial) {
        const fits = layout.inlineHeaders ? !compactHeader || nameFits :
          vertical ? visibleSize >= track.wordWidth + 24 &&
          headerHeight(name, dates, note, visibleSize) <= header :
          headerHeight(name, dates, note, header) <= visibleSize;
        control.toggleAttribute("data-gt-header-text-hidden", !fits);
        if ((fits || detailsFit) && vertical) {
          control.style.paddingLeft = `${leading + 9}px`;
          control.style.paddingRight = `${trailing + 9}px`;
        } else if (fits) {
          control.style.paddingTop = `${leading + 5}px`;
          control.style.paddingBottom = `${trailing + 5}px`;
        }
      } else control.removeAttribute("data-gt-header-text-hidden");
      if (control.title !== title || control.dataset.gtDates !== dates ||
          (control.getAttribute("aria-description") ?? "") !== description) {
        control.setAttribute("aria-label", track.node ? title : name);
        if (description) control.setAttribute("aria-description", description);
        else control.removeAttribute("aria-description");
        control.dataset.gtDates = dates;
        control.replaceChildren(el(doc, "strong", "", name));
        if (dates) control.append(el(doc, "span", "", dates));
        if (note) control.append(el(doc, "span", "gt-named-note", note));
        control.title = title;
      }
      control.disabled = !!track.heading;
      if (!track.range) continue;
      const group = svgEl(doc, "g", { class: "gt-named-track", style: `--gt-named-ink:${ink}`,
        "data-gt-gesture-control": "" });
      chart.append(group);
      markGroups.set(track.id, group);
      const headerControl = control;
      group.addEventListener("pointerenter", () => { active = track.id; updateHighlight(); });
      group.addEventListener("pointerleave", () => { if (active === track.id) active = undefined; updateHighlight(); });
      group.addEventListener("click", () => activate(track, headerControl));
      const band = (id: string, range: TimeDomain, text = name, bandDates = dates) => {
        if (range.end <= view.domain.start || range.start >= view.domain.end) return;
        const a = Math.max(inset, at(range.start)), b = Math.min(inset + length, at(range.end));
        const [x, y] = axisPoint(vertical, a, c - 10);
        const size = Math.max(2, b - a);
        const rect = svgEl(doc, "rect", {
          x, y, width: vertical ? 20 : size, height: vertical ? size : 20, rx: 3, class: "gt-named-band",
          "data-gt-era": id,
        });
        group.append(rect);
        tooltip(rect, `${text} (${bandDates})`);
        const items = captions.get(track) ?? [];
        items.push({ id, text, box: { start: a, end: a + size, from: c - 10, to: c + 10 } });
        captions.set(track, items);
      };
      if (track.bands?.length) {
        for (const era of track.bands) band(era.id, era.range, era.name, compact(era.range));
      } else if (!track.node) {
        band(track.id, track.range);
      } else {
        const placement = track.node.placement;
        const ongoing = placement.kind === "interval" && placement.end.kind === "ongoing";
        const unknown = placement.kind === "interval" && placement.end.kind === "unknown";
        const { start } = track.range;
        const end = ongoing ? extents.get(track.lane)?.end ?? track.range.end :
          placement.kind === "interval" && placement.end.kind === "known" ? placement.end.date.firstDay : track.range.end;
        if (start > view.domain.end || end < view.domain.start) continue;
        const a = Math.max(inset, at(start)), b = Math.min(inset + length, at(end));
        marks.push({ start: a, end: b, from: c - 4, to: c + 4 });
        const rail = line(group, a, Math.max(a + 1, b), c, c, "gt-named-rail");
        rail.dataset.gtLineageBar = track.node.record.id;
        tooltip(line(group, a, Math.max(a + 1, b), c, c, "gt-named-hit"), `${name} (${dates})`);
        if (start >= view.domain.start) {
          const [cx, cy] = axisPoint(vertical, a, c);
          group.append(svgEl(doc, "circle", { cx, cy, r: 4, class: "gt-named-start" }));
        }
        const merger = (edgesByNode.get(track.node.record.id) ?? [])
          .some(({ edge, day }) => edge.record.source === track.node?.record.id && isMerger(edge.record.kind) &&
            day >= end && day <= track.range!.end + 1);
        if (ongoing || end <= view.domain.end && (unknown || !merger && placement.kind !== "point")) {
          if (ongoing) {
            const points = [axisPoint(vertical, b - 4, c - 5), axisPoint(vertical, b + 5, c), axisPoint(vertical, b - 4, c + 5)];
            group.append(svgEl(doc, "polygon", { points: points.join(" "), class: "gt-named-tip" }));
          } else if (unknown) {
            line(group, b, Math.min(inset + length, b + 15), c, c, "gt-named-unknown");
          } else line(group, b, b, c - 5, c + 5, "gt-named-cap");
        }
      }
    }
    for (const [id, control] of controls) {
      if (alive.has(id)) continue;
      if (activeIn(viewport) === control) {
        if (positions.has(id)) continue;
        viewport.focus({ preventScroll: true });
      }
      control.remove();
      controls.delete(id);
    }
    const titles = landmarkTitles();
    for (const { edge, day, name, caption, targetCaption } of edges) {
      const { id, source, target, kind } = edge.record;
      if (day < view.domain.start || day > view.domain.end) continue;
      const from = edgeTrack(source, positions), to = edgeTrack(target, positions);
      const a = positions.get(from), b = positions.get(to);
      const landmark = titles.get(id);
      if (!a || !b || !drawsConnection(a, b, landmark)) continue;
      if (!visibleIds.has(from) && !visibleIds.has(to) &&
          (Math.max(a.at, b.at) < offset || Math.min(a.at, b.at) > offset + cross)) continue;
      const p = at(day), y1 = a.at + a.size / 2, y2 = b.at + b.size / 2;
      crossings.push({ start: p - wirePadding, end: p + wirePadding,
        from: Math.min(y1, y2) - wirePadding, to: Math.max(y1, y2) + wirePadding });
      const start = axisPoint(vertical, p, y1), end = axisPoint(vertical, p, y2);
      const fromEnd = a.node?.placement.kind === "interval" && a.node.placement.end.kind === "known" ?
        a.node.placement.end.date.firstDay : undefined;
      const toStart = b.node?.bounds?.start;
      const dashed = isReference(edge);
      const tailAt = !dashed && fromEnd !== undefined && fromEnd < day && isMerger(kind) ?
        Math.max(inset, at(fromEnd)) : p;
      const headAt = !dashed && toStart !== undefined && toStart > day ? Math.min(inset + length, at(toStart)) : p;
      if (tailAt !== p) crossings.push({ start: tailAt - wirePadding, end: p + wirePadding,
        from: y1 - wirePadding, to: y1 + wirePadding });
      if (headAt !== p) crossings.push({ start: p - wirePadding, end: headAt + wirePadding,
        from: y2 - wirePadding, to: y2 + wirePadding });
      const tail = tailAt !== p ? `M${axisPoint(vertical, tailAt, y1)} L${start} ` : `M${start} `;
      const head = headAt !== p ? ` L${axisPoint(vertical, headAt, y2)}` : "";
      const d = `${tail}L${end}${head}`;
      const path = svgEl(doc, "path", {
        d, class: `gt-named-wire${dashed ? " gt-named-influence" : ""}`, "data-gt-lineage-edge": id,
        "data-gt-lineage-date": day,
      });
      const hit = svgEl(doc, "path", { d, class: "gt-named-wire-hit" });
      tooltip(hit, `${landmark ?? name} \u00b7 ${spokenPlacement(edge.placement)}`);
      const group = svgEl(doc, "g", { class: "gt-named-connection", "data-gt-connection": id });
      const route = svgEl(doc, "g");
      route.append(path, hit);
      wireLayer.append(route);
      captionLayer.append(group);
      wires.push({ path: route, caption: group, from, to });
      const sourceVisible = !!a.node && a.at >= offset && a.at + a.size <= offset + cross &&
        !controls.get(from)?.hasAttribute("data-gt-header-text-hidden");
      wireCaptions.push({ group, route, text: !a.node && !b.node && landmark ? landmark : sourceVisible ? targetCaption : caption,
        at: p, from: y1, to: y2, sourceVisible,
        selected: view.selection?.kind === "edge" ? view.selection.id === id :
          view.selection?.kind === "node" && [source, target].includes(view.selection.id) });
    }
    if (measure) measure.font = "600 12px system-ui";
    const eraLabels: Box[] = [];
    for (const [track, items] of captions) {
      const bounds = { start: inset + captionGap, end: layout.captionEnd,
        from: Math.max(track.at, offset) + captionGap,
        to: Math.min(track.at + track.size, offset + cross) - captionGap };
      // A leader can start beyond the text bounds, at the edge of its own band.
      const wiresInTrack = crossings.filter(wire => wire.from < track.at + track.size && wire.to > track.at);
      eraLabels.push(...drawCaptions(markGroups.get(track.id)!, items, wiresInTrack, vertical, bounds));
    }
    drawWireCaptions(wireCaptions, vertical,
      { start: inset + captionGap, end: inset + length - captionGap, from: offset + captionGap, to: offset + cross - captionGap },
      crossings, [...marks, ...eraLabels, ...[...captions.values()].flat().map(({ box }) => box)]);
    chart.append(wireLayer, captionLayer);
    plot.replaceChildren(chart);
    updateHighlight();
    host.onPaint();
  }
  function drawWireCaptions(items: WireCaption[], vertical: boolean, bounds: Box, crossings: Box[], obstacles: Box[]) {
    const occupied: Box[] = [];
    const overlapArea = (a: Box, b: Box) => intersects(a, b) ?
      (Math.min(a.end, b.end) - Math.max(a.start, b.start)) * (Math.min(a.to, b.to) - Math.max(a.from, b.from)) : 0;
    // Keep the direct anchors, then fill the budget with the nearest distinct fallbacks.
    const nearby = (direct: number[], fallback: number[], distance: (value: number) => number, limit: number) => {
      const positions = new Set(direct);
      const alternatives = [...new Set(fallback)].filter(value => !positions.has(value));
      alternatives.sort((a, b) => distance(a) - distance(b));
      return [...positions, ...alternatives.slice(0, limit - positions.size)];
    };
    for (const item of [...items].sort((a, b) => Number(b.selected) - Number(a.selected) ||
      Number(b.sourceVisible) - Number(a.sourceVisible) || a.from - b.from)) {
      const low = Math.max(bounds.from, Math.min(item.from, item.to));
      const high = Math.min(bounds.to, Math.max(item.from, item.to));
      if (low >= high) continue;
      const availableWidth = vertical ? bounds.to - bounds.from : bounds.end - bounds.start;
      const availableHeight = vertical ? bounds.end - bounds.start : bounds.to - bounds.from;
      const midpoint = (low + high) / 2;
      let best: { box: Box; lines: string[]; score: number } | undefined;
      const widths = [320, 220, 140, 100];
      if (!vertical) {
        let before = bounds.start, after = bounds.end;
        for (const box of crossings) {
          if (box.end < item.at) before = Math.max(before, box.end);
          if (box.start > item.at) after = Math.min(after, box.start);
        }
        widths.push(item.at - before - 2 * captionGap, after - item.at - 2 * captionGap);
      }
      for (const width of new Set(widths.map(width => Math.min(width, availableWidth)).filter(width => width >= 24))) {
        const lines = wrap(item.text, width - 12);
        const height = lines.length * captionLine + 8;
        if (height > availableHeight || lines.some(line => textWidth(line) > width - 12)) continue;
        const along = vertical ? height : width, across = vertical ? width : height;
        const onTime = (start: number) => clamp(start, bounds.start, bounds.end - along);
        const onTrack = (from: number) => clamp(from, bounds.from, bounds.to - across);
        const starts = nearby([onTime(item.at - captionGap - along), onTime(item.at + captionGap)],
          occupied.flatMap(box => [onTime(box.start - along), onTime(box.end)]),
          value => Math.min(Math.abs(value - item.at), Math.abs(value + along - item.at)), 12);
        const tracks = nearby([onTrack(midpoint - across / 2), onTrack(low + captionGap), onTrack(high - across - captionGap)],
          [...occupied.flatMap(box => [onTrack(box.from - across), onTrack(box.to)]),
            ...obstacles.flatMap(box => [onTrack(box.from - across - captionGap), onTrack(box.to + captionGap)])]
            .filter(from => from <= high && from + across >= low),
          value => Math.abs(value + across / 2 - midpoint), 14);
        for (const c of tracks) for (const a of starts) {
          const box = { start: a, end: a + along, from: c, to: c + across };
          if (box.from > high || box.to < low) continue;
          let score = Math.abs(c + across / 2 - midpoint) + Math.abs(a - item.at) + lines.length * 4;
          if ((best && score >= best.score) || occupied.some(other => intersects(box, other))) continue;
          for (const other of crossings) {
            score += overlapArea(box, other) * 1000;
            if (best && score >= best.score) break;
          }
          if (best && score >= best.score) continue;
          for (const other of obstacles) {
            score += overlapArea(box, other) * 10;
            if (best && score >= best.score) break;
          }
          if (!best || score < best.score) best = { box, lines, score };
        }
      }
      if (!best) continue;
      const { box, lines } = best;
      occupied.push({ start: box.start - captionGap, end: box.end + captionGap,
        from: box.from - captionGap, to: box.to + captionGap });
      const [x, y] = axisPoint(vertical, box.start, box.from);
      const group = svgEl(doc, "g", { class: "gt-named-wire-caption" });
      const width = vertical ? box.to - box.from : box.end - box.start;
      const height = vertical ? box.end - box.start : box.to - box.from;
      group.append(svgEl(doc, "rect", { x, y, width, height, rx: 3 }));
      const anchor = clamp((box.from + box.to) / 2, low, high);
      const edge = clamp(item.at, box.start, box.end);
      const [x1, y1] = axisPoint(vertical, item.at, anchor);
      const [x2, y2] = axisPoint(vertical, edge, clamp(anchor, box.from, box.to));
      item.route.append(svgEl(doc, "line", { x1, y1, x2, y2, class: "gt-named-era-leader" }));
      for (const [i, value] of lines.entries()) {
        const text = svgEl(doc, "text", { x: x + 6, y: y + 16 + i * captionLine });
        text.textContent = value;
        group.append(text);
      }
      item.group.append(group);
    }
  }
  function drawCaptions(
    track: SVGGElement, captions: Caption[], crossings: Box[], vertical: boolean, bounds: Box,
  ) {
    if (bounds.from >= bounds.to || bounds.start >= bounds.end) return [];
    let placements = new Map<Caption, CaptionPlacement>();
    const occupied = () => [...placements.values()].map(({ box }) => box);
    const place = (caption: Caption, text: string, inside: boolean) => {
      const { box: band } = caption;
      if (band.to <= bounds.from || band.from >= bounds.to) return;
      const area = inside ? { start: Math.max(bounds.start, band.start), end: Math.min(bounds.end, band.end),
        from: Math.max(bounds.from, band.from), to: Math.min(bounds.to, band.to) } : bounds;
      const obstacles = [...occupied(), ...captions
        .filter(other => !inside || other !== caption).map(({ box }) => box)];
      const leaders = [...placements.values()].flatMap(({ leader }) => leader ?? []);
      const placement = fitCaption(text, band, area, obstacles, crossings, leaders, vertical, inside);
      if (placement) placements.set(caption, placement);
    };
    // Reserve in-band fits before any caption can use its neighbors' free space.
    for (const caption of captions) place(caption, caption.text, true);
    const inline = new Map(placements);
    const remaining = captions.filter(caption => !inline.has(caption));
    const span = ({ box }: Caption) => box.end - box.start;
    for (const caption of [...remaining].sort((a, b) => span(a) - span(b))) place(caption, caption.text, false);
    if (placements.size < captions.length && remaining.length > 1 && config.eraNames === "full") {
      const first = placements;
      placements = inline;
      for (const caption of remaining.sort((a, b) => longestWord(b.text) - longestWord(a.text))) {
        place(caption, caption.text, false);
      }
      if (first.size >= placements.size) placements = first;
    }
    if (config.eraNames !== "full") for (const caption of captions) {
      if (placements.has(caption)) continue;
      const words = caption.text.trim().split(/\s+/);
      const significant = words.filter(word => !/^(?:a|an|and|for|in|of|the|to)$/i.test(word));
      if (significant.length < 2 || significant.length === words.length) continue;
      const shorter = significant.join(" ");
      place(caption, shorter, true);
      if (!placements.has(caption)) place(caption, shorter, false);
    }
    for (const caption of captions) {
      const placement = placements.get(caption);
      if (!placement) continue;
      const { lines, box: { start, from, to }, leader } = placement;
      const group = svgEl(doc, "g", { class: "gt-named-caption", "data-gt-era": caption.id });
      for (const [a, b, x, y] of leader ?? []) {
        const [x1, y1] = axisPoint(vertical, a, b);
        const [x2, y2] = axisPoint(vertical, x, y);
        group.append(svgEl(doc, "line", { x1, y1, x2, y2, class: "gt-named-era-leader" }));
      }
      for (const [i, text] of lines.entries()) {
        const baseline = 12 + i * captionLine;
        const [x, y] = axisPoint(vertical, vertical ? start + baseline : start + captionGap,
          vertical ? (from + to) / 2 : from + baseline);
        const line = svgEl(doc, "text", { x, y, "text-anchor": vertical ? "middle" : "start", class: "gt-named-era" });
        line.textContent = text;
        group.append(line);
      }
      track.append(group);
    }
    return [...placements.values()].map(({ box }) => box);
  }
  function fitCaption(
    text: string, band: Box, area: Box, obstacles: Box[], wires: Box[], leaders: Leader[], vertical: boolean, inside: boolean,
  ) {
    if (area.start >= area.end || area.from >= area.to) return;
    const blockers = [...wires, ...obstacles];
    const cuts = blockers.filter(other => intersects(area, other)).sort((a, b) => a.start - b.start);
    const sides = [...new Set([area.from, area.to, ...cuts.flatMap(box => [
      clamp(box.from - captionGap, area.from, area.to), clamp(box.to + captionGap, area.from, area.to),
    ])])].sort((a, b) => a - b);
    const bandAlong = (band.start + band.end) / 2, bandAcross = (band.from + band.to) / 2;
    const layouts = new Map<number, { lines: string[]; width: number }>();
    const minWidth = Math.ceil(longestWord(text));
    let best: CaptionPlacement | undefined, score = Infinity;
    let interrupted: CaptionPlacement | undefined, interruptedScore = Infinity;
    const fit = (width: number, start: number, end: number, from: number, to: number) => {
      let layout = layouts.get(width);
      if (!layout) {
        const lines = wrap(text, width);
        layout = { lines, width: Math.ceil(Math.max(...lines.map(textWidth))) + 2 * captionGap };
        layouts.set(width, layout);
      }
      const height = layout.lines.length * captionLine;
      const along = vertical ? height : layout.width, across = vertical ? layout.width : height;
      if (end - start < along || to - from < across) return;
      const center = clamp(bandAlong - along / 2, start, end - along);
      const near = clamp(bandAcross - across / 2, from, to - across);
      const alongStarts = new Set(inside ? [center] : [center, start, end - along]);
      const crossStarts = new Set(inside ? [near] : [near, from, to - across]);
      for (const a of alongStarts) for (const b of crossStarts) {
        const box = { start: a, end: a + along, from: b, to: b + across };
        if (leaders.some(leader => leaderHits(leader, box))) continue;
        const x = clamp(bandAlong, box.start, box.end), y = clamp(bandAcross, box.from, box.to);
        const p = clamp(x, band.start, band.end), q = clamp(y, band.from, band.to);
        const distance = Math.hypot(x - p, y - q);
        const cost = distance + .35 * Math.hypot(a + along / 2 - bandAlong, b + across / 2 - bandAcross) + height * .1;
        if (cost >= score) continue;
        const blocked = (leader: Leader) => blockers.some(other => other !== band && leaderHits(leader, other));
        let leader: Leader[] | undefined;
        if (!inside) {
          const routes: Leader[][] = [[[p, q, x, y]]];
          for (const anchor of new Set([p, bandAlong, band.start, band.end])) {
            const finish = clamp(anchor, box.start, box.end);
            if (anchor !== p) routes.push([[anchor, q, finish, y]]);
            if (q !== y && finish !== anchor) {
              routes.push([[anchor, q, anchor, y], [anchor, y, finish, y]],
                [[anchor, q, finish, q], [finish, q, finish, y]]);
            }
          }
          leader = routes.find(route => !route.some(blocked));
          if (!leader) {
            if (!best && config.eraNames === "full" && cost < interruptedScore) {
              for (const route of routes) {
                if (route.some(segment => obstacles.some(other => other !== band && leaderHits(segment, other)))) continue;
                const segments = splitLeader(route, wires);
                if (!segments) continue;
                interrupted = { lines: layout.lines, box, leader: segments };
                interruptedScore = cost;
                break;
              }
            }
            continue;
          }
        }
        best = { lines: layout.lines, box, ...(leader ? { leader } : {}) };
        score = cost;
      }
    };
    const consider = (start: number, end: number, from: number, to: number) => {
      const width = Math.floor((vertical ? to - from : end - start) - 2 * captionGap);
      if (width < minWidth) return;
      fit(width, start, end, from, to);
      if (!inside) {
        for (const narrower of new Set([Math.max(minWidth, Math.floor(width * .65)), minWidth])) {
          if (narrower < width) fit(narrower, start, end, from, to);
        }
      }
    };
    // Each pair of cross-axis edges gives a strip; dated obstacles cut it into free intervals.
    for (const [i, from] of sides.entries()) for (const to of sides.slice(i + 1)) {
      if (to - from < (vertical ? captionGap * 2 : captionLine)) continue;
      let start = area.start;
      for (const cut of cuts) {
        if (cut.from - captionGap >= to || cut.to + captionGap <= from || cut.end + captionGap <= start) continue;
        consider(start, Math.min(area.end, cut.start - captionGap), from, to);
        start = Math.max(start, cut.end + captionGap);
        if (start >= area.end) break;
      }
      consider(start, area.end, from, to);
    }
    return best ?? interrupted;
  }
  function leaderSpan([a, b, x, y]: Leader, other: Box) {
    let start = 0, end = 1;
    for (const [p, q, lo, hi] of [[a, x, other.start, other.end], [b, y, other.from, other.to]] as const) {
      if (q === p) {
        if (p <= lo || p >= hi) return;
      } else {
        const near = (lo - p) / (q - p), far = (hi - p) / (q - p);
        start = Math.max(start, Math.min(near, far));
        end = Math.min(end, Math.max(near, far));
      }
    }
    return start < end ? { start, end } : undefined;
  }
  const leaderHits = (leader: Leader, other: Box) => leaderSpan(leader, other) !== undefined;
  function splitLeader(route: Leader[], wires: Box[]) {
    // Break the faint leader at dated lines; never cover or move them.
    const segments: Leader[] = [];
    for (const [i, leader] of route.entries()) {
      const cuts = wires.flatMap(wire => leaderSpan(leader, wire) ?? []).sort((a, b) => a.start - b.start);
      if (i === route.length - 1 && cuts.some(cut => cut.end === 1)) return;
      const [a, b, x, y] = leader;
      const part = (from: number, to: number): Leader =>
        [a + (x - a) * from, b + (y - b) * from, a + (x - a) * to, b + (y - b) * to];
      let start = 0;
      for (const cut of cuts) {
        if (start < cut.start) segments.push(part(start, cut.start));
        start = Math.max(start, cut.end);
      }
      if (start < 1) segments.push(part(start, 1));
    }
    const first = segments[0];
    const origin = route[0];
    // A wire can cover the entire tip of a point band. Start just past its stroke, not on it.
    if (!first || !origin || Math.hypot(first[0] - origin[0], first[1] - origin[1]) > 2 * captionGap) return;
    return segments;
  }
  viewport.addEventListener("scroll", () => {
    if (stage.hidden || !cachedModel || paintFrame) return;
    paintFrame = win.requestAnimationFrame(() => { paintFrame = 0; if (!stage.hidden) draw(); });
  }, { signal });
  signal.addEventListener("abort", () => win.cancelAnimationFrame(paintFrame), { once: true });
  stage.hidden = ticks.hidden = eraList.hidden = true;
  return {
    configure, index, eraList,
    extent: (lane: string) => extents.get(lane),
    navigationExtent: (bounds: TimeDomain) => openedEra ? {
      start: Math.min(bounds.start, openedEra.domain.start), end: Math.max(bounds.end, openedEra.domain.end),
    } : bounds,
    returnFromEra(domain: TimeDomain) {
      if (openedEra?.domain.start !== domain.start || openedEra.domain.end !== domain.end) return undefined;
      const { previous } = openedEra;
      openedEra = undefined;
      layoutKey = "";
      return previous;
    },
    show(enabled: boolean) {
      stage.hidden = ticks.hidden = !enabled;
      if (enabled) {
        if (stage.parentNode !== surface) surface.append(stage);
        if (ticks.parentNode !== axis) axis.append(ticks);
      } else {
        stage.remove();
        ticks.remove();
        eraList.hidden = true;
        eraListKey = "";
      }
      viewport.toggleAttribute("data-gt-named-lineage", enabled);
      axis.toggleAttribute("data-gt-named-axis", enabled);
    },
    render: draw,
    geometry: () => geometry,
    nextGeometry: (view: TimelineView) => layoutFor(view, viewport.clientWidth, viewport.clientHeight),
    crossAnchor(pixel: number) {
      const offset = paintedOrientation === "vertical" ? viewport.scrollLeft : viewport.scrollTop;
      const position = offset + pixel;
      const track = tracks.find(track => track.at <= position && position < track.at + track.size);
      const sourceLane = track && laneSpan(tracks, track.lane);
      return (view: TimelineView, destination: number) => {
        pendingCross = { view, pixel: destination, position: next => {
          if (!track) return undefined;
          const equivalent = next.find(item => item.id === track.id);
          if (equivalent) return equivalent.at + equivalent.size * ((position - track.at) / track.size);
          // When a track goes away at a reveal boundary, keep its relative position in the tradition.
          const lane = laneSpan(next, track.lane);
          return lane && sourceLane && lane.start + lane.size * ((position - sourceLane.start) / sourceLane.size);
        },
          ...(destination !== pixel ? { fallback: offset + pixel - destination } : {}) };
      };
    },
    reset() { layoutKey = ""; pendingCross = undefined; openedEra = undefined; },
    clearHighlight() { active = undefined; updateHighlight(); },
  };
}
