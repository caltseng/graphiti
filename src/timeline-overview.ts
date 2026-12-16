import type { MarkRenderer, PlotElement } from "./timeline-plot-contract.js";
import { actionKey } from "./timeline-action.js";
import type { GraphEdge, GraphNode } from "./index.js";
import type { Timeline, TimelineEntry, TimelineMark, TimelineRoute, TimelineView, LabelSize, layoutTimeline } from "./timeline.js";
import { timeScale } from "./timeline-viewport.js";
import { describePlacement } from "./timeline-annotations.js";
import { groupContext } from "./timeline-groups.js";
import type { TimelinePresentationData } from "./timeline-presentation.js";
import type { PlotMarks, PlotLabel, PlotAction } from "./timeline-plot-contract.js";

type Rect = { x: number; y: number } & LabelSize;
type Style = "body" | "alternate" | "secondary" | "era";
interface Band {
  id: string; kind: "node" | "group"; style: Style; bar: Rect; label: Rect;
  title: string; dates: string; name: string; inside: boolean; ongoing: boolean; lower: boolean; ticks: number[];
}
interface Landmark {
  id: string; text: string; name: string; x: number; from: number; to: number; label: Rect; stub: boolean;
}
export interface OverviewBands {
  bands: Band[];
  landmarks: Landmark[];
}
type Layout<N extends GraphNode, E extends GraphEdge> = ReturnType<typeof layoutTimeline<N, E>>;

/** Interval histories only: point, approximate and uncertain placements retain the foundation's precision glyphs. */
export function layoutOverview<N extends GraphNode, E extends GraphEdge>(
  model: Timeline<N, E>, view: TimelineView, width: number, axis: number,
  data: TimelinePresentationData<N, E> | undefined, full: (n: N) => string, short: (n: N) => string,
  measure: (title: string, context: string, inline?: boolean) => LabelSize, measureTitle: (lane: string) => LabelSize | undefined,
): (Layout<N, E> & { overviewBands: OverviewBands }) | undefined {
  if (!data || !(data.role || data.curatedGroups || data.headlineRelationships) ||
    !model.nodes.some(n => n.bounds) || model.nodes.some(({ placement: p }) => p.kind !== "unplaced" &&
    (p.kind !== "interval" || p.start.anchorDay === null || p.start.original.approximate ||
      (p.end.kind === "known" && (p.end.date.anchorDay === null || p.end.date.original.approximate))))) return;
  const project = timeScale(view.domain, width).project;
  const clip = (x: number) => Math.max(0, Math.min(width, x));
  const nodes = model.nodes.flatMap(n => n.bounds ? [{ ...n, bounds: n.bounds }] : []);
  const byId = new Map(nodes.map(n => [n.record.id, n]));
  const entries: TimelineEntry<N>[] = [];
  const assigned = new Set<string>();
  for (const g of data?.curatedGroups ?? []) {
    const members = g.members.flatMap(id => byId.has(id) ? [byId.get(id)!] : []);
    if (!g.title.trim() || members.length < 2 || members.length !== g.members.length ||
      new Set(g.members).size !== members.length || members.some(n => assigned.has(n.record.id) ||
        n.lane !== members[0]!.lane || n.placement.kind !== "interval" || n.placement.end.kind !== "known")) continue;
    g.members.forEach(id => assigned.add(id));
    entries.push({ kind: "group", id: JSON.stringify([...g.members].sort()), members, title: g.title,
      lane: members[0]!.lane, bounds: { start: Math.min(...members.map(n => n.bounds.start)),
        end: Math.max(...members.map(n => n.bounds.end)) } });
  }
  for (const node of nodes) if (!assigned.has(node.record.id)) entries.push({ kind: "node", node });
  const marks: TimelineMark<N>[] = [], groups: Layout<N, E>["groups"] = [], laneBands: Layout<N, E>["laneBands"] = [];
  const bands: Band[] = [], landmarks: Landmark[] = [];
  const endpoint = new Map<string, Band>();
  const headline = new Map(data?.headlineRelationships?.map(h => [h.edgeId, h.name]));
  let y = axis + 4;
  for (const lane of model.lanes) {
    const laneTop = y;
    const laneTitle = measureTitle(lane);
    const laneEntries = entries.filter(e => (e.kind === "group" ? e.lane : e.node.lane) === lane)
      .sort((a,b) => (a.kind === "group" ? a.bounds : a.node.bounds).start -
        (b.kind === "group" ? b.bounds : b.node.bounds).start);
    const title = laneTitle ? { ...laneTitle, x: 0, y } : null;
    if (title && laneEntries.some(e => {
      const bounds = e.kind === "group" ? e.bounds : e.node.bounds;
      return project(bounds.start) < title.width + 6 && (project(bounds.end) >= 0 ||
        (e.kind === "node" && e.node.placement.kind === "interval" && e.node.placement.end.kind === "ongoing"));
    })) y += title.height + 2;
    const secondary: number[] = [], laneItems: Band[] = [];
    const main: { start: number; end: number }[] = [];
    const primaryEntries = new Set<TimelineEntry<N>>();
    // Reserve the governing track before placing eras: a group that overlaps the beginning
    // of its successor must not relegate the successor's entire lifespan to a narrow strip.
    for (const e of [...laneEntries.filter(e => e.kind === "node"), ...laneEntries.filter(e => e.kind === "group")]) {
      if (e.kind === "node" && data.role?.(e.node.record)) continue;
      const {start,end} = e.kind === "group" ? e.bounds : e.node.bounds;
      const stop = e.kind === "node" && e.node.placement.kind === "interval" && e.node.placement.end.kind === "ongoing"
        ? Infinity : end - 1;
      if (!main.some(r => r.start < stop && start < r.end)) {
        main.push({ start, end: stop });
        primaryEntries.add(e);
      }
    }
    let primary = 0;
    for (const e of laneEntries) {
      const bounds = e.kind === "group" ? e.bounds : e.node.bounds;
      const p = e.kind === "node" ? e.node.placement : undefined;
      const ongoing = p?.kind === "interval" && p.end.kind === "ongoing";
      const start = project(bounds.start);
      const end = ongoing ? width : p?.kind === "interval" && p.end.kind !== "known" ? start : project(bounds.end - 1);
      if (end < 0 || start > width) continue;
      const role = e.kind === "node" ? data?.role?.(e.node.record) : undefined;
      const lower = !primaryEntries.has(e);
      let row = secondary.findIndex(stop => stop <= start);
      if (row < 0) row = secondary.length;
      if (lower) secondary[row] = end; else primary++;
      const bar = { x: clip(start), y: lower ? y + 35 + row * 9 : y,
        width: clip(end) - clip(start), height: lower ? 6 : 32 };
      const id = e.kind === "group" ? e.id : e.node.record.id;
      const title = e.kind === "group" ? e.title : short(e.node.record);
      const dates = e.kind === "group" ? groupContext(e.members.length, e.bounds) :
        p?.kind === "interval" ? `${p.start.original.value.slice(0,4)}\u2013${p.end.kind === "known"
          ? p.end.date.original.value.slice(0,4) : ongoing ? "ongoing" : "unknown"}${role ? ` \u00b7 ${role}` : ""}` : "";
      const name = e.kind === "group" ? `Group: ${title}. ${dates}` :
        `${title === full(e.node.record) ? title : `${title} (${full(e.node.record)})`}. ${describePlacement(e.node.placement)}${role ? `. ${role}` : ""}`;
      const size = measure(title, dates);
      const inside = !lower && size.width + 8 <= bar.width && size.height <= bar.height;
      const actual = inside ? size : measure(title, dates, true);
      const label = { ...actual, x: inside ? bar.x + 4 : Math.min(bar.x, width - actual.width), y: bar.y };
      const band: Band = { id, kind: e.kind, title, dates, name, bar, label, inside, ongoing, lower,
        style: e.kind === "group" ? "era" : role ? "secondary" : primary % 2 ? "body" : "alternate",
        ticks: e.kind === "group" ? e.members.map(n => project(n.bounds.start)).filter(x => x >= 0 && x <= width) : [] };
      laneItems.push(band);
      const mark: TimelineMark<N> = { entry: e, glyph: { kind: e.kind === "group" ? "group" : "interval",
        start, end: ongoing ? null : end, ending: p?.kind === "interval" ? p.end.kind : null,
        startPrecision: null, endPrecision: null }, label, hit: label, origin: { x: start, y: bar.y } };
      marks.push(mark);
      if (e.kind === "group") {
        const ids = new Set(e.members.map(n => n.record.id));
        groups.push({ mark, internalEdges: model.edges.filter(({record}) => ids.has(record.source) && ids.has(record.target)) });
        for (const id of ids) endpoint.set(id, band);
      } else endpoint.set(id, band);
    }
    y = Math.max(y + 32, ...laneItems.map(b => b.bar.y + b.bar.height), title ? title.y + title.height : 0) + 2;
    const rows: { used: number; height: number; labels: Rect[] }[] = [];
    function pack(label: Rect) {
      let row = rows.find(r => r.used + label.width <= width);
      if (!row) { row = { used: 0, height: 0, labels: [] }; rows.push(row); }
      row.used += label.width + 6;
      row.height = Math.max(row.height, label.height);
      row.labels.push(label);
    }
    for (const b of laneItems) if (!b.inside) pack(b.label);
    for (const { record, placement } of model.edges) {
      const name = headline.get(record.id), target = byId.get(record.target);
      if (!name || !target || byId.get(record.source)?.lane !== lane || placement.kind !== "point" ||
        placement.date.anchorDay === null || placement.date.original.approximate) continue;
      const x = project(placement.date.anchorDay);
      if (x < 0 || x > width) continue;
      const stub = Math.abs(model.lanes.indexOf(lane) - model.lanes.indexOf(target.lane)) !== 1;
      const text = `${name} \u00b7 ${placement.date.original.value.slice(0,4)}${stub ? ` \u2192 ${short(target.record)}` : ""}`;
      const size = measure(text, "");
      const label = { ...size, x: clip(Math.min(width - size.width, x + 7)), y };
      pack(label);
      landmarks.push({ id: record.id, text, name: `${name}. ${full(byId.get(record.source)!.record)} \u2192 ${full(target.record)}. ${describePlacement(placement)}`,
        x, from: y, to: y, label, stub });
    }
    for (const row of rows) {
      let left = 0, remaining = row.used - 6;
      for (const label of row.labels.sort((a,b) => a.x - b.x)) {
        label.x = Math.max(left, Math.min(label.x, width - remaining));
        label.y = y;
        left = label.x + label.width + 6;
        remaining -= label.width + 6;
      }
      y += row.height + 1;
    }
    bands.push(...laneItems);
    y += 2;
    laneBands.push({ id: lane, cross: [laneTop, y], title });
    y += 2;
  }
  const edges = new Map(model.edges.map(e => [e.record.id, e]));
  const visibleLandmarks = landmarks.filter(l => {
    const {source,target} = edges.get(l.id)!.record;
    const a = endpoint.get(source)?.bar, b = endpoint.get(target)?.bar;
    if (!a || !b) return false;
    const down = b.y >= a.y;
    l.from = down ? a.y + a.height : a.y;
    l.to = l.stub ? l.from + (down ? 8 : -8) : down ? b.y : b.y + b.height;
    return true;
  });
  // The drawing has only landmarks; the relationship disclosure still exposes each real bundle.
  const bundles = new Map<string, Layout<N,E>["routes"][number]>();
  const omitted: Layout<N,E>["omitted"] = [];
  for (const edge of model.edges) {
    const a = endpoint.get(edge.record.source), b = endpoint.get(edge.record.target);
    if (!a || !b) {
      omitted.push({ edge, reason: !byId.has(edge.record.source) || !byId.has(edge.record.target) ? "unplaced" : "filtered" });
      continue;
    }
    if (a === b && a.kind === "group") continue;
    const from = {kind: a.kind, id: a.id}, to = {kind: b.kind, id: b.id};
    const key = from.kind === "group" || to.kind === "group" ? JSON.stringify([from,to,edge.record.kind,edge.structural]) :
      JSON.stringify([edge.record.id]);
    const bundle = bundles.get(key);
    if (bundle) bundle.edges.push(edge);
    else bundles.set(key, { from, to, kind: edge.record.kind, structural: edge.structural, points: [], edges: [edge] });
  }
  return { marks, groups, containers: [], routes: [...bundles.values()], omitted, unplaced: model.nodes.filter(n => !n.bounds),
    laneBands, crossExtent: y, overviewBands: { bands, landmarks: visibleLandmarks } };
}

export function overviewLabel(button: HTMLButtonElement, title: string, dates: string, inline = false) {
  button.classList.add("gt-overview-label");
  if (dates) button.classList.add("gt-label");
  button.toggleAttribute("data-inline", inline);
  button.textContent = title;
  if (dates) {
    const sub = button.ownerDocument.createElement("span");
    sub.textContent = dates;
    button.append(sub);
  }
}

export function drawOverviewBand(element: PlotElement, parent: Node, b: Band, phone = false) {
  const { bar } = b;
  element("rect", { ...bar, rx: 3, class: `gt-overview-${b.style}`,
    ...(phone ? { "data-gt-mark": actionKey(b.kind, b.id) } : {}),
    ...(b.kind === "group" ? { "data-gt-group-shape": actionKey("group", b.id) } : {}) }, parent);
  const tick = (x: number, height: number) => element("line", { x1: x, x2: x, y1: bar.y + bar.height - height,
    y2: bar.y + bar.height, class: "gt-overview-tick" }, parent);
  if (!bar.width) tick(bar.x, bar.height);
  for (const x of b.ticks) tick(x, 6);
  if (b.ongoing && bar.width >= 8) element("path", { d: `M${bar.x + bar.width - 6} ${bar.y + bar.height / 2 - 3}l3 3-3 3`,
    class: `gt-overview-open ${b.style}`, "data-gt-ongoing": b.id }, parent);
  return b.kind === "group" ? { id: "era", label: "Named era / member starts" } :
    b.style === "secondary" ? { id: "secondary", label: "Parallel body" } :
      { id: "governing", label: "Governing body" };
}

export function renderOverviewMark<N>(renderer: MarkRenderer<N>, b?: Band) {
  if (!b) return renderer.renderFoundation();
  const { frame: f, action, placeCard } = renderer;
  const { bar, label } = b;
  f.noteEncoding(drawOverviewBand(f.element, f.group, b));
  if (!b.inside) f.line({ x: bar.x, y: bar.y + bar.height },
    { x: Math.max(label.x + 2, Math.min(bar.x, label.x + label.width - 2)), y: label.y }, "gt-leader", f.group);
  const hit = action(b.kind, b.id, b.name, "");
  hit.className = "gt-hit gt-overview-hit";
  hit.tabIndex = -1;
  hit.setAttribute("aria-hidden", "true");
  placeCard(hit, bar);
  const control = action(b.kind, b.id, b.name);
  overviewLabel(control, b.title, b.dates, !b.inside);
  control.classList.add(`gt-${b.kind}-label`);
  if (b.inside) control.dataset.inside = b.style;
  control.title = b.name;
  placeCard(control, label);
}

export function overviewRouteOverflow<E extends GraphEdge>(
  routes: readonly TimelineRoute<E>[], drawn: ReadonlySet<string>, action: PlotAction,
  name: (route: TimelineRoute<E>) => string, caption?: (route: TimelineRoute<E>) => string,
) {
  return routes.flatMap((route) => {
    const ids = route.edges.map(({ record }) => record.id);
    if (ids.length === 1 && drawn.has(ids[0]!)) return [];
    return ids.length > 1 ? action("route", JSON.stringify(ids), name(route), caption?.(route)) :
      action("edge", ids[0]!, name(route));
  });
}
export function drawOverviewLandmarks(f: PlotMarks, plan: OverviewBands, action: PlotAction, fit: PlotLabel) {
  for (const l of plan.landmarks) {
    const d = l.to >= l.from ? 1 : -1;
    f.element("path", { d: `M${l.x} ${l.from}V${l.to}m-3 ${-4*d}l3 ${4*d} 3 ${-4*d}`,
      class: "gt-overview-arrow", "data-route-ids": JSON.stringify([l.id]) }, f.group);
    const control = action("edge", l.id, l.name);
    overviewLabel(control, l.text, "");
    control.classList.add("gt-overview-event", "gt-edge-label");
    fit(control, l.label.x, l.label.y, l.label);
    f.noteEncoding({ id: "landmark", label: "Landmark / named connection" });
  }
}
