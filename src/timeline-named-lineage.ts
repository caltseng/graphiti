import { activeIn, button, el, svgEl } from "./dom.js";
import type { GraphEdge, GraphNode } from "./index.js";
import { describeDate, describePlacement, spokenPlacement, startDay } from "./timeline-annotations.js";
import { calendarTicks, formatCalendarDay } from "./timeline-calendar.js";
import type { TimelineEra, TimelineHeadlineRelationship } from "./timeline-presentation.js";
import type { Timeline, TimelineEdge, TimelineNode } from "./timeline.js";
import { normalizeTemporal } from "./temporal.js";
import { timeScale, type TimeDomain, type TimelineOrientation, type TimelineView } from "./timeline-viewport.js";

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

type Era = { id: string; name: string; range: TimeDomain };
type Track<N> = {
  id: string; lane: string; name: string; range: TimeDomain | undefined; node?: TimelineNode<N>;
  era?: Era; bands?: readonly Era[]; heading?: boolean;
};
type CrossTrack<N> = Track<N> & { at: number; size: number };
type Edge<E> = { edge: TimelineEdge<E>; day: number; name: string };

export function bindNamedLineage<N extends GraphNode, E extends GraphEdge>(
  viewport: HTMLElement, surface: HTMLElement, axis: HTMLElement, signal: AbortSignal,
  host: {
    read: () => TimelineView;
    visibleLanes: () => readonly string[];
    focus: (lane: string, domain: TimeDomain) => void;
    zoomEra: (domain: TimeDomain, spanLimit: number) => void;
    select: (id: string, control: HTMLElement) => void;
    label: (record: N) => string;
    laneTitle: (lane: string) => string | undefined;
    phrase: (record: E) => string | undefined;
    edgeName: (record: E) => string | undefined;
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
  const measure = doc.createElement("canvas").getContext("2d");
  let config: TimelineNamedLineageOptions = {};
  let model: Timeline<N, E>;
  let lanes = new Map<string, TimelineNode<N>[]>();
  let eraByLane = new Map<string, Era[]>();
  let extents = new Map<string, TimeDomain>();
  let nodeById = new Map<string, TimelineNode<N>>();
  let edges: Edge<E>[] = [];
  let edgesByNode = new Map<string, Edge<E>[]>();
  let cachedModel: Timeline<N, E> | undefined;
  let tracks: CrossTrack<N>[] = [];
  let controls = new Map<string, HTMLButtonElement>();
  let markGroups = new Map<string, SVGGElement>();
  let wires: { path: SVGPathElement; from: string; to: string }[] = [];
  let active: string | undefined;
  let focusKey: string | undefined;
  let geometry = { inset: 0, length: 1, cross: 0 };
  let paintFrame = 0;
  let layoutKey = "";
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
    for (const node of model.nodes) {
      lanes.get(node.lane)?.push(node);
      nodeById.set(node.record.id, node);
      if (!node.bounds) continue;
      const { start, end } = node.bounds;
      const previous = extents.get(node.lane);
      extents.set(node.lane, {
        start: Math.min(start, previous?.start ?? start),
        end: Math.max(end, previous?.end ?? end, node.placement.kind === "interval" &&
          node.placement.end.kind === "ongoing" ? model.extent?.end ?? end : end),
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
      items.push({ id, name: era.title, range: { start: p.start.firstDay, end: p.end.date.afterLastDay } });
      eraByLane.set(era.lane, items);
    }
    edgesByNode = new Map();
    edges = [];
    for (const edge of model.edges) {
      const { source, target } = edge.record;
      const phrase = host.phrase(edge.record) ?? edge.record.kind.replace(/[-_]/g, " ");
      const day = startDay(edge.placement);
      const named = {
        edge, day,
        name: host.edgeName(edge.record) ?? [nodeById.get(source), phrase, nodeById.get(target)]
          .map(value => typeof value === "string" ? value : value ? host.label(value.record) : "").join(" "),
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
  const compact = (range: TimeDomain) => {
    const a = formatCalendarDay(range.start, "year"), b = formatCalendarDay(range.end - 1, "year");
    return a === b ? a : `${a}\u2013${b}`;
  };
  const noteFor = (node: TimelineNode<N>) => {
    const list = edgesByNode.get(node.record.id) ?? [];
    const incoming = list.filter(({ edge: { record } }) => record.target === node.record.id);
    const outgoing = list.filter(({ edge: { record } }) => record.source === node.record.id);
    const chosen = incoming.find(({ edge }) => /merg|unif/i.test(edge.record.kind)) ??
      outgoing.find(({ edge }) => /merg|unif/i.test(edge.record.kind)) ??
      incoming.find(({ edge }) => edge.structural) ?? incoming[0] ?? outgoing[0];
    if (!chosen) return undefined;
    const { edge: { record } } = chosen;
    const merges = incoming.filter(({ edge }) => /merg|unif/i.test(edge.record.kind)).length;
    return merges > 1 ? `Merger of ${merges} churches` : host.phrase(record) ?? record.kind.replace(/[-_]/g, " ");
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
      const records = opened && span <= churchSpanLimit(view, lane, minimum, cross);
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
    for (const { path, from, to } of wires) path.classList.toggle("gt-named-dim", !!key && key !== from && key !== to);
  }
  const activate = (track: Track<N>, control: HTMLElement) => {
    if (track.heading) return;
    if (track.node) host.select(track.node.record.id, control);
    else if (track.era) {
      const view = host.read();
      const vertical = view.orientation === "vertical";
      const cross = (vertical ? viewport.clientWidth : viewport.clientHeight) - geometry.cross;
      const limit = churchSpanLimit(view, track.lane, trackMinimum(vertical), Math.max(0, cross));
      host.zoomEra(track.era.range, limit * .999);
    } else if (track.range) host.focus(track.lane, track.range);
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
  const headerLines = (text: string, width: number) => wrap(text, width)
    .reduce((sum, line) => sum + Math.max(1, Math.ceil(textWidth(line) / width)), 0);
  const datesFor = (track: Track<N>) => track.node ? describePlacement(track.node.placement, describeDate) :
    track.range ? compact(track.range) : "";
  function columnHeight(name: string, dates: string, hasNote: boolean, width: number) {
    if (measure) measure.font = "700 13px system-ui";
    const names = headerLines(name, width - 24);
    if (measure) measure.font = "400 11px system-ui";
    const dateLines = dates ? headerLines(dates, width - 24) : 0;
    return 15 + 17 * names + 16 * dateLines + (hasNote ? 16 : 0);
  }
  function clipText(text: string, available: number) {
    if (textWidth(text) <= available) return text;
    if (config.eraNames === "full") return "";
    const words = text.split(/\s+/);
    while (words.length > 0) {
      words.pop();
      const shortened = `${words.join(" ")}\u2026`;
      if (words.length && textWidth(shortened) <= available) return shortened;
    }
    return "";
  }

  function measureLayout(view: TimelineView, width: number, height: number) {
    const vertical = view.orientation === "vertical";
    const cross = vertical ? width : height;
    const time = vertical ? height : width;
    const inlineHeaders = vertical && time < 136;
    const crossInset = vertical ? 50 : 22;
    const rowWidth = Math.min(pixel(config.rowHeaderWidth, 260), Math.max(90, width * .44));
    const min = trackMinimum(vertical);
    const measuredWidth = Math.max(min, pixel(config.columnHeaderWidth, 156));
    const items = rows(view, min, Math.max(0, cross - crossInset));
    const natural = Math.max(0, cross - crossInset) / Math.max(1, items.length);
    const extent = view.focusedLane === undefined ? model.extent : extents.get(view.focusedLane);
    const growth = extent ? Math.min(2, Math.max(1, Math.sqrt((extent.end - extent.start) /
      (view.domain.end - view.domain.start)) / 4)) : 1;
    let at = crossInset;
    const headerBudget = time - 72;
    let columnHeaderHeight = inlineHeaders ? 32 : Math.min(110, headerBudget);
    const tracks = items.map(item => {
      const text = item.name.split(/\s+/);
      if (measure) measure.font = "700 13px system-ui";
      const longest = Math.max(0, ...text.map(textWidth));
      const labelWidth = Math.max(28, rowWidth - 25);
      const lines = vertical ? 0 : headerLines(item.name, labelWidth);
      let size = vertical ? Math.max(item.node ? measuredWidth : item.era ? 116 : 60, longest + 24, natural) :
        Math.max(item.node ? Math.max(min * growth, 28 + 17 * lines + (config.showLineageNote !== false ? 15 : 0)) :
          (item.era ? 28 : 21) + 17 * lines, natural);
      const zoomWidth = item.node ? measuredWidth * growth : 0;
      if (inlineHeaders) {
        const nameWidth = textWidth(item.name);
        if (measure) measure.font = "400 11px system-ui";
        const note = item.node && config.showLineageNote !== false ? noteFor(item.node) : undefined;
        size = Math.max(size, zoomWidth, Math.ceil(nameWidth + textWidth(datesFor(item)) + textWidth(note ?? "") + 28));
      } else if (vertical) {
        const dates = datesFor(item);
        const hasNote = !!(item.node && config.showLineageNote !== false && noteFor(item.node));
        // Solve wrapping from the unzoomed width so a later zoom cannot shrink a widened column.
        let needed = columnHeight(item.name, dates, hasNote, size);
        while (needed > headerBudget) {
          size = Math.ceil(size * 1.25);
          needed = columnHeight(item.name, dates, hasNote, size);
        }
        if (zoomWidth > size) {
          size = zoomWidth;
          needed = columnHeight(item.name, dates, hasNote, size);
        }
        columnHeaderHeight = Math.max(columnHeaderHeight, needed);
      }
      const track = { ...item, at, size };
      at += size;
      return track;
    });
    const level = items.some(item => item.node) ? "churches" : items.some(item => item.era) ? "eras" : "overview";
    const header = vertical ? columnHeaderHeight : rowWidth;
    const inset = Math.max(0, Math.min(time - 2, header + (inlineHeaders ? 4 : 8)));
    const length = Math.max(1, time - inset - (inlineHeaders ? 4 : 14));
    return { tracks, cross, crossInset, inlineHeaders, header, inset, length, level, end: Math.ceil(at) };
  }

  function layoutFor(view: TimelineView, width: number, height: number) {
    const key = JSON.stringify([view.orientation, view.focusedLane, host.visibleLanes(),
      view.domain.end - view.domain.start, width, height]);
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
    const { cross, crossInset, header, inset, length } = layout;
    const axis = vertical ? "scrollLeft" : "scrollTop";
    const pending = pendingCross;
    pendingCross = undefined;
    const anchor = pending && pending.view.orientation === view.orientation && pending.view.focusedLane === view.focusedLane &&
      pending.view.domain.start === view.domain.start && pending.view.domain.end === view.domain.end ? pending : undefined;
    const target = anchor?.position(layout.tracks);
    if (tracks !== layout.tracks) {
      const previousTrack = tracks.find(track => track.at + track.size > viewport[axis] + crossInset);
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
    if (anchor && target !== undefined) viewport[axis] = target - Math.max(crossInset, anchor.pixel);
    else if (anchor?.fallback !== undefined) viewport[axis] = anchor.fallback;
    paintedWidth = width;
    paintedHeight = height;
    paintedOrientation = view.orientation;
    geometry = { inset, length, cross: crossInset };
    const offset = viewport[axis];
    const scale = timeScale(view.domain, length);
    const at = (day: number) => inset + scale.project(day);
    const visible = tracks.filter(t => t.at + t.size >= offset - 40 && t.at <= offset + cross + 40);
    const visibleIds = new Set(visible.map(t => t.id));
    const positions = new Map(tracks.map(t => [t.id, t]));
    const alive = new Set<string>();
    const chart = doc.createDocumentFragment();
    const wireLayer = svgEl(doc, "g", { class: "gt-named-wires" });
    const captions: { text: string; start: number; end: number; track: CrossTrack<N> }[] = [];
    const crossings: { at: number; from: number; to: number }[] = [];
    markGroups = new Map();
    wires = [];
    const axisTicks = doc.createDocumentFragment();
    const line = (parent: Node, a: number, b: number, c: number, d: number, className: string) => {
      const [x1, y1] = axisPoint(vertical, a, c), [x2, y2] = axisPoint(vertical, b, d);
      const node = svgEl(doc, "line", { x1, y1, x2, y2, class: className });
      parent.appendChild(node);
      return node;
    };
    for (const { day, label } of calendarTicks(view.domain, length).ticks) {
      const position = at(day);
      line(chart, position, position, offset + crossInset, offset + cross, "gt-named-grid");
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
      const dates = datesFor(track);
      const note = track.node && config.showLineageNote !== false ? noteFor(track.node) : undefined;
      const title = track.node ? `${name}, ${spokenPlacement(track.node.placement)}${note ? `, ${note}` : ""}` : name;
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
        `left:${track.at}px;top:0;width:${track.size}px;height:${header}px;--gt-named-ink:${ink}` :
        `left:0;top:${track.at}px;width:${header}px;height:${track.size}px;--gt-named-ink:${ink}`;
      if (control.getAttribute("aria-label") !== title || control.dataset.gtDates !== dates) {
        control.setAttribute("aria-label", title);
        control.dataset.gtDates = dates;
        control.replaceChildren(el(doc, "strong", "", name));
        if (dates) control.append(el(doc, "span", "", dates));
        if (note) control.append(el(doc, "span", "gt-named-note", note));
        const action = track.node ? title : name;
        control.title = action;
      }
      control.disabled = !!track.heading;
      if (!track.range) continue;
      const group = svgEl(doc, "g", { class: "gt-named-track", style: `--gt-named-ink:${ink}` });
      chart.append(group);
      markGroups.set(track.id, group);
      const headerControl = control;
      group.addEventListener("pointerenter", () => { active = track.id; updateHighlight(); });
      group.addEventListener("pointerleave", () => { if (active === track.id) active = undefined; updateHighlight(); });
      group.addEventListener("click", () => activate(track, headerControl));
      const band = (range: TimeDomain, text?: string) => {
        if (range.end < view.domain.start || range.start > view.domain.end) return;
        const a = Math.max(inset, at(range.start)), b = Math.min(inset + length, at(range.end));
        const [x, y] = axisPoint(vertical, a, c - 10);
        const size = Math.max(2, b - a);
        const rect = svgEl(doc, "rect", {
          x, y, width: vertical ? 20 : size, height: vertical ? size : 20, rx: 3, class: "gt-named-band",
        });
        group.append(rect);
        if (!text) return;
        tooltip(rect, text);
        captions.push({ text, start: a + 5, end: b - 5, track });
      };
      if (track.bands?.length) {
        for (const era of track.bands) band(era.range, era.name);
      } else if (!track.node) {
        band(track.range, track.era ? undefined : track.name);
      } else {
        const placement = track.node.placement;
        const ongoing = placement.kind === "interval" && placement.end.kind === "ongoing";
        const unknown = placement.kind === "interval" && placement.end.kind === "unknown";
        const { start } = track.range;
        const end = ongoing ? extents.get(track.lane)?.end ?? track.range.end :
          placement.kind === "interval" && placement.end.kind === "known" ? placement.end.date.firstDay : track.range.end;
        if (start > view.domain.end || end < view.domain.start) continue;
        const a = Math.max(inset, at(start)), b = Math.min(inset + length, at(end));
        const rail = line(group, a, Math.max(a + 1, b), c, c, "gt-named-rail");
        rail.dataset.gtLineageBar = track.node.record.id;
        line(group, a, Math.max(a + 1, b), c, c, "gt-named-hit");
        if (start >= view.domain.start) {
          const [cx, cy] = axisPoint(vertical, a, c);
          group.append(svgEl(doc, "circle", { cx, cy, r: 4, class: "gt-named-start" }));
        }
        const merger = (edgesByNode.get(track.node.record.id) ?? [])
          .some(({ edge, day }) => edge.record.source === track.node?.record.id && /merg|unif/i.test(edge.record.kind) &&
            day >= end && day <= track.range!.end + 1);
        if (end <= view.domain.end && (ongoing || unknown || !merger && placement.kind !== "point")) {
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
    const edgeTrack = (id: string) => {
      if (positions.has(nodeKey(id))) return nodeKey(id);
      const node = nodeById.get(id);
      if (!node) return "";
      const era = eraFor(node);
      return era && positions.has(era.id) ? era.id : laneKey(node.lane);
    };
    const landmarkList = config.landmarks === false ? [] : typeof config.landmarks === "object" ? config.landmarks : host.landmarks;
    const titles = new Map((landmarkList ?? []).map(item => [item.edgeId, item.name]));
    for (const { edge, day, name } of edges) {
      const { id, source, target, kind } = edge.record;
      if (day < view.domain.start || day > view.domain.end) continue;
      const from = edgeTrack(source), to = edgeTrack(target);
      const a = positions.get(from), b = positions.get(to);
      if (!a || !b || a === b) continue;
      const isLandmark = a.lane !== b.lane && (!a.node || !b.node);
      const landmark = titles.get(id);
      if (isLandmark && !landmark) continue;
      if (!visibleIds.has(from) && !visibleIds.has(to) &&
          (Math.max(a.at, b.at) < offset || Math.min(a.at, b.at) > offset + cross)) continue;
      const p = at(day), y1 = a.at + a.size / 2, y2 = b.at + b.size / 2;
      crossings.push({ at: p, from: Math.min(y1, y2), to: Math.max(y1, y2) });
      const start = axisPoint(vertical, p, y1), end = axisPoint(vertical, p, y2);
      const fromEnd = a.node?.placement.kind === "interval" && a.node.placement.end.kind === "known" ?
        a.node.placement.end.date.firstDay : undefined;
      const toStart = b.node?.bounds?.start;
      const dashed = /influenc|tentative/i.test(kind) || !edge.structural;
      const tail = !dashed && fromEnd !== undefined && fromEnd < day && /merg|unif/i.test(kind) ?
        `M${axisPoint(vertical, Math.max(inset, at(fromEnd)), y1)} L${start} ` : `M${start} `;
      const head = !dashed && toStart !== undefined && toStart > day ?
        ` L${axisPoint(vertical, Math.min(inset + length, at(toStart)), y2)}` : "";
      const d = `${tail}L${end}${head}`;
      const path = svgEl(doc, "path", {
        d, class: `gt-named-wire${dashed ? " gt-named-influence" : ""}`, "data-gt-lineage-edge": id,
        "data-gt-lineage-date": day,
      });
      const hit = svgEl(doc, "path", { d, class: "gt-named-wire-hit" });
      tooltip(hit, `${landmark ?? name} \u00b7 ${spokenPlacement(edge.placement)}`);
      wireLayer.append(path, hit);
      wires.push({ path, from, to });
    }
    chart.append(wireLayer);
    if (measure) measure.font = "600 12px system-ui";
    for (const { text, start, end, track } of captions) {
      const center = track.at + track.size / 2;
      const cuts = crossings.filter(wire => wire.from < track.at + track.size && wire.to > track.at)
        .map(wire => wire.at).filter(p => p > start - 4 && p < end + 4).sort((a, b) => a - b);
      const gaps: { start: number; size: number }[] = [];
      let left = start;
      for (const cut of [...cuts, end + 4]) {
        if (cut - 4 > left) gaps.push({ start: left, size: cut - 4 - left });
        left = Math.max(left, cut + 4);
      }
      gaps.sort((a, b) => b.size - a.size);
      const gap = gaps[0];
      if (!gap) continue;
      const width = vertical ? track.size - 16 : gap.size;
      const lines = vertical ? wrap(text, width) : [text];
      if (lines.some(line => textWidth(line) > width) || (vertical && gap.size < 15 * lines.length)) {
        const shortened = clipText(text, width);
        if (!shortened || (vertical && gap.size < 15)) continue;
        if (shortened === text && vertical) {
          const maxLines = Math.floor(gap.size / 15);
          const truncated = clipText(`${lines.slice(0, maxLines).join(" ")}\u2026`, width);
          if (!truncated || config.eraNames === "full") continue;
          lines.splice(0, lines.length, truncated);
        } else lines.splice(0, lines.length, shortened);
      }
      for (const [i, textLine] of lines.entries()) {
        const [x, y] = axisPoint(vertical, gap.start + (vertical ? 12 + i * 15 : 0), center + (vertical ? 0 : 4));
        const caption = svgEl(doc, "text", { x, y, "text-anchor": vertical ? "middle" : "start", class: "gt-named-era" });
        caption.textContent = textLine;
        chart.append(caption);
      }
    }
    plot.replaceChildren(chart);
    updateHighlight();
  }
  viewport.addEventListener("scroll", () => {
    if (stage.hidden || !cachedModel || paintFrame) return;
    paintFrame = win.requestAnimationFrame(() => { paintFrame = 0; if (!stage.hidden) draw(); });
  }, { signal });
  signal.addEventListener("abort", () => win.cancelAnimationFrame(paintFrame), { once: true });
  stage.hidden = ticks.hidden = true;
  return {
    configure, index,
    extent: (lane: string) => extents.get(lane),
    show(enabled: boolean) {
      stage.hidden = ticks.hidden = !enabled;
      if (enabled) {
        if (stage.parentNode !== surface) surface.append(stage);
        if (ticks.parentNode !== axis) axis.append(ticks);
      } else {
        stage.remove();
        ticks.remove();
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
      const track = pixel >= geometry.cross ? tracks.find(track => track.at <= position && position < track.at + track.size) : undefined;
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
    reset() { layoutKey = ""; pendingCross = undefined; },
    clearHighlight() { active = undefined; updateHighlight(); },
  };
}
